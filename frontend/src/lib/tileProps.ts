import { newLayerId } from './tileLayers'

export const TILE_MAP_MAX_PROPS = 64
export const TILE_PROP_MAX_SIDE = 16
/** Most placed props one layer records (extra stamps keep their cells but are not linked). */
export const TILE_MAP_MAX_PLACEMENTS = 4096

/** A multi-tile object grouped from a rectangle of the tileset and stamped onto the map as one placement. */
export interface TileProp {
  id: string
  name: string
  columns: number
  rows: number
  /** Atlas tile per prop cell, row-major. */
  tiles: number[]
  /**
   * Tile under the prop: its cells count as this tile for autotile neighbours, and it comes back when the
   * placed prop is painted over or erased. A single-tile prop needs one.
   */
  background?: number
}

/** A prop placed on a layer with its top-left cell at (x, y); its cells stay linked as one unit. */
export interface PropPlacement {
  prop: string
  x: number
  y: number
}

export interface StampPlacement {
  position: number
  tile: number
}

/** Rectangle of atlas tiles spanned by two palette indices. */
export function paletteRange(a: number, b: number, atlasColumns: number): { columns: number; rows: number; tiles: number[] } {
  const ax = a % atlasColumns, ay = Math.floor(a / atlasColumns)
  const bx = b % atlasColumns, by = Math.floor(b / atlasColumns)
  const x0 = Math.min(ax, bx), y0 = Math.min(ay, by)
  const columns = Math.abs(ax - bx) + 1, rows = Math.abs(ay - by) + 1
  const tiles = Array.from({ length: columns * rows }, (_, i) => (y0 + Math.floor(i / columns)) * atlasColumns + x0 + i % columns)
  return { columns, rows, tiles }
}

export type PropRangeError = 'propTooLarge' | 'propLimit' | 'propNeedsBackground'

/**
 * Why a palette range cannot be grouped as a new prop, or null when it can. Mirrors the limits
 * `parseProps` enforces, so every saved project can be opened again.
 */
export function propRangeError(range: { columns: number; rows: number }, propCount: number, background?: number): PropRangeError | null {
  if (propCount >= TILE_MAP_MAX_PROPS) return 'propLimit'
  if (range.columns > TILE_PROP_MAX_SIDE || range.rows > TILE_PROP_MAX_SIDE) return 'propTooLarge'
  return range.columns * range.rows === 1 && (background === undefined || background < 0) ? 'propNeedsBackground' : null
}

export function createProp(name: string, range: { columns: number; rows: number; tiles: number[] }, background?: number): TileProp {
  return {
    id: newLayerId().replace('layer', 'prop'), name, columns: range.columns, rows: range.rows, tiles: [...range.tiles],
    ...(background !== undefined && background >= 0 ? { background } : {}),
  }
}

/** Cells covered when the prop's top-left corner is placed at (x, y); parts outside the map are clipped. */
export function stampPlacements(prop: TileProp, x: number, y: number, grid: { columns: number; rows: number }): StampPlacement[] {
  const placements: StampPlacement[] = []
  prop.tiles.forEach((tile, i) => {
    const cx = x + i % prop.columns, cy = y + Math.floor(i / prop.columns)
    if (tile >= 0 && cx >= 0 && cy >= 0 && cx < grid.columns && cy < grid.rows) placements.push({ position: cy * grid.columns + cx, tile })
  })
  return placements
}

export function applyStamp(cells: number[], placements: readonly StampPlacement[]): number[] {
  if (placements.every(({ position, tile }) => cells[position] === tile)) return cells
  const next = [...cells]
  for (const { position, tile } of placements) next[position] = tile
  return next
}

/** Prop cell under the brush when a prop is painted from one of its tiles: the stamp is placed relative to it. */
export function propAnchorOffset(prop: TileProp, tile: number | undefined): { dx: number; dy: number } {
  const index = tile === undefined ? -1 : prop.tiles.indexOf(tile)
  return index < 0 ? { dx: 0, dy: 0 } : { dx: index % prop.columns, dy: Math.floor(index / prop.columns) }
}

/** Positions covered by placed props that have a background, with that background for neighbour checks. */
export function coveredCells(placements: readonly PropPlacement[] | undefined, props: readonly TileProp[],
  grid: { columns: number; rows: number }): Map<number, number> {
  const covered = new Map<number, number>()
  if (!placements?.length) return covered
  const byId = new Map(props.map(prop => [prop.id, prop]))
  for (const placement of placements) {
    const prop = byId.get(placement.prop)
    if (prop?.background === undefined) continue
    for (const { position } of stampPlacements(prop, placement.x, placement.y, grid)) covered.set(position, prop.background)
  }
  return covered
}

/** Every position covered by a placed prop, with or without a background. */
export function placedCells(placements: readonly PropPlacement[] | undefined, props: readonly TileProp[],
  grid: { columns: number; rows: number }): Set<number> {
  const cells = new Set<number>()
  if (!placements?.length) return cells
  const byId = new Map(props.map(prop => [prop.id, prop]))
  for (const placement of placements) {
    const prop = byId.get(placement.prop)
    if (prop) for (const { position } of stampPlacements(prop, placement.x, placement.y, grid)) cells.add(position)
  }
  return cells
}

/** The eight-neighbour ring around a footprint, inside the map and outside the footprint, in reading order. */
export function ringPositions(footprint: readonly number[], grid: { columns: number; rows: number }): number[] {
  const inside = new Set(footprint)
  const ring = new Set<number>()
  for (const position of footprint) {
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy
      const neighbour = ny * grid.columns + nx
      if (nx >= 0 && ny >= 0 && nx < grid.columns && ny < grid.rows && !inside.has(neighbour)) ring.add(neighbour)
    }
  }
  return [...ring].sort((a, b) => a - b)
}

export interface SettledPlacements {
  cells: number[]
  placements: readonly PropPlacement[]
  /** Whether a placement was broken, so neighbours of its restored cells may need retiling. */
  broken: boolean
}

/**
 * Keep placed props linked: a placement whose cells no longer all show the prop (painted over, erased,
 * replaced) is removed, and its other cells, plus erased ones, get the prop's background back (or become empty).
 * Positions in `keep` (just written by a new stamp) are never restored.
 */
export function settlePlacements(cells: number[], placements: readonly PropPlacement[] | undefined, props: readonly TileProp[],
  grid: { columns: number; rows: number }, keep: ReadonlySet<number> = new Set()): SettledPlacements {
  if (!placements?.length) return { cells, placements: placements ?? [], broken: false }
  const byId = new Map(props.map(prop => [prop.id, prop]))
  let next = cells
  const kept: PropPlacement[] = []
  for (const placement of placements) {
    const prop = byId.get(placement.prop)
    const footprint = prop ? stampPlacements(prop, placement.x, placement.y, grid) : []
    if (prop && footprint.length && footprint.every(({ position, tile }) => next[position] === tile)) {
      kept.push(placement)
      continue
    }
    if (next === cells) next = [...cells]
    for (const { position, tile } of footprint) {
      if (!keep.has(position) && (next[position] === tile || next[position] < 0)) next[position] = prop?.background ?? -1
    }
  }
  return kept.length === placements.length ? { cells, placements, broken: false } : { cells: next, placements: kept, broken: true }
}

/** Validate props read from a project file; throws on malformed data. */
export function parseProps(value: unknown, tileCount: number): TileProp[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > TILE_MAP_MAX_PROPS) throw new Error('INVALID_TILE_PROJECT')
  return value.map((entry: unknown, index) => {
    const prop = entry as Partial<TileProp> | null
    const side = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= TILE_PROP_MAX_SIDE
    const tile = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= -1 && (n as number) < tileCount
    if (!prop || !side(prop.columns) || !side(prop.rows) || !Array.isArray(prop.tiles)
      || prop.tiles.length !== prop.columns * prop.rows || !prop.tiles.every(tile)
      || (prop.background !== undefined && (!tile(prop.background) || prop.background < 0))) throw new Error('INVALID_TILE_PROJECT')
    const id = typeof prop.id === 'string' && /^[\w-]{1,64}$/.test(prop.id) ? prop.id : `prop-${index + 1}`
    const name = typeof prop.name === 'string' && prop.name.trim() ? prop.name.slice(0, 64) : `Prop ${index + 1}`
    return {
      id, name, columns: prop.columns, rows: prop.rows, tiles: [...prop.tiles],
      ...(prop.background !== undefined ? { background: prop.background } : {}),
    }
  })
}

/** Validate a layer's placements against the props and the map; throws on malformed data. */
export function parsePlacements(value: unknown, props: readonly TileProp[], grid: { columns: number; rows: number }): PropPlacement[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > TILE_MAP_MAX_PLACEMENTS) throw new Error('INVALID_TILE_PROJECT')
  const ids = new Set(props.map(prop => prop.id))
  // A stamp anchored on one of its inner tiles may start left of or above the map.
  const coordinate = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) > -TILE_PROP_MAX_SIDE && (n as number) < max
  return value.map((entry: unknown) => {
    const placement = entry as Partial<PropPlacement> | null
    if (!placement || typeof placement.prop !== 'string' || !ids.has(placement.prop)
      || !coordinate(placement.x, grid.columns) || !coordinate(placement.y, grid.rows)) throw new Error('INVALID_TILE_PROJECT')
    return { prop: placement.prop, x: placement.x, y: placement.y }
  })
}
