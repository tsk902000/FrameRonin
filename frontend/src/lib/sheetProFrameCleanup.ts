import { isBlankCanvas } from './duplicateFrameAnalysis'
import { findDuplicateFrameIndexGroups } from './spriteGridDuplicate'

/** Frame scan used by the Sheet Pro cleanup toolbar (indices are 0-based). */
export interface FrameScan {
  /** Frames whose pixels are all fully transparent. */
  blank: number[]
  /** Later copies of a pixel-identical, non-blank frame (the first occurrence is kept). */
  duplicateLater: number[]
}

async function frameCanvas(url: string): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob())
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0)
    return canvas
  } finally {
    bitmap.close()
  }
}

export async function scanFrames(urls: readonly string[]): Promise<FrameScan> {
  const canvases = await Promise.all(urls.map(frameCanvas))
  const blank: number[] = []
  const visible: number[] = []
  canvases.forEach((canvas, index) => (isBlankCanvas(canvas) ? blank : visible).push(index))
  const groups = findDuplicateFrameIndexGroups(visible.map(index => canvases[index]!), 'rgba')
  const duplicateLater = groups.flatMap(group => group.slice(1).map(local => visible[local]!)).sort((a, b) => a - b)
  return { blank, duplicateLater }
}

/** Removes the given indices from every per-frame array so selection, offsets and crops stay aligned. */
export function withoutIndices<T>(items: readonly T[], remove: ReadonlySet<number>): T[] {
  return items.filter((_, index) => !remove.has(index))
}
