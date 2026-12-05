/** Post-processing passes that run after the Max background removal: edge noise peel and outline purification. */
import type { CutoutImage } from './hd2dCutout'

export interface EdgeCleanOptions {
  /** 0–3; 0 disables the pass. The colour limit is scaled by strength / 3. */
  strength: number
  /** 1–3 inward passes. */
  depth: number
  /** 0–255 RGB distance to the background colour. */
  limit: number
}

function distanceSq(data: Uint8ClampedArray, i: number, c: readonly number[]): number {
  return (data[i]! - c[0]!) ** 2 + (data[i + 1]! - c[1]!) ** 2 + (data[i + 2]! - c[2]!) ** 2
}

/** Visible pixels with at least one fully transparent 4-neighbour (pixels outside the image do not count). */
function outlinePixels(image: CutoutImage): number[] {
  const { width, height, data } = image
  const out: number[] = []
  for (let p = 0; p < width * height; p++) {
    if (!data[p * 4 + 3]) continue
    const x = p % width
    const transparent = (x > 0 && !data[(p - 1) * 4 + 3]) || (x < width - 1 && !data[(p + 1) * 4 + 3]) ||
      (p >= width && !data[(p - width) * 4 + 3]) || (p + width < width * height && !data[(p + width) * 4 + 3])
    if (transparent) out.push(p)
  }
  return out
}

function opaqueNeighbours(image: CutoutImage, p: number): number {
  const { width, height, data } = image
  const x = p % width
  const around = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p + width < width * height ? p + width : -1]
  return around.filter((q) => q >= 0 && data[q * 4 + 3]! > 0).length
}

/** Peels outline pixels that are close to the background colour, up to `depth` pixels inward. */
export function cleanCutoutEdges(image: CutoutImage, background: readonly number[], protectedPixel: Uint8Array, options: EdgeCleanOptions): void {
  const strength = Math.round(Math.min(3, Math.max(0, options.strength)))
  if (!strength) return
  const limit = ((Math.min(255, Math.max(0, options.limit)) * strength) / 3) ** 2
  const depth = Math.round(Math.min(3, Math.max(1, options.depth)))
  for (let pass = 0; pass < depth; pass++) {
    const peel = outlinePixels(image).filter((p) => !protectedPixel[p] && distanceSq(image.data, p * 4, background) <= limit)
    if (!peel.length) return
    for (const p of peel) image.data[p * 4 + 3] = 0
  }
}

/** Level 1 snaps outline alpha to 0/255; levels 2–3 also remove one-pixel spurs (once or twice). */
export function purifyOutline(image: CutoutImage, level: number, protectedPixel: Uint8Array): void {
  const steps = Math.round(Math.min(3, Math.max(0, level)))
  if (!steps) return
  for (const p of outlinePixels(image)) {
    const i = p * 4 + 3
    if (image.data[i]! < 255) image.data[i] = image.data[i]! >= 128 ? 255 : 0
  }
  for (let pass = 1; pass < steps; pass++) {
    const spurs = outlinePixels(image).filter((p) => !protectedPixel[p] && opaqueNeighbours(image, p) <= 1)
    for (const p of spurs) image.data[p * 4 + 3] = 0
  }
}
