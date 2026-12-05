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

/** Project a PNG atlas of square tiles into an isometric (diamond) atlas PNG with the same tile order. */
export async function projectAtlasFile(file: Blob, side: number): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const source = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = source.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const projected = projectAtlasToIso(ctx.getImageData(0, 0, bitmap.width, bitmap.height), side)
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
