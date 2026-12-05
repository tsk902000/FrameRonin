// @ts-expect-error gifenc does not ship declarations
import { quantize, applyPalette } from 'gifenc'

export interface QuantizeOptions {
  /** 2–256 colours shared by every frame. */
  colors: number
  /** Snap alpha to 0 / 255 using `alphaThreshold`. */
  binarizeAlpha: boolean
  /** 1–255: alpha at or above becomes opaque when binarizing. */
  alphaThreshold: number
}

export const defaultQuantize: QuantizeOptions = { colors: 64, binarizeAlpha: false, alphaThreshold: 128 }

/** Upper bound of pixels fed to the palette builder; larger sequences are sampled evenly. */
const PALETTE_SAMPLE_LIMIT = 1_500_000

function visibleSamples(images: readonly ImageData[]): Uint8Array {
  const visible = images.reduce((sum, image) => {
    let count = 0
    for (let i = 3; i < image.data.length; i += 4) if (image.data[i]) count++
    return sum + count
  }, 0)
  const stride = Math.max(1, Math.ceil(visible / PALETTE_SAMPLE_LIMIT))
  const out = new Uint8Array(Math.ceil(visible / stride) * 4)
  let seen = 0
  let written = 0
  for (const { data } of images) {
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue
      if (seen++ % stride) continue
      out[written] = data[i]!
      out[written + 1] = data[i + 1]!
      out[written + 2] = data[i + 2]!
      out[written + 3] = 255
      written += 4
    }
  }
  return out.slice(0, written)
}

function remap(image: ImageData, palette: number[][], options: QuantizeOptions): ImageData {
  const indices: Uint8Array = applyPalette(new Uint8Array(image.data), palette, 'rgb565')
  const out = new Uint8ClampedArray(image.data.length)
  for (let p = 0; p < indices.length; p++) {
    const i = p * 4
    const alpha = image.data[i + 3]!
    const kept = options.binarizeAlpha ? (alpha >= options.alphaThreshold ? 255 : 0) : alpha
    if (!kept) continue
    const color = palette[indices[p]!]!
    out[i] = color[0]!
    out[i + 1] = color[1]!
    out[i + 2] = color[2]!
    out[i + 3] = kept
  }
  return new ImageData(out, image.width, image.height)
}

/** Reduces every frame to one shared palette. Size, order and transparency are preserved. */
export function quantizeFrames(images: readonly ImageData[], options: QuantizeOptions): ImageData[] {
  const colors = Math.round(options.colors)
  if (!Number.isFinite(colors) || colors < 2 || colors > 256) throw new Error('Colours must be 2–256')
  if (options.binarizeAlpha && (options.alphaThreshold < 1 || options.alphaThreshold > 255)) throw new Error('Alpha threshold must be 1–255')
  const samples = visibleSamples(images)
  if (!samples.length) return images.map(image => new ImageData(new Uint8ClampedArray(image.data), image.width, image.height))
  const palette: number[][] = quantize(samples, colors, { format: 'rgb565', clearAlpha: false })
  return images.map(image => remap(image, palette, options))
}

/** Distinct visible RGB colours across frames (for read-outs and tests). */
export function countColors(images: readonly ImageData[]): number {
  const seen = new Set<number>()
  for (const { data } of images) {
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!)
  }
  return seen.size
}
