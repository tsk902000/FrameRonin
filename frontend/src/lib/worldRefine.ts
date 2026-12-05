// Round trip between a generated world (World Generator or Wuxia Dream) and the Terrain Editor: the editor opens the
// world's terrain with paint layers seeded from its biomes and its vegetation as plants; applying the edits gives a
// terrain override on which the world is generated again (rivers, town pads, hotspots and roads follow the new
// ground, the paint and plants are kept).
import { withHeights, type Terrain } from './terrain'
import { resamplePaint, type MaterialSlot, type TerrainPaint } from './terrainPaint'
import { plantsFromVegetation } from './terrainPlants'
import { base64ToBytes, bytesToBase64, paintJson, readPaint } from './terrainProject'
import { noiseTextureUrl } from './terrainTexture'
import { surfaceColors } from './worldClimate'
import { WORLD_BIOME_MIX, WORLD_SLOTS } from './worldGodotExport'
import { clamp01 } from './worldNoise'
import { controlMap, resampleHeights } from './worldRasters'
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

/** Material slots of the world splat material (grass, rock, snow, sand) with the same tileable noise textures. */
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
  const control = controlMap(world), colors = surfaceColors(worldField(world), world.biomes)
  const material = new Uint8Array(cells), tint = new Uint8Array(cells * 4)
  for (let i = 0; i < cells; i++) {
    const weights = Array.from(control.subarray(i * 4, i * 4 + 4))
    material[i] = weights.indexOf(Math.max(...weights))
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
  const raw = sameGrid ? session.landform.map((h, i) => clamp01(h + edited.heights[i] - session.final[i])) : edited.heights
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

/** JSON form of a terrain override: heights as base64 little-endian 16-bit values, paint as in terrain projects. */
export function terrainOverrideJson(terrain: TerrainOverride): Record<string, unknown> {
  const bytes = new Uint8Array(terrain.heights.length * 2)
  const view = new DataView(bytes.buffer)
  terrain.heights.forEach((h, i) => view.setUint16(i * 2, Math.round(clamp01(h) * 65535), true))
  return { side: terrain.side, relief: terrain.relief, heights: bytesToBase64(bytes), ...(terrain.paint ? { paint: paintJson(terrain.paint) } : {}) }
}

/** Validates a saved terrain override; throws on anything malformed. */
export function readTerrainOverride(value: unknown): TerrainOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid terrain override')
  const raw = value as Record<string, unknown>
  const side = raw.side
  if (typeof side !== 'number' || !(WORLD_SIDES as readonly number[]).includes(side)) throw new Error('Invalid terrain override: side')
  if (typeof raw.relief !== 'number' || !Number.isFinite(raw.relief) || raw.relief < 1 || raw.relief > MAX_OVERRIDE_RELIEF) throw new Error('Invalid terrain override: relief')
  if (typeof raw.heights !== 'string') throw new Error('Invalid terrain override: heights')
  const bytes = base64ToBytes(raw.heights)
  if (bytes.length !== side * side * 2) throw new Error('Invalid terrain override: heights')
  const view = new DataView(bytes.buffer)
  const heights = Float32Array.from({ length: side * side }, (_, i) => view.getUint16(i * 2, true) / 65535)
  const paint = raw.paint === undefined ? undefined : readPaint(raw.paint, side)
  return { side: side as WorldSide, relief: raw.relief, heights, ...(paint ? { paint } : {}) }
}
