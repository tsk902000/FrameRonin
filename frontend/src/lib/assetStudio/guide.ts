import { canvasFile } from '../customActions/layers'
import { rowExtent, type BatchPlan } from './plan'
import { ANCHOR, type StudioSettings } from './settings'
import type { StudioKind } from './types'

export const GUIDE_CELL = 128
/** Gap under a shape that stands on the bottom of its cell, as a share of the cell. */
const BOTTOM_GAP = 0.07

function luminance(hex: string): number {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return (((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114) / 255
}

/**
 * Layout guide sent as Reference 1: the sheet's grid with one grey shape per cell to fill, as large as the drawing
 * should be. It has no lines or borders a model could copy.
 */
export async function renderLayoutGuide(kind: StudioKind, plan: BatchPlan, settings: StudioSettings): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = plan.columns * GUIDE_CELL
  canvas.height = plan.lines * GUIDE_CELL
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const background = plan.screen === 'black' ? '#000000' : settings.background
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = plan.screen === 'black' ? '#666666' : luminance(background) > 0.5 ? '#555555' : '#aaaaaa'
  for (const cell of plan.cells) {
    const [shareW, shareH] = rowExtent(kind, plan.rows[cell.row]!, settings.relative)
    const width = shareW * GUIDE_CELL, height = shareH * GUIDE_CELL
    const left = cell.column * GUIDE_CELL + (GUIDE_CELL - width) / 2
    const top = cell.line * GUIDE_CELL + (ANCHOR[kind] === 'bottom' ? GUIDE_CELL * (1 - BOTTOM_GAP) - height : (GUIDE_CELL - height) / 2)
    ctx.beginPath()
    if (kind === 'object') ctx.roundRect(left, top, width, height, Math.min(width, height) * 0.2)
    else ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  return canvasFile(canvas, `layout-guide-${plan.columns}x${plan.lines}.png`)
}
