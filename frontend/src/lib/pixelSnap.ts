/**
 * Grid snapping for upscaled or AI-generated pixel art ("Super Perfect Pixel").
 * Original implementation of the PixelSnap idea: quantize colours, measure where colour labels change
 * along each axis, estimate the cell pitch from the spacing of those boundaries, then walk the image
 * placing cuts that snap to nearby boundaries so drift and gaps between characters do not accumulate.
 * Every cell becomes one output pixel coloured by the majority label inside it.
 */
import { packRgb } from './colorLab'

export interface PixelSnapOptions {
  /** Palette size used for quantization (2–256). */
  colors: number
  /** Exact output resolution; when omitted the cell pitch is detected automatically. */
  target?: { width: number; height: number } | null
  /** Fixed cell pitch in source pixels for auto mode (guide spacing); cuts still snap to nearby boundaries. */
  step?: number | null
}

export interface PixelSnapResult {
  image: ImageData
  cols: number
  rows: number
  cellWidth: number
  cellHeight: number
}

export const PIXEL_SNAP_MAX_SIDE = 4096
const ALPHA_CUTOFF = 128
const KMEANS_ROUNDS = 10
const SNAP_WINDOW = 0.35
const MIN_STEP = 2
const MIN_BOUNDARY = 1e-9

type Rgb = [number, number, number]

interface StepEstimate {
  step: number
  firstPeak: number
  /** Number of boundary spacings the pitch was averaged over. */
  samples: number
}

/** Bucket visible colours to 5 bits per channel; returns bucket means and pixel counts. */
export function colourBuckets(image: ImageData): { colors: Rgb[]; weights: number[] } {
  const sums = new Map<number, [number, number, number, number]>()
  const d = image.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < ALPHA_CUTOFF) continue
    const key = ((d[i]! >> 3) << 10) | ((d[i + 1]! >> 3) << 5) | (d[i + 2]! >> 3)
    const entry = sums.get(key)
    if (entry) {
      entry[0] += d[i]!
      entry[1] += d[i + 1]!
      entry[2] += d[i + 2]!
      entry[3]++
    } else sums.set(key, [d[i]!, d[i + 1]!, d[i + 2]!, 1])
  }
  const colors: Rgb[] = []
  const weights: number[] = []
  for (const [r, g, b, n] of sums.values()) {
    colors.push([r / n, g / n, b / n])
    weights.push(n)
  }
  return { colors, weights }
}

function dist2(a: Rgb, b: Rgb): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}

function nearest(color: Rgb, centroids: readonly Rgb[]): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < centroids.length; i++) {
    const d = dist2(color, centroids[i]!)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Exact visible colours when there are at most `limit` of them, otherwise null. */
function exactPalette(image: ImageData, limit: number): Rgb[] | null {
  const seen = new Set<number>()
  const d = image.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < ALPHA_CUTOFF) continue
    seen.add(packRgb(d[i]!, d[i + 1]!, d[i + 2]!))
    if (seen.size > limit) return null
  }
  return [...seen].map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255])
}

/** Deterministic weighted k-means: heaviest colour first, then farthest-point seeding. */
export function kmeansPalette(colors: readonly Rgb[], weights: readonly number[], k: number): Rgb[] {
  if (colors.length <= k) return colors.map((c) => [...c] as Rgb)
  const heaviest = weights.indexOf(Math.max(...weights))
  let centroids: Rgb[] = [[...colors[heaviest]!] as Rgb]
  const minD = colors.map((c) => dist2(c, centroids[0]!))
  while (centroids.length < k) {
    let pick = 0
    for (let i = 1; i < colors.length; i++) if (minD[i]! * Math.sqrt(weights[i]!) > minD[pick]! * Math.sqrt(weights[pick]!)) pick = i
    const next = [...colors[pick]!] as Rgb
    centroids = [...centroids, next]
    for (let i = 0; i < colors.length; i++) minD[i] = Math.min(minD[i]!, dist2(colors[i]!, next))
  }
  for (let round = 0; round < KMEANS_ROUNDS; round++) {
    const acc = centroids.map(() => [0, 0, 0, 0])
    colors.forEach((c, i) => {
      const a = acc[nearest(c, centroids)]!
      const w = weights[i]!
      a[0] += c[0] * w
      a[1] += c[1] * w
      a[2] += c[2] * w
      a[3] += w
    })
    centroids = centroids.map((old, i) => {
      const a = acc[i]!
      return a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] as Rgb : old
    })
  }
  return centroids
}

/** Label per pixel: centroid index, or -1 for transparent. */
function labelPixels(image: ImageData, centroids: readonly Rgb[]): Int16Array {
  const labels = new Int16Array(image.width * image.height)
  const cache = new Map<number, number>()
  const d = image.data
  for (let p = 0; p < labels.length; p++) {
    const i = p * 4
    if (d[i + 3]! < ALPHA_CUTOFF) {
      labels[p] = -1
      continue
    }
    const key = packRgb(d[i]!, d[i + 1]!, d[i + 2]!)
    let label = cache.get(key)
    if (label === undefined) {
      label = nearest([d[i]!, d[i + 1]!, d[i + 2]!], centroids)
      cache.set(key, label)
    }
    labels[p] = label
  }
  return labels
}

/** profile[x] = share of rows whose label changes between column x-1 and x (index 0 and length unused). */
export function boundaryProfiles(labels: Int16Array, w: number, h: number): { cols: Float64Array; rows: Float64Array } {
  const cols = new Float64Array(w + 1)
  const rows = new Float64Array(h + 1)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = labels[y * w + x]
      if (x > 0 && l !== labels[y * w + x - 1]) cols[x]! += 1 / h
      if (y > 0 && l !== labels[(y - 1) * w + x]) rows[y]! += 1 / w
    }
  }
  return { cols, rows }
}

function strongThreshold(profile: Float64Array): number {
  const sorted = [...profile].sort((a, b) => a - b)
  return 0.25 * (sorted[Math.floor(sorted.length * 0.95)] ?? 0)
}

function profilePeaks(profile: Float64Array, threshold: number): number[] {
  const peaks: number[] = []
  for (let i = 1; i < profile.length - 1; i++) {
    const v = profile[i]!
    if (v < threshold || v <= 0 || v < profile[i - 1]! || v <= profile[i + 1]!) continue
    if (peaks.length && i - peaks[peaks.length - 1]! < MIN_STEP) continue
    peaks.push(i)
  }
  return peaks
}

/** Median spacing of boundary peaks, refined to the mean of spacings near the median (allows fractional pitch). */
export function estimateStep(profile: Float64Array): StepEstimate | null {
  const peaks = profilePeaks(profile, strongThreshold(profile))
  if (peaks.length < 3) return null
  const gaps = peaks.slice(1).map((p, i) => p - peaks[i]!).sort((a, b) => a - b)
  const median = gaps[Math.floor(gaps.length / 2)]!
  const near = gaps.filter((g) => Math.abs(g - median) <= Math.max(1, median * 0.3))
  const step = near.reduce((s, g) => s + g, 0) / near.length
  return step >= MIN_STEP ? { step, firstPeak: peaks[0]!, samples: near.length } : null
}

/** Weakest profile value that still counts as a boundary; positive so empty regions never count as a snap. */
function weakThreshold(profile: Float64Array): number {
  return Math.max(strongThreshold(profile) * 0.5, MIN_BOUNDARY)
}

/** Strongest boundary within `radius` of `expected`; `snapped` is false when none reaches `weak`. */
function snapNear(profile: Float64Array, expected: number, radius: number, lo: number, hi: number, weak: number): { cut: number; snapped: boolean } {
  const center = Math.min(hi, Math.max(lo, Math.round(expected)))
  let best = center
  let bestValue = -1
  for (let i = Math.max(lo, center - radius); i <= Math.min(hi, center + radius); i++) {
    const v = profile[i]!
    if (v > bestValue || (v === bestValue && Math.abs(i - expected) < Math.abs(best - expected))) {
      best = i
      bestValue = v
    }
  }
  return bestValue >= weak ? { cut: best, snapped: true } : { cut: center, snapped: false }
}

/** First boundary in [from, to], or -1. */
function firstBoundary(profile: Float64Array, from: number, to: number, weak: number): number {
  for (let i = from; i <= to; i++) if (profile[i]! >= weak) return i
  return -1
}

/**
 * Auto mode: walk with the detected pitch, snapping each cut to the strongest nearby boundary.
 * The expected position keeps its fractional phase across cells without boundaries (transparent gutters),
 * re-anchors on every real snap, and re-phases on the first boundary met after an empty run.
 */
export function walkCuts(profile: Float64Array, length: number, step: number, firstPeak: number): number[] {
  const weak = weakThreshold(profile)
  const radius = Math.max(1, Math.round(step * SNAP_WINDOW))
  const cuts = [0]
  let anchor = 0
  let afterEmpty = false
  if (firstPeak < step * 0.65 && firstPeak >= 1) {
    cuts.push(firstPeak)
    anchor = firstPeak
  }
  while (anchor + step <= length - step * SNAP_WINDOW) {
    const last = cuts[cuts.length - 1]!
    const expected = anchor + step
    const peak = afterEmpty ? firstBoundary(profile, last + 1, Math.round(expected) - radius - 1, weak) : -1
    if (peak >= 0) {
      // Artwork starts off-phase after an empty run: round the gap to whole cells and restart from its edge.
      if (peak - last < step / 2 && cuts.length > 1) cuts[cuts.length - 1] = peak
      else cuts.push(peak)
      anchor = peak
      afterEmpty = false
      continue
    }
    const { cut, snapped } = snapNear(profile, expected, radius, last + 1, length - 1, weak)
    cuts.push(cut)
    anchor = snapped ? cut : expected
    afterEmpty = !snapped
  }
  return [...cuts, length]
}

/** Target mode: exactly `count` cells, each cut snapped within a small window around its even position. */
export function fixedCuts(profile: Float64Array, length: number, count: number): number[] {
  const step = length / count
  const radius = Math.max(0, Math.floor(step * 0.3))
  const weak = weakThreshold(profile)
  const cuts = [0]
  for (let i = 1; i < count; i++) {
    const lo = cuts[i - 1]! + 1
    const hi = length - (count - i)
    cuts.push(snapNear(profile, i * step, radius, lo, hi, weak).cut)
  }
  return [...cuts, length]
}

function resample(labels: Int16Array, centroids: readonly Rgb[], w: number, xCuts: number[], yCuts: number[]): ImageData {
  const cols = xCuts.length - 1
  const rows = yCuts.length - 1
  const out = new Uint8ClampedArray(cols * rows * 4)
  const counts = new Int32Array(centroids.length + 1)
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      counts.fill(0)
      for (let y = yCuts[cy]!; y < yCuts[cy + 1]!; y++) {
        for (let x = xCuts[cx]!; x < xCuts[cx + 1]!; x++) counts[labels[y * w + x]! + 1]!++
      }
      let best = 0
      for (let i = 1; i < counts.length; i++) if (counts[i]! > counts[best]!) best = i
      if (best === 0) continue
      const c = centroids[best - 1]!
      const o = (cy * cols + cx) * 4
      out[o] = Math.round(c[0])
      out[o + 1] = Math.round(c[1])
      out[o + 2] = Math.round(c[2])
      out[o + 3] = 255
    }
  }
  return new ImageData(out, cols, rows)
}

export function targetCellSize(width: number, height: number, targetWidth: number, targetHeight: number): number {
  return Math.round(((width / targetWidth + height / targetHeight) / 2) * 10) / 10
}

function guidedCuts(profiles: { cols: Float64Array; rows: Float64Array }, w: number, h: number, step: number): { x: number[]; y: number[] } {
  const firstX = estimateStep(profiles.cols)?.firstPeak ?? step
  const firstY = estimateStep(profiles.rows)?.firstPeak ?? step
  return { x: walkCuts(profiles.cols, w, step, firstX), y: walkCuts(profiles.rows, h, step, firstY) }
}

function autoCuts(profiles: { cols: Float64Array; rows: Float64Array }, w: number, h: number): { x: number[]; y: number[] } {
  const sx = estimateStep(profiles.cols)
  const sy = estimateStep(profiles.rows)
  if (!sx && !sy) throw new Error('ERR_PIXEL_SNAP_GRID')
  const ex = sx ?? { ...sy!, firstPeak: sy!.step }
  const ey = sy ?? { ...sx!, firstPeak: sx!.step }
  const ratio = ex.step / ey.step
  // Pool the spacings of both axes so the axis with more boundaries dominates the shared pitch.
  const shared = (ex.step * ex.samples + ey.step * ey.samples) / (ex.samples + ey.samples)
  const stepX = ratio > 0.83 && ratio < 1.2 ? shared : ex.step
  const stepY = ratio > 0.83 && ratio < 1.2 ? shared : ey.step
  return { x: walkCuts(profiles.cols, w, stepX, ex.firstPeak), y: walkCuts(profiles.rows, h, stepY, ey.firstPeak) }
}

export function pixelSnap(image: ImageData, options: PixelSnapOptions): PixelSnapResult {
  const { width: w, height: h } = image
  if (w < 2 || h < 2 || w > PIXEL_SNAP_MAX_SIDE || h > PIXEL_SNAP_MAX_SIDE) throw new Error('ERR_PIXEL_SNAP_SIZE')
  const target = options.target
  if (target && (target.width < 1 || target.height < 1 || target.width > w || target.height > h)) throw new Error('ERR_PIXEL_SNAP_TARGET')
  const k = Math.max(2, Math.min(256, Math.floor(options.colors)))
  const { colors, weights } = colourBuckets(image)
  if (!colors.length) throw new Error('ERR_PIXEL_SNAP_EMPTY')
  const centroids = exactPalette(image, k) ?? kmeansPalette(colors, weights, k)
  const labels = labelPixels(image, centroids)
  const profiles = boundaryProfiles(labels, w, h)
  const step = options.step && options.step >= MIN_STEP ? options.step : null
  const cuts = target
    ? { x: fixedCuts(profiles.cols, w, Math.round(target.width)), y: fixedCuts(profiles.rows, h, Math.round(target.height)) }
    : step ? guidedCuts(profiles, w, h, step) : autoCuts(profiles, w, h)
  const out = resample(labels, centroids, w, cuts.x, cuts.y)
  return { image: out, cols: out.width, rows: out.height, cellWidth: w / out.width, cellHeight: h / out.height }
}
