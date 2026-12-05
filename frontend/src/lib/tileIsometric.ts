import { projectTiles } from './isometricTiles'

export type TileMapShape = 'orthogonal' | 'isometric'

export const ISO_TILE_MIN = 8
export const ISO_TILE_MAX = 256

export type IsoTileError = 'isoTileMin' | 'isoTileMax' | 'isoTileEven' | 'isoTileWider' | 'isoTileMultiple'

interface TileSize {
  tileWidth: number
  tileHeight: number
}

interface MapGrid extends TileSize {
  columns: number
  rows: number
}

export function isTileMapShape(value: unknown): value is TileMapShape {
  return value === 'orthogonal' || value === 'isometric'
}

/** Isometric tiles must be even, 8–256 px, at least as wide as tall and a whole multiple of their height. */
export function isoTileError({ tileWidth: w, tileHeight: h }: TileSize): IsoTileError | null {
  if (w < ISO_TILE_MIN || h < ISO_TILE_MIN) return 'isoTileMin'
  if (w > ISO_TILE_MAX || h > ISO_TILE_MAX) return 'isoTileMax'
  if (w % 2 || h % 2) return 'isoTileEven'
  if (w < h) return 'isoTileWider'
  return w % h ? 'isoTileMultiple' : null
}

export function mapPixelSize(grid: MapGrid, shape: TileMapShape): { width: number; height: number } {
  if (shape === 'orthogonal') return { width: grid.columns * grid.tileWidth, height: grid.rows * grid.tileHeight }
  const span = grid.columns + grid.rows
  return { width: span * grid.tileWidth / 2, height: span * grid.tileHeight / 2 }
}

/** Top-left pixel of the tile image drawn for cell (x, y). Isometric maps use a diamond-down layout. */
export function cellOrigin(x: number, y: number, grid: MapGrid, shape: TileMapShape): { x: number; y: number } {
  if (shape === 'orthogonal') return { x: x * grid.tileWidth, y: y * grid.tileHeight }
  return { x: (x - y + grid.rows - 1) * grid.tileWidth / 2, y: (x + y) * grid.tileHeight / 2 }
}

/** Map pixel → cell, or null outside the map. */
export function cellAt(px: number, py: number, grid: MapGrid, shape: TileMapShape): { x: number; y: number } | null {
  let x: number, y: number
  if (shape === 'orthogonal') {
    x = Math.floor(px / grid.tileWidth)
    y = Math.floor(py / grid.tileHeight)
  } else {
    const u = (px - grid.rows * grid.tileWidth / 2) / (grid.tileWidth / 2)
    const v = py / (grid.tileHeight / 2)
    x = Math.floor((v + u) / 2)
    y = Math.floor((v - u) / 2)
  }
  return x >= 0 && y >= 0 && x < grid.columns && y < grid.rows ? { x, y } : null
}

/** Diamond outline (top, right, bottom, left) of an isometric cell in map pixels. */
export function isoDiamond(x: number, y: number, grid: MapGrid): [number, number][] {
  const o = cellOrigin(x, y, grid, 'isometric')
  const w = grid.tileWidth, h = grid.tileHeight
  return [[o.x + w / 2, o.y], [o.x + w, o.y + h / 2], [o.x + w / 2, o.y + h], [o.x, o.y + h / 2]]
}

/** Project square atlas tiles (s × s) into diamonds (2s × s), keeping tile order and atlas columns. */
export function projectAtlasToIso(source: ImageData, side: number): ImageData {
  return projectTiles(source, side, source.width / side, 'nearest')
}

/**
 * Square-texture position (0…side) shown at the centre of diamond pixel (x, y), as exact fractions: the square's
 * top-left corner sits at the diamond's top, its top-right at the right, and so on clockwise, for any W × H diamond.
 */
function squareAt(x: number, y: number, side: number, size: TileSize) {
  const { tileWidth: w, tileHeight: h } = size
  const across = (2 * y + 1) * w, along = (2 * x + 1 - w) * h, denominator = 2 * h * w
  return { u: side * (across + along) / denominator, v: side * (across - along) / denominator }
}

/**
 * Project square atlas tiles (side × side) into isometric diamonds of any tile size the editor allows (2:1, 3:1,
 * 4:1 …), nearest neighbour, keeping tile order and atlas columns. At 2:1 it matches `projectAtlasToIso` exactly.
 */
export function projectSquaresToIso(source: ImageData, side: number, size: TileSize): ImageData {
  if (!Number.isInteger(side) || side < 1 || source.width % side || source.height % side || isoTileError(size)) throw new Error('isoGrid')
  const columns = source.width / side, rows = source.height / side
  const { tileWidth: w, tileHeight: h } = size
  const output = new ImageData(columns * w, rows * h)
  for (let tile = 0; tile < columns * rows; tile++) {
    const sx = (tile % columns) * side, sy = Math.floor(tile / columns) * side
    const dx = (tile % columns) * w, dy = Math.floor(tile / columns) * h
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const { u, v } = squareAt(x, y, side, size)
      if (u < 0 || v < 0 || u >= side || v >= side) continue
      const from = ((sy + Math.floor(v)) * source.width + sx + Math.floor(u)) * 4
      output.data.set(source.data.subarray(from, from + 4), ((dy + y) * output.width + dx + x) * 4)
    }
  }
  return output
}

const EDGE_SEARCH_STEPS = 3

/**
 * Byte offset of diamond pixel (x, y), or of a more opaque pixel a few steps toward the diamond centre when it is
 * a soft (anti-aliased) edge pixel, so the square texture's corners do not pick up the outline's partial alpha.
 */
function opaqueNear(source: ImageData, x: number, y: number): number {
  const { width: w, height: h, data } = source
  const stepX = Math.max(1, Math.round(w / h)) * Math.sign((w - 1) / 2 - x)
  const stepY = Math.sign((h - 1) / 2 - y)
  let best = (y * w + x) * 4
  for (let step = 1; step <= EDGE_SEARCH_STEPS && data[best + 3] < 255; step++) {
    const nx = Math.min(w - 1, Math.max(0, x + stepX * step)), ny = Math.min(h - 1, Math.max(0, y + stepY * step))
    const at = (ny * w + nx) * 4
    if (data[at + 3] > data[best + 3]) best = at
  }
  return best
}

/**
 * Un-project one isometric diamond tile (its whole W × H image) back into a square texture (side × side), the
 * inverse of `projectSquaresToIso`, so tiles already drawn as diamonds can feed square-based generators.
 */
export function unprojectIsoTile(source: ImageData, side: number): ImageData {
  const w = source.width, h = source.height
  const output = new ImageData(side, side)
  for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
    const x = Math.min(w - 1, Math.max(0, Math.floor(w * (side + u - v) / (2 * side))))
    const y = Math.min(h - 1, Math.max(0, Math.floor(h * (u + v + 1) / (2 * side))))
    const from = opaqueNear(source, x, y)
    output.data.set(source.data.subarray(from, from + 4), (v * side + u) * 4)
  }
  return output
}

/**
 * Project a PNG atlas of square tiles into an isometric (diamond) atlas PNG with the same tile order. The diamonds
 * are `size` (2:1 of the square side by default; 3:1, 4:1 … isometric tiles are supported too).
 */
export async function projectAtlasFile(file: Blob, side: number, size: TileSize = { tileWidth: side * 2, tileHeight: side }): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const source = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = source.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const halfWidth = size.tileWidth === side * 2 && size.tileHeight === side
    const projected = halfWidth ? projectAtlasToIso(pixels, side) : projectSquaresToIso(pixels, side, size)
    const output = new OffscreenCanvas(projected.width, projected.height)
    output.getContext('2d')!.putImageData(projected, 0, 0)
    return new File([await output.convertToBlob({ type: 'image/png' })], 'isometric-atlas.png', { type: 'image/png' })
  } finally {
    bitmap.close()
  }
}

/** Isometric tile size produced by projecting square tiles of the given side, or null if it is not allowed. */
export function isoSizeFromSquare(side: number): TileSize | null {
  const size = { tileWidth: side * 2, tileHeight: side }
  return isoTileError(size) ? null : size
}
