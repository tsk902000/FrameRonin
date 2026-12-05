import { decodeBoundedRaster } from './rasterDimensions'
import { prepareBattler } from './rpgBattler'
import type { RpgSheetFormat } from './rpgMakerTemplates'

/**
 * Automatic post-processing for RPG Maker sheets: remove the edge-connected backdrop,
 * split the source into the template grid, snap every frame to the target pixel size at
 * one shared scale, then centre it horizontally and stand it on the cell's lower edge.
 */
export interface ProcessedSheet {
  png: Blob
  width: number
  height: number
  /** Zero-based cells that held no visible pixels. */
  emptyCells: number[]
  scale: number
}

interface Box { x: number; y: number; w: number; h: number }
const ALPHA_MIN = 16
const MAX_INPUT_BYTES = 64 * 1024 * 1024
const MAX_PIXELS = 32_000_000

function colorDistance(data: Uint8ClampedArray, a: number, rgb: readonly number[]): number {
  return Math.max(Math.abs(data[a] - rgb[0]), Math.abs(data[a + 1] - rgb[1]), Math.abs(data[a + 2] - rgb[2]))
}

/** Most common opaque colour along the image border, or undefined when the border is already transparent. */
function borderColor(image: ImageData): number[] | undefined {
  const { data, width, height } = image
  const counts = new Map<number, number>()
  let transparent = 0, total = 0
  const visit = (x: number, y: number) => {
    const i = (y * width + x) * 4
    total++
    if (data[i + 3] < ALPHA_MIN) { transparent++; return }
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1) }
  for (let y = 1; y < height - 1; y++) { visit(0, y); visit(width - 1, y) }
  if (transparent > total / 2 || !counts.size) return undefined
  const [key] = [...counts.entries()].reduce((best, entry) => entry[1] > best[1] ? entry : best)
  return [(key >> 16) & 255, (key >> 8) & 255, key & 255]
}

/** Clear pixels that match the border colour and connect to the image edge. Returns a new ImageData. */
export function removeEdgeBackground(source: ImageData, tolerance = 24): ImageData {
  const image = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  const rgb = borderColor(image)
  if (!rgb) return image
  const { data, width, height } = image
  const seen = new Uint8Array(width * height)
  const queue: number[] = []
  const push = (p: number) => {
    if (seen[p]) return
    seen[p] = 1
    const i = p * 4
    if (data[i + 3] >= ALPHA_MIN && colorDistance(data, i, rgb) > tolerance) return
    data[i + 3] = 0
    queue.push(p)
  }
  for (let x = 0; x < width; x++) { push(x); push((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { push(y * width); push(y * width + width - 1) }
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head], x = p % width
    if (x > 0) push(p - 1)
    if (x < width - 1) push(p + 1)
    if (p >= width) push(p - width)
    if (p < width * (height - 1)) push(p + width)
  }
  return image
}

function cellBox(image: ImageData, x0: number, y0: number, x1: number, y1: number): Box | undefined {
  let minX = x1, minY = y1, maxX = -1, maxY = -1
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] < ALPHA_MIN) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  return maxX < 0 ? undefined : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

function sharedScale(boxes: readonly (Box | undefined)[], cellW: number, cellH: number): number {
  const maxW = Math.max(1, ...boxes.map(box => box?.w ?? 0))
  const maxH = Math.max(1, ...boxes.map(box => box?.h ?? 0))
  const fit = Math.min(cellW / maxW, cellH / maxH)
  return fit >= 1 ? Math.max(1, Math.floor(fit)) : fit
}

/** Nearest-centre resampling keeps hard pixel edges. */
function drawFrame(source: ImageData, box: Box, scale: number, out: ImageData, left: number, bottom: number) {
  const w = Math.max(1, Math.min(Math.round(box.w * scale), out.width))
  const h = Math.max(1, Math.min(Math.round(box.h * scale), out.height))
  const top = bottom - h
  for (let ty = 0; ty < h; ty++) {
    const sy = box.y + Math.min(box.h - 1, Math.floor((ty + 0.5) * box.h / h))
    for (let tx = 0; tx < w; tx++) {
      const sx = box.x + Math.min(box.w - 1, Math.floor((tx + 0.5) * box.w / w))
      const s = (sy * source.width + sx) * 4, d = ((top + ty) * out.width + left + tx) * 4
      out.data.set(source.data.subarray(s, s + 4), d)
    }
  }
}

export function fitToGrid(source: ImageData, format: Pick<RpgSheetFormat, 'cols' | 'rows' | 'cellW' | 'cellH'>): { image: ImageData; emptyCells: number[]; scale: number } {
  const { cols, rows, cellW, cellH } = format
  const boxes: (Box | undefined)[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * source.width / cols), x1 = Math.floor((col + 1) * source.width / cols)
      const y0 = Math.floor(row * source.height / rows), y1 = Math.floor((row + 1) * source.height / rows)
      boxes.push(cellBox(source, x0, y0, x1, y1))
    }
  }
  const scale = sharedScale(boxes, cellW, cellH)
  const image = new ImageData(cols * cellW, rows * cellH)
  const emptyCells: number[] = []
  boxes.forEach((box, index) => {
    if (!box) { emptyCells.push(index); return }
    const col = index % cols, row = Math.floor(index / cols)
    const w = Math.min(Math.round(box.w * scale), cellW)
    drawFrame(source, box, scale, image, col * cellW + Math.floor((cellW - w) / 2), (row + 1) * cellH)
  })
  return { image, emptyCells, scale }
}

async function encode(image: ImageData): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png'))
}

async function readPixels(file: File): Promise<ImageData> {
  const bitmap = await decodeBoundedRaster(file, MAX_INPUT_BYTES, MAX_PIXELS)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

async function processBattler(file: File): Promise<ProcessedSheet> {
  let sheet: Awaited<ReturnType<typeof prepareBattler>>
  try { sheet = await prepareBattler(file) } catch { sheet = await prepareBattler(file, { clearBackground: true }) }
  return { png: sheet.png, width: 576, height: 384, emptyCells: [], scale: 576 / sheet.width }
}

export async function processRpgSheet(file: File, format: RpgSheetFormat, tolerance = 24): Promise<ProcessedSheet> {
  if (format.battler) return processBattler(file)
  const pixels = await readPixels(file)
  if (pixels.width < format.cols || pixels.height < format.rows) throw new Error('The image is smaller than the template grid.')
  const cleared = removeEdgeBackground(pixels, tolerance)
  const { image, emptyCells, scale } = fitToGrid(cleared, format)
  if (emptyCells.length === format.cols * format.rows) throw new Error('No character pixels were found after removing the background.')
  return { png: await encode(image), width: image.width, height: image.height, emptyCells, scale }
}
