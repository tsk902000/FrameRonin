import { decodeMotionGif, parseMotionGif, type ParsedMotionGif, type SequenceFrame } from './sequenceFrames'
import { balancedColumns } from './sequenceGrid'

/** Motion reference limits for Free Sequence GIF mode. */
export const MOTION_GIF_LIMITS = { bytes: 8 * 1024 * 1024, minFrames: 2, maxFrames: 240, maxSide: 1024 } as const
/** Generated sequences follow the GIF up to this many frames; longer GIFs are sampled evenly. */
export const MOTION_FRAME_CAP = 56
/** Pixels shared by the kept frames and the motion guide atlas built from them. */
const MOTION_PIXEL_BUDGET = 32_000_000

export interface MotionReference {
  name: string
  frames: SequenceFrame[]
  /** Frame count before even sampling. */
  sourceCount: number
  /** Frame count chosen on load (sampled and rounded to a balanced grid); the sequence frame count is set to it. */
  matchedCount: number
}

export class MotionReferenceError extends Error {}

function validateMotionShape(count: number, width: number, height: number): void {
  const { minFrames, maxFrames, maxSide } = MOTION_GIF_LIMITS
  if (count < minFrames || count > maxFrames) throw new MotionReferenceError(`frames ${count}`)
  if (width > maxSide || height > maxSide) throw new MotionReferenceError(`${width} × ${height}`)
}

export function validateMotionFrames(frames: readonly SequenceFrame[]): void {
  validateMotionShape(frames.length, frames[0]?.canvas.width ?? 0, frames[0]?.canvas.height ?? 0)
}

/** Cells in the motion guide atlas (`sequenceAtlas` uses ceil(sqrt(n)) columns). */
function guideCells(count: number): number {
  const columns = Math.ceil(Math.sqrt(count))
  return columns * Math.ceil(count / columns)
}

/**
 * Frames to keep from a motion of `sourceCount` frames: at most MOTION_FRAME_CAP, within the pixel
 * budget, and rounded down to a count whose sheet has a balanced grid instead of one tall column.
 */
export function motionFrameTarget(sourceCount: number, width: number, height: number): number {
  let count = Math.min(sourceCount, MOTION_FRAME_CAP)
  while (count > MOTION_GIF_LIMITS.minFrames
    && (balancedColumns(count) === undefined || width * height * guideCells(count) > MOTION_PIXEL_BUDGET)) count--
  return count
}

/** Indices of `count` evenly spaced frames out of `total`. */
function sampleIndices(total: number, count: number): number[] {
  return Array.from({ length: Math.min(total, count) }, (_, i) => Math.floor(i * total / Math.min(total, count)))
}

function sampledDelay(totalDelay: number, count: number): number {
  return Math.max(10, Math.round(totalDelay / count / 10) * 10)
}

/** Picks `count` evenly spaced frames and spreads the total duration across them. */
export function sampleFrames(frames: readonly SequenceFrame[], count: number): SequenceFrame[] {
  if (frames.length <= count) return [...frames]
  const delay = sampledDelay(frames.reduce((sum, frame) => sum + frame.delay, 0), count)
  return sampleIndices(frames.length, count).map((index) => ({ ...frames[index], delay }))
}

export function adoptMotionFrames(name: string, frames: readonly SequenceFrame[]): MotionReference {
  validateMotionFrames(frames)
  const { width, height } = frames[0].canvas
  const target = motionFrameTarget(frames.length, width, height)
  return { name, frames: sampleFrames(frames, target), sourceCount: frames.length, matchedCount: target }
}

export async function readMotionReference(file: File): Promise<MotionReference> {
  if (file.size === 0 || file.size > MOTION_GIF_LIMITS.bytes) throw new MotionReferenceError('8 MB')
  const bytes = await file.arrayBuffer()
  let parsed: ParsedMotionGif
  try { parsed = parseMotionGif(bytes) } catch { throw new MotionReferenceError('GIF') }
  const { images, width, height } = parsed
  validateMotionShape(images.length, width, height)
  // Decode only the frames that will be kept, so long GIFs stay within the pixel budget.
  const target = motionFrameTarget(images.length, width, height)
  const { frames, totalDelay } = decodeMotionGif(parsed, MOTION_GIF_LIMITS.maxFrames, new Set(sampleIndices(images.length, target)))
  const reference = { name: file.name, sourceCount: images.length, matchedCount: target }
  if (target >= images.length) return { ...reference, frames }
  const delay = sampledDelay(totalDelay, target)
  return { ...reference, frames: frames.map((frame) => ({ ...frame, delay })) }
}
