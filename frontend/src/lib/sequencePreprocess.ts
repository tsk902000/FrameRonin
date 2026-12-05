import { borderTone } from './hd2dCutout'
import { automaticGrid, reduceCells } from './workflowPixelGrid'

export type EdgeProtection = 'off' | 'light' | 'strong'

export interface PreprocessSettings {
  removeBackground: boolean
  /** RGB distance (0–255) that still counts as background. */
  tolerance: number
  /** Enclosed background regions this large or larger are removed too; 0 keeps every enclosed region. */
  minInterior: number
  edgeProtection: EdgeProtection
  gridAlign: boolean
}

export const defaultPreprocess: PreprocessSettings = {
  removeBackground: false, tolerance: 32, minInterior: 64, edgeProtection: 'light', gridAlign: false,
}

/** Pixels touching the subject must be this much closer to the backdrop before they are removed. */
const PROTECTION_FACTOR: Record<EdgeProtection, number> = { off: 1, light: 0.6, strong: 0.3 }
const GRID_ALIGN_MAX = 16
const CLEAR_ALPHA = 16

export function preprocessActive(settings: PreprocessSettings): boolean {
  return settings.removeBackground || settings.gridAlign
}

function borderPixels(width: number, height: number): number[] {
  const pixels: number[] = []
  for (let x = 0; x < width; x++) pixels.push(x, (height - 1) * width + x)
  for (let y = 1; y < height - 1; y++) pixels.push(y * width, y * width + width - 1)
  return pixels
}

function distances(image: ImageData, tone: readonly number[]): Float32Array {
  const { data } = image
  const result = new Float32Array(image.width * image.height)
  for (let p = 0; p < result.length; p++) {
    const i = p * 4
    result[p] = data[i + 3] < CLEAR_ALPHA ? 0
      : Math.hypot(data[i] - tone[0], data[i + 1] - tone[1], data[i + 2] - tone[2])
  }
  return result
}

function eligiblePixels(image: ImageData, distance: Float32Array, settings: PreprocessSettings): Uint8Array {
  const { width: w, height: h } = image
  const strict = settings.tolerance * PROTECTION_FACTOR[settings.edgeProtection]
  const foreground = (p: number) => distance[p] > settings.tolerance
  const eligible = new Uint8Array(w * h)
  for (let p = 0; p < eligible.length; p++) {
    if (distance[p] > settings.tolerance) continue
    const x = p % w
    const touches = (x > 0 && foreground(p - 1)) || (x < w - 1 && foreground(p + 1))
      || (p >= w && foreground(p - w)) || (p < w * (h - 1) && foreground(p + w))
    eligible[p] = Number(!touches || distance[p] <= strict)
  }
  return eligible
}

/** Flood-fills one 4-connected eligible region into `queue`; returns its pixel count. */
function region(seed: number, eligible: Uint8Array, seen: Uint8Array, width: number, queue: Int32Array): number {
  let tail = 1
  queue[0] = seed
  seen[seed] = 1
  for (let head = 0; head < tail; head++) {
    const p = queue[head], x = p % width
    for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
      if (q < 0 || q >= eligible.length || seen[q] || !eligible[q]) continue
      seen[q] = 1
      queue[tail++] = q
    }
  }
  return tail
}

/**
 * Removes a flat reference backdrop: regions connected to the border, plus enclosed regions of at
 * least `minInterior` pixels. Already-transparent references are returned unchanged.
 */
export function removeReferenceBackground(image: ImageData, settings: PreprocessSettings): ImageData {
  const { width: w, height: h, data } = image
  const out = new ImageData(new Uint8ClampedArray(data), w, h)
  const border = borderPixels(w, h)
  const opaque = border.filter((p) => data[p * 4 + 3] >= 192).length
  if (opaque < border.length / 2) return out
  const distance = distances(image, borderTone(image, '#ffffff'))
  const eligible = eligiblePixels(image, distance, settings)
  const seen = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  const clear = (count: number) => { for (let i = 0; i < count; i++) out.data[queue[i] * 4 + 3] = 0 }
  for (const p of border) if (eligible[p] && !seen[p]) clear(region(p, eligible, seen, w, queue))
  if (settings.minInterior > 0) {
    for (let p = 0; p < eligible.length; p++) {
      if (!eligible[p] || seen[p]) continue
      const count = region(p, eligible, seen, w, queue)
      if (count >= settings.minInterior) clear(count)
    }
  }
  return out
}

/** Snaps upscaled pixel art to its detected cell grid so every block has one colour. */
export function alignToPixelGrid(image: ImageData): ImageData {
  const size = automaticGrid(image, GRID_ALIGN_MAX)
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  if (size <= 1) return out
  const cells = reduceCells(image, size)
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const from = (Math.floor(y / size) * cells.width + Math.floor(x / size)) * 4
      out.data.set(cells.data.subarray(from, from + 4), (y * image.width + x) * 4)
    }
  }
  return out
}

export function preprocessReference(image: ImageData, settings: PreprocessSettings): ImageData {
  const matted = settings.removeBackground ? removeReferenceBackground(image, settings) : image
  return settings.gridAlign ? alignToPixelGrid(matted) : matted
}
