import { rasterDimensions } from '../rasterDimensions'
import { readMotionGifWithMetadata, readSequenceSheet } from '../sequenceFrames'
import {
  MAX_FILE_BYTES, MAX_FRAME_PIXELS, MAX_FRAME_SIDE, MAX_SOURCE_FRAMES, type ComposerFrame, type LayerSourceKind,
} from './model'

/** Reads GIFs, image sequences and sprite sheets into layer frames within the composer limits. */

const STILL_PATTERN = /\.(png|jpe?g|jfif|webp|bmp)$/i
/** Enough bytes for the PNG IHDR, a WebP header or the JPEG SOF after typical metadata. */
const HEADER_BYTES = 256 * 1024

export interface SheetOptions {
  cols: number
  rows: number
  /** Frames taken left → right, top → bottom. */
  count: number
}

export interface SourceRequest {
  kind: LayerSourceKind
  files: File[]
  /** Frame rate for sequences and sheets (GIFs keep their own delays). */
  fps: number
  sheet: SheetOptions
  /** Remaining pixel budget for all layers. */
  budget: number
}

export interface SourceResult {
  name: string
  frames: ComposerFrame[]
  pixels: number
}

function checkFrame(width: number, height: number): void {
  if (width < 1 || height < 1 || width > MAX_FRAME_SIDE || height > MAX_FRAME_SIDE || width * height > MAX_FRAME_PIXELS) throw new Error('FRAME_TOO_LARGE')
}

function checkFile(file: File): void {
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE')
}

function naturalSort(files: File[]): File[] {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }))
}

function delayFor(fps: number): number {
  return Math.max(10, Math.round(1000 / Math.min(50, Math.max(1, fps))))
}

/** Rejects oversized frames from the encoded header, before a decode can allocate them. */
async function checkEncodedFrame(file: File): Promise<void> {
  let size: { width: number; height: number }
  try {
    size = rasterDimensions(await file.slice(0, HEADER_BYTES).arrayBuffer(), file.type)
  } catch {
    return // Unknown or truncated headers (BMP, unusual JPEG layouts) are checked again after decoding.
  }
  checkFrame(size.width, size.height)
}

async function readStill(file: File): Promise<HTMLCanvasElement> {
  if (!STILL_PATTERN.test(file.name) && !/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) throw new Error('UNSUPPORTED_IMAGE')
  checkFile(file)
  await checkEncodedFrame(file)
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('UNSUPPORTED_IMAGE') })
  try {
    checkFrame(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    return canvas
  } finally {
    bitmap.close()
  }
}

async function readGif(file: File): Promise<ComposerFrame[]> {
  checkFile(file)
  const { frames } = await readMotionGifWithMetadata(file, MAX_SOURCE_FRAMES)
  if (frames.length) checkFrame(frames[0].canvas.width, frames[0].canvas.height)
  return frames.map((frame, i) => ({ canvas: frame.canvas, delay: Math.max(20, frame.delay || 100), name: `${file.name} #${i + 1}` }))
}

async function readSequence(files: File[], fps: number): Promise<ComposerFrame[]> {
  if (files.length > MAX_SOURCE_FRAMES) throw new Error('TOO_MANY_FRAMES')
  const frames: ComposerFrame[] = []
  for (const file of naturalSort(files)) frames.push({ canvas: await readStill(file), delay: delayFor(fps), name: file.name })
  return frames
}

async function readSheet(file: File, fps: number, sheet: SheetOptions): Promise<ComposerFrame[]> {
  if (!STILL_PATTERN.test(file.name) && !file.type.startsWith('image/')) throw new Error('UNSUPPORTED_IMAGE')
  checkFile(file)
  const count = Math.round(sheet.count)
  if (!Number.isInteger(sheet.cols) || !Number.isInteger(sheet.rows) || sheet.cols < 1 || sheet.rows < 1 || count < 1 || count > sheet.cols * sheet.rows || count > MAX_SOURCE_FRAMES) {
    throw new Error('INVALID_SHEET_GRID')
  }
  const cells = await readSequenceSheet(file, sheet.cols, sheet.rows)
  if (cells.length) checkFrame(cells[0].canvas.width, cells[0].canvas.height)
  return cells.slice(0, count).map((cell, i) => ({ canvas: cell.canvas, delay: delayFor(fps), name: `${file.name} #${i + 1}` }))
}

/** Reads one layer source. GIF requests must contain exactly one file. */
export async function readLayerSource(request: SourceRequest): Promise<SourceResult> {
  const [first] = request.files
  if (!first) throw new Error('NO_FILES')
  const frames = request.kind === 'gif'
    ? await readGif(first)
    : request.kind === 'sheet'
      ? await readSheet(first, request.fps, request.sheet)
      : await readSequence(request.files, request.fps)
  if (!frames.length || frames.length > MAX_SOURCE_FRAMES) throw new Error('TOO_MANY_FRAMES')
  const pixels = frames.reduce((sum, frame) => sum + frame.canvas.width * frame.canvas.height, 0)
  if (pixels > request.budget) throw new Error('PIXEL_BUDGET')
  return { name: first.name, frames, pixels }
}
