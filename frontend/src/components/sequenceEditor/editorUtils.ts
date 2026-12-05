import type { SequenceFrame } from '../../lib/sequenceFrames'

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const
export const ZOOM_STEPS = [0.25, 0.5, 1, 2, 3, 4, 6, 8] as const
export const MAX_HISTORY = 10
/** Undo snapshots beyond this many pixels in total are dropped (oldest first); the newest is always kept. */
export const HISTORY_PIXEL_BUDGET = 32_000_000

const framePixels = (frames: readonly SequenceFrame[]) => frames.reduce((sum, frame) => sum + frame.canvas.width * frame.canvas.height, 0)

export function trimHistory(entries: readonly SequenceFrame[][]): SequenceFrame[][] {
  let kept = entries.slice(-MAX_HISTORY)
  while (kept.length > 1 && kept.reduce((sum, list) => sum + framePixels(list), 0) > HISTORY_PIXEL_BUDGET) kept = kept.slice(1)
  return kept
}

const BACKDROP_KEY = 'frameronin-sequence-preview-backdrop'

export interface Backdrop {
  kind: 'checker' | 'solid'
  color: string
}

export function loadBackdrop(): Backdrop {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(BACKDROP_KEY) ?? 'null')
    if (value && typeof value === 'object' && 'kind' in value && 'color' in value) {
      const { kind, color } = value as Record<string, unknown>
      if ((kind === 'checker' || kind === 'solid') && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return { kind, color }
    }
  } catch { /* Storage can be unavailable or hold an older value. */ }
  return { kind: 'checker', color: '#2c2520' }
}

export function saveBackdrop(value: Backdrop): void {
  try { localStorage.setItem(BACKDROP_KEY, JSON.stringify(value)) } catch { /* Preview colour is only a convenience. */ }
}

/** Largest zoom step that keeps the frame within `limit` px tall (at least the smallest step). */
export function fittingZoom(height: number, limit = 220): number {
  return [...ZOOM_STEPS].reverse().find(step => height * step <= limit) ?? ZOOM_STEPS[0]
}

export function frameAt(frames: readonly SequenceFrame[], index: number): SequenceFrame | undefined {
  return frames[Math.min(Math.max(0, index), frames.length - 1)]
}

export function errorText(prefix: string, cause: unknown): string {
  return prefix + (cause instanceof Error ? ' (' + cause.message + ')' : '')
}
