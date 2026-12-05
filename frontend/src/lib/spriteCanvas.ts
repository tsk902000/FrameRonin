import { decodeBoundedRaster } from './rasterDimensions'
import { applyHd2dCutout } from './hd2dCutout'

/** Pixel rectangle inside a canvas. */
export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

export const IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp']

export function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas 2D is unavailable.')
  return context
}

/** Decodes a still image with byte and pixel limits, returning an owned canvas copy. */
export async function loadCanvas(file: Blob, maxBytes = 32 * 1024 * 1024, maxPixels = 40_000_000): Promise<HTMLCanvasElement> {
  const typed = file instanceof File ? file : new File([file], 'image.png', { type: file.type || 'image/png' })
  if (!IMAGE_TYPES.includes(typed.type)) throw new Error('Choose a PNG, JPEG or WebP image.')
  const bitmap = await decodeBoundedRaster(typed, maxBytes, maxPixels)
  try {
    const canvas = newCanvas(bitmap.width, bitmap.height)
    context2d(canvas).drawImage(bitmap, 0, 0)
    return canvas
  } finally {
    bitmap.close()
  }
}

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the PNG.')), type))
}

export async function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new File([await canvasBlob(canvas)], name, { type: 'image/png' })
}

/** Bounding box of pixels with alpha above the threshold, or null for an empty canvas. */
export function alphaBounds(canvas: HTMLCanvasElement, threshold = 0): PixelRect | null {
  const { width, height } = canvas
  const { data } = context2d(canvas).getImageData(0, 0, width, height)
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  return right < left ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

export function hasTransparency(canvas: HTMLCanvasElement): boolean {
  const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

export function cropCanvas(canvas: HTMLCanvasElement, rect: PixelRect): HTMLCanvasElement {
  const out = newCanvas(rect.width, rect.height)
  context2d(out).drawImage(canvas, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
  return out
}

export function scaleCanvas(canvas: HTMLCanvasElement, width: number, height: number, smooth = false): HTMLCanvasElement {
  const out = newCanvas(width, height)
  const context = context2d(out)
  context.imageSmoothingEnabled = smooth
  if (smooth) context.imageSmoothingQuality = 'high'
  context.drawImage(canvas, 0, 0, out.width, out.height)
  return out
}

export function flipCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const out = newCanvas(canvas.width, canvas.height)
  const context = context2d(out)
  context.translate(canvas.width, 0)
  context.scale(-1, 1)
  context.drawImage(canvas, 0, 0)
  return out
}

/** Integer cell boundaries that match readSequenceSheet and the Python split helper. */
export function cellRect(width: number, height: number, index: number, columns: number, rows: number): PixelRect {
  const column = index % columns
  const row = Math.floor(index / columns)
  const x = Math.floor(column * width / columns)
  const y = Math.floor(row * height / rows)
  return { x, y, width: Math.floor((column + 1) * width / columns) - x, height: Math.floor((row + 1) * height / rows) - y }
}

export function splitGrid(canvas: HTMLCanvasElement, columns: number, rows: number): HTMLCanvasElement[] {
  return Array.from({ length: columns * rows }, (_, index) => cropCanvas(canvas, cellRect(canvas.width, canvas.height, index, columns, rows)))
}

/** True when the top-left pixel is not fully transparent, which usually means the background was not removed. */
export function opaqueCorner(canvas: HTMLCanvasElement): boolean {
  return context2d(canvas).getImageData(0, 0, 1, 1).data[3] !== 0
}

/**
 * Removes a flat backdrop reachable from the border, so enclosed light details inside the outline survive.
 * Canvases that already contain transparency are returned unchanged.
 */
export function cutoutBackdrop(canvas: HTMLCanvasElement, tolerance = 36): HTMLCanvasElement {
  if (hasTransparency(canvas)) return canvas
  const out = newCanvas(canvas.width, canvas.height)
  const context = context2d(out)
  context.drawImage(canvas, 0, 0)
  const pixels = context.getImageData(0, 0, out.width, out.height)
  applyHd2dCutout(pixels, { background: '#ffffff', autoColor: true, tolerance, connected: true, protectEyes: true, speckArea: 4 })
  context.putImageData(pixels, 0, 0)
  return out
}

/** Scales by a whole-number factor for pixel art when enlarging, otherwise proportionally. */
export function scaleToHeight(canvas: HTMLCanvasElement, height: number, pixel: boolean): HTMLCanvasElement {
  if (canvas.height === height) return canvas
  let factor = height / canvas.height
  if (pixel && factor > 1) factor = Math.max(1, Math.round(factor))
  return scaleCanvas(canvas, Math.max(1, Math.round(canvas.width * factor)), Math.max(1, Math.round(canvas.height * factor)), !pixel)
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function errorText(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : String(cause)
}
