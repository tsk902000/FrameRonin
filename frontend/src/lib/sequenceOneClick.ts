import { cleanEdges, defaultEdgeCleanup } from './edgeCleanup'
import { applyHd2dCutout, borderTone } from './hd2dCutout'
import { decodeBoundedRaster } from './rasterDimensions'
import { quantizeFrames } from './sequencePalette'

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

/** Alpha at or above this becomes opaque when the shared palette is applied; the rest becomes transparent. */
const ALPHA_THRESHOLD = 128

/**
 * Auto-processes a generated sheet: detect the backdrop, key it out per cell, clean the silhouette
 * edge (the Free Sequence 'Clean edge colors' defaults), then quantize every frame against one shared
 * palette with binary alpha. The input file is never modified.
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
    processCells(ctx, cells, (cell) => cleanEdges(cell, defaultEdgeCleanup))
    await step('quantize')
    // One image holds every frame, so the palette is shared across the sequence.
    const [quantized] = quantizeFrames([ctx.getImageData(0, 0, canvas.width, canvas.height)],
      { colors: settings.colors, binarizeAlpha: true, alphaThreshold: ALPHA_THRESHOLD })
    ctx.putImageData(quantized, 0, 0)
    await step('encode')
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'))
    signal?.throwIfAborted()
    return { file: new File([blob], file.name.replace(/\.[^.]+$/, '') + '-auto.png', { type: 'image/png' }), background }
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 1
  }
}
