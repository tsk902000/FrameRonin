/**
 * Loop-point finder for extracted video frames: every frame is reduced to a small grayscale
 * fingerprint with its mean brightness removed, then matched to the other frame with the smallest
 * mean absolute difference.
 */
export const FINGERPRINT_SIDE = 32
/** Frames at most this many positions apart are skipped when "ignore neighbours" is on. */
export const NEIGHBOUR_WINDOW = 4

export interface SimilarMatch {
  /** Index of the most similar other frame. */
  match: number
  /** Mean absolute grayscale difference (0–255) after brightness removal. */
  distance: number
  /** 0–100 similarity read-out. */
  percent: number
  /** Connected component of the frame→match graph; frames sharing a group are drawn in one colour. */
  group: number
}

/** Grayscale (Rec. 601 luma) samples with the mean subtracted. */
export function fingerprint(image: ImageData): Float32Array {
  const { width, height, data } = image
  const out = new Float32Array(width * height)
  let sum = 0
  for (let p = 0; p < out.length; p++) {
    const i = p * 4
    const luma = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!
    out[p] = luma
    sum += luma
  }
  const mean = sum / Math.max(1, out.length)
  for (let p = 0; p < out.length; p++) out[p] = out[p]! - mean
  return out
}

/** Decodes a frame and returns its fingerprint at FINGERPRINT_SIDE². */
export async function frameFingerprint(blob: Blob): Promise<Float32Array> {
  const bitmap = await createImageBitmap(blob, { resizeWidth: FINGERPRINT_SIDE, resizeHeight: FINGERPRINT_SIDE, resizeQuality: 'medium' })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = FINGERPRINT_SIDE
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    return fingerprint(context.getImageData(0, 0, FINGERPRINT_SIDE, FINGERPRINT_SIDE))
  } finally { bitmap.close() }
}

function meanAbsolute(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!)
  return sum / Math.max(1, a.length)
}

function nearest(prints: readonly Float32Array[], index: number, skip: (other: number) => boolean): { match: number; distance: number } | null {
  let best: { match: number; distance: number } | null = null
  for (let other = 0; other < prints.length; other++) {
    if (other === index || skip(other)) continue
    const distance = meanAbsolute(prints[index]!, prints[other]!)
    if (!best || distance < best.distance) best = { match: other, distance }
  }
  return best
}

/** Union-find labels of the undirected frame→best-match graph, numbered in first-seen order. */
function groups(matches: readonly number[]): number[] {
  const parent = matches.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)))
  matches.forEach((match, i) => { parent[root(i)] = root(match) })
  const labels = new Map<number, number>()
  return matches.map((_, i) => {
    const r = root(i)
    if (!labels.has(r)) labels.set(r, labels.size)
    return labels.get(r)!
  })
}

/**
 * Most similar other frame for each fingerprint. With `ignoreNeighbours`, candidates within
 * NEIGHBOUR_WINDOW positions are skipped unless nothing else is left.
 */
export function similarFrames(prints: readonly Float32Array[], ignoreNeighbours: boolean): SimilarMatch[] {
  if (prints.length < 2) throw new Error('Need at least 2 frames')
  const best = prints.map((_, index) => {
    const far = ignoreNeighbours ? nearest(prints, index, other => Math.abs(other - index) <= NEIGHBOUR_WINDOW) : null
    return far ?? nearest(prints, index, () => false)!
  })
  const labels = groups(best.map(b => b.match))
  return best.map(({ match, distance }, index) => ({
    match, distance, group: labels[index]!, percent: Math.max(0, Math.min(100, Math.round(100 - (distance / 64) * 100))),
  }))
}

/** Selection that keeps only the frames from `index` to `match` inclusive (in either order). */
export function spanSelection(total: number, index: number, match: number): boolean[] {
  const low = Math.min(index, match), high = Math.max(index, match)
  return Array.from({ length: total }, (_, i) => i >= low && i <= high)
}

const GROUP_COLORS = ['#a63d2e', '#2f6f9f', '#3f7d3a', '#8a5a9f', '#b8860b', '#1f8a8a', '#c0577a', '#5c6b2e'] as const

export function groupColor(group: number): string {
  return GROUP_COLORS[group % GROUP_COLORS.length]!
}
