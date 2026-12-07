import { MAX_ERASE_HISTORY_STEPS } from '../../lib/maxEraseHistory'
import { maxMotionData } from '../../lib/maxMotion'
import type { MotionData } from '../../lib/npcMotion'

export const VIEWER_ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 6, 8] as const
export const FPS_PRESETS = [4, 6, 8, 12, 16] as const
export const BACKGROUND_PRESETS = ['#000000', '#ffffff', '#808080', '#22c55e', '#60a5fa', '#f472b6'] as const
/** Undo steps the viewer keeps (and, for the single Max result, saves in browser storage). */
export const MAX_ERASE_UNDO = MAX_ERASE_HISTORY_STEPS
export const CELL = 64

const BACKGROUND_KEY = 'frameronin-max-viewer-background'

export function loadViewerBackground(): string {
  try {
    const value = localStorage.getItem(BACKGROUND_KEY)
    if (value && /^#[0-9a-f]{6}$/i.test(value)) return value
  } catch { /* Storage may be unavailable. */ }
  return BACKGROUND_PRESETS[2]
}

export function saveViewerBackground(value: string): void {
  try { localStorage.setItem(BACKGROUND_KEY, value) } catch { /* Preview colour is only a convenience. */ }
}

/** Next preset step above (direction 1) or below (-1) `current`, or `current` at the ends. */
export function stepZoom(current: number, direction: 1 | -1, fit: number): number {
  const steps = [...new Set([...VIEWER_ZOOMS, fit])].sort((a, b) => a - b)
  const next = direction > 0 ? steps.find(step => step > current + 0.001) : [...steps].reverse().find(step => step < current - 0.001)
  return next ?? current
}

export interface ViewerFrame {
  x: number
  y: number
  width: number
  height: number
  /** Seconds this frame stays on screen; frames without it follow the frame-rate preset. */
  duration?: number
}

export interface ViewerClip {
  label: string
  /** Pixel rectangles of each frame inside the sheet. */
  frames: ViewerFrame[]
}

/** Standard Max+1 / Max+2 action clips for a sheet size, or none for other sizes. */
export function viewerClips(width: number, height: number): ViewerClip[] {
  try {
    return maxMotionData(width, height).animations.map(clip => ({
      label: clip.label, frames: clip.frames.map(({ x, y }) => ({ x, y, width: CELL, height: CELL })),
    }))
  } catch { return [] }
}

/** Clips with per-frame rectangles and durations from animation data (e.g. a Full Action 2000 result). */
export function timedClips(data: MotionData): ViewerClip[] {
  return data.animations.map(clip => ({ label: clip.label, frames: clip.frames.map(frame => ({ ...frame })) }))
}

/** Pixels that must differ from the cell's corner before a frame counts as drawn (ignores stray specks). */
const MIN_CONTENT_PIXELS = 6

/** True when the rectangle holds a drawing: enough pixels differ from its top-left pixel, whether the background is transparent or a flat colour. */
export function frameHasContent(image: ImageData, frame: ViewerFrame): boolean {
  const x0 = Math.max(0, frame.x), y0 = Math.max(0, frame.y)
  const x1 = Math.min(image.width, frame.x + frame.width), y1 = Math.min(image.height, frame.y + frame.height)
  if (x1 <= x0 || y1 <= y0) return false
  const d = image.data
  const base = (y0 * image.width + x0) * 4
  let differing = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * image.width + x) * 4
    const alphaGap = Math.abs(d[i + 3]! - d[base + 3]!)
    const colourGap = d[i + 3]! >= 128 && d[base + 3]! >= 128
      ? Math.abs(d[i]! - d[base]!) + Math.abs(d[i + 1]! - d[base + 1]!) + Math.abs(d[i + 2]! - d[base + 2]!) : 0
    if ((alphaGap >= 128 || colourGap > 48) && ++differing >= MIN_CONTENT_PIXELS) return true
  }
  return false
}

/** Clips without their empty cells; clips with no drawn frame at all are left out. */
export function withoutBlankFrames(clips: readonly ViewerClip[], image: ImageData): ViewerClip[] {
  return clips.map(clip => ({ ...clip, frames: clip.frames.filter(frame => frameHasContent(image, frame)) }))
    .filter(clip => clip.frames.length > 0)
}

/** Frame `tick` of one clip, or of all clips played back to back when `clip` is null. */
export function clipFrame(clips: readonly ViewerClip[], clip: number | null, tick: number): ({ clip: number } & ViewerFrame) | null {
  if (!clips.length) return null
  if (clip !== null && clips[clip]) {
    const frames = clips[clip]!.frames
    return { clip, ...frames[tick % frames.length]! }
  }
  const total = clips.reduce((sum, item) => sum + item.frames.length, 0)
  let left = tick % total
  for (let index = 0; index < clips.length; index++) {
    const frames = clips[index]!.frames
    if (left < frames.length) return { clip: index, ...frames[left]! }
    left -= frames.length
  }
  return null
}
