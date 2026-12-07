import { encodeSequenceGif, sequenceArchive, sequenceAtlas, type SequenceFrame } from '../../lib/sequenceFrames'

export type SequenceDownload = 'gif' | 'png' | 'zip'

export interface EncodedDownload {
  blob: Blob
  /** GIF frames that had more than 255 colours and were quantized although exact colours were asked for. */
  approximated: number
}

/** Encodes the exported frames as an animated GIF, a sheet PNG or a ZIP of frames plus timing. */
export async function sequenceDownload(format: SequenceDownload, frames: SequenceFrame[], columns: number, gifLoopCount?: number | null,
  exactColors = false): Promise<EncodedDownload> {
  if (format === 'gif') return encodeSequenceGif(frames, gifLoopCount === null ? -1 : gifLoopCount, { exactColors })
  const blob = format === 'png' ? await sequenceAtlas(frames, columns) : await sequenceArchive(frames, columns, gifLoopCount)
  return { blob, approximated: 0 }
}

const EXACT_GIF_KEY = 'spritebook-sequence-exact-gif'

/** Remembered 'keep original colours' choice for GIF downloads; on unless turned off. */
export function loadExactGif(): boolean {
  try { return localStorage.getItem(EXACT_GIF_KEY) !== 'off' } catch { return true }
}

export function saveExactGif(value: boolean): void {
  try { localStorage.setItem(EXACT_GIF_KEY, value ? 'on' : 'off') } catch { /* The choice is only a convenience. */ }
}

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const
export const ZOOM_STEPS = [0.25, 0.5, 1, 2, 3, 4, 6, 8] as const
export const MAX_HISTORY = 10
/** Undo snapshots beyond this many pixels in total are dropped (oldest first); the newest is always kept. */
export const HISTORY_PIXEL_BUDGET = 32_000_000

/** Pixels held by the snapshots; canvases shared between snapshots (reorder, delay edits) count once. */
function historyPixels(entries: readonly (readonly SequenceFrame[])[]): number {
  const seen = new Set<HTMLCanvasElement>()
  let sum = 0
  for (const list of entries) {
    for (const { canvas } of list) {
      if (seen.has(canvas)) continue
      seen.add(canvas)
      sum += canvas.width * canvas.height
    }
  }
  return sum
}

export function trimHistory(entries: readonly SequenceFrame[][]): SequenceFrame[][] {
  let kept = entries.slice(-MAX_HISTORY)
  while (kept.length > 1 && historyPixels(kept) > HISTORY_PIXEL_BUDGET) kept = kept.slice(1)
  return kept
}

const BACKDROP_KEY = 'spritebook-sequence-preview-backdrop'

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
