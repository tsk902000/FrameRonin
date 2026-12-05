// Typed exploration hotspots (town, pass, ruins, lake, lookout, landmark) scored by visibility and access.
import { slopeAt } from './worldClimate'
import type { Volcano } from './worldLandform'
import { clamp01, makeRng, valueNoise } from './worldNoise'
import { placeName } from './worldSites'
import { BIOMES, type HotspotType, type WorldField, type WorldHotspot, type WorldLake, type WorldOptions, type WorldSite } from './worldTypes'

export interface HotspotInput {
  field: WorldField
  options: WorldOptions
  water: Uint8Array
  biomes: Uint8Array
  padMask: Uint8Array
  lakes: WorldLake[]
  sites: WorldSite[]
  volcanoes: Volcano[]
}

interface Spot { type: HotspotType; i: number; score: number; name?: string; y?: number; siteId?: string }

const RAYS = 24

/** Share of sampled cells within `reach` cells that a viewer 2 m above cell i can see. */
export function visibility(field: WorldField, i: number, reach: number): number {
  const { side, heights, relief, step } = field
  const cx = i % side, cz = Math.floor(i / side), eye = heights[i] * relief + 2
  let seen = 0, total = 0
  for (let r = 0; r < RAYS; r++) {
    const angle = r / RAYS * Math.PI * 2, dx = Math.cos(angle), dz = Math.sin(angle)
    let horizon = -Infinity
    for (let d = 1; d <= reach; d++) {
      const x = Math.round(cx + dx * d), z = Math.round(cz + dz * d)
      if (x < 0 || z < 0 || x >= side || z >= side) break
      const tangent = (heights[z * side + x] * relief - eye) / (d * step)
      total++
      if (tangent >= horizon) { seen++; horizon = tangent }
    }
  }
  return total ? seen / total : 0
}

function blurred(field: WorldField, radius: number): Float32Array {
  const { side, heights } = field
  const out = new Float32Array(heights.length)
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    let sum = 0, count = 0
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue
      sum += heights[nz * side + nx]; count++
    }
    out[z * side + x] = sum / count
  }
  return out
}

const RING: readonly [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]

function isSaddle(smooth: Float32Array, side: number, x: number, z: number, reach: number): boolean {
  const centre = smooth[z * side + x]
  const signs = RING.map(([dx, dz]) => smooth[(z + dz * reach) * side + x + dx * reach] > centre)
  let changes = 0
  for (let k = 0; k < signs.length; k++) if (signs[k] !== signs[(k + 1) % signs.length]) changes++
  return changes >= 4
}

function isPeak(smooth: Float32Array, side: number, x: number, z: number, reach: number): boolean {
  const centre = smooth[z * side + x]
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
    if ((dx || dz) && smooth[(z + dz) * side + x + dx] > centre) return false
  }
  return true
}

function landCells(input: HotspotInput, border: number, visit: (i: number, x: number, z: number) => void): void {
  const { field, water, padMask } = input
  const { side, heights, sea } = field
  for (let z = border; z < side - border; z++) for (let x = border; x < side - border; x++) {
    const i = z * side + x
    if (!water[i] && !padMask[i] && heights[i] > sea + 0.02) visit(i, x, z)
  }
}

function terrainSpots(input: HotspotInput): Spot[] {
  const { field, options, biomes, sites } = input
  const { side, sea, heights, step, span } = field
  const reach = Math.max(1, Math.round(side / 64)), border = reach * 3 + 1
  const smooth = blurred(field, reach)
  const jitter = valueNoise(options.seed + ':ruins')
  const favoured = new Set(['plateau', 'desert', 'forest'].map(name => BIOMES.indexOf(name as typeof BIOMES[number])))
  const spots: Spot[] = []
  landCells(input, border, (i, x, z) => {
    const elevation = heights[i] - sea, slope = slopeAt(field, i)
    if (elevation > 0.12 && isSaddle(smooth, side, x, z, reach * 2)) {
      spots.push({ type: 'pass', i, score: 0.55 * clamp01(elevation / 0.4) + 0.45 * (1 - clamp01(slope)) })
    }
    if (elevation > 0.08 && isPeak(smooth, side, x, z, reach * 3)) spots.push({ type: 'lookout', i, score: clamp01(elevation / 0.5) })
    if ((x + z) % 2 === 0 && slope > 0.05 && slope < 0.7) {
      const nearest = sites.reduce((best, s) => Math.min(best, Math.hypot(s.gridX - x, s.gridZ - z) * step), Infinity)
      const remote = Number.isFinite(nearest) ? clamp01(nearest / (span * 0.45)) : 0.5
      const fit = 1 - Math.abs(slope - 0.3) + (favoured.has(biomes[i]) ? 0.25 : 0)
      spots.push({ type: 'ruins', i, score: clamp01(0.5 * remote + 0.3 * fit + 0.2 * jitter(x * 0.4, z * 0.4)) })
    }
  })
  return spots
}

function featureSpots(input: HotspotInput): Spot[] {
  const { field, lakes, volcanoes, water } = input
  const { side, heights, span, relief } = field
  const spots: Spot[] = []
  for (const lake of [...lakes].sort((a, b) => b.area - a.area).slice(0, 4)) {
    const cx = (lake.x + span / 2) / field.step, cz = (lake.z + span / 2) / field.step
    const i = lake.cells.reduce((best, c) => Math.hypot(c % side - cx, Math.floor(c / side) - cz) < Math.hypot(best % side - cx, Math.floor(best / side) - cz) ? c : best, lake.cells[0])
    spots.push({ type: 'lake', i, y: lake.level, score: clamp01(lake.area / (span * span * 0.02)) })
  }
  for (const v of volcanoes) {
    const i = Math.round(v.gridZ) * side + Math.round(v.gridX)
    if (!water[i]) spots.push({ type: 'landmark', i, score: 0.9, name: 'Mount ' + placeName(makeRng(String(i))) })
  }
  let summit = -1
  for (let i = 0; i < heights.length; i++) if (!water[i] && (summit < 0 || heights[i] > heights[summit])) summit = i
  if (summit >= 0 && heights[summit] * relief > field.sea * relief + 4) spots.push({ type: 'landmark', i: summit, score: 0.8 })
  return spots
}

function pick(spots: Spot[], limits: Record<HotspotType, number>, spacing: number, side: number, taken: Spot[]): Spot[] {
  const chosen = [...taken]
  const counts: Partial<Record<HotspotType, number>> = {}
  for (const spot of [...spots].sort((a, b) => b.score - a.score)) {
    if ((counts[spot.type] ?? 0) >= limits[spot.type]) continue
    const x = spot.i % side, z = Math.floor(spot.i / side)
    if (chosen.some(c => Math.hypot(c.i % side - x, Math.floor(c.i / side) - z) < spacing)) continue
    chosen.push(spot)
    counts[spot.type] = (counts[spot.type] ?? 0) + 1
  }
  return chosen.slice(taken.length)
}

const TITLES: Record<HotspotType, (name: string) => string> = {
  town: name => name, pass: name => name + ' Pass', ruins: name => 'Ruins of ' + name, lake: name => name + ' Lake',
  lookout: name => name + ' Lookout', landmark: name => name + ' Peak',
}

export function findHotspots(input: HotspotInput): WorldHotspot[] {
  const { field, options, sites } = input
  const { side, step, span, relief } = field
  const extra = 1 + Math.round(options.density / 100 * 3)
  const limits: Record<HotspotType, number> = { town: 0, pass: extra, ruins: extra, lookout: extra, lake: 4, landmark: 3 }
  const towns: Spot[] = sites.map(s => ({ type: 'town', i: s.gridZ * side + s.gridX, score: s.score, name: s.name, y: s.y, siteId: s.id }))
  const features = pick(featureSpots(input), limits, side / 12, side, towns)
  const terrain = pick(terrainSpots(input), limits, side / 9, side, [...towns, ...features])
  const random = makeRng(options.seed + ':hotspots')
  const counters: Partial<Record<HotspotType, number>> = {}
  return [...towns, ...features, ...terrain].map(spot => {
    const gridX = spot.i % side, gridZ = Math.floor(spot.i / side)
    const nearest = sites.reduce((best, s) => Math.min(best, Math.hypot(s.gridX - gridX, s.gridZ - gridZ) * step), Infinity)
    const access = clamp01(1 - clamp01(slopeAt(field, spot.i)) * 0.5 - (Number.isFinite(nearest) ? clamp01(nearest / (span * 0.7)) * 0.5 : 0.5))
    const view = visibility(field, spot.i, Math.max(8, Math.round(side / 4)))
    const index = (counters[spot.type] = (counters[spot.type] ?? 0) + 1)
    const type = spot.type
    return {
      id: type[0].toUpperCase() + type.slice(1) + index, type, siteId: spot.siteId,
      name: spot.name ?? TITLES[type](placeName(random)), gridX, gridZ,
      x: gridX * step - span / 2, y: spot.y ?? field.heights[spot.i] * relief, z: gridZ * step - span / 2,
      score: clamp01(type === 'lookout' ? spot.score * 0.4 + view * 0.6 : spot.score * 0.7 + access * 0.3),
      visibility: view, access,
    }
  })
}
