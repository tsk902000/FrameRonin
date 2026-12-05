// Drainage: sea flood fill, priority-flood depression filling, D8 flow, lakes, rivers and carved beds.
import { MinHeap, NEIGHBOURS } from './worldNoise'
import { WATER_LAKE, WATER_RIVER, WATER_SEA, type WorldField, type WorldLake, type WorldRiver } from './worldTypes'

const FILL_EPSILON = 1e-6
const LAKE_DEPTH = 0.006

export interface WaterResult {
  water: Uint8Array
  rivers: WorldRiver[]
  lakes: WorldLake[]
  /** Upstream cell count per cell. */
  flow: Float32Array
  /** Water surface in metres for river cells, NaN elsewhere. */
  surface: Float32Array
}

function isBorder(i: number, side: number): boolean {
  const x = i % side, z = Math.floor(i / side)
  return x === 0 || z === 0 || x === side - 1 || z === side - 1
}

function forNeighbours(i: number, side: number, visit: (n: number, distance: number) => void): void {
  const x = i % side, z = Math.floor(i / side)
  for (const [dx, dz, d] of NEIGHBOURS) {
    const nx = x + dx, nz = z + dz
    if (nx >= 0 && nz >= 0 && nx < side && nz < side) visit(nz * side + nx, d)
  }
}

/** Marks cells below sea level that connect to the map border. */
function floodSea(field: WorldField, water: Uint8Array): void {
  const { side, heights, sea } = field
  const queue: number[] = []
  for (let i = 0; i < heights.length; i++) {
    if (isBorder(i, side) && heights[i] <= sea) { water[i] = WATER_SEA; queue.push(i) }
  }
  for (let q = 0; q < queue.length; q++) {
    forNeighbours(queue[q], side, n => {
      if (!water[n] && heights[n] <= sea) { water[n] = WATER_SEA; queue.push(n) }
    })
  }
}

/** Priority flood: raises every depression to its spill height plus a tiny gradient toward an outlet. */
function fillDepressions(field: WorldField, water: Uint8Array): Float32Array {
  const { side, heights } = field
  const filled = heights.slice()
  const closed = new Uint8Array(heights.length)
  const heap = new MinHeap()
  for (let i = 0; i < heights.length; i++) {
    if (water[i] === WATER_SEA || isBorder(i, side)) { closed[i] = 1; heap.push(i, heights[i]) }
  }
  while (heap.size) {
    const c = heap.pop()
    forNeighbours(c, side, n => {
      if (closed[n]) return
      closed[n] = 1
      filled[n] = Math.max(heights[n], filled[c] + FILL_EPSILON)
      heap.push(n, filled[n])
    })
  }
  return filled
}

function flowReceivers(field: WorldField, filled: Float32Array, water: Uint8Array): Int32Array {
  const { side } = field
  const receiver = new Int32Array(filled.length).fill(-1)
  for (let i = 0; i < filled.length; i++) {
    if (water[i] === WATER_SEA || isBorder(i, side)) continue
    let best = -1, bestSlope = 0
    forNeighbours(i, side, (n, d) => {
      const slope = (filled[i] - filled[n]) / d
      if (slope > bestSlope) { bestSlope = slope; best = n }
    })
    receiver[i] = best
  }
  return receiver
}

function accumulate(filled: Float32Array, receiver: Int32Array): Float32Array {
  const order = Array.from(filled.keys()).sort((a, b) => filled[b] - filled[a])
  const flow = new Float32Array(filled.length).fill(1)
  for (const i of order) if (receiver[i] >= 0) flow[receiver[i]] += flow[i]
  return flow
}

interface Basins { lakes: WorldLake[]; pits: number[] }

/** Groups flooded basins into lakes and lists the cells of basins too small to hold one. Reads only. */
function findBasins(field: WorldField, filled: Float32Array, water: Uint8Array): Basins {
  const { side, heights, relief, step, span } = field
  const seen = new Uint8Array(heights.length)
  const minCells = Math.max(4, Math.round(side * side / 2500))
  const lakes: WorldLake[] = []
  const pits: number[] = []
  for (let start = 0; start < heights.length; start++) {
    if (seen[start] || water[start] || filled[start] - heights[start] < LAKE_DEPTH) continue
    const cells = [start]
    seen[start] = 1
    for (let q = 0; q < cells.length; q++) {
      forNeighbours(cells[q], side, n => {
        if (!seen[n] && !water[n] && filled[n] - heights[n] >= LAKE_DEPTH) { seen[n] = 1; cells.push(n) }
      })
    }
    if (cells.length < minCells) { pits.push(...cells); continue }
    const level = cells.reduce((top, c) => Math.max(top, filled[c]), 0)
    const cx = cells.reduce((sum, c) => sum + c % side, 0) / cells.length
    const cz = cells.reduce((sum, c) => sum + Math.floor(c / side), 0) / cells.length
    lakes.push({
      id: 'Lake' + (lakes.length + 1), level: level * relief, cells, area: cells.length * step * step,
      x: cx * step - span / 2, y: level * relief, z: cz * step - span / 2,
    })
  }
  return { lakes, pits }
}

/** Raises the listed pit cells of field.heights to their spill level (mutates field.heights). */
function fillPits(field: WorldField, filled: Float32Array, pits: readonly number[]): void {
  for (const c of pits) field.heights[c] = filled[c]
}

interface RiverTrace { cells: number[]; outlet: WorldRiver['outlet'] }

function traceRivers(field: WorldField, receiver: Int32Array, flow: Float32Array, water: Uint8Array, threshold: number): RiverTrace[] {
  const { side, heights } = field
  const isRiver = (i: number) => flow[i] >= threshold && !water[i]
  const fed = new Uint8Array(flow.length)
  for (let i = 0; i < flow.length; i++) if (isRiver(i) && receiver[i] >= 0) fed[receiver[i]] = 1
  const sources = Array.from(flow.keys()).filter(i => isRiver(i) && !fed[i]).sort((a, b) => heights[b] - heights[a])
  const claimed = new Uint8Array(flow.length)
  const traces: RiverTrace[] = []
  for (const source of sources) {
    const cells: number[] = []
    let outlet: WorldRiver['outlet'] = 'edge'
    for (let i = source; ; i = receiver[i]) {
      if (claimed[i]) { cells.push(i); outlet = 'river'; break }
      cells.push(i)
      claimed[i] = 1
      const next = receiver[i]
      if (next < 0) { outlet = isBorder(i, side) ? 'edge' : 'sea'; break }
      if (water[next] === WATER_SEA) { outlet = 'sea'; break }
      if (water[next] === WATER_LAKE) { outlet = 'lake'; break }
    }
    if (cells.length >= 2) traces.push({ cells, outlet })
  }
  return traces
}

/** Water surface above the bed, and the highest bank, as fractions of the channel depth (surface < bank). */
const SURFACE_FRACTION = 0.35
const BANK_FRACTION = 0.6

/** Per-cell results of carving every river; banks are shaped afterwards from these. */
interface Channels {
  /** Water surface in metres for river cells, NaN elsewhere. */
  surface: Float32Array
  /** Highest allowed bank (normalised) for river cells, NaN elsewhere. */
  bankCap: Float32Array
}

/** Lowers one river's bed (monotonic downstream) in field.heights and records its surface and bank cap; returns its points. */
function carveRiverBed(field: WorldField, trace: RiverTrace, flow: Float32Array, threshold: number, channels: Channels, water: Uint8Array) {
  const { side, heights, relief, step, span } = field
  const maxWidth = Math.max(3, step * 2.2)
  let previousBed = Infinity, previousSurface = Infinity
  return trace.cells.map((c, index) => {
    const strength = Math.log2(flow[c] / threshold + 1)
    const width = Math.min(maxWidth, 1.5 + 1.8 * strength)
    const isJoin = trace.outlet === 'river' && index === trace.cells.length - 1
    if (!isJoin) {
      const depth = Math.min(4, relief * 0.06, 0.8 + 0.5 * strength)
      const bed = Math.max(0, Math.min(heights[c] - depth / relief, previousBed - 1e-5))
      heights[c] = bed
      previousBed = bed
      water[c] = WATER_RIVER
      channels.surface[c] = Math.min(previousSurface, bed * relief + depth * SURFACE_FRACTION)
      channels.bankCap[c] = bed + depth * BANK_FRACTION / relief
    }
    const y = Number.isNaN(channels.surface[c]) ? previousSurface : Math.min(previousSurface, channels.surface[c])
    previousSurface = y
    return { x: (c % side) * step - span / 2, y, z: Math.floor(c / side) * step - span / 2, width }
  })
}

/**
 * Lowest normalised height that keeps dry cell i at or above the water surface of every adjacent
 * river cell; -Infinity away from rivers. Later terrain passes clamp to it so banks never drop below the water.
 */
export function riverBankFloor(field: WorldField, water: Uint8Array, surface: Float32Array, i: number): number {
  let floor = -Infinity
  forNeighbours(i, field.side, n => { if (water[n] === WATER_RIVER && surface[n] > floor) floor = surface[n] })
  return floor / field.relief
}

/**
 * Shapes every dry cell next to a river (mutates field.heights): cut down to the highest bank cap of its
 * adjacent river cells (so a lower downstream bed cannot undercut an upstream bank), then raised to the
 * highest adjacent water surface so the water never floats above its banks.
 */
function shapeRiverBanks(field: WorldField, water: Uint8Array, channels: Channels): void {
  const { heights } = field
  for (let i = 0; i < heights.length; i++) {
    if (water[i]) continue
    let cap = -Infinity
    forNeighbours(i, field.side, n => { if (water[n] === WATER_RIVER && channels.bankCap[n] > cap) cap = channels.bankCap[n] })
    if (cap === -Infinity) continue
    heights[i] = Math.max(Math.min(heights[i], cap), riverBankFloor(field, water, channels.surface, i))
  }
}

/** Carves every traced river into field.heights (beds, then banks); returns the rivers and per-cell water surface. */
function carveRivers(field: WorldField, traces: RiverTrace[], flow: Float32Array, threshold: number, water: Uint8Array) {
  const channels: Channels = {
    surface: new Float32Array(field.heights.length).fill(NaN),
    bankCap: new Float32Array(field.heights.length).fill(NaN),
  }
  const rivers: WorldRiver[] = traces.map((trace, index) => ({
    id: 'River' + (index + 1), cells: trace.cells, points: carveRiverBed(field, trace, flow, threshold, channels, water),
    outlet: trace.outlet, flow: trace.cells.reduce((top, c) => Math.max(top, flow[c]), 0),
  }))
  shapeRiverBanks(field, water, channels)
  return { rivers, surface: channels.surface }
}

/**
 * Drainage pass. Mutates field.heights: fills small pits, then carves river beds and shapes their banks.
 * Returns the water mask (sea, lakes, rivers) and the river water surface for later passes.
 */
export function carveDrainage(field: WorldField, riverAmount: number): WaterResult {
  const water = new Uint8Array(field.heights.length)
  floodSea(field, water)
  const filled = fillDepressions(field, water)
  const receiver = flowReceivers(field, filled, water)
  const flow = accumulate(filled, receiver)
  const { lakes, pits } = findBasins(field, filled, water)
  fillPits(field, filled, pits)
  for (const lake of lakes) for (const c of lake.cells) water[c] = WATER_LAKE
  if (riverAmount <= 0) return { water, rivers: [], lakes, flow, surface: new Float32Array(field.heights.length).fill(NaN) }
  const fraction = 0.03 + (0.004 - 0.03) * riverAmount / 100
  const threshold = Math.max(8, field.side * field.side * fraction)
  const { rivers, surface } = carveRivers(field, traceRivers(field, receiver, flow, water, threshold), flow, threshold, water)
  return { water, rivers, lakes, flow, surface }
}
