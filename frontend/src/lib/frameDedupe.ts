/**
 * Finds animation frames that repeat, or horizontally mirror, an earlier frame. A reskin request can then leave those
 * cells blank and rebuild them from the generated frame afterwards, so repeated poses stay identical.
 */

/** Pixels of one frame in reading order (RGBA), with its size. */
export interface FramePixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Frame `target` is a copy of the earlier frame `from`, flipped left-right when `mirrored`. */
export interface FrameRepeat {
  target: number
  from: number
  mirrored: boolean
}

/** Raised when the browser cannot read or draw the pixels needed to skip or rebuild repeated frames. */
export class FrameDedupeError extends Error {
  readonly stage: 'detect' | 'rebuild'
  constructor(stage: 'detect' | 'rebuild', message: string) {
    super(message)
    this.stage = stage
  }
}

/** Alpha at or below this counts as empty, so faint stray pixels do not break a match. */
export const DEDUPE_ALPHA_FLOOR = 8
/** Frames with fewer visible pixels are never treated as repeats (blank cells repeat trivially). */
export const DEDUPE_MIN_VISIBLE = 4

/** Copy of the pixels with every near-transparent pixel cleared to 0,0,0,0. */
function normalized(frame: FramePixels): Uint8ClampedArray {
  const out = new Uint8ClampedArray(frame.data)
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] <= DEDUPE_ALPHA_FLOOR) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 0 }
  }
  return out
}

function flipped(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4, to = (y * width + width - 1 - x) * 4
      out[to] = data[from]; out[to + 1] = data[from + 1]; out[to + 2] = data[from + 2]; out[to + 3] = data[from + 3]
    }
  }
  return out
}

function visibleCount(data: Uint8ClampedArray): number {
  let count = 0
  for (let i = 3; i < data.length; i += 4) if (data[i]) count++
  return count
}

/** FNV-1a over size and pixels; matches are always confirmed pixel by pixel. */
function fingerprint(data: Uint8ClampedArray, width: number, height: number): string {
  let hash = 0x811c9dc5
  const mix = (byte: number) => { hash = Math.imul(hash ^ byte, 0x01000193) >>> 0 }
  mix(width & 255); mix(width >> 8); mix(height & 255); mix(height >> 8)
  for (let i = 0; i < data.length; i++) mix(data[i])
  return `${width}x${height}:${hash.toString(36)}`
}

function samePixels(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

interface KeptFrame { index: number; data: Uint8ClampedArray }

function findKept(kept: Map<string, KeptFrame[]>, data: Uint8ClampedArray, key: string): KeptFrame | undefined {
  return kept.get(key)?.find(frame => samePixels(frame.data, data))
}

/**
 * Every frame that exactly repeats or mirrors an earlier kept frame. The earliest frame of each group is always kept,
 * and repeats always point at a kept frame, so rebuilding never depends on another rebuilt frame.
 */
export function findFrameRepeats(frames: readonly FramePixels[]): FrameRepeat[] {
  const kept = new Map<string, KeptFrame[]>()
  const repeats: FrameRepeat[] = []
  frames.forEach((frame, index) => {
    const data = normalized(frame)
    if (visibleCount(data) < DEDUPE_MIN_VISIBLE) return
    const key = fingerprint(data, frame.width, frame.height)
    const same = findKept(kept, data, key)
    if (same) { repeats.push({ target: index, from: same.index, mirrored: false }); return }
    const mirror = flipped(data, frame.width, frame.height)
    const match = findKept(kept, mirror, fingerprint(mirror, frame.width, frame.height))
    if (match) { repeats.push({ target: index, from: match.index, mirrored: true }); return }
    kept.set(key, [...(kept.get(key) ?? []), { index, data }])
  })
  return repeats
}

/** 2D context for reading pixels, or a dedupe error when the browser refuses one. */
export function dedupeContext(canvas: HTMLCanvasElement, stage: 'detect' | 'rebuild'): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new FrameDedupeError(stage, 'Canvas 2D is unavailable.')
  return context
}

/** Read one rectangle of a canvas, reporting a browser refusal as a detection error. */
export function readFramePixels(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): FramePixels {
  try {
    return { width, height, data: context.getImageData(x, y, width, height).data }
  } catch (cause) {
    throw new FrameDedupeError('detect', cause instanceof Error ? cause.message : String(cause))
  }
}

/** Draw `source` into `target` at (x, y), flipped left-right when asked, without smoothing. */
export function drawFrame(target: CanvasRenderingContext2D, source: CanvasImageSource, x: number, y: number, width: number, height: number, mirrored: boolean): void {
  target.save()
  try {
    target.imageSmoothingEnabled = false
    target.clearRect(x, y, width, height)
    if (mirrored) {
      target.translate(x + width, y)
      target.scale(-1, 1)
      target.drawImage(source, 0, 0, width, height)
    } else {
      target.drawImage(source, x, y, width, height)
    }
  } finally {
    target.restore()
  }
}
