/** Whole-layer transforms, colour operations and strokes. Every function returns a new ImageData. */
import { colourBuckets, kmeansPalette } from '../pixelSnap'
import type { Rgba } from './raster'

type PixelMap = (r: number, g: number, b: number, a: number) => [number, number, number, number]

function mapPixels(image: ImageData, fn: PixelMap): ImageData {
  const out = new Uint8ClampedArray(image.data.length)
  const d = image.data
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b, a] = fn(d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!)
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = a
  }
  return new ImageData(out, image.width, image.height)
}

function remap(image: ImageData, source: (x: number, y: number) => number): ImageData {
  const { width: w, height: h } = image
  const out = new Uint8ClampedArray(image.data.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = source(x, y) * 4
    out.set(image.data.subarray(s, s + 4), (y * w + x) * 4)
  }
  return new ImageData(out, w, h)
}

export const flipH = (image: ImageData): ImageData => remap(image, (x, y) => y * image.width + (image.width - 1 - x))
export const flipV = (image: ImageData): ImageData => remap(image, (x, y) => (image.height - 1 - y) * image.width + x)
export const rotate180 = (image: ImageData): ImageData => remap(image, (x, y) => (image.height - 1 - y) * image.width + (image.width - 1 - x))
export const fillLayer = (image: ImageData, color: Rgba): ImageData => mapPixels(image, () => [...color])
export const grayscale = (image: ImageData): ImageData => mapPixels(image, (r, g, b, a) => {
  const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
  return [l, l, l, a]
})
export const invert = (image: ImageData): ImageData => mapPixels(image, (r, g, b, a) => [255 - r, 255 - g, 255 - b, a])
/** amount 0–1: blends towards white (lighten) or black (darken). */
export const lighten = (image: ImageData, amount = 0.15): ImageData => mapPixels(image, (r, g, b, a) => [r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount, a])
export const darken = (image: ImageData, amount = 0.15): ImageData => mapPixels(image, (r, g, b, a) => [r * (1 - amount), g * (1 - amount), b * (1 - amount), a])
export const alphaBinary = (image: ImageData, threshold = 128): ImageData => mapPixels(image, (r, g, b, a) => (a >= threshold ? [r, g, b, 255] : [0, 0, 0, 0]))

function nearestOf(centroids: number[][], r: number, g: number, b: number): number[] {
  let best = centroids[0]!
  let bestD = Infinity
  for (const c of centroids) {
    const d = (c[0]! - r) ** 2 + (c[1]! - g) ** 2 + (c[2]! - b) ** 2
    if (d < bestD) { bestD = d; best = c }
  }
  return best
}

/** Limits visible pixels to `count` colours (k-means, no dithering); alpha is untouched. */
export function quantizeLayer(image: ImageData, count: number): ImageData {
  if (paletteOf(image, count + 1).length <= count) return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  const visible = new Uint8ClampedArray(image.data)
  for (let i = 3; i < visible.length; i += 4) visible[i] = visible[i]! > 0 ? 255 : 0
  const { colors, weights } = colourBuckets(new ImageData(visible, image.width, image.height))
  const centroids = kmeansPalette(colors, weights, Math.max(1, count)).map((c) => c.map(Math.round))
  const cache = new Map<number, number[]>()
  return mapPixels(image, (r, g, b, a) => {
    if (a === 0) return [r, g, b, a]
    const key = (r << 16) | (g << 8) | b
    const best = cache.get(key) ?? nearestOf(centroids, r, g, b)
    cache.set(key, best)
    return [best[0]!, best[1]!, best[2]!, a]
  })
}

/** Visible colours (packed 0xRRGGBB), most frequent first; stops counting once `limit` is exceeded. */
export function paletteOf(image: ImageData, limit = 256): number[] {
  const counts = new Map<number, number>()
  const d = image.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue
    const key = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!
    counts.set(key, (counts.get(key) ?? 0) + 1)
    if (counts.size > limit) break
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

export function replaceColor(image: ImageData, from: number, to: Rgba): ImageData {
  return mapPixels(image, (r, g, b, a) => (a > 0 && ((r << 16) | (g << 8) | b) === from ? [to[0], to[1], to[2], a] : [r, g, b, a]))
}

/** Chamfer (3-4) distance in pixels from every pixel to the nearest pixel where `source` is set. */
function distanceField(source: (p: number) => boolean, w: number, h: number, edgeIsSource: boolean): Float32Array {
  const big = 1e9
  const d = new Float32Array(w * h)
  for (let p = 0; p < d.length; p++) {
    const x = p % w, y = (p - x) / w
    d[p] = source(p) ? 0 : edgeIsSource ? 3 * Math.min(x + 1, y + 1, w - x, h - y) : big
  }
  const relax = (p: number, q: number, cost: number) => { if (d[q]! + cost < d[p]!) d[p] = d[q]! + cost }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if (x > 0) relax(p, p - 1, 3)
    if (y > 0) { relax(p, p - w, 3); if (x > 0) relax(p, p - w - 1, 4); if (x < w - 1) relax(p, p - w + 1, 4) }
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x
    if (x < w - 1) relax(p, p + 1, 3)
    if (y < h - 1) { relax(p, p + w, 3); if (x < w - 1) relax(p, p + w + 1, 4); if (x > 0) relax(p, p + w - 1, 4) }
  }
  return d.map((v) => v / 3)
}

/** Outer stroke: transparent pixels within `width` of the artwork; inner stroke: artwork pixels within `width` of transparency. */
export function strokeLayer(image: ImageData, kind: 'outer' | 'inner', width: number, color: Rgba): ImageData {
  const { width: w, height: h, data } = image
  const solid = (p: number) => data[p * 4 + 3]! >= 128
  const field = kind === 'outer' ? distanceField(solid, w, h, false) : distanceField((p) => !solid(p), w, h, true)
  const out = new Uint8ClampedArray(data)
  for (let p = 0; p < w * h; p++) {
    const hit = kind === 'outer' ? !solid(p) && field[p]! <= width : solid(p) && field[p]! <= width
    if (hit) out.set(color, p * 4)
  }
  return new ImageData(out, w, h)
}
