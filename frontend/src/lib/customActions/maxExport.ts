/**
 * Exports a One Image Custom result in the Max+2 format: actions that fill a Max+2 slot go into a 640×896 sheet of
 * 64-pixel cells, which HD-2D Character Sheets can import; the other actions keep their own atlas.
 */
import standard from '../../../../skills/frameronin-local/assets/hd2d/max-layouts.json'
import { downsampleBox } from '../maxSheetClean'
import { CATALOG_BY_ID } from './catalog'
import type { AtlasRow } from './jobs'

const MAX_CELL = 64

const slotOf = (row: AtlasRow) => CATALOG_BY_ID.get(row.id)?.maxClip

export function hasMaxPlusTwoSlots(rows: readonly AtlasRow[]): boolean {
  return rows.some(row => !!slotOf(row))
}

/** Copies every Max+2 slot action into a 640×896 sheet; slots without a generated action stay empty. */
export function maxPlusTwoSheet(composite: HTMLCanvasElement, rows: readonly AtlasRow[], cell: number): HTMLCanvasElement {
  const layout = standard.layouts.max2
  const out = document.createElement('canvas')
  out.width = layout.width
  out.height = layout.height
  const ctx = out.getContext('2d')
  const read = composite.getContext('2d', { willReadFrequently: true })
  if (!ctx || !read) throw new Error('Canvas unavailable')
  rows.forEach((row, index) => {
    const clip = layout.clips.find(item => item.name === slotOf(row))
    if (!clip) return
    for (let frame = 0; frame < Math.min(row.frames, clip.count); frame++) {
      const source = read.getImageData(frame * cell, index * cell, cell, cell)
      ctx.putImageData(cell === MAX_CELL ? source : downsampleBox(source, MAX_CELL, MAX_CELL), (clip.column + frame) * MAX_CELL, clip.row * MAX_CELL)
    }
  })
  return out
}

/** The result's actions outside the Max+2 slots as their own atlas (one row per action), or null when there are none. */
export function otherActionsSheet(composite: HTMLCanvasElement, rows: readonly AtlasRow[], cell: number): HTMLCanvasElement | null {
  const others = rows.map((row, index) => ({ row, index })).filter(({ row }) => !slotOf(row))
  if (!others.length) return null
  const out = document.createElement('canvas')
  out.width = Math.max(...others.map(({ row }) => row.frames)) * cell
  out.height = others.length * cell
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  others.forEach(({ row, index }, target) => ctx.drawImage(composite, 0, index * cell, row.frames * cell, cell, 0, target * cell, row.frames * cell, cell))
  return out
}
