// Ecology pass: vegetation and rock instances by biome, climate and slope, kept off water, roads and pads.
import { cellDistance, slopeAt } from './worldClimate'
import { clamp01, makeRng } from './worldNoise'
import { cellAt, sampleHeight } from './worldSample'
import type { PlantInstance } from './terrainPlants'
import { BIOMES, WATER_SEA, type BiomeName, type VegetationInstance, type VegetationKind, type WorldField, type WorldOptions } from './worldTypes'

export interface VegetationInput {
  field: WorldField
  options: WorldOptions
  water: Uint8Array
  biomes: Uint8Array
  temperature: Float32Array
  moisture: Float32Array
  roadMask: Uint8Array
  padMask: Uint8Array
}

export const MAX_VEGETATION = 8000

const DENSITY: Readonly<Record<BiomeName, number>> = {
  sea: 0, coast: 0.12, grassland: 0.22, forest: 0.8, plateau: 0.14, desert: 0.04, snowfield: 0.08, volcano: 0.03,
}
/** Base colour (linear 0-1) of each vegetation kind before biome tinting. */
export const VEGETATION_COLORS: Readonly<Record<VegetationKind, readonly [number, number, number]>> = {
  conifer: [0.17, 0.33, 0.2], broadleaf: [0.3, 0.48, 0.22], shrub: [0.42, 0.5, 0.25], rock: [0.5, 0.48, 0.45], flower: [0.86, 0.42, 0.58],
}
/** Blossom colours (linear 0-1) a flower takes by its variation value. */
export const FLOWER_COLORS: readonly (readonly [number, number, number])[] = [[0.86, 0.42, 0.58], [0.95, 0.82, 0.3], [0.92, 0.92, 0.88], [0.6, 0.45, 0.85]]
/** Size factor range of each vegetation kind. */
export const VEGETATION_SCALE: Readonly<Record<VegetationKind, readonly [number, number]>> = {
  conifer: [0.8, 1.4], broadleaf: [0.8, 1.3], shrub: [0.6, 1.1], rock: [0.5, 1.4], flower: [0.6, 1.2],
}

function chooseKind(biome: BiomeName, warm: boolean, roll: number): VegetationKind {
  switch (biome) {
    case 'forest': return warm ? (roll < 0.7 ? 'broadleaf' : 'conifer') : (roll < 0.85 ? 'conifer' : 'shrub')
    case 'grassland': return roll < 0.4 ? 'shrub' : roll < 0.55 ? 'flower' : roll < 0.85 ? 'broadleaf' : 'rock'
    case 'plateau': return roll < 0.5 ? 'rock' : roll < 0.8 ? 'shrub' : 'conifer'
    case 'snowfield': return roll < 0.7 ? 'conifer' : 'rock'
    case 'desert': return roll < 0.7 ? 'rock' : 'shrub'
    case 'coast': return roll < 0.55 ? 'shrub' : roll < 0.7 ? 'flower' : 'rock'
    default: return 'rock'
  }
}

/** Colour of one plant: its kind, frosted in snowfields, dried in deserts, varied by `variation` (0-1). */
export function vegetationTint(kind: VegetationKind, biome: BiomeName, variation: number): [number, number, number] {
  if (kind === 'flower') return flowerTint(variation)
  const frost = biome === 'snowfield' && kind !== 'rock' ? 0.35 : 0
  const dry = biome === 'desert' && kind === 'shrub' ? 0.25 : 0
  return VEGETATION_COLORS[kind].map((c, k) => {
    const shaded = c * (0.85 + variation * 0.3)
    const target = k === 2 ? 0.25 : 0.62
    return clamp01(shaded + (0.92 - shaded) * frost + (target - shaded) * dry)
  }) as [number, number, number]
}

/** A blossom colour picked and shaded by `variation` (0-1). */
export function flowerTint(variation: number): [number, number, number] {
  const base = FLOWER_COLORS[Math.min(FLOWER_COLORS.length - 1, Math.floor(variation * FLOWER_COLORS.length))]
  const shade = 0.9 + (variation * FLOWER_COLORS.length % 1) * 0.2
  return base.map(c => clamp01(c * shade)) as [number, number, number]
}

interface Spot { x: number; z: number; i: number; biome: BiomeName; chance: number }

/** Jittered grid points that may hold a plant, with their placement chance (may exceed 1). Draws two numbers per grid cell. */
function scatterSpots(input: VegetationInput, random: () => number): Spot[] {
  const { field, options, water, biomes, moisture, roadMask, padMask } = input
  const { span, step } = field
  const roadDistance = cellDistance(field.side, i => roadMask[i] > 0)
  const wetDistance = cellDistance(field.side, i => water[i] > 0 && water[i] !== WATER_SEA)
  const roadClear = Math.max(1, Math.ceil(4 / step))
  const cell = Math.max(step * 0.75, span / 220)
  const count = Math.floor(span / cell)
  const spots: Spot[] = []
  for (let gz = 0; gz < count; gz++) {
    for (let gx = 0; gx < count; gx++) {
      const x = (gx + random()) * cell - span / 2, z = (gz + random()) * cell - span / 2
      const i = cellAt(field, x, z)
      if (water[i] || padMask[i] || roadDistance[i] <= roadClear || wetDistance[i] <= 1) continue
      const biome = BIOMES[biomes[i]]
      const chance = DENSITY[biome] * (0.5 + moisture[i]) * clamp01(1 - slopeAt(field, i) / 0.9) * options.density / 50
      if (chance > 0) spots.push({ x, z, i, biome, chance })
    }
  }
  return spots
}

/** Factor for every chance so the expected plant count stays within `limit` (1 when it already does). */
function thinningFactor(spots: readonly Spot[], limit: number): number {
  const expected = (factor: number) => spots.reduce((sum, s) => sum + Math.min(1, s.chance * factor), 0)
  if (expected(1) <= limit) return 1
  let low = 0, high = 1
  for (let k = 0; k < 24; k++) {
    const mid = (low + high) / 2
    if (expected(mid) > limit) high = mid
    else low = mid
  }
  return low
}

/** Keeps exactly `limit` items spread evenly through the list (row-major order keeps them spread over the map). */
function evenlyThinned<T>(items: readonly T[], limit: number): T[] {
  if (items.length <= limit) return [...items]
  return items.filter((_, k) => Math.floor((k + 1) * limit / items.length) > Math.floor(k * limit / items.length))
}

/** Deterministic 0-1 value per plant index for colour variation. */
function plantVariation(index: number): number {
  const n = Math.imul(index + 1, 2654435761) >>> 0
  return (Math.imul(n ^ (n >>> 15), 2246822519) >>> 0) / 4294967295
}

/**
 * Vegetation from plants painted in the Terrain Editor (a refined world keeps them instead of a new scatter). Plants
 * that now stand on water, a road or a town pad are left out; colours follow the biome under each plant.
 */
export function placePlants(input: Pick<VegetationInput, 'field' | 'water' | 'roadMask' | 'padMask' | 'biomes'>, plants: readonly PlantInstance[]): VegetationInstance[] {
  const { field, water, roadMask, padMask, biomes } = input
  return plants.flatMap((p, k) => {
    const x = (p.u - 0.5) * field.span, z = (p.v - 0.5) * field.span, i = cellAt(field, x, z)
    if (water[i] || roadMask[i] || padMask[i]) return []
    return [{ kind: p.kind, x, y: sampleHeight(field, x, z), z, rotation: p.rotation, scale: p.scale, tint: vegetationTint(p.kind, BIOMES[biomes[i]], plantVariation(k)) }]
  })
}

/**
 * Jittered-grid scatter; deterministic for a seed. When the map would hold more than MAX_VEGETATION plants,
 * every chance is scaled down uniformly first, so the cap thins the whole map instead of cutting off its far rows.
 */
export function scatterVegetation(input: VegetationInput): VegetationInstance[] {
  const { field, options, temperature } = input
  if (options.density <= 0) return []
  const random = makeRng(options.seed + ':vegetation')
  const spots = scatterSpots(input, random)
  const factor = thinningFactor(spots, MAX_VEGETATION)
  const instances: VegetationInstance[] = []
  for (const { x, z, i, biome, chance } of spots) {
    if (random() >= chance * factor) continue
    const kind = chooseKind(biome, temperature[i] > 0.45, random())
    const [low, high] = VEGETATION_SCALE[kind]
    instances.push({
      kind, x, y: sampleHeight(field, x, z), z, rotation: random() * Math.PI * 2,
      scale: low + (high - low) * random(), tint: vegetationTint(kind, biome, random()),
    })
  }
  return evenlyThinned(instances, MAX_VEGETATION)
}
