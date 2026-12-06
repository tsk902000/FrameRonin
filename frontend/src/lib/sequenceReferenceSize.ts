import { decodeBoundedRaster, rasterDimensions } from './rasterDimensions'

/** Free Sequence references above this longest edge get a downscale suggestion. */
export const REFERENCE_EDGE_LIMIT = 512
const MAX_DECODE_BYTES = 20 * 1024 * 1024
const MAX_DECODE_PIXELS = 64_000_000

export interface PixelSize {
  width: number
  height: number
}

/** Proportional size with the longest edge at most `limit`, or null when the image already fits. */
export function downscaleTarget({ width, height }: PixelSize, limit = REFERENCE_EDGE_LIMIT): PixelSize | null {
  const longest = Math.max(width, height)
  if (!width || !height || longest <= limit) return null
  const ratio = limit / longest
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) }
}

/** Reads the pixel size from the file header without decoding the image. */
export async function referenceSize(file: File): Promise<PixelSize> {
  const { width, height } = rasterDimensions(await file.arrayBuffer(), file.type)
  return { width, height }
}

/**
 * Proportional downscale to a PNG with the longest edge at `limit` (sized from the decoded, EXIF-oriented
 * image). Hard edges (pixel art) use nearest-neighbour sampling; otherwise high-quality smoothing.
 */
export async function downscaleReference(file: File, hardEdges: boolean, limit = REFERENCE_EDGE_LIMIT): Promise<File> {
  const bitmap = await decodeBoundedRaster(file, MAX_DECODE_BYTES, MAX_DECODE_PIXELS)
  try {
    const target = downscaleTarget({ width: bitmap.width, height: bitmap.height }, limit)
    if (!target) return file
    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is unavailable')
    context.imageSmoothingEnabled = !hardEdges
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, target.width, target.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG encoding failed')
    const base = file.name.replace(/\.[^.]+$/, '') || 'reference'
    return new File([blob], `${base}-${target.width}x${target.height}.png`, { type: 'image/png' })
  } finally {
    bitmap.close()
  }
}
