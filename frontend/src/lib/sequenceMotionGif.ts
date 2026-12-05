import { readMotionGifWithMetadata, type SequenceFrame } from './sequenceFrames'

/** Motion reference limits for Free Sequence GIF mode. */
export const MOTION_GIF_LIMITS = { bytes: 8 * 1024 * 1024, minFrames: 2, maxFrames: 240, maxSide: 1024 } as const
/** Generated sequences follow the GIF up to this many frames; longer GIFs are sampled evenly. */
export const MOTION_FRAME_CAP = 56

export interface MotionReference {
  name: string
  frames: SequenceFrame[]
  /** Frame count before even sampling. */
  sourceCount: number
}

export class MotionReferenceError extends Error {}

export function validateMotionFrames(frames: readonly SequenceFrame[]): void {
  const { minFrames, maxFrames, maxSide } = MOTION_GIF_LIMITS
  if (frames.length < minFrames || frames.length > maxFrames) throw new MotionReferenceError(`frames ${frames.length}`)
  const { width, height } = frames[0].canvas
  if (width > maxSide || height > maxSide) throw new MotionReferenceError(`${width} × ${height}`)
}

/** Picks `count` evenly spaced frames and spreads the total duration across them. */
export function sampleFrames(frames: readonly SequenceFrame[], count: number): SequenceFrame[] {
  if (frames.length <= count) return [...frames]
  const total = frames.reduce((sum, frame) => sum + frame.delay, 0)
  const delay = Math.max(10, Math.round(total / count / 10) * 10)
  return Array.from({ length: count }, (_, i) => ({ ...frames[Math.floor(i * frames.length / count)], delay }))
}

export function adoptMotionFrames(name: string, frames: readonly SequenceFrame[]): MotionReference {
  validateMotionFrames(frames)
  return { name, frames: sampleFrames(frames, MOTION_FRAME_CAP), sourceCount: frames.length }
}

export async function readMotionReference(file: File): Promise<MotionReference> {
  if (file.size === 0 || file.size > MOTION_GIF_LIMITS.bytes) throw new MotionReferenceError('8 MB')
  const { frames } = await readMotionGifWithMetadata(file, MOTION_GIF_LIMITS.maxFrames)
  return adoptMotionFrames(file.name, frames)
}
