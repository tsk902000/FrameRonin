// Ecology pass: vegetation and rock instances by biome, climate and slope, kept off water, roads and pads.
import { cellDistance, slopeAt } from './worldClimate'
import { clamp01, makeRng } from './worldNoise'
import { cellAt, sampleHeight } from './worldSample'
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
const COLORS: Readonly<Record<VegetationKind, readonly [number, number, number]>> = {
  conifer: [0.17, 0.33, 0.2], broadleaf: [0.3, 0.48, 0.22], shrub: [0.42, 0.5, 0.25], rock: [0.5, 0.48, 0.45],
}
const SCALE: Readonly<Record<VegetationKind, readonly [number, number]>> = {
  conifer: [0.8, 1.4], broadleaf: [0.8, 1.3], shrub: [0.6, 1.1], rock: [0.5, 1.4],
}

function chooseKind(biome: BiomeName, warm: boolean, roll: number): VegetationKind {
  switch (biome) {
    case 'forest': return warm ? (roll < 0.7 ? 'broadleaf' : 'conifer') : (roll < 0.85 ? 'conifer' : 'shrub')
    case 'grassland': return roll < 0.55 ? 'shrub' : roll < 0.85 ? 'broadleaf' : 'rock'
    case 'plateau': return roll < 0.5 ? 'rock' : roll < 0.8 ? 'shrub' : 'conifer'
    case 'snowfield': return roll < 0.7 ? 'conifer' : 'rock'
    case 'desert': return roll < 0.7 ? 'rock' : 'shrub'
    case 'coast': return roll < 0.7 ? 'shrub' : 'rock'
    default: return 'rock'
  }
}

function tint(kind: VegetationKind, biome: BiomeName, variation: number): [number, number, number] {
  const frost = biome === 'snowfield' && kind !== 'rock' ? 0.35 : 0
  const dry = biome === 'desert' && kind === 'shrub' ? 0.25 : 0
  return COLORS[kind].map((c, k) => {
    const shaded = c * (0.85 + variation * 0.3)
    const target = k === 2 ? 0.25 : 0.62
    return clamp01(shaded + (0.92 - shaded) * frost + (target - shaded) * dry)
  }) as [number, number, number]
}

/** Jittered-grid scatter; deterministic for a seed. */
export function scatterVegetation(input: VegetationInput): VegetationInstance[] {
  const { field, options, water, biomes, temperature, moisture, roadMask, padMask } = input
  if (options.density <= 0) return []
  const { side, span, step } = field
  const random = makeRng(options.seed + ':vegetation')
  const roadDistance = cellDistance(side, i => roadMask[i] > 0)
  const wetDistance = cellDistance(side, i => water[i] > 0 && water[i] !== WATER_SEA)
  const roadClear = Math.max(1, Math.ceil(4 / step))
  const cell = Math.max(step * 0.75, span / 220)
  const count = Math.floor(span / cell)
  const instances: VegetationInstance[] = []
  for (let gz = 0; gz < count && instances.length < MAX_VEGETATION; gz++) {
    for (let gx = 0; gx < count && instances.length < MAX_VEGETATION; gx++) {
      const x = (gx + random()) * cell - span / 2, z = (gz + random()) * cell - span / 2
      const i = cellAt(field, x, z)
      if (water[i] || padMask[i] || roadDistance[i] <= roadClear || wetDistance[i] <= 1) continue
      const biome = BIOMES[biomes[i]]
      const chance = DENSITY[biome] * (0.5 + moisture[i]) * clamp01(1 - slopeAt(field, i) / 0.9) * options.density / 50
      if (random() >= chance) continue
      const kind = chooseKind(biome, temperature[i] > 0.45, random())
      const [low, high] = SCALE[kind]
      instances.push({
        kind, x, y: sampleHeight(field, x, z), z, rotation: random() * Math.PI * 2,
        scale: low + (high - low) * random(), tint: tint(kind, biome, random()),
      })
    }
  }
  return instances
}
