// Road network: slope-weighted A* between towns (greedy spanning tree plus loops) and trails to hotspots.
import { MinHeap, NEIGHBOURS } from './worldNoise'
import { footprintDistance } from './worldSites'
import {
  ROAD_BRIDGE, ROAD_MAIN, ROAD_TRAIL, WATER_LAKE, WATER_RIVER, WATER_SEA,
  type WorldField, type WorldHotspot, type WorldOptions, type WorldPoint, type WorldRoad, type WorldSite,
} from './worldTypes'

export interface RoadInput {
  field: WorldField
  options: WorldOptions
  water: Uint8Array
  /** River water surface in metres (NaN off-river), used for bridge decks. */
  surface: Float32Array
  padMask: Uint8Array
  sites: WorldSite[]
  hotspots: WorldHotspot[]
}

export interface RoadPlan { roads: WorldRoad[]; roadMask: Uint8Array; sites: WorldSite[] }

const MAIN_WIDTH = 6, TRAIL_WIDTH = 3, REUSE = 0.4

/** Movement cost in metres-equivalent; Infinity where roads cannot go. */
function stepCost(input: RoadInput, roadMask: Uint8Array, a: number, b: number, distance: number): number {
  const { field, water } = input
  if (water[b] === WATER_SEA || water[b] === WATER_LAKE) return Infinity
  const run = distance * field.step
  const grade = Math.abs(field.heights[b] - field.heights[a]) * field.relief / run
  let cost = run * (1 + 60 * grade * grade) + (grade > 0.3 ? run * 40 : 0)
  if (water[b] === WATER_RIVER) cost += field.step * 12
  return roadMask[b] ? cost * REUSE : cost
}

/** A* on the 8-connected height grid; returns the cell path from start to goal or null. */
export function findPath(input: RoadInput, roadMask: Uint8Array, start: number, goal: number): number[] | null {
  const { side, step } = input.field
  const g = new Float64Array(side * side).fill(Infinity)
  const came = new Int32Array(side * side).fill(-1)
  const closed = new Uint8Array(side * side)
  const gx = goal % side, gz = Math.floor(goal / side)
  const heuristic = (i: number) => Math.hypot(i % side - gx, Math.floor(i / side) - gz) * step * REUSE
  const heap = new MinHeap()
  g[start] = 0
  heap.push(start, heuristic(start))
  while (heap.size) {
    const c = heap.pop()
    if (c === goal) break
    if (closed[c]) continue
    closed[c] = 1
    const x = c % side, z = Math.floor(c / side)
    for (const [dx, dz, d] of NEIGHBOURS) {
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue
      const n = nz * side + nx, cost = g[c] + stepCost(input, roadMask, c, n, d)
      if (cost < g[n]) { g[n] = cost; came[n] = c; heap.push(n, cost + heuristic(n)) }
    }
  }
  if (!Number.isFinite(g[goal])) return null
  const path = [goal]
  while (path[path.length - 1] !== start) path.push(came[path[path.length - 1]])
  return path.reverse()
}

/** Smooths heights along the path and blends the corridor toward them (pads and water stay untouched). */
function flattenCorridor(input: RoadInput, cells: number[], width: number): void {
  const { field, water, padMask } = input
  const { side, heights, step } = field
  const raw = cells.map(c => heights[c])
  const target = raw.map((_, k) => {
    const from = Math.max(0, k - 3), to = Math.min(raw.length - 1, k + 3)
    let sum = 0
    for (let j = from; j <= to; j++) sum += raw[j]
    return sum / (to - from + 1)
  })
  const reach = Math.max(1, Math.ceil(width / 2 / step + 0.5))
  cells.forEach((c, k) => {
    const x = c % side, z = Math.floor(c / side)
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      const nx = x + dx, nz = z + dz, n = nz * side + nx
      if (nx < 0 || nz < 0 || nx >= side || nz >= side || water[n] || padMask[n] === 1) continue
      const d = Math.hypot(dx, dz)
      if (d > reach) continue
      const weight = d * step <= width / 2 ? 1 : 0.6 * (1 - (d - width / 2 / step) / reach)
      heights[n] += (target[k] - heights[n]) * Math.max(0, weight)
    }
  })
}

function nearestDry(input: RoadInput, cell: number): number {
  const { side } = input.field
  if (!input.water[cell]) return cell
  const x = cell % side, z = Math.floor(cell / side)
  for (let r = 1; r < side; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
      const nx = x + dx, nz = z + dz
      if (nx >= 0 && nz >= 0 && nx < side && nz < side && !input.water[nz * side + nx]) return nz * side + nx
    }
  }
  return cell
}

interface Node { id: string; cell: number }
interface Link { from: Node; to: Node; kind: WorldRoad['kind']; cells: number[] }

function connectTowns(input: RoadInput, roadMask: Uint8Array, towns: Node[]): Link[] {
  const { side } = input.field
  const parent = towns.map((_, i) => i)
  const root = (i: number): number => parent[i] === i ? i : (parent[i] = root(parent[i]))
  const pairs = towns.flatMap((a, i) => towns.slice(i + 1).map((b, k) => ({ i, j: i + 1 + k, a, b })))
  const distance = (p: { a: Node; b: Node }) => Math.hypot(p.a.cell % side - p.b.cell % side, Math.floor(p.a.cell / side) - Math.floor(p.b.cell / side))
  pairs.sort((p, q) => distance(p) - distance(q))
  const links: Link[] = []
  const spare: typeof pairs = []
  for (const pair of pairs) {
    if (root(pair.i) === root(pair.j)) { spare.push(pair); continue }
    const cells = findPath(input, roadMask, pair.a.cell, pair.b.cell)
    if (!cells) continue
    parent[root(pair.i)] = root(pair.j)
    links.push(markRoad(input, roadMask, { from: pair.a, to: pair.b, kind: 'main', cells }))
  }
  const loops = Math.min(3, Math.round(input.options.density / 100 * Math.max(0, towns.length - 2)))
  for (const pair of spare.slice(0, loops)) {
    const cells = findPath(input, roadMask, pair.a.cell, pair.b.cell)
    if (cells && cells.some(c => !roadMask[c])) links.push(markRoad(input, roadMask, { from: pair.a, to: pair.b, kind: 'main', cells }))
  }
  return links
}

function markRoad(input: RoadInput, roadMask: Uint8Array, link: Link): Link {
  flattenCorridor(input, link.cells, link.kind === 'main' ? MAIN_WIDTH : TRAIL_WIDTH)
  for (const c of link.cells) {
    const code = input.water[c] === WATER_RIVER ? ROAD_BRIDGE : link.kind === 'main' ? ROAD_MAIN : ROAD_TRAIL
    roadMask[c] = Math.max(roadMask[c], code)
  }
  return link
}

function connectHotspots(input: RoadInput, roadMask: Uint8Array, towns: Node[]): Link[] {
  const { side } = input.field
  const links: Link[] = []
  if (!towns.length) return links
  for (const spot of input.hotspots.filter(h => h.type !== 'town')) {
    const start = nearestDry(input, spot.gridZ * side + spot.gridX)
    const town = towns.reduce((best, t) => Math.hypot(t.cell % side - spot.gridX, Math.floor(t.cell / side) - spot.gridZ) <
      Math.hypot(best.cell % side - spot.gridX, Math.floor(best.cell / side) - spot.gridZ) ? t : best)
    const cells = findPath(input, roadMask, start, town.cell)
    if (cells) links.push(markRoad(input, roadMask, { from: { id: spot.id, cell: start }, to: town, kind: 'trail', cells }))
  }
  return links
}

function toRoad(input: RoadInput, link: Link, index: number): WorldRoad {
  const { side, step, span, heights, relief } = input.field
  const points: WorldPoint[] = link.cells.map(c => {
    const deck = input.water[c] === WATER_RIVER ? input.surface[c] + 1.2 : -Infinity
    return { x: (c % side) * step - span / 2, y: Math.max(heights[c] * relief, deck), z: Math.floor(c / side) * step - span / 2 }
  })
  const bridges: [number, number][] = []
  link.cells.forEach((c, k) => {
    if (input.water[c] !== WATER_RIVER) return
    const last = bridges[bridges.length - 1]
    if (last && last[1] >= k - 1) last[1] = Math.min(points.length - 1, k + 1)
    else bridges.push([Math.max(0, k - 1), Math.min(points.length - 1, k + 1)])
  })
  const length = points.reduce((sum, p, k) => k ? sum + Math.hypot(p.x - points[k - 1].x, p.z - points[k - 1].z) : 0, 0)
  return {
    id: 'Road' + (index + 1), kind: link.kind, from: link.from.id, to: link.to.id, cells: link.cells, points,
    width: link.kind === 'main' ? MAIN_WIDTH : TRAIL_WIDTH, length, bridges,
  }
}

function withEntrances(site: WorldSite, roads: WorldRoad[]): WorldSite {
  const entrances = roads.filter(r => r.from === site.id || r.to === site.id).flatMap(road => {
    const points = road.from === site.id ? road.points : [...road.points].reverse()
    const exit = points.find(p => footprintDistance(site.footprint, p.x - site.x, p.z - site.z) > 0)
    if (!exit) return []
    return [{ x: exit.x, y: exit.y, z: exit.z, bearing: Math.atan2(-(exit.z - site.z), exit.x - site.x), roadId: road.id }]
  })
  return { ...site, entrances }
}

export function buildRoads(input: RoadInput): RoadPlan {
  const { side } = input.field
  const roadMask = new Uint8Array(side * side)
  const towns: Node[] = input.sites.map(s => ({ id: s.id, cell: s.gridZ * side + s.gridX }))
  const links = [...connectTowns(input, roadMask, towns), ...connectHotspots(input, roadMask, towns)]
  const roads = links.map((link, index) => toRoad(input, link, index))
  return { roads, roadMask, sites: input.sites.map(site => withEntrances(site, roads)) }
}
