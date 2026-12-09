/**
 * Thin parts of a drawing (a bow string, a chain, a whip) are easy to lose twice. The background clean-up takes a
 * thin dark line on a coloured screen for screen spill, and shrinking a sprite drops details narrower than an output
 * pixel. These helpers bring both back.
 */
import type { Rgb } from '../effectMatte'

export type Box = { x0: number; y0: number; x1: number; y1: number }

/** Share of a shrunk pixel's source block that a thin detail must fill to be kept. */
const THIN_FILL = 0.15
/** A screen colour tinted at least this strongly (green, magenta, blue) leaves tinted shades; white and grey do not. */
const TINTED_SCREEN = 60
const TINT_NOISE = 8
/** Cosine between a pixel's tint and the screen's at which they share a hue. */
const SAME_HUE = 0.9
/** A shade of the screen at most this bright, relative to the screen, is a dark line blended with it. */
const DARK_SHADE = 0.6
/** How far from its sprite a removed line must run, as a share of the cell side, to be a drawn line and not spill at an edge. */
const LINE_REACH = 0.035
/** Lines up to this share of the cell side wide are thin. */
const LINE_WIDTH = 0.025

const luma = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114

function union(a: Box, b: Box): Box {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
}

/** Shrinks (`all`) or grows a mask by `radius`: a square neighbourhood, taken along rows and then along columns. */
function spread(mask: Uint8Array, width: number, height: number, radius: number, all: boolean): Uint8Array {
  const pass = (from: Uint8Array, stride: number, length: number, lines: number, lineStride: number): Uint8Array => {
    const out = new Uint8Array(from.length)
    for (let line = 0; line < lines; line++) {
      const base = line * lineStride
      for (let at = 0; at < length; at++) {
        let value = all ? 1 : 0
        for (let i = Math.max(0, at - radius), end = Math.min(length - 1, at + radius); i <= end; i++) {
          if ((from[base + i * stride] === 1) !== all) { value = all ? 0 : 1; break }
        }
        out[base + at * stride] = value
      }
    }
    return out
  }
  return pass(pass(mask, 1, width, height, width), width, height, width, 1)
}

/** The set pixels of structures narrower than `2 * radius + 1`: those that vanish when the mask is shrunk by `radius` and grown back. */
function thinMask(solid: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const thick = spread(spread(solid, width, height, radius, true), width, height, radius, false)
  return solid.map((value, index) => value && !thick[index] ? 1 : 0)
}

/**
 * Puts back thin details a block sampler dropped when it shrank `box` of `image` into `sprite`: an empty pixel whose
 * source block holds enough of a thin detail takes that detail's mean colour. Changes `sprite`.
 */
export function restoreThinDetails(sprite: ImageData, image: ImageData, box: Box): void {
  const width = box.x1 - box.x0, height = box.y1 - box.y0
  const solid = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    solid[y * width + x] = image.data[((box.y0 + y) * image.width + box.x0 + x) * 4 + 3]! >= 128 ? 1 : 0
  }
  const thin = thinMask(solid, width, height, Math.max(1, Math.floor(Math.min(width / sprite.width, height / sprite.height) / 2)))
  for (let oy = 0; oy < sprite.height; oy++) {
    const y0 = Math.floor(oy * height / sprite.height), y1 = Math.max(y0 + 1, Math.floor((oy + 1) * height / sprite.height))
    for (let ox = 0; ox < sprite.width; ox++) {
      const at = (oy * sprite.width + ox) * 4
      if (sprite.data[at + 3]! > 0) continue
      const x0 = Math.floor(ox * width / sprite.width), x1 = Math.max(x0 + 1, Math.floor((ox + 1) * width / sprite.width))
      let count = 0, r = 0, g = 0, b = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (!thin[y * width + x]) continue
        const from = ((box.y0 + y) * image.width + box.x0 + x) * 4
        count++
        r += image.data[from]!
        g += image.data[from + 1]!
        b += image.data[from + 2]!
      }
      if (count < (y1 - y0) * (x1 - x0) * THIN_FILL) continue
      sprite.data.set([Math.round(r / count), Math.round(g / count), Math.round(b / count), 255], at)
    }
  }
}

/** Tests a colour for a dark shade of a tinted screen colour; null when no screen colour is tinted. */
function darkShadeOf(keys: readonly Rgb[]): ((r: number, g: number, b: number) => boolean) | null {
  const tinted = keys.flatMap(key => {
    const grey = (key[0] + key[1] + key[2]) / 3
    const tint = [key[0] - grey, key[1] - grey, key[2] - grey] as const
    const size = Math.hypot(...tint)
    return size >= TINTED_SCREEN ? [{ tint, size, luma: luma(...key) }] : []
  })
  if (!tinted.length) return null
  return (r, g, b) => {
    const grey = (r + g + b) / 3
    const own = [r - grey, g - grey, b - grey] as const
    const size = Math.hypot(...own)
    return size >= TINT_NOISE && tinted.some(key => luma(r, g, b) <= key.luma * DARK_SHADE
      && (own[0] * key.tint[0] + own[1] * key.tint[1] + own[2] * key.tint[2]) / (size * key.size) >= SAME_HUE)
  }
}

/** Steps (capped at `far`) from every pixel to the nearest visible pixel of `image`. */
function distanceFromSprites(image: ImageData, far: number): Uint8Array {
  const { width, height } = image
  const count = width * height
  const distance = new Uint8Array(count).fill(far)
  let frontier: number[] = []
  for (let p = 0; p < count; p++) if (image.data[p * 4 + 3]! > 0) { distance[p] = 0; frontier.push(p) }
  for (let step = 1; step < far && frontier.length; step++) {
    const next: number[] = []
    for (const p of frontier) {
      const x = p % width
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q >= 0 && q < count && distance[q]! > step) { distance[q] = step; next.push(q) }
      }
    }
    frontier = next
  }
  return distance
}

/**
 * Brings back thin dark lines that the background clean-up of `source` removed from `image`. Where a thin dark line
 * crosses a coloured screen it blends into a dark shade of the screen's colour, which is exactly what spill at a
 * sprite's edge looks like. A drawn line differs by running well away from the sprite it is attached to. Restored
 * pixels become neutral dark, and the box of the sprite a line touches grows to hold it. Changes `image`.
 */
export function restoreThinLines(source: ImageData, image: ImageData, boxes: readonly Box[], keys: readonly Rgb[], cellSide: number): Box[] {
  const shade = darkShadeOf(keys)
  if (!shade) return [...boxes]
  const { width, height } = image
  const reach = Math.min(200, Math.max(6, Math.round(cellSide * LINE_REACH)))
  const distance = distanceFromSprites(image, reach + 1)
  const removed = (p: number) => image.data[p * 4 + 3] === 0 && source.data[p * 4 + 3]! >= 128
    && shade(source.data[p * 4]!, source.data[p * 4 + 1]!, source.data[p * 4 + 2]!)

  // Connected runs of removed dark shades that touch a sprite; a drawn line is one that runs beyond `reach`.
  const taken = new Uint8Array(width * height)
  const lines: number[][] = []
  for (let seed = 0; seed < taken.length; seed++) {
    if (distance[seed] !== 1 || taken[seed] || !removed(seed)) continue
    const pixels = [seed]
    taken[seed] = 1
    let furthest = 1
    for (let j = 0; j < pixels.length; j++) {
      const p = pixels[j]!, x = p % width, y = (p - x) / width
      furthest = Math.max(furthest, distance[p]!)
      for (let qy = Math.max(0, y - 1); qy <= Math.min(height - 1, y + 1); qy++) for (let qx = Math.max(0, x - 1); qx <= Math.min(width - 1, x + 1); qx++) {
        const q = qy * width + qx
        if (!taken[q] && removed(q)) { taken[q] = 1; pixels.push(q) }
      }
    }
    if (furthest > reach) lines.push(pixels)
  }
  if (!lines.length) return [...boxes]

  const mask = new Uint8Array(width * height)
  for (const pixels of lines) for (const p of pixels) mask[p] = 1
  const thin = thinMask(mask, width, height, Math.max(2, Math.round(cellSide * LINE_WIDTH / 2)))
  const grown = boxes.map(box => ({ ...box }))
  for (const pixels of lines) {
    let bounds: Box | null = null
    for (const p of pixels) {
      // The pixel beside the sprite is left out: there the shade is as likely spill as line.
      if (!thin[p] || distance[p]! < 2) continue
      const x = p % width, y = (p - x) / width
      const grey = Math.round(luma(source.data[p * 4]!, source.data[p * 4 + 1]!, source.data[p * 4 + 2]!))
      image.data.set([grey, grey, grey, 255], p * 4)
      const pixel = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
      bounds = bounds ? union(bounds, pixel) : pixel
    }
    if (!bounds) continue
    const x = pixels[0]! % width, y = (pixels[0]! - x) / width
    const owner = grown.findIndex(box => x >= box.x0 - 1 && x <= box.x1 && y >= box.y0 - 1 && y <= box.y1)
    if (owner >= 0) grown[owner] = union(grown[owner]!, bounds)
  }
  return grown
}
