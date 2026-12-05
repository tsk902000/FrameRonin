/** Advisory input checks shown before a Quick Reskin is submitted. They never block generation. */
import type { ReskinSource } from './reskin'

export type ReskinWarningKind = 'frameSize' | 'blur' | 'background'

export interface ReskinWarning {
  kind: ReskinWarningKind
  source: string
  /** Measured values for the warning, already formatted (e.g. "95%"). */
  detail: string
}

/** Frames above this side are expensive to restyle faithfully. */
export const LARGE_FRAME_SIDE = 128
const OPAQUE = 250
/** A frame whose border is at least this opaque most likely still carries its backdrop. */
const OPAQUE_BORDER_RATIO = 0.9
const BACKGROUND_FRAME_RATIO = 0.5
const SOFT_RATIO = 0.2
/** Pixel art rarely uses more distinct colours than this fraction of its visible pixels. */
const COLOUR_RATIO = 0.35
const MIN_COLOUR_SAMPLE = 256
const MAX_TRACKED_COLOURS = 65536

interface FrameStats { border: number; opaqueBorder: number; visible: number; soft: number }

function percent(value: number): string {
  return Math.round(value * 100) + '%'
}

function frameStats(data: Uint8ClampedArray, stride: number, x0: number, y0: number, w: number, h: number, colours: Set<number>): FrameStats {
  const stats = { border: 0, opaqueBorder: 0, visible: 0, soft: 0 }
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const i = (y * stride + x) * 4, alpha = data[i + 3]
    if (x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1) {
      stats.border++
      if (alpha >= OPAQUE) stats.opaqueBorder++
    }
    if (!alpha) continue
    stats.visible++
    if (alpha < OPAQUE) stats.soft++
    if (colours.size <= MAX_TRACKED_COLOURS) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
  }
  return stats
}

async function sheetPixels(source: ReskinSource): Promise<ImageData> {
  const bitmap = await createImageBitmap(source.sheet)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  } finally { bitmap.close() }
}

function sizeWarning(source: ReskinSource): ReskinWarning | null {
  if (source.width <= LARGE_FRAME_SIDE && source.height <= LARGE_FRAME_SIDE) return null
  return { kind: 'frameSize', source: source.file.name, detail: `${source.delays.length} × ${source.width} × ${source.height} px` }
}

/** Inspect one prepared source for oversized frames, soft or blurry edges and an unremoved backdrop. */
export async function inspectReskinSource(source: ReskinSource, pixelArt: boolean): Promise<ReskinWarning[]> {
  const image = await sheetPixels(source)
  const colours = new Set<number>()
  const totals = { border: 0, opaqueBorder: 0, visible: 0, soft: 0, backdropFrames: 0 }
  for (let index = 0; index < source.delays.length; index++) {
    const x = (index % source.columns) * source.width, y = Math.floor(index / source.columns) * source.height
    if (x + source.width > image.width || y + source.height > image.height) break
    const stats = frameStats(image.data, image.width, x, y, source.width, source.height, colours)
    totals.border += stats.border
    totals.opaqueBorder += stats.opaqueBorder
    totals.visible += stats.visible
    totals.soft += stats.soft
    if (stats.border && stats.opaqueBorder / stats.border >= OPAQUE_BORDER_RATIO) totals.backdropFrames++
  }
  const warnings: ReskinWarning[] = []
  const size = sizeWarning(source)
  if (size) warnings.push(size)
  const softRatio = totals.visible ? totals.soft / totals.visible : 0
  const colourRatio = totals.visible >= MIN_COLOUR_SAMPLE ? colours.size / totals.visible : 0
  if (softRatio > SOFT_RATIO || (pixelArt && colourRatio > COLOUR_RATIO)) {
    warnings.push({ kind: 'blur', source: source.file.name, detail: `${percent(softRatio)} · ${percent(colourRatio)}` })
  }
  if (source.delays.length && totals.backdropFrames / source.delays.length >= BACKGROUND_FRAME_RATIO) {
    warnings.push({ kind: 'background', source: source.file.name, detail: percent(totals.opaqueBorder / Math.max(1, totals.border)) })
  }
  return warnings
}

export async function inspectReskinSources(sources: readonly ReskinSource[], pixelArt: boolean): Promise<ReskinWarning[]> {
  const all = await Promise.all(sources.map(source => inspectReskinSource(source, pixelArt)))
  return all.flat()
}
