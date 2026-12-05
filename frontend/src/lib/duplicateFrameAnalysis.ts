import { findDuplicateFrameIndexGroups } from './spriteGridDuplicate'

/** Result of comparing split sprite-sheet cells (all indices are 0-based frame numbers). */
export interface DuplicateFrameAnalysis {
  /** Cells with no pixel above alpha 0; excluded from grouping. */
  blank: number[]
  /** Groups whose RGBA pixels are identical. */
  exact: number[][]
  /** Groups whose visible alpha outline matches but whose pixels differ. */
  outline: number[][]
}

export type DuplicateExportMode = 'dedupe' | 'copyFirst'

export function isBlankCanvas(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i]) return false
  return true
}

function sameExactGroup(members: number[], exact: number[][]): boolean {
  return exact.some(group => members.every(index => group.includes(index)))
}

/** Blank cells are skipped; outline groups that are not already a single exact group are reported separately. */
export function analyzeDuplicateFrames(cells: HTMLCanvasElement[]): DuplicateFrameAnalysis {
  const blank: number[] = []
  const visible: number[] = []
  cells.forEach((cell, index) => (isBlankCanvas(cell) ? blank : visible).push(index))
  const subset = visible.map(index => cells[index]!)
  const toGlobal = (groups: number[][]) => groups.map(group => group.map(local => visible[local]!))
  const exact = toGlobal(findDuplicateFrameIndexGroups(subset, 'rgba'))
  const outline = toGlobal(findDuplicateFrameIndexGroups(subset, 'silhouette'))
    .filter(group => !sameExactGroup(group, exact))
  return { blank, exact, outline }
}

/** Exact groups, plus outline groups when the user chose to merge them; overlapping groups are united. */
export function effectiveDuplicateGroups(analysis: DuplicateFrameAnalysis, mergeOutline: boolean): number[][] {
  const source = mergeOutline ? [...analysis.exact, ...analysis.outline] : analysis.exact
  let merged: number[][] = []
  for (const group of source) {
    const overlapping = merged.filter(existing => existing.some(index => group.includes(index)))
    const union = [...new Set([...group, ...overlapping.flat()])].sort((a, b) => a - b)
    merged = [...merged.filter(existing => !overlapping.includes(existing)), union]
  }
  return merged.sort((a, b) => a[0]! - b[0]!)
}

function composeCells(cells: HTMLCanvasElement[], cols: number): HTMLCanvasElement {
  if (!cells.length) throw new Error('empty cells')
  const cellW = Math.max(...cells.map(cell => cell.width))
  const cellH = Math.max(...cells.map(cell => cell.height))
  const columns = Math.max(1, Math.min(cols, cells.length))
  const out = document.createElement('canvas')
  out.width = columns * cellW
  out.height = Math.ceil(cells.length / columns) * cellH
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingEnabled = false
  cells.forEach((cell, index) => ctx.drawImage(cell, (index % columns) * cellW, Math.floor(index / columns) * cellH))
  return out
}

function sameCellPixels(a: HTMLCanvasElement, b: HTMLCanvasElement): boolean {
  if (a.width !== b.width || a.height !== b.height) return false
  const da = a.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, a.width, a.height).data
  const db = b.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, b.width, b.height).data
  for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) return false
  return true
}

/** Removes every later member of each group and repacks the remaining frames with the same column count. */
export function dedupedSheet(cells: HTMLCanvasElement[], groups: number[][], cols: number) {
  const removed = new Set(groups.flatMap(group => group.slice(1)))
  const kept = cells.filter((_, index) => !removed.has(index))
  return { canvas: composeCells(kept, cols), kept: kept.length, removed: removed.size }
}

/** Keeps the frame count and layout, replacing later group members with the first member's pixels. */
export function copyFirstSheet(cells: HTMLCanvasElement[], groups: number[][], cols: number) {
  const source = new Map<number, number>()
  for (const group of groups) for (const index of group.slice(1)) source.set(index, group[0]!)
  const frames = cells.map((cell, index) => cells[source.get(index) ?? index] ?? cell)
  const replaced = [...source.entries()].filter(([index, first]) => !sameCellPixels(cells[index]!, cells[first]!)).length
  return { canvas: composeCells(frames, cols), total: cells.length, replaced }
}
