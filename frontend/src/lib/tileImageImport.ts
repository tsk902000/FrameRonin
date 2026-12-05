import { sourceGrid, sourceLayer, type TileDefinition, type TileSize } from './tileDefinitions'

/** Map rectangle bound to a source sheet: replacing the sheet re-slices it into the region on its layer. */
export interface TileSyncRegion {
  id: string
  name: string
  layer: string
  source: string
  x: number
  y: number
  columns: number
  rows: number
}

export const TILE_MAP_MAX_SYNC_REGIONS = 16
const NAME_LENGTH = 64
const MAX_REGION_SIDE = 4096

interface PixelSource {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Exact pixels of one tile; `null` for a fully transparent tile. */
export type TilePixels = { hash: number; bytes: Uint8ClampedArray } | null

function fnv(bytes: Uint8ClampedArray) {
  let hash = 0x811c9dc5
  for (let index = 0; index < bytes.length; index++) hash = Math.imul(hash ^ bytes[index], 0x01000193)
  return hash >>> 0
}

/** Copy every grid cell of an image (row-major) so cells can be compared byte for byte. */
export function sliceTilePixels(image: PixelSource, size: TileSize, limit = Infinity): TilePixels[] {
  const { columns, rows } = sourceGrid(image, size)
  const { tileWidth: w, tileHeight: h } = size
  const count = Math.min(columns * rows, limit)
  return Array.from({ length: count }, (_, cell) => {
    const bytes = new Uint8ClampedArray(w * h * 4)
    const x0 = (cell % columns) * w, y0 = Math.floor(cell / columns) * h
    for (let y = 0; y < h; y++) {
      const start = ((y0 + y) * image.width + x0) * 4
      bytes.set(image.data.subarray(start, start + w * 4), y * w * 4)
    }
    let opaque = false
    for (let index = 3; index < bytes.length && !opaque; index += 4) opaque = bytes[index] > 0
    return opaque ? { hash: fnv(bytes), bytes } : null
  })
}

function samePixels(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false
  return true
}

class PixelIndex {
  private buckets = new Map<number, { bytes: Uint8ClampedArray; tile: number }[]>()

  find(pixels: NonNullable<TilePixels>): number | undefined {
    return this.buckets.get(pixels.hash)?.find(entry => samePixels(entry.bytes, pixels.bytes))?.tile
  }

  add(pixels: NonNullable<TilePixels>, tile: number) {
    this.buckets.set(pixels.hash, [...(this.buckets.get(pixels.hash) ?? []), { bytes: pixels.bytes, tile }])
  }
}

export interface DedupedCells {
  /** Tile per incoming cell: an existing tile, `firstNew + n` for the n-th new tile, or -1 when blank. */
  cells: number[]
  /** Incoming cells that become new tiles, in order. */
  added: number[]
}

/** Reuse identical existing tiles (first match wins) and give every distinct new cell one new tile. */
export function dedupeCells(existing: readonly TilePixels[], incoming: readonly TilePixels[], firstNew: number): DedupedCells {
  const index = new PixelIndex()
  existing.forEach((pixels, tile) => { if (pixels && index.find(pixels) === undefined) index.add(pixels, tile) })
  const added: number[] = []
  const cells = incoming.map((pixels, cell) => {
    if (!pixels) return -1
    const found = index.find(pixels)
    if (found !== undefined) return found
    const tile = firstNew + added.length
    added.push(cell)
    index.add(pixels, tile)
    return tile
  })
  return { cells, added }
}

export function sourceCellDefinitions(source: string, cells: readonly number[]): TileDefinition[] {
  return cells.map(cell => ({ layers: [sourceLayer(source, cell)] }))
}

export interface Placement {
  x: number
  y: number
  columns: number
  rows: number
}

/**
 * Write image cells into layer cells at (x, y), clipped to the map. Blank image cells keep what is
 * underneath unless `clearBlank` is set (a re-synced region mirrors its image exactly).
 */
export function placeCells(layer: readonly number[], map: { columns: number; rows: number }, at: Placement,
  values: readonly number[], clearBlank = false): number[] {
  const next = [...layer]
  for (let row = 0; row < at.rows; row++) for (let column = 0; column < at.columns; column++) {
    const x = at.x + column, y = at.y + row
    if (x < 0 || y < 0 || x >= map.columns || y >= map.rows) continue
    const value = values[row * at.columns + column] ?? -1
    if (value >= 0 || clearBlank) next[y * map.columns + x] = value
  }
  return next
}

let regionCounter = 0

export function createSyncRegion(name: string, layer: string, source: string, at: Placement): TileSyncRegion {
  regionCounter += 1
  return { id: `sync-${regionCounter}-${Date.now().toString(36)}`, name: name.slice(0, NAME_LENGTH), layer, source, ...at }
}

function isCount(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
}

/**
 * Validate sync regions from a project file against its layers, sources and map size. A region whose origin
 * lies outside the map (left behind by a map shrink in older files) is dropped rather than failing the project.
 */
export function parseSyncRegions(value: unknown, layers: ReadonlySet<string>, sources: ReadonlySet<string>,
  map: { columns: number; rows: number }): TileSyncRegion[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > TILE_MAP_MAX_SYNC_REGIONS) throw new Error('INVALID_TILE_PROJECT')
  const regions = value.map((entry: unknown, index): TileSyncRegion => {
    const region = (entry && typeof entry === 'object' ? entry : {}) as Partial<Record<keyof TileSyncRegion, unknown>>
    if (typeof region.layer !== 'string' || !layers.has(region.layer) || typeof region.source !== 'string' || !sources.has(region.source)
      || !isCount(region.x, 0, MAX_REGION_SIDE) || !isCount(region.y, 0, MAX_REGION_SIDE)
      || !isCount(region.columns, 1, MAX_REGION_SIDE) || !isCount(region.rows, 1, MAX_REGION_SIDE)) throw new Error('INVALID_TILE_PROJECT')
    const id = typeof region.id === 'string' && /^[\w-]{1,64}$/.test(region.id) ? region.id : `sync-${index + 1}`
    const name = typeof region.name === 'string' && region.name.trim() ? region.name.slice(0, NAME_LENGTH) : `Region ${index + 1}`
    return { id, name, layer: region.layer, source: region.source, x: region.x, y: region.y, columns: region.columns, rows: region.rows }
  })
  return regions.filter(region => region.x < map.columns && region.y < map.rows)
}
