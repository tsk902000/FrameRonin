// Round trip between a generated world (World Generator or Wuxia Dream) and the Terrain Editor: the editor opens the
// world's terrain with paint layers seeded from its biomes and its vegetation as plants; applying the edits gives a
// terrain override on which the world is generated again (rivers, hotspots and roads follow the new ground, the
// paint and plants are kept). The town sites are pinned: the override records where they were, and generateWorld
// keeps each one there unless its pad is no longer buildable. Apply keeps the edited width: the export is always
// editor width × export scale wide, so a width outside the World Generator's span range is kept by moving the factor
// into the export scale (see fitSpan); a target with a fixed export scale (Wuxia Dream) refuses such a width with
// RefineSpanError instead.
import { hasAssets, type PlantAssets } from './plantAssets'
import { withHeights, type Terrain } from './terrain'
import { LEGACY_MAX_SLOTS, resamplePaint, type TerrainPaint } from './terrainPaint'
import { PLANT_KINDS, plantsFromVegetation, readPlants, type PlantInstance } from './terrainPlants'
import { base64ToBytes, bytesToBase64, paintJson, readPaint } from './terrainProject'
import { clamp01 } from './worldNoise'
import { seedWorldPaint } from './worldPaint'
import { resampleHeights } from './worldRasters'
import { MAX_SITE_PINS } from './worldSites'
import {
  EXPORT_SCALE_RANGE, readWorldOptions, WORLD_SIDES, WORLD_SPAN_RANGE, type GeneratedWorld, type SitePin, type TerrainOverride, type WorldOptions,
} from './worldTypes'

/** What the editor received from a world, so its edits can be laid on the world's landform again. */
export interface RefineSession {
  /** The terrain the editor opens: final heights, paint seeded from the biomes, the vegetation as plants. */
  terrain: Terrain & { paint: TerrainPaint }
  /** Heights before rivers, pads and roads were carved. */
  landform: Float32Array
  /** The heights handed to the editor. */
  final: Float32Array
  /** The world's town sites, pinned in the refined terrain. */
  sites: SitePin[]
}

export { seedWorldPaint } from './worldPaint'

export interface Refinement {
  options: WorldOptions
  terrain: TerrainOverride
  /** Plant assets of the Asset Dock, handed back to the World Generator's export or the Wuxia Dream project. */
  assets?: PlantAssets
  /**
   * Set when the edited width was outside the World Generator's span range: the world is generated at the nearest
   * span and the export scale was multiplied by this factor, so the export stays edited width × the earlier scale wide.
   */
  spanScale?: number
}

/** Where the edited terrain goes; a fixed export scale (Wuxia Dream exports at 1) cannot keep a width outside the span range. */
export interface RefineTarget { fixedScale?: boolean }

/** The edited width cannot be kept for this target; `min` and `max` are the widths in metres it accepts. */
export class RefineSpanError extends Error {
  readonly min: number
  readonly max: number
  constructor(min: number, max: number) {
    super(`The terrain width must be between ${min} and ${max} m`)
    this.name = 'RefineSpanError'
    this.min = min
    this.max = max
  }
}

/** Town sites of a world as pins: centre as fractions of the terrain width and the pad rotation. */
export function sitePins(world: Pick<GeneratedWorld, 'sites' | 'terrain'>): SitePin[] {
  const last = world.terrain.side - 1
  return world.sites.slice(0, MAX_SITE_PINS).map(site => ({ id: site.id, name: site.name, u: site.gridX / last, v: site.gridZ / last, rotation: site.footprint.rotation }))
}

/**
 * Opens a world in the editor; a world refined before keeps its paint, with plants taken from its current vegetation.
 * `assets` (the World Generator's or Wuxia Dream's Asset Dock) travel with the terrain so the editor shows and keeps them.
 */
export function startRefinement(world: GeneratedWorld, assets?: PlantAssets): RefineSession {
  const { terrain } = world
  const plants = plantsFromVegetation(world.vegetation, terrain.span)
  const paint = terrain.paint ? { ...terrain.paint, plants } : seedWorldPaint(world)
  const plantAssets = hasAssets(assets) ? { plantAssets: assets } : {}
  return {
    terrain: { ...terrain, heights: terrain.heights.slice(), paint, ...plantAssets }, landform: world.landform.slice(), final: terrain.heights.slice(),
    sites: sitePins(world),
  }
}

type WorldSide = typeof WORLD_SIDES[number]
const worldSide = (side: number): WorldSide => (WORLD_SIDES as readonly number[]).includes(side) ? side as WorldSide
  : WORLD_SIDES.reduce<WorldSide>((best, s) => Math.abs(s - side) < Math.abs(best - side) ? s : best, WORLD_SIDES[0])

interface FittedSpan { span: number; exportScale: number; relief: number; spanScale?: number }

const oneDecimal = (n: number) => Math.round(n * 10) / 10

/**
 * Span, export scale and relief that keep an edited width. One model holds on every path: the editor shows the
 * generator's width and height range, and the export is always editor width × export scale wide (and editor relief ×
 * export scale high). Inside the span range the width becomes the span and the export scale stays. Outside it the span
 * is the nearest limit, the export scale is multiplied by edited width ÷ span and the relief divided by it, which keeps
 * both products. Throws RefineSpanError when the export scale or relief range cannot hold that (min and max are then
 * editor widths, in the same units as the edited width).
 */
function fitSpan(edited: Terrain, options: WorldOptions, target: RefineTarget): FittedSpan {
  const [low, high] = WORLD_SPAN_RANGE, [scaleLow, scaleHigh] = EXPORT_SCALE_RANGE
  const relief = Math.max(1, edited.relief)
  if (edited.span >= low && edited.span <= high) return { span: edited.span, exportScale: options.exportScale, relief }
  if (target.fixedScale) throw new RefineSpanError(low, high)
  const span = Math.min(high, Math.max(low, edited.span)), factor = edited.span / span
  const exportScale = options.exportScale * factor, scaledRelief = relief / factor
  if (exportScale >= scaleLow && exportScale <= scaleHigh && scaledRelief >= 1 && scaledRelief <= MAX_OVERRIDE_RELIEF) {
    return { span, exportScale, relief: scaledRelief, spanScale: factor }
  }
  const min = Math.max(low * scaleLow / options.exportScale, low * relief / MAX_OVERRIDE_RELIEF)
  const max = Math.min(high * scaleHigh / options.exportScale, high * relief)
  throw new RefineSpanError(oneDecimal(min), oneDecimal(max))
}

/**
 * The world options and terrain override for an edited terrain. On the session's grid, only the edits (edited minus
 * the heights handed over) are added to the landform, so rivers and roads are carved afresh instead of twice. The
 * session's town sites are pinned in the override, and the edited width is kept (see fitSpan).
 */
export function finishRefinement(session: RefineSession, edited: Terrain, options: WorldOptions, target: RefineTarget = {}): Refinement {
  const sameGrid = edited.side === session.terrain.side
  // Heights stay in 0-1 on every path, as the saved form requires.
  const raw = sameGrid ? session.landform.map((h, i) => clamp01(h + edited.heights[i] - session.final[i])) : edited.heights.map(clamp01)
  const side = worldSide(edited.side)
  const heights = side === edited.side ? Float32Array.from(raw) : withHeights(edited, side, resampleHeights(raw, edited.side, side)).heights
  const { span, exportScale, relief, spanScale } = fitSpan(edited, options, target)
  const padRadius = Math.max(4, Math.min(options.padRadius, Math.floor(Math.min(80, span * 0.2))))
  const paint = edited.paint ? (side === edited.side ? edited.paint : resamplePaint(edited.paint, edited.side, side)) : undefined
  const sites = session.sites.length ? { sites: session.sites } : {}
  return {
    options: readWorldOptions({ ...options, side, span, padRadius, exportScale }),
    terrain: { side, heights, relief, ...(paint ? { paint } : {}), ...sites },
    ...(hasAssets(edited.plantAssets) ? { assets: edited.plantAssets } : {}),
    ...(spanScale ? { spanScale } : {}),
  }
}

// ---------- saved form (Wuxia Dream projects) ----------

export const MAX_OVERRIDE_RELIEF = 1024

/** Bytes per packed plant: kind, u and v (16-bit fractions), scale and rotation (16-bit thousandths). */
const PLANT_BYTES = 9

/** The integers a plant is saved as: kind index, u and v in 65535ths, scale and rotation in thousandths. */
function plantRecord(p: PlantInstance): [number, number, number, number, number] {
  return [PLANT_KINDS.indexOf(p.kind), Math.round(clamp01(p.u) * 65535), Math.round(clamp01(p.v) * 65535),
    Math.max(0, Math.min(65535, Math.round(p.scale * 1000))), Math.max(-32768, Math.min(32767, Math.round(p.rotation * 1000)))]
}

/** The plant values a saved record reads back as. */
const recordValues = ([kind, u, v, scale, rotation]: readonly number[]): number[] => [kind, u / 65535, v / 65535, scale / 1000, rotation / 1000]

/** Plants as base64 little-endian records. */
function packPlants(plants: readonly PlantInstance[]): string {
  const bytes = new Uint8Array(plants.length * PLANT_BYTES)
  const view = new DataView(bytes.buffer)
  plants.forEach((p, i) => {
    const [kind, u, v, scale, rotation] = plantRecord(p), at = i * PLANT_BYTES
    view.setUint8(at, kind)
    view.setUint16(at + 1, u, true)
    view.setUint16(at + 3, v, true)
    view.setUint16(at + 5, scale, true)
    view.setInt16(at + 7, rotation, true)
  })
  return bytesToBase64(bytes)
}

/** Packed plants, validated like the plants of a project file; throws on anything malformed. */
function unpackPlants(value: unknown): PlantInstance[] {
  if (typeof value !== 'string') throw new Error('Invalid terrain override: plants')
  const bytes = base64ToBytes(value)
  if (bytes.length % PLANT_BYTES) throw new Error('Invalid terrain override: plants')
  const view = new DataView(bytes.buffer)
  return readPlants(Array.from({ length: bytes.length / PLANT_BYTES }, (_, i) => {
    const at = i * PLANT_BYTES
    return recordValues([view.getUint8(at), view.getUint16(at + 1, true), view.getUint16(at + 3, true), view.getUint16(at + 5, true), view.getInt16(at + 7, true)])
  }))
}

/**
 * The override as its saved form reads back: heights are saved exactly, plants at the precision of their records. A
 * project keeps its terrain this way, so the world it shows is the one a saved file or a reloaded draft regenerates.
 */
export function atSavedPrecision(terrain: TerrainOverride): TerrainOverride {
  if (!terrain.paint) return terrain
  const plants = terrain.paint.plants.map(p => {
    const [kind, u, v, scale, rotation] = recordValues(plantRecord(p))
    return { kind: PLANT_KINDS[kind], u, v, scale, rotation }
  })
  return { ...terrain, paint: { ...terrain.paint, plants } }
}

/**
 * JSON form of a terrain override: heights as base64 little-endian 32-bit floats (exactly the heights the world was
 * generated on, so a saved and reloaded project regenerates the same rivers and roads), paint as in terrain projects
 * with the plants packed in `plants`.
 */
export function terrainOverrideJson(terrain: TerrainOverride): Record<string, unknown> {
  const bytes = new Uint8Array(terrain.heights.length * 4)
  const view = new DataView(bytes.buffer)
  terrain.heights.forEach((h, i) => view.setFloat32(i * 4, h, true))
  const paint = terrain.paint ? { paint: { ...paintJson({ ...terrain.paint, plants: [] }), plants: undefined }, plants: packPlants(terrain.paint.plants) } : {}
  const sites = terrain.sites?.length ? { sites: terrain.sites.map(pin => ({ ...pin })) } : {}
  return { side: terrain.side, relief: terrain.relief, heights: bytesToBase64(bytes), ...paint, ...sites }
}

const PIN_ID = /^Site\d{1,2}$/
const MAX_PIN_NAME = 64

/** One saved site pin; throws on anything malformed. */
function readSitePin(value: unknown): SitePin {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid terrain override: sites')
  const raw = value as Record<string, unknown>
  const fraction = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1
  // eslint-disable-next-line no-control-regex
  const name = typeof raw.name === 'string' && raw.name.length <= MAX_PIN_NAME && !/[\u0000-\u001f]/.test(raw.name) ? raw.name : null
  const rotation = typeof raw.rotation === 'number' && Number.isFinite(raw.rotation) && Math.abs(raw.rotation) <= 2 * Math.PI ? raw.rotation : null
  if (typeof raw.id !== 'string' || !PIN_ID.test(raw.id) || name === null || !fraction(raw.u) || !fraction(raw.v) || rotation === null) {
    throw new Error('Invalid terrain override: sites')
  }
  return { id: raw.id, name, u: raw.u as number, v: raw.v as number, rotation }
}

/** Saved site pins: 1 to 8 pins with distinct ids; throws on anything malformed. */
export function readSitePins(value: unknown): SitePin[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_SITE_PINS) throw new Error('Invalid terrain override: sites')
  const pins = value.map(readSitePin)
  if (new Set(pins.map(pin => pin.id)).size !== pins.length) throw new Error('Invalid terrain override: sites')
  return pins
}

/** Heights of a saved override: 32-bit floats, or the 16-bit values of earlier drafts. */
function readOverrideHeights(text: string, cells: number): Float32Array {
  const bytes = base64ToBytes(text)
  const view = new DataView(bytes.buffer)
  const heights = bytes.length === cells * 4 ? Float32Array.from({ length: cells }, (_, i) => view.getFloat32(i * 4, true))
    : bytes.length === cells * 2 ? Float32Array.from({ length: cells }, (_, i) => view.getUint16(i * 2, true) / 65535) : null
  if (!heights || heights.some(h => !(h >= 0 && h <= 1))) throw new Error('Invalid terrain override: heights')
  return heights
}

/**
 * Validates a saved terrain override; throws on anything malformed. `maxSlots` is the slot limit of the document that
 * holds it (16, or 32 for a Wuxia version 3 or 4 project); site pins are only accepted where `pins` allows them
 * (Wuxia version 4).
 */
export function readTerrainOverride(value: unknown, maxSlots: number = LEGACY_MAX_SLOTS, pins = false): TerrainOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid terrain override')
  const raw = value as Record<string, unknown>
  const side = raw.side
  if (typeof side !== 'number' || !(WORLD_SIDES as readonly number[]).includes(side)) throw new Error('Invalid terrain override: side')
  if (typeof raw.relief !== 'number' || !Number.isFinite(raw.relief) || raw.relief < 1 || raw.relief > MAX_OVERRIDE_RELIEF) throw new Error('Invalid terrain override: relief')
  if (typeof raw.heights !== 'string') throw new Error('Invalid terrain override: heights')
  const heights = readOverrideHeights(raw.heights, side * side)
  if (raw.plants !== undefined && raw.paint === undefined) throw new Error('Invalid terrain override: plants')
  const layers = raw.paint === undefined ? undefined : readPaint(raw.paint, side, maxSlots)
  // Earlier drafts kept the plants inside the paint block, in the project file form.
  const paint = layers && raw.plants !== undefined ? { ...layers, plants: unpackPlants(raw.plants) } : layers
  if (raw.sites !== undefined && !pins) throw new Error('Invalid terrain override: sites')
  const sites = raw.sites === undefined ? {} : { sites: readSitePins(raw.sites) }
  return { side: side as WorldSide, relief: raw.relief, heights, ...(paint ? { paint } : {}), ...sites }
}
