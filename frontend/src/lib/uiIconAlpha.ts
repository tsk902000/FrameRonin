import { decodeBoundedRaster } from './rasterDimensions'
import { requestLocalMatte } from './localMatte'
import { REFERENCE_MAX_BYTES, REFERENCE_MAX_PIXELS, REFERENCE_TYPES } from './uiIconStudio'

/** Generated results above these bounds are rejected before a canvas is allocated. */
export const RESULT_MAX_BYTES = 32 * 1024 * 1024
export const RESULT_MAX_PIXELS = 20_000_000
export const DEFAULT_MATTE_TOLERANCE = 32

export type UiIconImageCode = 'type' | 'size' | 'decode' | 'canvas' | 'encode' | 'corners' | 'nothingCleared' | 'tolerance'

export class UiIconImageError extends Error {
  readonly code: UiIconImageCode
  constructor(code: UiIconImageCode) {
    super(code)
    this.code = code
  }
}

export interface AnalyzedImage {
  blob: Blob
  width: number
  height: number
  hasTransparency: boolean
}

export interface ReferenceImage {
  file: File
  width: number
  height: number
}

interface Raster {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  pixels: ImageData
}

async function decodeChecked(file: File, maxBytes: number, maxPixels: number) {
  try {
    return await decodeBoundedRaster(file, maxBytes, maxPixels)
  } catch {
    throw new UiIconImageError('decode')
  }
}

/** Validate a reference screenshot or style image: PNG/JPEG/WebP, at most 5 MiB and 20 MP. */
export async function readReference(file: File): Promise<ReferenceImage> {
  if (!REFERENCE_TYPES.includes(file.type)) throw new UiIconImageError('type')
  if (!file.size || file.size > REFERENCE_MAX_BYTES) throw new UiIconImageError('size')
  const bitmap = await decodeChecked(file, REFERENCE_MAX_BYTES, REFERENCE_MAX_PIXELS)
  const { width, height } = bitmap
  bitmap.close()
  return { file, width, height }
}

async function rasterize(blob: Blob): Promise<Raster> {
  const type = blob.type || 'image/png'
  if (!REFERENCE_TYPES.includes(type)) throw new UiIconImageError('type')
  if (!blob.size || blob.size > RESULT_MAX_BYTES) throw new UiIconImageError('size')
  const bitmap = await decodeChecked(new File([blob], 'result', { type }), RESULT_MAX_BYTES, RESULT_MAX_PIXELS)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new UiIconImageError('canvas')
    context.drawImage(bitmap, 0, 0)
    return { canvas, context, pixels: context.getImageData(0, 0, canvas.width, canvas.height) }
  } finally {
    bitmap.close()
  }
}

function encodePng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new UiIconImageError('encode')), 'image/png'))
}

/** True when any pixel has alpha below 255. */
export function hasTransparentPixel(pixels: Uint8ClampedArray): boolean {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) return true
  return false
}

/** Decode any supported raster, scan its alpha channel and re-encode it as PNG. */
export async function analyzeImage(blob: Blob): Promise<AnalyzedImage> {
  const { canvas, pixels } = await rasterize(blob)
  const png = await encodePng(canvas)
  return { blob: png, width: canvas.width, height: canvas.height, hasTransparency: hasTransparentPixel(pixels.data) }
}

function closeColour(pixels: Uint8ClampedArray, a: number, b: number, limit: number) {
  const dr = pixels[a] - pixels[b], dg = pixels[a + 1] - pixels[b + 1], db = pixels[a + 2] - pixels[b + 2]
  return dr * dr + dg * dg + db * db <= limit
}

/** Pick the corner colour shared by at least two corners, or fail when the backdrop is not uniform. */
function backgroundCorner(pixels: Uint8ClampedArray, width: number, height: number, limit: number) {
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map(index => index * 4)
  const scored = corners.map(corner => ({
    corner,
    votes: corners.filter(other => closeColour(pixels, corner, other, limit)).length,
  }))
  const best = scored.reduce((top, item) => item.votes > top.votes ? item : top)
  if (best.votes < 2) throw new UiIconImageError('corners')
  return best.corner
}

export interface CornerMatteResult {
  pixels: Uint8ClampedArray<ArrayBuffer>
  cleared: number
}

/**
 * Clear the backdrop connected to the image border whose colour matches the corners.
 * Interior pixels of the same colour that do not touch that region are kept. Returns a new buffer.
 */
export function cornerMatte(source: Uint8ClampedArray, width: number, height: number, tolerance: number): CornerMatteResult {
  if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 255) throw new UiIconImageError('tolerance')
  if (width < 1 || height < 1 || source.length !== width * height * 4) throw new UiIconImageError('decode')
  const limit = tolerance * tolerance
  const reference = backgroundCorner(source, width, height, limit)
  const pixels = new Uint8ClampedArray(source)
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let tail = 0
  const visit = (index: number) => {
    if (visited[index]) return
    const offset = index * 4
    if (source[offset + 3] !== 0 && !closeColour(source, offset, reference, limit)) return
    visited[index] = 1
    queue[tail++] = index
  }
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1) }
  for (let head = 0; head < tail; head++) {
    const index = queue[head], x = index % width
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index < (height - 1) * width) visit(index + width)
  }
  let cleared = 0
  for (let i = 0; i < tail; i++) {
    const offset = queue[i] * 4 + 3
    if (pixels[offset] !== 0) cleared++
    pixels[offset] = 0
  }
  return { pixels, cleared }
}

/** One-click fallback for an opaque result: remove the corner-coloured backdrop locally. */
export async function matteCorners(blob: Blob, tolerance: number): Promise<AnalyzedImage> {
  const { canvas, context, pixels } = await rasterize(blob)
  const result = cornerMatte(pixels.data, canvas.width, canvas.height, tolerance)
  if (!result.cleared) throw new UiIconImageError('nothingCleared')
  context.putImageData(new ImageData(result.pixels, canvas.width, canvas.height), 0, 0)
  const png = await encodePng(canvas)
  return { blob: png, width: canvas.width, height: canvas.height, hasTransparency: true }
}

/** Second fallback: the backend's local U²-Net cutout (localhost with the model installed). */
export async function matteWithLocalAi(blob: Blob, signal?: AbortSignal): Promise<AnalyzedImage> {
  return analyzeImage(await requestLocalMatte(blob, signal))
}
