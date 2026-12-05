import { labDistance2, packRgb, rgbToLab, unpackRgb, type Lab } from './colorLab'

/** Templates are hand-drawn pixel art; larger palettes would make the nearest search slow and are rejected. */
export const PALETTE_MATCH_MAX_TEMPLATE_COLORS = 1024
export const PALETTE_MATCH_MAX_PIXELS = 4096 * 4096

export interface PaletteMatchStats {
  templateColors: number
  targetColors: number
  outputColors: number
  /** Every output colour exists in the template palette. */
  aligned: boolean
}

/** Unique RGB colours of all pixels with alpha above zero, most frequent first. */
export function opaquePalette(image: ImageData): number[] {
  const counts = new Map<number, number>()
  const d = image.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue
    const key = packRgb(d[i]!, d[i + 1]!, d[i + 2]!)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([color]) => color)
}

function nearestIndex(lab: Lab, paletteLab: readonly Lab[]): number {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < paletteLab.length; i++) {
    const d = labDistance2(lab, paletteLab[i]!)
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  }
  return best
}

/** Maps every visible target pixel to the perceptually nearest template colour; alpha is kept unchanged. */
export function matchToPalette(target: ImageData, palette: readonly number[]): ImageData {
  if (!palette.length) throw new Error('ERR_PALETTE_EMPTY')
  const paletteLab = palette.map((packed) => rgbToLab(...unpackRgb(packed)))
  const cache = new Map<number, number>()
  const out = new Uint8ClampedArray(target.data)
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue
    const key = packRgb(out[i]!, out[i + 1]!, out[i + 2]!)
    let mapped = cache.get(key)
    if (mapped === undefined) {
      mapped = palette[nearestIndex(rgbToLab(out[i]!, out[i + 1]!, out[i + 2]!), paletteLab)]!
      cache.set(key, mapped)
    }
    const [r, g, b] = unpackRgb(mapped)
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
  }
  return new ImageData(out, target.width, target.height)
}

export function paletteMatchStats(template: readonly number[], target: ImageData, output: readonly number[]): PaletteMatchStats {
  const templateSet = new Set(template)
  return {
    templateColors: template.length,
    targetColors: opaquePalette(target).length,
    outputColors: output.length,
    aligned: output.every((color) => templateSet.has(color)),
  }
}

export interface PaletteMatchResult {
  image: ImageData
  outputPalette: number[]
  stats: PaletteMatchStats
}

export function runPaletteMatch(template: ImageData, target: ImageData): PaletteMatchResult {
  if (template.width * template.height > PALETTE_MATCH_MAX_PIXELS || target.width * target.height > PALETTE_MATCH_MAX_PIXELS) {
    throw new Error('ERR_PALETTE_TOO_LARGE')
  }
  const palette = opaquePalette(template)
  if (!palette.length) throw new Error('ERR_PALETTE_EMPTY')
  if (palette.length > PALETTE_MATCH_MAX_TEMPLATE_COLORS) throw new Error('ERR_PALETTE_TOO_MANY')
  const image = matchToPalette(target, palette)
  const outputPalette = opaquePalette(image)
  return { image, outputPalette, stats: paletteMatchStats(palette, target, outputPalette) }
}
