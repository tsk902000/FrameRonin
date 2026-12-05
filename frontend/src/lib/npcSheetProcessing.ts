// Browser-side preparation of an NPC action sheet: background keying per cell,
// foot-line detection for the pivot, and PNG normalisation for library records.
import { keySequenceSheet } from './sequenceColorKey'
import { decodeBoundedRaster } from './rasterDimensions'
import type { MotionData } from './npcMotion'
import { npcClipName, type NpcClip } from './npcLibrary'

export interface PreparedSheet {
  sprite: File
  width: number
  height: number
  pivot: { x: number; y: number }
}

export interface SheetOptions {
  columns: number
  rows: number
  matte: boolean
  color: string
  tolerance: number
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}

const asFile = (blob: Blob, name: string) => blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'image/png' })

/** Re-encodes any decodable raster as PNG (keeps PNG input untouched). */
export async function toPngFile(file: Blob, name = 'sprite.png'): Promise<{ file: File; width: number; height: number }> {
  const bitmap = await decodeBoundedRaster(asFile(file, name), 64 * 1024 * 1024, 32_000_000)
  try {
    if (file.type === 'image/png') return { file: new File([file], name, { type: 'image/png' }), width: bitmap.width, height: bitmap.height }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap, 0, 0)
    return { file: new File([await canvasBlob(canvas)], name, { type: 'image/png' }), width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

/** Lowest opaque row across the first row of cells, as a frame-local foot point. */
export async function footPivot(sprite: Blob, columns: number, rows: number): Promise<{ x: number; y: number }> {
  const bitmap = await decodeBoundedRaster(asFile(sprite, 'sprite.png'), 64 * 1024 * 1024, 32_000_000)
  const canvas = document.createElement('canvas')
  try {
    const cellW = Math.floor(bitmap.width / columns)
    const cellH = Math.floor(bitmap.height / rows)
    canvas.width = bitmap.width
    canvas.height = cellH
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap, 0, 0)
    const { data } = ctx.getImageData(0, 0, bitmap.width, cellH)
    let bottom = -1
    for (let y = cellH - 1; y >= 0 && bottom < 0; y--) {
      for (let x = 0; x < columns * cellW; x++) {
        if (data[(y * bitmap.width + x) * 4 + 3] > 127) {
          bottom = y
          break
        }
      }
    }
    return { x: Math.round(cellW / 2), y: bottom < 0 ? cellH : bottom + 1 }
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 1
  }
}

/** Keys the background (optional), then measures the pivot from the first row. */
export async function prepareNpcSheet(source: File, options: SheetOptions, signal: AbortSignal): Promise<PreparedSheet> {
  const { file: png, width, height } = await toPngFile(source)
  if (options.columns < 1 || options.rows < 1 || options.columns > width || options.rows > height) throw new Error('Invalid grid')
  const keyed = options.matte
    ? await keySequenceSheet(png, options.columns, options.rows, { color: options.color, tolerance: options.tolerance, shrink: 0, hard: true }, signal)
    : png
  const sprite = new File([keyed], 'sprite.png', { type: 'image/png' })
  return { sprite, width, height, pivot: await footPivot(sprite, options.columns, options.rows) }
}

/** Converts Full Action 2000 / grid MotionData to library clips, sanitising clip names. */
export function clipsFromMotion(data: MotionData): Record<string, NpcClip> {
  const used = new Set<string>()
  return Object.fromEntries(data.animations.slice(0, 64).map((clip, index) => {
    const base = npcClipName(clip.name, `clip_${index + 1}`)
    const name = used.has(base) ? `${Array.from(base).slice(0, 56).join('')}_${index + 1}` : base
    used.add(name)
    const fps = Math.min(60, Math.max(1, Math.round(clip.fps)))
    return [name, { fps, loop: clip.loop, frames: clip.frames.slice(0, 256).map(frame => ({
      x: frame.x, y: frame.y, w: frame.width, h: frame.height,
      ...(Math.abs(frame.duration - 1 / fps) > 1e-6 ? { duration: Math.min(10, Math.max(0.001, frame.duration)) } : {}),
    })) }]
  }))
}
