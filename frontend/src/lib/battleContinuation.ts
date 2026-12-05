import { decodeBoundedRaster } from './rasterDimensions'

/** Template ids of One Image Pro and Battle Eight (续战八 continues a Pro result into Battle Eight). */
export const PRO_TEMPLATE_ID = 'one-image-all-actions-pro'
export const BATTLE_TEMPLATE_ID = 'one-image-battle-8dir'

/** Grid of a Pro sheet and the 1-based frames (left to right, top to bottom) holding the front and back poses. */
export interface PoseGrid {
  cols: number
  rows: number
  front: number
  back: number
}

/** The Pro layout: 4 × 4 cells; column 1 of row 1 stands facing front, column 1 of row 2 faces away. */
export const PRO_POSE_GRID: PoseGrid = { cols: 4, rows: 4, front: 1, back: 5 }

export const MAX_GRID = 64
const MAX_SHEET_BYTES = 20 * 1024 * 1024
const MAX_SHEET_PIXELS = 16 * 1024 * 1024

export type PoseErrorCode = 'grid' | 'empty' | 'decode'

export class PoseError extends Error {
  readonly code: PoseErrorCode
  constructor(code: PoseErrorCode) {
    super(`Battle continuation: ${code}`)
    this.code = code
  }
}

export function validPoseGrid({ cols, rows, front, back }: PoseGrid): boolean {
  const whole = [cols, rows, front, back].every(Number.isInteger)
  return whole && cols >= 1 && cols <= MAX_GRID && rows >= 1 && rows <= MAX_GRID
    && front !== back && Math.min(front, back) >= 1 && Math.max(front, back) <= cols * rows
}

/** Copies one cell; a cell without any visible pixel cannot serve as a character view. */
function cropCell(image: ImageBitmap, grid: PoseGrid, frame: number): HTMLCanvasElement {
  const col = (frame - 1) % grid.cols
  const row = Math.floor((frame - 1) / grid.cols)
  const x = Math.floor(col * image.width / grid.cols)
  const y = Math.floor(row * image.height / grid.rows)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor((col + 1) * image.width / grid.cols) - x)
  canvas.height = Math.max(1, Math.floor((row + 1) * image.height / grid.rows) - y)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PoseError('decode')
  ctx.drawImage(image, -x, -y)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let visible = false
  for (let i = 3; i < pixels.length && !visible; i += 4) visible = pixels[i] !== 0
  if (!visible) throw new PoseError('empty')
  return canvas
}

function pngFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' }))
    : reject(new PoseError('decode')), 'image/png'))
}

/**
 * Crops the front and back poses from a Pro sheet and packs them side by side (front left, back right, with a
 * transparent gutter) into one character image, so Battle Eight keeps both views within the three-reference limit.
 */
export async function frontBackReference(sheet: Blob, grid: PoseGrid = PRO_POSE_GRID): Promise<File> {
  if (!validPoseGrid(grid)) throw new PoseError('grid')
  const file = sheet instanceof File ? sheet : new File([sheet], 'pro-sheet.png', { type: sheet.type || 'image/png' })
  const image = await decodeBoundedRaster(file, MAX_SHEET_BYTES, MAX_SHEET_PIXELS).catch(() => { throw new PoseError('decode') })
  try {
    const front = cropCell(image, grid, grid.front)
    const back = cropCell(image, grid, grid.back)
    const gutter = Math.max(1, Math.round(front.width / 4))
    const packed = document.createElement('canvas')
    packed.width = front.width + gutter + back.width
    packed.height = Math.max(front.height, back.height)
    const ctx = packed.getContext('2d')
    if (!ctx) throw new PoseError('decode')
    ctx.drawImage(front, 0, 0)
    ctx.drawImage(back, front.width + gutter, 0)
    return pngFile(packed, 'front-back.png')
  } finally {
    image.close()
  }
}
