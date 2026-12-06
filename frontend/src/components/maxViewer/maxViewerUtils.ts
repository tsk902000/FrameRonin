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
