// Layered landform passes: continent mask, ridged mountains, terraces, volcanic cones and erosion.
import { erode, generateTerrain } from './terrain'
import { clamp01, makeRng, ridged, smoothstep, valueNoise } from './worldNoise'
import type { WorldOptions } from './worldTypes'

export interface Volcano { gridX: number; gridZ: number; radius: number }
export interface Landform { heights: Float32Array; volcanoes: Volcano[] }

type CoastPenalty = (x: number, z: number) => number

function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az
  const t = clamp01(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz))
  return Math.hypot(px - ax - vx * t, pz - az - vz * t)
}

/** Coast penalty for normalised coordinates in [-1, 1]; 0 keeps the land untouched. */
function coastPenalty(shape: WorldOptions['shape'], seed: string): CoastPenalty {
  const random = makeRng(seed + ':shape')
  if (shape === 'island') return (x, z) => Math.max(0, Math.hypot(x, z) - 0.46) * 1.15
  if (shape === 'archipelago') {
    const islands = Array.from({ length: 4 + Math.floor(random() * 3) }, () => ({
      x: (random() - 0.5) * 1.3, z: (random() - 0.5) * 1.3, r: 0.16 + random() * 0.12,
    }))
    return (x, z) => Math.min(...islands.map(i => Math.max(0, Math.hypot(x - i.x, z - i.z) - i.r) * 1.7)) + 0.03
  }
  if (shape === 'peninsula') {
    const bend = (random() - 0.5) * 0.5
    return (x, z) => Math.max(0, segmentDistance(x, z, bend, -1.3, -bend * 0.4, 0.35) - 0.3) * 1.3
  }
  return () => 0
}

function terrace(h: number, steps: number): number {
  const t = h * steps, base = Math.floor(t)
  return (base + smoothstep(0.35, 0.65, t - base)) / steps
}

function shapeHeights(options: WorldOptions): Float32Array {
  const { seed, side, shape, water, ridges, terraces } = options
  const heights = generateTerrain(seed, side).heights
  const penalty = coastPenalty(shape, seed)
  const crest = valueNoise(seed + ':ridges')
  const sea = water / 100
  for (let i = 0; i < heights.length; i++) {
    const gx = i % side, gz = Math.floor(i / side)
    const x = gx / (side - 1) * 2 - 1, z = gz / (side - 1) * 2 - 1
    let h = heights[i] * 1.15 + 0.08 - penalty(x, z)
    const mountains = smoothstep(sea + 0.05, sea + 0.3, h)
    h += ridges / 100 * 0.42 * Math.max(0, ridged(crest, gx / (side - 1) * 3.2, gz / (side - 1) * 3.2, 4) - 0.18) * mountains
    const benches = terraces / 100 * smoothstep(sea + 0.12, sea + 0.32, h)
    h += (terrace(h, 9) - h) * benches
    heights[i] = h
  }
  return heights
}

function addVolcanoes(heights: Float32Array, options: WorldOptions): Volcano[] {
  const { seed, side, climate, water } = options
  const random = makeRng(seed + ':volcano')
  const count = climate === 'volcanic' ? 2 : random() < 0.3 ? 1 : 0
  const volcanoes: Volcano[] = []
  const radius = Math.max(5, side * 0.11)
  for (let attempt = 0; attempt < 60 && volcanoes.length < count; attempt++) {
    const gx = Math.round(radius + random() * (side - 1 - radius * 2))
    const gz = Math.round(radius + random() * (side - 1 - radius * 2))
    if (heights[gz * side + gx] < water / 100 + 0.1) continue
    if (volcanoes.some(v => Math.hypot(v.gridX - gx, v.gridZ - gz) < radius * 2.2)) continue
    volcanoes.push({ gridX: gx, gridZ: gz, radius })
  }
  for (const v of volcanoes) {
    for (let z = Math.max(0, Math.floor(v.gridZ - radius)); z <= Math.min(side - 1, Math.ceil(v.gridZ + radius)); z++) {
      for (let x = Math.max(0, Math.floor(v.gridX - radius)); x <= Math.min(side - 1, Math.ceil(v.gridX + radius)); x++) {
        const d = Math.hypot(x - v.gridX, z - v.gridZ) / radius
        if (d >= 1) continue
        const crater = d < 0.16 ? (0.16 - d) / 0.16 * 0.1 : 0
        heights[z * side + x] += 0.42 * (1 - d) ** 1.6 - crater
      }
    }
  }
  return volcanoes
}

/** Shallow interior basins that the drainage pass later fills into lakes. */
function addBasins(heights: Float32Array, options: WorldOptions): void {
  const { seed, side, water, rivers } = options
  const random = makeRng(seed + ':basins')
  const count = Math.floor(rivers / 100 * 2 + random() * 1.2)
  const radius = Math.max(3, side * 0.07), sea = water / 100
  let placed = 0
  for (let attempt = 0; attempt < 80 && placed < count; attempt++) {
    const gx = Math.round(radius + random() * (side - 1 - radius * 2))
    const gz = Math.round(radius + random() * (side - 1 - radius * 2))
    const h = heights[gz * side + gx], r = Math.round(radius)
    const tilt = Math.abs(heights[gz * side + gx + r] - heights[gz * side + gx - r]) + Math.abs(heights[(gz + r) * side + gx] - heights[(gz - r) * side + gx])
    if (h < sea + 0.08 || h > sea + 0.45 || tilt > 0.1) continue
    placed++
    for (let z = Math.max(0, Math.floor(gz - radius)); z <= Math.min(side - 1, Math.ceil(gz + radius)); z++) {
      for (let x = Math.max(0, Math.floor(gx - radius)); x <= Math.min(side - 1, Math.ceil(gx + radius)); x++) {
        const d = Math.hypot(x - gx, z - gz) / radius
        if (d < 1) heights[z * side + x] -= 0.1 * (1 - d * d) ** 2
      }
    }
  }
}

interface Droplet { x: number; z: number; dx: number; dz: number; speed: number; water: number; sediment: number }

function sampleGradient(map: Float32Array, side: number, x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, i = iz * side + ix
  const nw = map[i], ne = map[i + 1], sw = map[i + side], se = map[i + side + 1]
  return {
    ix, iz, fx, fz,
    height: nw * (1 - fx) * (1 - fz) + ne * fx * (1 - fz) + sw * (1 - fx) * fz + se * fx * fz,
    gx: (ne - nw) * (1 - fz) + (se - sw) * fz,
    gz: (sw - nw) * (1 - fx) + (se - ne) * fx,
  }
}

function spread(map: Float32Array, side: number, ix: number, iz: number, fx: number, fz: number, amount: number): void {
  const i = iz * side + ix
  map[i] += amount * (1 - fx) * (1 - fz)
  map[i + 1] += amount * fx * (1 - fz)
  map[i + side] += amount * (1 - fx) * fz
  map[i + side + 1] += amount * fx * fz
}

/** Moves one droplet downhill, eroding where it can carry more sediment and depositing where it slows. */
function runDroplet(map: Float32Array, side: number, drop: Droplet): void {
  const limit = side - 1
  for (let step = 0; step < 30; step++) {
    const here = sampleGradient(map, side, drop.x, drop.z)
    drop.dx = drop.dx * 0.05 - here.gx * 0.95
    drop.dz = drop.dz * 0.05 - here.gz * 0.95
    const length = Math.hypot(drop.dx, drop.dz)
    if (length < 1e-9) return
    drop.x += drop.dx / length
    drop.z += drop.dz / length
    if (drop.x < 0 || drop.z < 0 || drop.x >= limit || drop.z >= limit) return
    const delta = sampleGradient(map, side, drop.x, drop.z).height - here.height
    const capacity = Math.max(-delta * drop.speed * drop.water * 4, 0.01)
    if (delta > 0 || drop.sediment > capacity) {
      const amount = delta > 0 ? Math.min(delta, drop.sediment) : (drop.sediment - capacity) * 0.3
      drop.sediment -= amount
      spread(map, side, here.ix, here.iz, here.fx, here.fz, amount)
    } else {
      const amount = Math.min((capacity - drop.sediment) * 0.3, -delta)
      drop.sediment += amount
      spread(map, side, here.ix, here.iz, here.fx, here.fz, -amount)
    }
    drop.speed = Math.sqrt(Math.max(0, drop.speed * drop.speed - delta * 4))
    drop.water *= 0.98
  }
}

function hydraulicErosion(heights: Float32Array, side: number, scale: number, strength: number, seed: string): void {
  const random = makeRng(seed + ':droplets')
  const map = Float32Array.from(heights, h => h * scale)
  const count = Math.round(side * side * 0.7 * strength)
  for (let n = 0; n < count; n++) {
    runDroplet(map, side, { x: random() * (side - 1), z: random() * (side - 1), dx: 0, dz: 0, speed: 1, water: 1, sediment: 0 })
  }
  for (let i = 0; i < heights.length; i++) heights[i] = map[i] / scale
}

/** Builds the normalised height field for a world before water, roads and sites. */
export function buildLandform(options: WorldOptions, relief: number, step: number): Landform {
  const heights = shapeHeights(options)
  const volcanoes = addVolcanoes(heights, options)
  for (let i = 0; i < heights.length; i++) heights[i] = clamp01(heights[i])
  if (options.erosion > 0) {
    hydraulicErosion(heights, options.side, relief / step, options.erosion / 100, options.seed)
    const thermal = erode({ seed: options.seed, side: options.side, span: options.span, relief, heights })
    const mix = Math.min(1, options.erosion / 60)
    for (let i = 0; i < heights.length; i++) heights[i] = heights[i] + (thermal.heights[i] - heights[i]) * mix
  }
  addBasins(heights, options)
  for (let i = 0; i < heights.length; i++) heights[i] = clamp01(heights[i])
  return { heights, volcanoes }
}
