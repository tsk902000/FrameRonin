/** Chroma-key matte for Free Sequence results: key any colour with a soft edge, spill removal and alpha erosion. */

export type Rgb = readonly [number, number, number]

export interface ChromaSettings {
  key: Rgb
  /** 0–100: colours this close to the key become fully transparent. */
  tolerance: number
  /** 0–100: width of the soft ramp between transparent and opaque. */
  smoothness: number
  /** 0–100: how strongly the key colour cast is removed from the kept pixels. */
  spill: number
  /** 0–5 px: alpha shrink applied after keying. */
  erosion: number
}

export const CHROMA_LIMITS = {
  tolerance: { min: 0, max: 100 },
  smoothness: { min: 0, max: 100 },
  spill: { min: 0, max: 100 },
  erosion: { min: 0, max: 5 },
} as const

export const CHROMA_PRESETS = { green: [0, 255, 0], blue: [0, 0, 255] } as const satisfies Record<string, Rgb>

const MAX_DISTANCE = Math.sqrt(3) * 255
/** Tolerance 100 keys colours up to half of the RGB diagonal away from the key. */
const TOLERANCE_SPAN = MAX_DISTANCE / 2
const SMOOTHNESS_SPAN = MAX_DISTANCE / 3
/** A key needs at least this much channel spread before it has a colour cast to suppress. */
const MIN_CAST_SPREAD = 48
const DOMINANT_SHARE = 0.6

export function defaultChromaSettings(key: Rgb = CHROMA_PRESETS.green): ChromaSettings {
  return { key, tolerance: 20, smoothness: 15, spill: 50, erosion: 0 }
}

export function hexToRgb(hex: string): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Invalid colour')
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}

export function rgbToHex(rgb: Rgb): string {
  return '#' + rgb.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')
}

/** Channels that carry the key colour's cast: green → [1], blue → [2], magenta → [0, 2]; neutral keys have none. */
export function dominantChannels(key: Rgb): number[] {
  const low = Math.min(...key)
  const spread = Math.max(...key) - low
  if (spread < MIN_CAST_SPREAD) return []
  return [0, 1, 2].filter(channel => key[channel]! - low >= DOMINANT_SHARE * spread)
}

/**
 * Removes the part of the cast channels that rises above the other channels. Only the share common to
 * every cast channel is removed, so a magenta key leaves pure reds and blues alone.
 */
function suppressPixel(data: Uint8ClampedArray, offset: number, cast: readonly number[], others: readonly number[], strength: number): void {
  let limit = 0
  for (const channel of others) limit = Math.max(limit, data[offset + channel]!)
  let common = 255
  for (const channel of cast) common = Math.min(common, data[offset + channel]!)
  const excess = common - limit
  if (excess <= 0) return
  for (const channel of cast) data[offset + channel] = data[offset + channel]! - excess * strength
}

function castSplit(key: Rgb): { cast: number[]; others: number[] } {
  const cast = dominantChannels(key)
  return { cast, others: [0, 1, 2].filter(channel => !cast.includes(channel)) }
}

/** Every visible pixel loses `strength` (0–1) of the backdrop colour cast; alpha is unchanged. */
export function suppressBackgroundCast(image: ImageData, key: Rgb, strength: number): ImageData {
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  const amount = Math.max(0, Math.min(1, strength))
  const { cast, others } = castSplit(key)
  if (!amount || !cast.length || !others.length) return out
  for (let i = 0; i < out.data.length; i += 4) if (out.data[i + 3]) suppressPixel(out.data, i, cast, others, amount)
  return out
}

function minAround(alpha: Uint8Array, width: number, height: number, x: number, y: number): number {
  let low = 255
  for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
    for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) low = Math.min(low, alpha[row * width + column]!)
  }
  return low
}

/** Shrinks the alpha mask by `passes` pixels (3 × 3 minimum filter per pass). */
export function erodeAlpha(image: ImageData, passes: number): ImageData {
  const { width, height } = image
  const out = new ImageData(new Uint8ClampedArray(image.data), width, height)
  let alpha = Uint8Array.from({ length: width * height }, (_, p) => out.data[p * 4 + 3]!)
  for (let pass = 0; pass < Math.round(passes); pass++) {
    const next = new Uint8Array(alpha.length)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) next[y * width + x] = minAround(alpha, width, height, x, y)
    alpha = next
  }
  for (let p = 0; p < alpha.length; p++) out.data[p * 4 + 3] = alpha[p]!
  return out
}

/** Keys `settings.key` out of the image with a soft edge, then removes its spill and erodes the mask. */
export function applyChromaMatte(image: ImageData, settings: ChromaSettings): ImageData {
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  const [kr, kg, kb] = settings.key
  const inner = (settings.tolerance / 100) * TOLERANCE_SPAN
  const band = (settings.smoothness / 100) * SMOOTHNESS_SPAN
  const spill = settings.spill / 100
  const { cast, others } = castSplit(settings.key)
  const data = out.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const distance = Math.hypot(data[i]! - kr, data[i + 1]! - kg, data[i + 2]! - kb)
    const keep = band > 0 ? Math.max(0, Math.min(1, (distance - inner) / band)) : distance > inner ? 1 : 0
    data[i + 3] = Math.round(data[i + 3]! * keep)
    if (data[i + 3] && spill > 0 && cast.length && others.length) suppressPixel(data, i, cast, others, spill)
  }
  return settings.erosion > 0 ? erodeAlpha(out, settings.erosion) : out
}

/** Average colour of the visible pixels in the 3 × 3 block around (x, y); null when all are transparent. */
export function pickColor(image: ImageData, x: number, y: number): Rgb | null {
  let red = 0, green = 0, blue = 0, count = 0
  for (let py = Math.round(y) - 1; py <= Math.round(y) + 1; py++) {
    for (let px = Math.round(x) - 1; px <= Math.round(x) + 1; px++) {
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue
      const offset = (py * image.width + px) * 4
      if (!image.data[offset + 3]) continue
      red += image.data[offset]!
      green += image.data[offset + 1]!
      blue += image.data[offset + 2]!
      count++
    }
  }
  return count ? [Math.round(red / count), Math.round(green / count), Math.round(blue / count)] : null
}
