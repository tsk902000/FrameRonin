import { cleanCutoutEdges, purifyOutline } from './hd2dCutoutPost'

export type Connectivity = 4 | 8

export type CutoutSettings = {
  background: string
  autoColor: boolean
  tolerance: number
  connected: boolean
  protectColor?: string
  protectEyes: boolean
  speckArea: number
  /** Flood / component neighbourhood: 4 stops diagonal leaks, 8 removes more thoroughly. Default 4. */
  connectivity?: Connectivity
  /** RGB distance around the protected foreground colour (default 24). */
  protectStrength?: number
  /** Follow smooth background gradients from pixel to pixel while flooding. */
  gradient?: boolean
  /** Detect the background colour and whether it is a gradient from the outer border. */
  smart?: boolean
  /** 0–3: how aggressively background-coloured outline pixels are peeled (0 = off). */
  edgeStrength?: number
  /** 1–3 px: how far inward the edge clean may reach. */
  edgeDepth?: number
  /** 0–255: colour distance to the background under which an edge pixel counts as noise. */
  edgeColorDistance?: number
  /** Connected mode: enclosed background-coloured areas at least this large are also removed (0 = off). */
  interiorSize?: number
  /** 0–3 outline purification: 1 binarises outline alpha, 2 removes single-pixel spurs, 3 repeats it. */
  outline?: number
}

/** Largest RGB distance from the key colour a followed background gradient may reach. */
const GRADIENT_SPAN = 128

export const cutoutDefaults = {
  connectivity: 4 as Connectivity, protectStrength: 24, gradient: false, smart: false,
  edgeStrength: 0, edgeDepth: 1, edgeColorDistance: 48, interiorSize: 0, outline: 0,
}

/** UI starting point: colour key on `background`, corner-connected, every post-processing pass at its default. */
export function initialCutoutSettings(background: string): CutoutSettings {
  return { background, autoColor: false, tolerance: 24, connected: true, protectEyes: true, speckArea: 0, ...cutoutDefaults }
}

export interface CutoutImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export function rgb(hex: string): number[] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Invalid color')
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
}

export const toHex = (color: readonly number[]): string => '#' + color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

export function colorDistance(data: Uint8ClampedArray, i: number, c: readonly number[]): number {
  return (data[i]! - c[0]!) ** 2 + (data[i + 1]! - c[1]!) ** 2 + (data[i + 2]! - c[2]!) ** 2
}

function borderPixels(width: number, height: number): number[] {
  const pixels: number[] = []
  for (let x = 0; x < width; x++) pixels.push(x, (height - 1) * width + x)
  for (let y = 1; y < height - 1; y++) pixels.push(y * width, y * width + width - 1)
  return height > 1 && width > 1 ? pixels : [...new Set(pixels)]
}

export function borderTone(image: CutoutImage, fallback: string): number[] {
  const { width, height, data } = image
  const buckets = new Map<number, { count: number; sum: number[] }>()
  for (const pixel of borderPixels(width, height)) {
    const i = pixel * 4
    if (data[i + 3]! < 192) continue
    const bucket = ((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4)
    const current = buckets.get(bucket) ?? { count: 0, sum: [0, 0, 0] }
    current.count++
    for (let channel = 0; channel < 3; channel++) current.sum[channel]! += data[i + channel]!
    buckets.set(bucket, current)
  }
  const tone = [...buckets.values()].sort((a, b) => b.count - a.count)[0]
  return tone ? tone.sum.map((v) => Math.round(v / tone.count)) : rgb(fallback)
}

/** Smart type: border colour plus whether the border looks like a gradient rather than a flat screen. */
export function detectCutoutType(image: CutoutImage, fallback = '#ffffff'): { background: string; gradient: boolean } {
  const tone = borderTone(image, fallback)
  let spread = 0, count = 0
  for (const pixel of borderPixels(image.width, image.height)) {
    const i = pixel * 4
    if (image.data[i + 3]! < 192) continue
    spread += Math.sqrt(colorDistance(image.data, i, tone))
    count++
  }
  return { background: toHex(tone), gradient: count > 0 && spread / count > 10 }
}

/** Calls `visit` for each in-bounds neighbour of `p` (4- or 8-connected). */
export function eachNeighbour(p: number, width: number, height: number, eight: boolean, visit: (q: number) => void): void {
  const x = p % width, y = (p - x) / width
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || (!eight && dx && dy)) continue
      const nx = x + dx, ny = y + dy
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) visit(ny * width + nx)
    }
  }
}

interface Mask {
  image: CutoutImage
  target: number[]
  matches: Uint8Array
  protectedPixel: Uint8Array
  eight: boolean
}

function buildMask(image: CutoutImage, s: CutoutSettings, target: number[]): Mask {
  const protection = s.protectColor ? rgb(s.protectColor) : undefined
  const reach = (s.protectStrength ?? cutoutDefaults.protectStrength) ** 2
  const n = image.width * image.height
  const matches = new Uint8Array(n)
  const protectedPixel = new Uint8Array(n)
  for (let pixel = 0; pixel < n; pixel++) {
    const p = pixel * 4
    if (!image.data[p + 3]) continue
    protectedPixel[pixel] = Number(!!protection && colorDistance(image.data, p, protection) <= reach)
    matches[pixel] = Number(!protectedPixel[pixel] && colorDistance(image.data, p, target) <= s.tolerance ** 2)
  }
  return { image, target, matches, protectedPixel, eight: (s.connectivity ?? 4) === 8 }
}

/** Breadth-first component from `start`; returns its pixels. `seen` is shared across calls. */
export function component(start: number, eligible: (q: number, from: number) => boolean, seen: Uint8Array, width: number, height: number, eight: boolean): number[] {
  const pixels = [start]
  seen[start] = 1
  for (let j = 0; j < pixels.length; j++) {
    const p = pixels[j]!
    eachNeighbour(p, width, height, eight, (q) => {
      if (!seen[q] && eligible(q, p)) { seen[q] = 1; pixels.push(q) }
    })
  }
  return pixels
}

function clear(data: Uint8ClampedArray, pixels: readonly number[]): void {
  for (const p of pixels) data[p * 4 + 3] = 0
}

/** Removes background reachable from the seeds; with gradient adaptation it follows smooth colour steps. */
function floodBackground(mask: Mask, s: CutoutSettings, seeds: readonly number[], seen: Uint8Array): void {
  const { image, matches, protectedPixel, target } = mask
  // A gradient step may differ from its already-removed neighbour by a small amount, within a wide band around the key.
  const step = Math.max(6, s.tolerance / 3) ** 2
  const wide = Math.max(s.tolerance * 3, GRADIENT_SPAN) ** 2
  const eligible = (q: number, from: number) => !!matches[q] || (!!s.gradient && !protectedPixel[q] && !!image.data[q * 4 + 3] &&
    colorDistance(image.data, q * 4, [image.data[from * 4]!, image.data[from * 4 + 1]!, image.data[from * 4 + 2]!]) <= step &&
    colorDistance(image.data, q * 4, target) <= wide)
  for (const seed of seeds) {
    if (matches[seed] && !seen[seed]) clear(image.data, component(seed, eligible, seen, image.width, image.height, mask.eight))
  }
}

/** Matching regions not reached from the border: enclosed areas ≥ interiorSize go, small ones (eyes) stay protected. */
function enclosedRegions(mask: Mask, s: CutoutSettings, seen: Uint8Array): void {
  const { image, matches, protectedPixel } = mask
  const { width, height } = image
  const n = width * height
  const interior = s.connected ? s.interiorSize ?? 0 : 0
  for (let p = 0; p < n; p++) {
    if (!matches[p] || seen[p]) continue
    let border = false
    const pixels = component(p, (q) => !!matches[q], seen, width, height, mask.eight)
    for (const i of pixels) if (i < width || i >= n - width || i % width === 0 || i % width === width - 1) border = true
    if (s.connected) {
      if (interior > 0 && !border && pixels.length >= interior) clear(image.data, pixels)
    } else if (s.protectEyes && !border && pixels.length <= 9) {
      for (const i of pixels) protectedPixel[i] = 1
    } else clear(image.data, pixels)
  }
}

function removeSpecks(mask: Mask, speckArea: number): void {
  if (speckArea <= 0) return
  const { image, protectedPixel } = mask
  const seen = new Uint8Array(image.width * image.height)
  const visible = (p: number) => !!image.data[p * 4 + 3]
  for (let p = 0; p < seen.length; p++) {
    if (!visible(p) || seen[p]) continue
    const pixels = component(p, visible, seen, image.width, image.height, mask.eight)
    if (pixels.length <= speckArea && !pixels.some((i) => protectedPixel[i])) clear(image.data, pixels)
  }
}

/** Keeps RGB intact (alpha only), so the operator can re-run the mask against the same source pixels. Returns the background colour used. */
export function applyHd2dCutout(image: CutoutImage, settings: CutoutSettings): string {
  const smart = settings.smart ? detectCutoutType(image, settings.background) : null
  const s: CutoutSettings = smart ? { ...settings, autoColor: true, gradient: settings.gradient || smart.gradient } : settings
  const target = s.autoColor ? borderTone(image, s.background) : rgb(s.background)
  const mask = buildMask(image, s, target)
  const seen = new Uint8Array(image.width * image.height)
  if (s.connected) floodBackground(mask, s, s.autoColor ? borderPixels(image.width, image.height) : [0], seen)
  enclosedRegions(mask, s, seen)
  removeSpecks(mask, s.speckArea)
  cleanCutoutEdges(image, target, mask.protectedPixel, {
    strength: s.edgeStrength ?? 0, depth: s.edgeDepth ?? 1, limit: s.edgeColorDistance ?? cutoutDefaults.edgeColorDistance,
  })
  purifyOutline(image, s.outline ?? 0, mask.protectedPixel)
  return toHex(target)
}
