// Climate fields (temperature, moisture) and per-cell biome regions with their surface colours.
import { clamp01, fbm, valueNoise } from './worldNoise'
import type { Volcano } from './worldLandform'
import { BIOMES, BIOME_COLORS, WATER_NONE, WATER_SEA, type BiomeName, type WorldField, type WorldOptions } from './worldTypes'

export interface Climate { temperature: Float32Array; moisture: Float32Array; biomes: Uint8Array }

const BASE_TEMPERATURE: Readonly<Record<WorldOptions['climate'], number>> = { temperate: 0.55, arid: 0.78, cold: 0.3, volcanic: 0.6 }
const BASE_MOISTURE: Readonly<Record<WorldOptions['climate'], number>> = { temperate: 0.48, arid: 0.16, cold: 0.46, volcanic: 0.4 }
const ID = Object.fromEntries(BIOMES.map((name, index) => [name, index])) as Record<BiomeName, number>

/** Breadth-first distance in cells from every cell matching `source`. */
export function cellDistance(side: number, source: (i: number) => boolean): Float32Array {
  const distance = new Float32Array(side * side).fill(Infinity)
  const queue: number[] = []
  for (let i = 0; i < distance.length; i++) if (source(i)) { distance[i] = 0; queue.push(i) }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % side, z = Math.floor(i / side)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, n = nz * side + nx
      if (nx < 0 || nz < 0 || nx >= side || nz >= side || distance[n] <= distance[i] + 1) continue
      distance[n] = distance[i] + 1
      queue.push(n)
    }
  }
  return distance
}

/** Rise over run in metres between neighbouring samples. */
export function slopeAt(field: WorldField, i: number): number {
  const { side, heights, relief, step } = field
  const x = i % side, z = Math.floor(i / side)
  const dx = heights[z * side + Math.min(side - 1, x + 1)] - heights[z * side + Math.max(0, x - 1)]
  const dz = heights[Math.min(side - 1, z + 1) * side + x] - heights[Math.max(0, z - 1) * side + x]
  return Math.hypot(dx, dz) * relief / (2 * step)
}

function inVolcano(volcanoes: Volcano[], x: number, z: number): boolean {
  return volcanoes.some(v => Math.hypot(x - v.gridX, z - v.gridZ) < v.radius * 0.78)
}

interface Highlands { high: number; top: number }

/** Land elevation percentiles (75th and 92nd) so every world keeps a plateau band of similar share. */
function highlandCuts(field: WorldField, water: Uint8Array): Highlands {
  const land = Array.from(field.heights).filter((_, i) => water[i] !== WATER_SEA).sort((a, b) => a - b)
  if (!land.length) return { high: Infinity, top: Infinity }
  return { high: land[Math.floor(land.length * 0.75)], top: land[Math.floor(land.length * 0.92)] }
}

function classify(field: WorldField, i: number, t: number, m: number, coastDistance: number, volcano: boolean, cuts: Highlands): BiomeName {
  const h = field.heights[i], elevation = h - field.sea
  if (volcano) return 'volcano'
  if (t < 0.2) return 'snowfield'
  if (elevation < 0.035 && coastDistance <= 3) return 'coast'
  if (h >= cuts.top && elevation > 0.12) return 'plateau'
  if (m < 0.34 && t > 0.45) return 'desert'
  if (h >= cuts.high && elevation > 0.12 && slopeAt(field, i) < 0.5) return 'plateau'
  return m > 0.6 ? 'forest' : 'grassland'
}

export function buildClimate(field: WorldField, options: WorldOptions, water: Uint8Array, volcanoes: Volcano[]): Climate {
  const { side, heights, sea, step, span } = field
  const heat = valueNoise(options.seed + ':heat'), rain = valueNoise(options.seed + ':rain')
  const seaDistance = cellDistance(side, i => water[i] === WATER_SEA)
  const waterDistance = cellDistance(side, i => water[i] !== WATER_NONE)
  const temperature = new Float32Array(heights.length)
  const moisture = new Float32Array(heights.length)
  const biomes = new Uint8Array(heights.length)
  const reach = span * 0.12
  const cuts = highlandCuts(field, water)
  for (let i = 0; i < heights.length; i++) {
    const x = i % side, z = Math.floor(i / side), u = x / (side - 1), v = z / (side - 1)
    const altitude = Math.max(0, heights[i] - sea)
    temperature[i] = clamp01(BASE_TEMPERATURE[options.climate] + (v - 0.5) * 0.3 - altitude * 0.8 + (fbm(heat, u * 2, v * 2, 3) - 0.5) * 0.25)
    const wet = Number.isFinite(waterDistance[i]) ? Math.exp(-waterDistance[i] * step / reach) : 0
    moisture[i] = clamp01(BASE_MOISTURE[options.climate] + wet * 0.25 - 0.06 + (fbm(rain, u * 2.5 + 7, v * 2.5, 3) - 0.5) * 0.5)
    biomes[i] = water[i] === WATER_SEA ? ID.sea
      : ID[classify(field, i, temperature[i], moisture[i], seaDistance[i], inVolcano(volcanoes, x, z), cuts)]
  }
  return { temperature, moisture, biomes }
}

const ROCK: readonly [number, number, number] = [116, 110, 102]

/** sRGB (0-255) surface colour per cell: biome colour, darker rock on steep slopes, lighter peaks. */
export function surfaceColors(field: WorldField, biomes: Uint8Array): Float32Array {
  const colors = new Float32Array(biomes.length * 3)
  for (let i = 0; i < biomes.length; i++) {
    const name = BIOMES[biomes[i]]
    const base = BIOME_COLORS[name]
    const steep = name === 'sea' || name === 'snowfield' ? 0 : clamp01((slopeAt(field, i) - 0.55) * 1.6)
    const depth = name === 'sea' ? clamp01((field.sea - field.heights[i]) * 4) * 0.35 : 0
    const lift = name === 'sea' ? 0 : clamp01((field.heights[i] - field.sea) * 0.25)
    for (let c = 0; c < 3; c++) {
      const value = base[c] + (ROCK[c] - base[c]) * steep
      colors[i * 3 + c] = Math.min(255, value * (1 - depth) + (255 - value) * lift * 0.25)
    }
  }
  return colors
}
