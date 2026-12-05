/** Per-pixel colour adjustment and hard-edge downscaling for sequence results. */

export interface HslShift {
  /** -180–180 degrees. */
  hue: number
  /** -100–100: negative desaturates, positive saturates toward full. */
  saturation: number
  /** -100–100: negative darkens toward black, positive lightens toward white. */
  lightness: number
}

export const neutralHsl: HslShift = { hue: 0, saturation: 0, lightness: 0 }

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}

function channel(p: number, q: number, t: number): number {
  const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t
  if (u < 1 / 6) return p + (q - p) * 6 * u
  if (u < 1 / 2) return q
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6
  return p
}

function toRgb(h: number, s: number, l: number): [number, number, number] {
  if (!s) return [l, l, l]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [channel(p, q, h + 1 / 3), channel(p, q, h), channel(p, q, h - 1 / 3)]
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

function shift(value: number, amount: number): number {
  return amount >= 0 ? value + (1 - value) * amount : value * (1 + amount)
}

/** New image with hue rotated and saturation / lightness shifted; transparent pixels are untouched. */
export function adjustHsl(image: ImageData, { hue, saturation, lightness }: HslShift): ImageData {
  const data = new Uint8ClampedArray(image.data)
  const dh = hue / 360, ds = Math.max(-1, Math.min(1, saturation / 100)), dl = Math.max(-1, Math.min(1, lightness / 100))
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const [h, s, l] = toHsl(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255)
    const rgb = toRgb(((h + dh) % 1 + 1) % 1, clamp01(shift(s, ds)), clamp01(shift(l, dl)))
    data[i] = Math.round(rgb[0] * 255)
    data[i + 1] = Math.round(rgb[1] * 255)
    data[i + 2] = Math.round(rgb[2] * 255)
  }
  return new ImageData(data, image.width, image.height)
}

export const SCALE_DIVISORS = [2, 3, 4, 6, 8] as const
export const MAX_SCALE_DIVISOR = 16

/** Frame size after dividing by `divisor`: floor rounding, at least 1 px. */
export function scaledSize(width: number, height: number, divisor: number): { width: number; height: number } {
  if (!Number.isFinite(divisor) || divisor < 1 || divisor > MAX_SCALE_DIVISOR) throw new Error('Scale divisor must be 1–16')
  return { width: Math.max(1, Math.floor(width / divisor)), height: Math.max(1, Math.floor(height / divisor)) }
}

/** Hard-edge (nearest, block-centre) downscale that keeps alpha as is. */
export function downscaleNearest(image: ImageData, divisor: number): ImageData {
  const { width, height } = scaledSize(image.width, image.height, divisor)
  const out = new Uint32Array(width * height)
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height)
  for (let y = 0; y < height; y++) {
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * divisor))
    for (let x = 0; x < width; x++) out[y * width + x] = src[sy * image.width + Math.min(image.width - 1, Math.floor((x + 0.5) * divisor))]!
  }
  return new ImageData(new Uint8ClampedArray(out.buffer), width, height)
}
