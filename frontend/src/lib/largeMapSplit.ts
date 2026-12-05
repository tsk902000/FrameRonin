import JSZip from 'jszip'
import { decodeBoundedRaster } from './rasterDimensions'

/** Per-axis limit; the total is separately capped at MAX_SPLIT_TILES. */
export const maxMapGrid = 64
export const MAX_SPLIT_TILES = 400

export interface SplitTile {
  row: number
  col: number
  width: number
  height: number
  blob: Blob
}

export async function loadSplitMap(file: File) {
  const bitmap = await decodeBoundedRaster(file, 30 * 1024 * 1024, 16 * 1024 * 1024)
  if (Math.max(bitmap.width, bitmap.height) > 8192) {
    bitmap.close()
    throw new Error('size')
  }
  return bitmap
}

function segments(pixels: number, count: number, overlap: number) {
  const denominator = 100 * count - (count - 1) * overlap
  const starts = Array.from({ length: count }, (_, i) => {
    // Reserve a distinct integer origin for every tile, even on tiny inputs.
    const position = Math.round(pixels * i * (100 - overlap) / denominator)
    return Math.max(i, Math.min(pixels - count + i, position))
  })
  return starts.map((start, i) => {
    const nextStart = starts[i + 1] ?? pixels
    const idealEnd = Math.round(pixels * (i * (100 - overlap) + 100) / denominator)
    const end = overlap === 0 ? nextStart : Math.min(pixels, Math.max(nextStart, idealEnd))
    return { start, size: end - start }
  })
}

export function mapSplitRects(width: number, height: number, rows: number, columns: number, overlap: number) {
  if (![width, height, rows, columns, overlap].every(Number.isInteger) || rows < 1 || columns < 1 ||
      rows > Math.min(height, maxMapGrid) || columns > Math.min(width, maxMapGrid) || overlap < 0 || overlap > 50 ||
      rows * columns > MAX_SPLIT_TILES) {
    throw new Error('grid')
  }
  const xs = segments(width, columns, overlap)
  return segments(height, rows, overlap).flatMap((y, row) => xs.map((x, col) => ({
    x: x.start, y: y.start, width: x.size, height: y.size, row, col,
  })))
}

export async function splitMapArchive(image: ImageBitmap, rows: number, columns: number, overlap: number) {
  const rects = mapSplitRects(image.width, image.height, rows, columns, overlap)
  const first = rects[0]
  const zip = new JSZip()
  const tiles: Record<string, { x: number; y: number; w: number; h: number }> = {}
  type TileImage = { fileName: string; path: string; type: string; size: number; width: number; height: number }
  const tileUploads: Record<string, TileImage> = {}
  let source: TileImage | undefined
  const canvas = document.createElement('canvas')
  for (const rect of rects) {
    canvas.width = rect.width
    canvas.height = rect.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('png')), 'image/png'))
    const fileName = `tile_r${rect.row + 1}_c${rect.col + 1}.png`
    const path = 'images/' + fileName
    zip.file(path, blob)
    const saved = { fileName, path, type: blob.type, size: blob.size, width: rect.width, height: rect.height }
    if (rect === first) source = saved
    else {
      const x = rect.x / first.width
      const y = rect.y / first.height
      const key = `${Number(x.toFixed(4))},${Number(y.toFixed(4))}`
      tiles[key] = { x, y, w: rect.width / first.width, h: rect.height / first.height }
      tileUploads[key] = saved
    }
  }
  zip.file('map_stitch_state.json', JSON.stringify({
    version: 2, savedAt: new Date().toISOString(), format: 'pixelwork-map-stitch-state',
    source, tiles, tileUploads, replacePixelTiles: Object.fromEntries(Object.keys(tiles).map(key => [key, true])),
    horizontalOverlapPercent: overlap, verticalOverlapPercent: overlap,
    zoom: Math.min(1, (window.innerWidth - 48) / image.width, (window.innerHeight - 160) / image.height),
  }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}

function tileBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('png'))), 'image/png'))
}

/** Crops every tile to its own PNG, reporting progress after each one. */
export async function renderSplitTiles(
  image: ImageBitmap,
  rows: number,
  columns: number,
  overlap: number,
  onProgress?: (done: number, total: number) => void,
): Promise<SplitTile[]> {
  const rects = mapSplitRects(image.width, image.height, rows, columns, overlap)
  const canvas = document.createElement('canvas')
  const tiles: SplitTile[] = []
  for (const rect of rects) {
    canvas.width = rect.width
    canvas.height = rect.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
    tiles.push({ row: rect.row, col: rect.col, width: rect.width, height: rect.height, blob: await tileBlob(canvas) })
    onProgress?.(tiles.length, rects.length)
  }
  return tiles
}

/** Plain image archive: only the tile PNGs, named by 1-based row and column. */
export function tilesZip(tiles: readonly SplitTile[]): Promise<Blob> {
  const zip = new JSZip()
  for (const tile of tiles) zip.file(`tile_r${tile.row + 1}_c${tile.col + 1}.png`, tile.blob)
  return zip.generateAsync({ type: 'blob' })
}
