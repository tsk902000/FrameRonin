import { MAX_SOURCE_SIDE, SOURCE_LIMIT_BYTES, WIDE_RATIO } from './perfectDirections'
import { alphaBounds, canvasFile, cutoutBackdrop, IMAGE_TYPES, loadCanvas, opaqueCorner, scaleCanvas } from './spriteCanvas'

/** A validated source character for the simple mode. */
export interface DirectionSource {
  file: File
  name: string
  canvas: HTMLCanvasElement
  /** The top-left pixel is opaque, so the background was probably not removed. */
  opaque: boolean
  /** The visible character is wider than WIDE_RATIO of its height. */
  wide: boolean
  /** Longer than MAX_SOURCE_SIDE; a reduced copy is sent. */
  oversized: boolean
}

export async function readDirectionSource(file: File): Promise<DirectionSource> {
  if (!IMAGE_TYPES.includes(file.type) || !file.size || file.size > SOURCE_LIMIT_BYTES) throw new Error('invalid-source')
  const canvas = await loadCanvas(file, SOURCE_LIMIT_BYTES, 40_000_000)
  const bounds = alphaBounds(cutoutBackdrop(canvas))
  if (!bounds) throw new Error('invalid-source')
  return {
    file, name: file.name, canvas, opaque: opaqueCorner(canvas), wide: bounds.width / bounds.height > WIDE_RATIO,
    oversized: Math.max(canvas.width, canvas.height) > MAX_SOURCE_SIDE,
  }
}

export function reducedSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The canvas sent to the agent and placed in the centre: at most 512 px on its longer side. */
export function preparedSourceCanvas(source: DirectionSource, nonPixel: boolean): HTMLCanvasElement {
  if (!source.oversized) return source.canvas
  const size = reducedSize(source.canvas.width, source.canvas.height)
  return scaleCanvas(source.canvas, size.width, size.height, nonPixel)
}

export async function preparedSourceFile(source: DirectionSource, nonPixel: boolean): Promise<File> {
  if (!source.oversized) return source.file
  const base = source.name.replace(/\.[^.]+$/, '') || 'character'
  return canvasFile(preparedSourceCanvas(source, nonPixel), `${base}.png`)
}
