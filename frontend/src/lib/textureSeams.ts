import { decodeBoundedRaster } from './rasterDimensions'

/**
 * Seams of a repeating texture. A texture that tiles must look the same across the line where its right edge meets
 * its left (and its bottom its top) as anywhere inside it. Asking an image model for a "seamless" texture does not
 * make it one, so the tile editor measures it: the colour step across each wrap-around edge, against the typical step
 * between neighbouring pixels inside. A seam can then be removed by blending the edges with the texture shifted by
 * half its size, dithered so a pixel-art texture keeps its own colours.
 */

export interface SeamReport {
  /** How much stronger the step across the left/right wrap is than a typical step inside (about 1 when seamless). */
  horizontal: number
  /** The same for the top/bottom wrap. */
  vertical: number
  /** Whether either wrap shows as a seam. */
  visible: boolean
}

/** A wrap this many times stronger than a typical step inside is a visible seam. */
const SEAM_RATIO = 2
/** Steps below this (0–441, RGB distance) are too faint to see, however they compare. */
const FAINT_STEP = 12
/** Interior steps never count below this, so flat textures with a little noise do not make every edge a seam. */
const MIN_TYPICAL_STEP = 4
/** 4 × 4 ordered dither thresholds, 0–15. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

function step(data: Uint8ClampedArray, a: number, b: number): number {
  const i = a * 4, j = b * 4
  // Transparent pixels count as black, so a cut-out edge against an opaque one is a step too.
  const alphaA = data[i + 3]! / 255, alphaB = data[j + 3]! / 255
  return Math.hypot(data[i]! * alphaA - data[j]! * alphaB, data[i + 1]! * alphaA - data[j + 1]! * alphaB, data[i + 2]! * alphaA - data[j + 2]! * alphaB)
}

/**
 * Mean step across each pair of neighbouring lines (columns along x, rows along y), the pair across the wrap last.
 * `across` is how many pixels a line holds and `pixel(line, i)` the index of its i-th pixel.
 */
function lineSteps(data: Uint8ClampedArray, lines: number, across: number, pixel: (line: number, i: number) => number): number[] {
  return Array.from({ length: lines }, (_, line) => {
    const next = (line + 1) % lines
    let sum = 0
    for (let i = 0; i < across; i++) sum += step(data, pixel(line, i), pixel(next, i))
    return sum / across
  })
}

/**
 * How the wrap compares with the edges inside: its step against the step that only a tenth of the inside pairs
 * exceed. Against that, rather than the mean, a pattern of sparse sharp edges (stripes, bricks) whose edge falls on
 * the wrap is no seam, while a wrap sharper than nearly everything inside is.
 */
function wrapRatio(steps: readonly number[]): { ratio: number; wrap: number } {
  const wrap = steps.at(-1)!
  return { ratio: wrap / strongStep(steps), wrap }
}

/** The step that only a tenth of the pairs inside exceed (the wrap pair, last, is left out). */
function strongStep(steps: readonly number[]): number {
  const inside = steps.slice(0, -1).sort((a, b) => a - b)
  return Math.max(MIN_TYPICAL_STEP, inside[Math.floor(0.9 * (inside.length - 1))]!)
}

/** A join shows when it is both much stronger than the edges inside and strong enough to see at all. */
function shows({ ratio, wrap }: { ratio: number; wrap: number }): boolean {
  return ratio > SEAM_RATIO && wrap > FAINT_STEP
}

/** The step across each wrap, against the strong steps between neighbouring lines inside, along both axes. */
export function seamReport(image: ImageData): SeamReport {
  const { width, height, data } = image
  if (width < 3 || height < 3) return { horizontal: 1, vertical: 1, visible: false }
  const columns = wrapRatio(lineSteps(data, width, height, (x, y) => y * width + x))
  const rows = wrapRatio(lineSteps(data, height, width, (y, x) => y * width + x))
  return { horizontal: columns.ratio, vertical: rows.ratio, visible: shows(columns) || shows(rows) }
}

/** How the place where a strip meets its own repeat compares with the edges inside it (a ratio of about 1 is seamless). */
export interface WrapSeam {
  ratio: number
  visible: boolean
}

/** The left/right wrap alone, for strips that repeat only sideways (scrolling background layers). */
export function horizontalSeam(image: ImageData): WrapSeam {
  const { width, height, data } = image
  if (width < 3) return { ratio: 1, visible: false }
  const columns = wrapRatio(lineSteps(data, width, height, (x, y) => y * width + x))
  return { ratio: columns.ratio, visible: shows(columns) }
}

/** Share of a strip's width that its two ends overlap by when they are joined. */
export const OVERLAP_SHARE = 0.2

export interface JoinedStrip extends WrapSeam {
  image: ImageData
}

/**
 * A strip that repeats sideways, made by laying its right end over its left end and cutting between the two along
 * the line where they differ least (the minimum-error cut of image quilting). Left of the cut the pixels come from
 * the right end, which is what the strip's new right edge leads into; right of it from the left end. Every pixel is
 * taken whole, so outlines stay hard and no new colours appear. The strip gets narrower by the overlap.
 */
export function overlapEnds(image: ImageData, share = OVERLAP_SHARE): JoinedStrip {
  const { width, height, data } = image
  const overlap = Math.min(width >> 1, Math.max(1, Math.round(width * share)))
  if (width < 4) return { image, ...horizontalSeam(image) }
  const kept = width - overlap
  // How much the two ends differ at each pixel of the overlap.
  const cost = new Float64Array(overlap * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < overlap; x++) cost[y * overlap + x] = step(data, y * width + x, y * width + kept + x) ** 2
  // Cheapest path from the top row to each pixel, moving at most one column per row.
  const best = new Float64Array(cost)
  for (let y = 1; y < height; y++) for (let x = 0; x < overlap; x++) {
    const above = (y - 1) * overlap + x
    best[y * overlap + x]! += Math.min(best[above]!, x > 0 ? best[above - 1]! : Infinity, x < overlap - 1 ? best[above + 1]! : Infinity)
  }
  const cut = new Int32Array(height)
  let column = 0
  for (let x = 1; x < overlap; x++) if (best[(height - 1) * overlap + x]! < best[(height - 1) * overlap + column]!) column = x
  for (let y = height - 1; y >= 0; y--) {
    cut[y] = column
    if (y === 0) break
    const above = (y - 1) * overlap
    let next = column
    for (const x of [column - 1, column + 1]) if (x >= 0 && x < overlap && best[above + x]! < best[above + next]!) next = x
    column = next
  }
  const out = new ImageData(kept, height)
  let joined = 0
  for (let y = 0; y < height; y++) {
    joined += Math.sqrt(cost[y * overlap + cut[y]!]!)
    for (let x = 0; x < kept; x++) {
      const from = (y * width + (x < cut[y]! ? kept + x : x)) * 4
      out.data.set(data.subarray(from, from + 4), (y * kept + x) * 4)
    }
  }
  const wrap = joined / height
  const ratio = wrap / strongStep(lineSteps(data, width, height, (x, y) => y * width + x))
  return { image: out, ratio, visible: shows({ ratio, wrap }) }
}

/** The strip followed by its mirror image: twice as wide, and seamless at both joins whatever it shows. */
export function mirrorRepeat(image: ImageData): ImageData {
  const { width, height, data } = image
  const out = new ImageData(width * 2, height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)
    out.data.set(pixel, (y * width * 2 + x) * 4)
    out.data.set(pixel, (y * width * 2 + width * 2 - 1 - x) * 4)
  }
  return out
}

/**
 * The texture blended toward a copy of itself shifted by half its width and height, more strongly near the edges:
 * its edges then show pixels that were neighbours in its middle, so it repeats without a seam. Each pixel is taken
 * whole from one copy or the other by an ordered dither, so no new colours appear.
 */
export function makeSeamless(image: ImageData): ImageData {
  const { width, height, data } = image
  const out = new ImageData(width, height)
  const halfX = width >> 1, halfY = height >> 1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Distance from the middle, 0 there and 1 at the edges, along whichever axis is nearer its edge.
    const d = Math.max(Math.abs(x + 0.5 - width / 2) / (width / 2), Math.abs(y + 0.5 - height / 2) / (height / 2))
    const t = Math.min(1, Math.max(0, (d - 0.5) / 0.5)), weight = t * t * (3 - 2 * t)
    const shifted = weight * 16 > BAYER[(y % 4) * 4 + (x % 4)]! + 0.5
    const from = shifted ? ((y + halfY) % height) * width + (x + halfX) % width : y * width + x
    out.data.set(data.subarray(from * 4, from * 4 + 4), (y * width + x) * 4)
  }
  return out
}

/** Pixels of an image file, within the given limits. */
export async function texturePixels(file: File, maxBytes: number, maxPixels: number): Promise<ImageData> {
  const bitmap = await decodeBoundedRaster(file, maxBytes, maxPixels)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

/** A texture file as it should tile: the same file when it has no seam, otherwise a PNG of it with its edges blended. */
export async function seamlessTextureFile(file: File, maxBytes: number, maxPixels: number): Promise<{ file: File; blended: boolean }> {
  const pixels = await texturePixels(file, maxBytes, maxPixels)
  if (!seamReport(pixels).visible) return { file, blended: false }
  const canvas = new OffscreenCanvas(pixels.width, pixels.height)
  canvas.getContext('2d')!.putImageData(makeSeamless(pixels), 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return { file: new File([blob], file.name.replace(/\.[^.]+$/, '') + '-seamless.png', { type: 'image/png' }), blended: true }
}
