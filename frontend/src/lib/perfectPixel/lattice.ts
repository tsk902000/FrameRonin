/**
 * Frame-by-frame ("lattice") Perfect Pixel reconstruction. Each frame is cropped from the background-free
 * source at original resolution, trimmed to its artwork and rebuilt with its own pixel grid. Frames are
 * then padded (never stretched) to one shared size and packed into a sheet.
 */
import { cropImageData } from '../imageFileInput'
import { pixelSnap } from '../pixelSnap'
import { FOREGROUND_ALPHA } from './latticeBackground'
import { LATTICE_MAX_FRAMES, type FrameBox } from './latticeRegions'

export const LATTICE_MAX_SIDE = 4096
const LATTICE_MAX_SHEET_SIDE = 8192
const MAX_GRID = 16
const MIN_FRAME_SIDE = 8
const SEAM_WINDOW = 0.25
/** Frames whose detected cell differs from the median by more than this ratio are treated as uncertain. */
const CELL_TOLERANCE = 0.4

export interface SeamLayout {
  /** Vertical cut positions including 0 and the image width. */
  xs: number[]
  /** Horizontal cut positions including 0 and the image height. */
  ys: number[]
  /** Indices into xs / ys of internal cuts that could not be moved to an empty gutter. */
  crossingX: number[]
  crossingY: number[]
}

export type FrameStatus = 'ok' | 'assisted' | 'blank' | 'failed'

export interface LatticeFrame {
  box: FrameBox
  image: ImageData | null
  status: FrameStatus
  cell: number | null
}

export interface LatticeRun {
  frames: LatticeFrame[]
  suggestedGuide: number | null
  needsGuide: number[]
}

export interface LatticeSheet {
  image: ImageData
  cellWidth: number
  cellHeight: number
  columns: number
}

export function validateLayout(rows: number, cols: number, w: number, h: number): void {
  const ok = Number.isInteger(rows) && Number.isInteger(cols) && rows >= 1 && cols >= 1 && rows <= MAX_GRID && cols <= MAX_GRID
    && rows * cols <= LATTICE_MAX_FRAMES && w / cols >= MIN_FRAME_SIDE && h / rows >= MIN_FRAME_SIDE
  if (!ok) throw new Error('ERR_LATTICE_LAYOUT')
}

function lineCounts(mask: Uint8Array, w: number, h: number, axis: 'x' | 'y'): Int32Array {
  const counts = new Int32Array(axis === 'x' ? w : h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) counts[axis === 'x' ? x : y]!++
  return counts
}

function snapSeams(counts: Int32Array, length: number, parts: number): { cuts: number[]; crossing: number[] } {
  const step = length / parts
  const radius = Math.max(1, Math.floor(step * SEAM_WINDOW))
  const cuts = [0]
  const crossing: number[] = []
  for (let i = 1; i < parts; i++) {
    const expected = Math.round(i * step)
    const lo = Math.max(cuts[i - 1]! + 1, expected - radius)
    const hi = Math.min(length - (parts - i), expected + radius)
    let best = Math.min(hi, Math.max(lo, expected))
    for (let at = lo; at <= hi; at++) {
      const better = counts[at]! < counts[best]! || (counts[at] === counts[best] && Math.abs(at - expected) < Math.abs(best - expected))
      if (better) best = at
    }
    if (counts[best]! > 0) crossing.push(i)
    cuts.push(best)
  }
  return { cuts: [...cuts, length], crossing }
}

/** Even rows × cols split whose cuts snap to the nearest empty gutter; cuts through artwork are reported. */
export function gridSeams(mask: Uint8Array, w: number, h: number, rows: number, cols: number): SeamLayout {
  validateLayout(rows, cols, w, h)
  const x = snapSeams(lineCounts(mask, w, h, 'x'), w, cols)
  const y = snapSeams(lineCounts(mask, w, h, 'y'), h, rows)
  return { xs: x.cuts, ys: y.cuts, crossingX: x.crossing, crossingY: y.crossing }
}

/** Re-evaluates which internal cuts cross artwork after the user edits cut coordinates. */
export function withCrossings(mask: Uint8Array, w: number, h: number, xs: number[], ys: number[]): SeamLayout {
  const cx = lineCounts(mask, w, h, 'x')
  const cy = lineCounts(mask, w, h, 'y')
  const crosses = (counts: Int32Array, cuts: number[]) => cuts.flatMap((c, i) => (i > 0 && i < cuts.length - 1 && (counts[c] ?? 0) > 0 ? [i] : []))
  return { xs, ys, crossingX: crosses(cx, xs), crossingY: crosses(cy, ys) }
}

export function seamsValid(layout: Pick<SeamLayout, 'xs' | 'ys'>, w: number, h: number): boolean {
  const increasing = (cuts: number[], end: number) => cuts[0] === 0 && cuts[cuts.length - 1] === end
    && cuts.every((c, i) => Number.isInteger(c) && (i === 0 || c - cuts[i - 1]! >= MIN_FRAME_SIDE / 2))
  return increasing(layout.xs, w) && increasing(layout.ys, h)
}

export function seamFrames(layout: Pick<SeamLayout, 'xs' | 'ys'>): FrameBox[] {
  const boxes: FrameBox[] = []
  for (let r = 0; r + 1 < layout.ys.length; r++) {
    for (let c = 0; c + 1 < layout.xs.length; c++) {
      boxes.push({ x: layout.xs[c]!, y: layout.ys[r]!, w: layout.xs[c + 1]! - layout.xs[c]!, h: layout.ys[r + 1]! - layout.ys[r]! })
    }
  }
  return boxes
}

function trimToContent(image: ImageData): ImageData | null {
  let minX = image.width, minY = image.height, maxX = -1, maxY = -1
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3]! < FOREGROUND_ALPHA) continue
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
  }
  if (maxX < 0) return null
  return cropImageData(image, { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 })
}

/** Frames keep their exact colours unless they carry more than this many (then they are clustered). */
const FRAME_COLORS = 256

function detectGrid(image: ImageData, step: number | null): { image: ImageData; cell: number } | null {
  if (image.width < 2 || image.height < 2) return null
  try {
    const result = pixelSnap(image, { colors: FRAME_COLORS, step })
    return { image: result.image, cell: (result.cellWidth + result.cellHeight) / 2 }
  } catch {
    return null
  }
}

/** Rebuilds one frame; with a guide spacing, frames whose own grid is missing or off are rebuilt on the guide. */
export function reconstructFrame(source: ImageData, box: FrameBox, guide: number | null, medianCell: number | null): LatticeFrame {
  const trimmed = trimToContent(cropImageData(source, box))
  if (!trimmed) return { box, image: null, status: 'blank', cell: null }
  const detected = detectGrid(trimmed, null)
  const off = !!detected && medianCell !== null && Math.abs(detected.cell - medianCell) / medianCell > CELL_TOLERANCE
  if (detected && !off) return { box, image: detected.image, status: 'ok', cell: detected.cell }
  const guided = guide && guide >= 2 ? detectGrid(trimmed, guide) : null
  if (guided) return { box, image: guided.image, status: 'assisted', cell: guide }
  return { box, image: detected?.image ?? null, status: 'failed', cell: detected?.cell ?? null }
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Two passes: detect every frame, then re-check outliers against the median cell (and apply the guide). */
export async function reconstructFrames(
  source: ImageData, boxes: readonly FrameBox[], guide: number | null,
  onProgress: (done: number, total: number) => void, signal: AbortSignal,
): Promise<LatticeRun> {
  if (source.width > LATTICE_MAX_SIDE || source.height > LATTICE_MAX_SIDE) throw new Error('ERR_LATTICE_SIZE')
  if (!boxes.length || boxes.length > LATTICE_MAX_FRAMES) throw new Error('ERR_LATTICE_LAYOUT')
  const first: LatticeFrame[] = []
  for (const [i, box] of boxes.entries()) {
    if (signal.aborted) throw new Error('ERR_LATTICE_CANCELLED')
    first.push(reconstructFrame(source, box, null, null))
    onProgress(i + 1, boxes.length * 2)
    await yieldToBrowser()
  }
  const medianCell = median(first.filter((f) => f.status === 'ok' && f.cell).map((f) => f.cell!))
  const frames: LatticeFrame[] = []
  for (const [i, frame] of first.entries()) {
    if (signal.aborted) throw new Error('ERR_LATTICE_CANCELLED')
    frames.push(frame.status === 'blank' ? frame : reconstructFrame(source, frame.box, guide, medianCell))
    onProgress(boxes.length + i + 1, boxes.length * 2)
    await yieldToBrowser()
  }
  if (frames.every((f) => f.status === 'blank')) throw new Error('ERR_LATTICE_GRID')
  const needsGuide = frames.flatMap((f, i) => (f.status === 'failed' ? [i] : []))
  return { frames, suggestedGuide: medianCell === null ? null : Math.round(medianCell * 10) / 10, needsGuide }
}

/** Pads every frame to the largest decoded size (centred, transparent) and packs them `perRow` per row. */
export function composeSheet(frames: readonly LatticeFrame[], perRow: number): LatticeSheet {
  const cellWidth = Math.max(1, ...frames.map((f) => f.image?.width ?? 0))
  const cellHeight = Math.max(1, ...frames.map((f) => f.image?.height ?? 0))
  const columns = Math.max(1, Math.min(Math.floor(perRow), frames.length))
  const rows = Math.ceil(frames.length / columns)
  const width = columns * cellWidth
  const height = rows * cellHeight
  if (width > LATTICE_MAX_SHEET_SIDE || height > LATTICE_MAX_SHEET_SIDE) throw new Error('ERR_LATTICE_SIZE')
  const out = new Uint8ClampedArray(width * height * 4)
  frames.forEach((frame, i) => {
    const img = frame.image
    if (!img) return
    const ox = (i % columns) * cellWidth + Math.floor((cellWidth - img.width) / 2)
    const oy = Math.floor(i / columns) * cellHeight + Math.floor((cellHeight - img.height) / 2)
    for (let y = 0; y < img.height; y++) {
      out.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((oy + y) * width + ox) * 4)
    }
  })
  return { image: new ImageData(out, width, height), cellWidth, cellHeight, columns }
}

/** Perfect Pixel post-process: alpha becomes 0 or 255 (threshold 128); hidden pixels lose their colour. */
export function binaryAlpha(image: ImageData, threshold = 128): ImageData {
  const out = new Uint8ClampedArray(image.data)
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3]! >= threshold) out[i + 3] = 255
    else out.fill(0, i, i + 4)
  }
  return new ImageData(out, image.width, image.height)
}
