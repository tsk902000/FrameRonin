// Round trip between a generated world (World Generator or Wuxia Dream) and the Terrain Editor: the editor opens the
// world's terrain with paint layers seeded from its biomes and its vegetation as plants; applying the edits gives a
// terrain override on which the world is generated again (rivers, town pads, hotspots and roads follow the new
// ground, the paint and plants are kept).
import { withHeights, type Terrain } from './terrain'
import { LEGACY_MAX_SLOTS, resamplePaint, type MaterialSlot, type TerrainPaint } from './terrainPaint'
import { PLANT_KINDS, plantsFromVegetation, readPlants, type PlantInstance } from './terrainPlants'
import { base64ToBytes, bytesToBase64, paintJson, readPaint } from './terrainProject'
import { noiseTextureUrl } from './terrainTexture'
import { surfaceColors } from './worldClimate'
import { WORLD_BIOME_MIX } from './worldGodotExport'
import { strongestSlots, WORLD_SLOTS, worldControlMaps } from './worldMaterials'
import { clamp01 } from './worldNoise'
import { resampleHeights } from './worldRasters'
import { worldField } from './worldSample'
import { readWorldOptions, WORLD_SIDES, type GeneratedWorld, type TerrainOverride, type WorldOptions } from './worldTypes'

/** What the editor received from a world, so its edits can be laid on the world's landform again. */
export interface RefineSession {
  /** The terrain the editor opens: final heights, paint seeded from the biomes, the vegetation as plants. */
  terrain: Terrain & { paint: TerrainPaint }
  /** Heights before rivers, pads and roads were carved. */
  landform: Float32Array
  /** The heights handed to the editor. */
  final: Float32Array
}

export interface Refinement { options: WorldOptions; terrain: TerrainOverride }

const WORLD_TILE_METRES = 8

/** Material slots of the world splat material (the 12 biome slots) with the same tileable noise textures. */
function worldSlots(): MaterialSlot[] {
  return WORLD_SLOTS.map(slot => ({ name: slot.name, color: [slot.color[0], slot.color[1], slot.color[2]], tile: WORLD_TILE_METRES,
    texture: noiseTextureUrl([slot.color[0], slot.color[1], slot.color[2]], slot.name) }))
}

/**
 * Paint layers that reproduce a world's look in the editor and in a refined export: the strongest splat channel per
 * sample as its material, the biome surface colour as a half-strength tint, and the vegetation as plants.
 */
export function seedWorldPaint(world: GeneratedWorld): TerrainPaint {
  const { side, span } = world.terrain, cells = side * side
  const colors = surfaceColors(worldField(world), world.biomes)
  const material = strongestSlots(worldControlMaps(world), cells), tint = new Uint8Array(cells * 4)
  for (let i = 0; i < cells; i++) {
    tint.set([Math.round(colors[i * 3]), Math.round(colors[i * 3 + 1]), Math.round(colors[i * 3 + 2]), Math.round(WORLD_BIOME_MIX * 255)], i * 4)
  }
  return {
    slots: worldSlots(), material, tint, wetness: new Uint8Array(cells), holes: new Uint8Array(cells), regions: [],
    plants: plantsFromVegetation(world.vegetation, span),
  }
}

/** Opens a world in the editor; a world refined before keeps its paint, with plants taken from its current vegetation. */
export function startRefinement(world: GeneratedWorld): RefineSession {
  const { terrain } = world
  const plants = plantsFromVegetation(world.vegetation, terrain.span)
  const paint = terrain.paint ? { ...terrain.paint, plants } : seedWorldPaint(world)
  return { terrain: { ...terrain, heights: terrain.heights.slice(), paint }, landform: world.landform.slice(), final: terrain.heights.slice() }
}

type WorldSide = typeof WORLD_SIDES[number]
const worldSide = (side: number): WorldSide => (WORLD_SIDES as readonly number[]).includes(side) ? side as WorldSide
  : WORLD_SIDES.reduce<WorldSide>((best, s) => Math.abs(s - side) < Math.abs(best - side) ? s : best, WORLD_SIDES[0])

/**
 * The world options and terrain override for an edited terrain. On the session's grid, only the edits (edited minus
 * the heights handed over) are added to the landform, so rivers and roads are carved afresh instead of twice.
 */
export function finishRefinement(session: RefineSession, edited: Terrain, options: WorldOptions): Refinement {
  const sameGrid = edited.side === session.terrain.side
  // Heights stay in 0-1 on every path, as the saved form requires.
  const raw = sameGrid ? session.landform.map((h, i) => clamp01(h + edited.heights[i] - session.final[i])) : edited.heights.map(clamp01)
  const side = worldSide(edited.side)
  const heights = side === edited.side ? Float32Array.from(raw) : withHeights(edited, side, resampleHeights(raw, edited.side, side)).heights
  const span = Math.min(1024, Math.max(64, edited.span))
  const padRadius = Math.max(4, Math.min(options.padRadius, Math.floor(Math.min(80, span * 0.2))))
  const paint = edited.paint ? (side === edited.side ? edited.paint : resamplePaint(edited.paint, edited.side, side)) : undefined
  return {
    options: readWorldOptions({ ...options, side, span, padRadius }),
    terrain: { side, heights, relief: Math.max(1, edited.relief), ...(paint ? { paint } : {}) },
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
  return { side: terrain.side, relief: terrain.relief, heights: bytesToBase64(bytes), ...paint }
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
 * holds it (16, or 32 for a Wuxia version 3 project).
 */
export function readTerrainOverride(value: unknown, maxSlots: number = LEGACY_MAX_SLOTS): TerrainOverride {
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
  return { side: side as WorldSide, relief: raw.relief, heights, ...(paint ? { paint } : {}) }
}
