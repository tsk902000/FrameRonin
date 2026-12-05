// World Generator material library: twelve splat slots chosen by biome, slope, water and roads. Grass, rock, snow and
// sand keep the four channels of the original control.png; forest floor, dry earth, dune, ash, scree, riverbed,
// seabed and road follow in control2.png and control3.png. The procedural tileable textures are packed into one
// Texture2DArray so the shader stays within its sampler budget (3 control maps + 1 array).
import { slopeAt } from './worldClimate'
import { clamp01 } from './worldNoise'
import { worldField } from './worldSample'
import { encodePng } from './worldRasters'
import { nameSeed, noisePixels, noiseTexture, type SlotArray, type SplatSlot } from './terrainSplat'
import { BIOMES, ROAD_BRIDGE, ROAD_NONE, WATER_LAKE, WATER_RIVER, type BiomeName, type WorldData, type WorldField } from './worldTypes'

export interface WorldSlot { name: string; color: readonly [number, number, number] }

const GRASS = 0, ROCK = 1, SNOW = 2, SAND = 3, FOREST = 4, EARTH = 5, DUNE = 6, ASH = 7, SCREE = 8, RIVERBED = 9, SEABED = 10, ROAD = 11

/** The world material library, in control channel order (slot s: channel s % 4 of control map floor(s / 4)). */
export const WORLD_SLOTS: readonly WorldSlot[] = [
  { name: 'Grass', color: [108, 140, 76] }, { name: 'Rock', color: [128, 122, 112] },
  { name: 'Snow', color: [236, 240, 246] }, { name: 'Sand', color: [214, 198, 150] },
  { name: 'Forest floor', color: [74, 92, 58] }, { name: 'Dry earth', color: [152, 128, 94] },
  { name: 'Dune', color: [226, 186, 124] }, { name: 'Ash', color: [72, 64, 62] },
  { name: 'Scree', color: [162, 160, 158] }, { name: 'Riverbed', color: [106, 98, 82] },
  { name: 'Seabed', color: [94, 112, 104] }, { name: 'Road', color: [142, 118, 88] },
]

/** Base slot weights of each biome before slope, water and roads. */
const BIOME_SLOTS: Readonly<Record<BiomeName, readonly (readonly [number, number])[]>> = {
  sea: [[SEABED, 0.8], [SAND, 0.2]], coast: [[SAND, 0.85], [GRASS, 0.15]], grassland: [[GRASS, 1]],
  forest: [[FOREST, 0.75], [GRASS, 0.25]], plateau: [[EARTH, 0.55], [ROCK, 0.45]], desert: [[DUNE, 0.9], [ROCK, 0.1]],
  snowfield: [[SNOW, 0.9], [SCREE, 0.1]], volcano: [[ASH, 0.7], [ROCK, 0.3]],
}
const RIVERBED_SHARE = 0.8
const ROAD_SHARE = 0.85
/** Metres covered by one repeat of a world slot texture at export scale 1. */
export const WORLD_TILE_METRES = 8
const WORLD_TEXTURE_SIZE = 128

/** Moves `share` of the weight onto slot `to`. */
function blendTowards(weights: Float32Array, to: number, share: number): void {
  for (let s = 0; s < weights.length; s++) weights[s] *= 1 - share
  weights[to] += share
}

/** Float weights of every slot for cell i: biome, then rock (scree on snow) on steep slopes, riverbeds and roads. */
function cellWeights(world: WorldData, field: WorldField, i: number, weights: Float32Array): void {
  weights.fill(0)
  const biome = BIOMES[world.biomes[i]]
  for (const [slot, weight] of BIOME_SLOTS[biome]) weights[slot] += weight
  if (biome !== 'sea') blendTowards(weights, biome === 'snowfield' ? SCREE : ROCK, clamp01((slopeAt(field, i) - 0.55) * 1.8))
  if (world.water[i] === WATER_LAKE || world.water[i] === WATER_RIVER) blendTowards(weights, RIVERBED, RIVERBED_SHARE)
  if (world.roadMask[i] !== ROAD_NONE && world.roadMask[i] !== ROAD_BRIDGE) blendTowards(weights, ROAD, ROAD_SHARE)
}

/** RGBA control maps (3 for the 12 slots), one byte per slot and sample, every sample's weights summing to 255. */
export function worldControlMaps(world: WorldData): Uint8Array[] {
  const cells = world.biomes.length, field = worldField(world)
  const maps = Array.from({ length: Math.ceil(WORLD_SLOTS.length / 4) }, () => new Uint8Array(cells * 4))
  const weights = new Float32Array(WORLD_SLOTS.length)
  for (let i = 0; i < cells; i++) {
    cellWeights(world, field, i, weights)
    const total = weights.reduce((sum, w) => sum + w, 0) || 1
    const bytes = Array.from(weights, w => Math.round(w / total * 255))
    const largest = bytes.indexOf(Math.max(...bytes))
    bytes[largest] += 255 - bytes.reduce((sum, b) => sum + b, 0)
    bytes.forEach((b, s) => { maps[s >> 2][i * 4 + (s & 3)] = b })
  }
  return maps
}

/**
 * The strongest slot of every sample (the material layer that reproduces the world in the Terrain Editor). Throws
 * when the maps do not hold exactly the WORLD_SLOTS channels, so paint and control maps can never name different slots.
 */
export function strongestSlots(maps: readonly Uint8Array[], cells: number): Uint8Array {
  if (maps.length !== Math.ceil(WORLD_SLOTS.length / 4) || maps.some(map => map.length !== cells * 4)) {
    throw new Error('World control maps do not match the world material slots')
  }
  const out = new Uint8Array(cells)
  for (let i = 0; i < cells; i++) {
    let best = -1, slot = 0
    for (let s = 0; s < WORLD_SLOTS.length; s++) {
      const w = maps[s >> 2][i * 4 + (s & 3)]
      if (w > best) { best = w; slot = s }
    }
    out[i] = slot
  }
  return out
}

/** Material library slots with procedural tileable textures; tiling follows the export scale. */
export function worldSplatSlots(exportScale: number): SplatSlot[] {
  return WORLD_SLOTS.map(slot => ({
    ...slot, tile: WORLD_TILE_METRES * exportScale, texture: noiseTexture(slot.color, nameSeed(slot.name), WORLD_TEXTURE_SIZE),
  }))
}

/** Every world slot texture as one layer of a Texture2DArray strip (built from raw pixels, so it needs no image decoder). */
export function worldSlotArray(): SlotArray {
  const size = WORLD_TEXTURE_SIZE, layer = size * size * 4
  const strip = new Uint8Array(layer * WORLD_SLOTS.length)
  WORLD_SLOTS.forEach((slot, k) => strip.set(noisePixels(slot.color, nameSeed(slot.name), size), k * layer))
  return { size, layers: WORLD_SLOTS.map((_, k) => k), png: encodePng(size, size * WORLD_SLOTS.length, 6, 8, strip) }
}
