/**
 * Continuous-alpha matte for translucent effects (glow, fire, smoke, gauze) shot on a solid background.
 * Each pixel is treated as foreground F mixed over the background B: C = a·F + (1 − a)·B.
 * The smallest alpha that keeps F inside [0, 1] is estimated, shaped by black/white points and density,
 * then F is recovered by un-mixing the background (black screens become a plain un-premultiply).
 */
export type Rgb = [number, number, number]
export type EffectBackground = 'black' | 'white' | 'green' | 'blue' | 'magenta' | 'custom'
export type EffectModel = 'color' | 'smoke' | 'black'

export interface EffectMatteSettings {
  background: EffectBackground
  key: Rgb
  model: EffectModel
  /** 0–20: percent of full range around the background that becomes fully transparent. */
  colorTolerance: number
  /** 0–20: alpha below this percentage is cleaned to zero. */
  blackPoint: number
  /** 50–100: alpha at or above this percentage becomes opaque. */
  whitePoint: number
  /** 0.2–3: >1 makes the effect more opaque, <1 more transparent. */
  density: number
  /** 0–100: removes residual background tint from recovered colours. */
  despill: number
}

export const EFFECT_PRESETS: Record<Exclude<EffectBackground, 'custom'>, Rgb> = {
  black: [0, 0, 0], white: [255, 255, 255], green: [0, 255, 0], blue: [0, 0, 255], magenta: [255, 0, 255],
}

export const EFFECT_SLIDERS = {
  colorTolerance: { min: 0, max: 20, step: 1 },
  blackPoint: { min: 0, max: 20, step: 0.1 },
  whitePoint: { min: 50, max: 100, step: 1 },
  density: { min: 0.2, max: 3, step: 0.05 },
  despill: { min: 0, max: 100, step: 1 },
} as const

export function defaultEffectSettings(background: EffectBackground, key: Rgb, model?: EffectModel): EffectMatteSettings {
  return {
    background, key,
    model: background === 'black' ? 'black' : model && model !== 'black' ? model : 'color',
    colorTolerance: background === 'black' ? 0 : 3,
    blackPoint: 1,
    whitePoint: 100,
    density: 1,
    despill: background === 'white' || background === 'black' ? 0 : 60,
  }
}

const MATCHERS: Record<Exclude<EffectBackground, 'custom' | 'black'>, (c: Rgb) => boolean> = {
  green: ([r, g, b]) => g > r + 40 && g > b + 40,
  blue: ([r, g, b]) => b > r + 40 && b > g + 30,
  magenta: ([r, g, b]) => r > g + 40 && b > g + 40,
  white: ([r, g, b]) => Math.min(r, g, b) > 200 && Math.max(r, g, b) - Math.min(r, g, b) < 30,
}

/** Median colour of the outer two-pixel ring pixels that look like the chosen screen; null when too few match. */
export function sampleScreenColor(image: ImageData, background: EffectBackground): Rgb | null {
  if (background === 'black') return [0, 0, 0]
  if (background === 'custom') return null
  const match = MATCHERS[background]
  const { width: w, height: h, data } = image
  const hits: Rgb[] = []
  let ring = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x > 1 && y > 1 && x < w - 2 && y < h - 2) continue
      ring++
      const i = (y * w + x) * 4
      const c: Rgb = [data[i]!, data[i + 1]!, data[i + 2]!]
      if (data[i + 3]! > 200 && match(c)) hits.push(c)
    }
  }
  if (hits.length < Math.max(4, ring * 0.1)) return null
  const median = (k: 0 | 1 | 2) => hits.map((c) => c[k]).sort((a, b) => a - b)[Math.floor(hits.length / 2)]!
  return [median(0), median(1), median(2)]
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

interface Dominance {
  dominant: number[]
  others: number[]
  /** Lead of the dominant channels over the others (0 when the background is neutral). */
  spread: number
}

/** Background channels clearly above the rest (e.g. G for a green screen) and their lead over the others. */
function dominance(bg: readonly number[]): Dominance {
  const top = Math.max(...bg)
  const dominant = [0, 1, 2].filter((k) => bg[k]! >= top - 0.2)
  const others = [0, 1, 2].filter((k) => !dominant.includes(k))
  const spread = others.length ? top - Math.max(...others.map((k) => bg[k]!)) : 0
  return { dominant, others, spread }
}

function channelMin(c: ArrayLike<number>, keys: readonly number[]): number {
  let v = Infinity
  for (let j = 0; j < keys.length; j++) v = Math.min(v, c[keys[j]!]!)
  return v
}

function channelMax(c: ArrayLike<number>, keys: readonly number[]): number {
  let v = -Infinity
  for (let j = 0; j < keys.length; j++) v = Math.max(v, c[keys[j]!]!)
  return v
}

function estimateAlpha(c: Float64Array, bg: readonly number[], model: EffectModel, dom: Dominance): number {
  if (model === 'black') return Math.max(c[0]!, c[1]!, c[2]!)
  let a = 0
  for (let k = 0; k < 3; k++) {
    const d = c[k]! - bg[k]!
    if (d > 0 && bg[k]! < 1) a = Math.max(a, d / (1 - bg[k]!))
    else if (d < 0 && bg[k]! > 0) a = Math.max(a, -d / bg[k]!)
  }
  if (model === 'smoke' && dom.spread > 0.2) {
    const lead = channelMin(c, dom.dominant) - channelMax(c, dom.others)
    a = Math.max(a, clamp01(1 - lead / dom.spread))
  }
  return clamp01(a)
}

/** Pulls dominant channels of the recovered colour `f` (a per-call scratch buffer) down towards the others. */
function despillInPlace(f: Float64Array, dom: Dominance, amount: number): void {
  const ceiling = channelMax(f, dom.others)
  for (let j = 0; j < dom.dominant.length; j++) {
    const k = dom.dominant[j]!
    if (f[k]! > ceiling) f[k] = f[k]! - (f[k]! - ceiling) * amount
  }
}

/** Returns a new RGBA image with continuous alpha and background colour removed. */
export function applyEffectMatte(image: ImageData, s: EffectMatteSettings): ImageData {
  const bg = (s.model === 'black' ? [0, 0, 0] : s.key).map((v) => v / 255)
  const dom = dominance(bg)
  const tol = (s.colorTolerance / 100) * 255
  const bp = s.blackPoint / 100
  const wp = Math.max(bp + 0.01, s.whitePoint / 100)
  const despill = s.background === 'white' || s.model === 'black' ? 0 : s.despill / 100
  const spill = despill > 0 && dom.spread > 0.2 && dom.others.length > 0
  const out = new Uint8ClampedArray(image.data.length)
  const d = image.data
  // Scratch buffers reused for every pixel so the hot loop does not allocate.
  const c = new Float64Array(3)
  const f = new Float64Array(3)
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue
    c[0] = d[i]! / 255
    c[1] = d[i + 1]! / 255
    c[2] = d[i + 2]! / 255
    const a0 = estimateAlpha(c, bg, s.model, dom)
    const dist = Math.max(Math.abs(d[i]! - s.key[0]), Math.abs(d[i + 1]! - s.key[1]), Math.abs(d[i + 2]! - s.key[2]))
    const keep = s.model === 'black' || tol <= 0 ? 1 : clamp01((dist - tol) / tol)
    const shaped = 1 - (1 - clamp01((a0 - bp) / (wp - bp))) ** s.density
    const alpha = Math.round(shaped * keep * (d[i + 3]! / 255) * 255)
    if (alpha === 0 || a0 <= 0) continue
    for (let k = 0; k < 3; k++) f[k] = clamp01((c[k]! - (1 - a0) * bg[k]!) / a0)
    if (spill) despillInPlace(f, dom, despill)
    out[i] = Math.round(f[0]! * 255)
    out[i + 1] = Math.round(f[1]! * 255)
    out[i + 2] = Math.round(f[2]! * 255)
    out[i + 3] = alpha
  }
  return new ImageData(out, image.width, image.height)
}

/** Nearest-neighbour copy whose longer side is at most `maxSide` (the input itself when it already fits). */
export function previewImage(image: ImageData, maxSide: number): ImageData {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  if (scale >= 1) return image
  const w = Math.max(1, Math.round(image.width * scale))
  const h = Math.max(1, Math.round(image.height * scale))
  const out = new Uint32Array(w * h)
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height)
  for (let y = 0; y < h; y++) {
    const row = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / h)) * image.width
    for (let x = 0; x < w; x++) out[y * w + x] = src[row + Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / w))]!
  }
  return new ImageData(new Uint8ClampedArray(out.buffer), w, h)
}

/** Grayscale view of the alpha channel (white = opaque) for the mask preview. */
export function alphaMaskImage(image: ImageData): ImageData {
  const out = new Uint8ClampedArray(image.data.length)
  for (let i = 0; i < out.length; i += 4) {
    const a = image.data[i + 3]!
    out[i] = a
    out[i + 1] = a
    out[i + 2] = a
    out[i + 3] = 255
  }
  return new ImageData(out, image.width, image.height)
}
