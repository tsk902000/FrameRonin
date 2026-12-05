import { getPerfectPixel, PERFECT_PIXEL_MAX_SIDE } from './perfectPixel/perfectPixel'

/** 'cells' keeps the grid cell count the detector found; 'matchCrop' scales back to the slice's own size. */
export type ScatterPerfectPixelMode = 'cells' | 'matchCrop'

export interface ScatterPerfectPixelSettings {
  enabled: boolean
  mode: ScatterPerfectPixelMode
  fixSquare: boolean
}

export interface SliceRect {
  x: number
  y: number
  w: number
  h: number
}

export const DEFAULT_SCATTER_PERFECT_PIXEL: ScatterPerfectPixelSettings = { enabled: false, mode: 'cells', fixSquare: true }

/** Smallest slice side the grid detector can work on. */
const MIN_SLICE_SIDE = 4

/** Nearest-neighbour resize, so the pixel grid stays crisp at any target size. */
export function scaleNearest(data: ImageData, width: number, height: number): ImageData {
  const targetW = Math.max(1, Math.round(width))
  const targetH = Math.max(1, Math.round(height))
  if (targetW === data.width && targetH === data.height) return data
  const out = new Uint8ClampedArray(targetW * targetH * 4)
  for (let y = 0; y < targetH; y += 1) {
    const sy = Math.min(data.height - 1, Math.floor(((y + 0.5) * data.height) / targetH))
    for (let x = 0; x < targetW; x += 1) {
      const sx = Math.min(data.width - 1, Math.floor(((x + 0.5) * data.width) / targetW))
      const from = (sy * data.width + sx) * 4
      out.set(data.data.subarray(from, from + 4), (y * targetW + x) * 4)
    }
  }
  return new ImageData(out, targetW, targetH)
}

/** Integer crop rectangle clamped to the source; null when it is too small or too large for Perfect Pixel. */
export function perfectPixelCropRect(rect: SliceRect, sourceW: number, sourceH: number): SliceRect | null {
  const x = Math.max(0, Math.round(rect.x))
  const y = Math.max(0, Math.round(rect.y))
  const w = Math.min(sourceW - x, Math.round(rect.w))
  const h = Math.min(sourceH - y, Math.round(rect.h))
  if (w < MIN_SLICE_SIDE || h < MIN_SLICE_SIDE) return null
  if (w > PERFECT_PIXEL_MAX_SIDE || h > PERFECT_PIXEL_MAX_SIDE) return null
  return { x, y, w, h }
}

/**
 * Runs Perfect Pixel on one slice of `source`. Returns null when the slice cannot be processed
 * (too small, too large, or no pixel grid detected), so the caller can fall back to the raw crop.
 */
export function perfectPixelSlice(source: HTMLCanvasElement, rect: SliceRect, settings: ScatterPerfectPixelSettings): ImageData | null {
  const crop = perfectPixelCropRect(rect, source.width, source.height)
  const ctx = source.getContext('2d', { willReadFrequently: true })
  if (!crop || !ctx) return null
  try {
    const result = getPerfectPixel(ctx.getImageData(crop.x, crop.y, crop.w, crop.h), { fixSquare: settings.fixSquare })
    return settings.mode === 'matchCrop' ? scaleNearest(result, crop.w, crop.h) : result
  } catch {
    return null
  }
}

/** Identifies one slice's geometry and settings, so stale results are never exported after a box moves. */
export function perfectPixelResultKey(rect: SliceRect & { id: string }, settings: ScatterPerfectPixelSettings): string {
  return [rect.id, Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h), settings.mode, settings.fixSquare ? 1 : 0].join(':')
}
