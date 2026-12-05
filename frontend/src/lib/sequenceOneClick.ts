import { quantizeLayer } from './fineEditor/layerOps'
import { applyHd2dCutout, borderTone } from './hd2dCutout'
import { decodeBoundedRaster } from './rasterDimensions'

export type OneClickStage = 'detect' | 'matte' | 'edges' | 'quantize' | 'encode'

export interface OneClickSettings {
  tolerance: number
  colors: number
}

export interface OneClickResult {
  file: File
  /** Detected backdrop, or null when the sheet was already transparent. */
  background: string | null
}

export const defaultOneClick: OneClickSettings = { tolerance: 40, colors: 64 }

interface Rect { x: number; y: number; width: number; height: number }

/** Same floor partition as readSequenceSheet, so cells line up with the extracted frames. */
export function cellRects(width: number, height: number, columns: number, rows: number): Rect[] {
  return Array.from({ length: columns * rows }, (_, i) => {
    const col = i % columns, row = Math.floor(i / columns)
    const x = Math.floor(col * width / columns), y = Math.floor(row * height / rows)
    return { x, y, width: Math.floor((col + 1) * width / columns) - x, height: Math.floor((row + 1) * height / rows) - y }
  })
}

function toHex(rgb: readonly number[]): string {
  return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')
}

/** Majority colour on every cell border, or null when most border pixels are already transparent. */
export function detectSheetBackground(image: ImageData, cells: readonly Rect[]): string | null {
  const samples: number[] = []
  const push = (x: number, y: number) => {
    const i = (y * image.width + x) * 4
    samples.push(image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3])
  }
  for (const cell of cells) {
    for (let x = cell.x; x < cell.x + cell.width; x++) { push(x, cell.y); push(x, cell.y + cell.height - 1) }
    for (let y = cell.y + 1; y < cell.y + cell.height - 1; y++) { push(cell.x, y); push(cell.x + cell.width - 1, y) }
  }
  const count = samples.length / 4
  let opaque = 0
  for (let i = 3; i < samples.length; i += 4) if (samples[i] >= 192) opaque++
  if (!count || opaque < count / 2) return null
  // A one-row strip makes borderTone sample every collected border pixel.
  return toHex(borderTone(new ImageData(new Uint8ClampedArray(samples), count, 1), '#ffffff'))
}

function rgbOf(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}

/**
 * Binarises alpha, drops isolated specks and backdrop-coloured fringe on the silhouette edge, and
 * recolours tinted edge pixels from their opaque interior neighbours. Outlines that differ from the
 * backdrop are left untouched.
 */
export function cleanFringe(image: ImageData, backdrop: readonly number[] | null, limit: number): ImageData {
  const { width: w, height: h } = image
  const data = new Uint8ClampedArray(image.data)
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= 128 ? 255 : 0
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] === 255
  const edge = (x: number, y: number) => solid(x, y) && !(solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1))
  const out = new Uint8ClampedArray(data)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!edge(x, y)) continue
    const i = (y * w + x) * 4
    let neighbours = 0, inner = 0
    const sum = [0, 0, 0]
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !solid(x + dx, y + dy)) continue
      neighbours++
      if (edge(x + dx, y + dy)) continue
      const j = ((y + dy) * w + x + dx) * 4
      sum[0] += data[j]; sum[1] += data[j + 1]; sum[2] += data[j + 2]
      inner++
    }
    const d = backdrop ? Math.hypot(data[i] - backdrop[0], data[i + 1] - backdrop[1], data[i + 2] - backdrop[2]) : Infinity
    if (!neighbours || d <= limit) out[i + 3] = 0
    else if (d <= limit * 2 && inner) for (let c = 0; c < 3; c++) out[i + c] = Math.round(sum[c] / inner)
  }
  return new ImageData(out, w, h)
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function processCells(ctx: CanvasRenderingContext2D, cells: readonly Rect[], fn: (cell: ImageData) => ImageData) {
  for (const cell of cells) {
    if (!cell.width || !cell.height) continue
    ctx.putImageData(fn(ctx.getImageData(cell.x, cell.y, cell.width, cell.height)), cell.x, cell.y)
  }
}

function matteCell(cell: ImageData, background: string, tolerance: number): ImageData {
  const copy = new ImageData(new Uint8ClampedArray(cell.data), cell.width, cell.height)
  applyHd2dCutout(copy, { background, autoColor: false, tolerance, connected: false, protectEyes: true, speckArea: 2 })
  return copy
}

/**
 * Auto-processes a generated sheet: detect the backdrop, key it out per cell, clean the silhouette
 * edge, then quantize every frame against one shared palette. The input file is never modified.
 */
export async function oneClickSheet(
  file: File, columns: number, rows: number, settings: OneClickSettings,
  onStage: (stage: OneClickStage) => void, signal?: AbortSignal,
): Promise<OneClickResult> {
  const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 32_000_000)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    const cells = cellRects(canvas.width, canvas.height, columns, rows)
    const step = async (stage: OneClickStage) => { onStage(stage); await tick(); signal?.throwIfAborted() }
    await step('detect')
    const background = detectSheetBackground(ctx.getImageData(0, 0, canvas.width, canvas.height), cells)
    await step('matte')
    if (background) processCells(ctx, cells, (cell) => matteCell(cell, background, settings.tolerance))
    await step('edges')
    const backdrop = background ? rgbOf(background) : null
    processCells(ctx, cells, (cell) => cleanFringe(cell, backdrop, settings.tolerance))
    await step('quantize')
    ctx.putImageData(quantizeLayer(ctx.getImageData(0, 0, canvas.width, canvas.height), settings.colors), 0, 0)
    await step('encode')
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'))
    signal?.throwIfAborted()
    return { file: new File([blob], file.name.replace(/\.[^.]+$/, '') + '-auto.png', { type: 'image/png' }), background }
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 1
  }
}
