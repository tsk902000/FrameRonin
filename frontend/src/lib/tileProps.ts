import { newLayerId } from './tileLayers'

export const TILE_MAP_MAX_PROPS = 64
export const TILE_PROP_MAX_SIDE = 16

/** A multi-tile object grouped from a rectangle of the tileset and stamped onto the map as one placement. */
export interface TileProp {
  id: string
  name: string
  columns: number
  rows: number
  /** Atlas tile per prop cell, row-major. */
  tiles: number[]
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

export type PropRangeError = 'propTooLarge' | 'propLimit'

/**
 * Why a palette range cannot be grouped as a new prop, or null when it can. Mirrors the limits
 * `parseProps` enforces, so every saved project can be opened again.
 */
export function propRangeError(range: { columns: number; rows: number }, propCount: number): PropRangeError | null {
  if (propCount >= TILE_MAP_MAX_PROPS) return 'propLimit'
  return range.columns > TILE_PROP_MAX_SIDE || range.rows > TILE_PROP_MAX_SIDE ? 'propTooLarge' : null
}

export function createProp(name: string, range: { columns: number; rows: number; tiles: number[] }): TileProp {
  return { id: newLayerId().replace('layer', 'prop'), name, columns: range.columns, rows: range.rows, tiles: [...range.tiles] }
}

/** Cells covered when the prop's top-left corner is placed at (x, y); parts outside the map are clipped. */
export function stampPlacements(prop: TileProp, x: number, y: number, grid: { columns: number; rows: number }): StampPlacement[] {
  const placements: StampPlacement[] = []
  prop.tiles.forEach((tile, i) => {
    const cx = x + i % prop.columns, cy = y + Math.floor(i / prop.columns)
    if (tile >= 0 && cx < grid.columns && cy < grid.rows) placements.push({ position: cy * grid.columns + cx, tile })
  })
  return placements
}

export function applyStamp(cells: number[], placements: readonly StampPlacement[]): number[] {
  if (placements.every(({ position, tile }) => cells[position] === tile)) return cells
  const next = [...cells]
  for (const { position, tile } of placements) next[position] = tile
  return next
}

/** Validate props read from a project file; throws on malformed data. */
export function parseProps(value: unknown, tileCount: number): TileProp[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > TILE_MAP_MAX_PROPS) throw new Error('INVALID_TILE_PROJECT')
  return value.map((entry: unknown, index) => {
    const prop = entry as Partial<TileProp> | null
    const side = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= TILE_PROP_MAX_SIDE
    if (!prop || !side(prop.columns) || !side(prop.rows) || !Array.isArray(prop.tiles)
      || prop.tiles.length !== prop.columns * prop.rows
      || !prop.tiles.every(tile => Number.isInteger(tile) && tile >= -1 && tile < tileCount)) throw new Error('INVALID_TILE_PROJECT')
    const id = typeof prop.id === 'string' && /^[\w-]{1,64}$/.test(prop.id) ? prop.id : `prop-${index + 1}`
    const name = typeof prop.name === 'string' && prop.name.trim() ? prop.name.slice(0, 64) : `Prop ${index + 1}`
    return { id, name, columns: prop.columns, rows: prop.rows, tiles: [...prop.tiles] }
  })
}
