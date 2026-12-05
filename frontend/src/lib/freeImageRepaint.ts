import { asFile, type ImageCard } from './freeImageCanvas'
import { baseName, type PixelBox } from './freeImageCardOps'

/** Freehand (lasso) repaint of part of a card: reference crops for the agent and a masked composite back. */

export interface LassoPoint { x: number; y: number }

export const MIN_LASSO_POINTS = 3
const LASSO_PADDING = 4

/** Maps a pointer position on a scaled image to clamped source-pixel coordinates. */
export function imagePoint(event: { clientX: number; clientY: number }, image: HTMLImageElement): LassoPoint {
  const bounds = image.getBoundingClientRect()
  const x = (event.clientX - bounds.left) * image.naturalWidth / Math.max(1, bounds.width)
  const y = (event.clientY - bounds.top) * image.naturalHeight / Math.max(1, bounds.height)
  return { x: Math.max(0, Math.min(image.naturalWidth, x)), y: Math.max(0, Math.min(image.naturalHeight, y)) }
}

export function lassoBounds(points: readonly LassoPoint[], width: number, height: number): PixelBox | null {
  if (points.length < MIN_LASSO_POINTS) return null
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - LASSO_PADDING), y0 = Math.max(0, Math.floor(Math.min(...ys)) - LASSO_PADDING)
  const x1 = Math.min(width, Math.ceil(Math.max(...xs)) + LASSO_PADDING), y1 = Math.min(height, Math.ceil(Math.max(...ys)) + LASSO_PADDING)
  return x1 - x0 >= 2 && y1 - y0 >= 2 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

function tracePath(ctx: CanvasRenderingContext2D, points: readonly LassoPoint[], dx: number, dy: number): void {
  ctx.beginPath()
  points.forEach((point, index) => index ? ctx.lineTo(point.x - dx, point.y - dy) : ctx.moveTo(point.x - dx, point.y - dy))
  ctx.closePath()
}

function canvasOf(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  return ctx
}

function toPng(ctx: CanvasRenderingContext2D, name: string): Promise<File> {
  return new Promise((resolve, reject) => ctx.canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new Error('PNG encoding failed')), 'image/png'))
}

/** Reference 1 is the crop (with the lasso area cut out for transparent repaint); reference 2 outlines the area in red. */
export async function buildRepaintReferences(card: ImageCard, points: readonly LassoPoint[], box: PixelBox, transparent: boolean): Promise<File[]> {
  const bitmap = await createImageBitmap(asFile(card))
  try {
    const crop = canvasOf(box.w, box.h)
    crop.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
    const marked = canvasOf(box.w, box.h)
    marked.drawImage(crop.canvas, 0, 0)
    marked.strokeStyle = '#ff0000'
    marked.lineWidth = Math.max(2, Math.round(Math.min(box.w, box.h) / 64))
    tracePath(marked, points, box.x, box.y)
    marked.stroke()
    if (transparent) {
      crop.globalCompositeOperation = 'destination-out'
      tracePath(crop, points, box.x, box.y)
      crop.fill()
    }
    const name = baseName(card)
    return [await toPng(crop, `${name}-repaint-source.png`), await toPng(marked, `${name}-repaint-outline.png`)]
  } finally { bitmap.close() }
}

/** Puts the agent's patch back into the lasso area only; pixels outside the outline stay untouched. */
export async function compositeLassoPatch(card: ImageCard, points: readonly LassoPoint[], box: PixelBox, patch: Blob): Promise<Blob> {
  const [source, repaint] = await Promise.all([createImageBitmap(asFile(card)), createImageBitmap(patch)])
  try {
    const ctx = canvasOf(source.width, source.height)
    ctx.drawImage(source, 0, 0)
    ctx.save()
    tracePath(ctx, points, 0, 0)
    ctx.clip()
    ctx.clearRect(box.x, box.y, box.w, box.h)
    ctx.drawImage(repaint, box.x, box.y, box.w, box.h)
    ctx.restore()
    return await toPng(ctx, 'repaint.png')
  } finally {
    source.close()
    repaint.close()
  }
}

export type ReplaceMode = 'text' | 'reference'

/** Prompt for swapping the character on a card, by description or with the character of a second card. */
export function replacePrompt(mode: ReplaceMode, description: string): string {
  if (mode === 'reference') {
    return 'Replace the character in reference image 1 with the character from reference image 2. Keep the pose, facing direction, framing and scale of image 1 unchanged. Plain white background. No text.'
  }
  return `Replace the character in reference image 1 with ${description.trim()}. Keep the same pose, facing direction, framing and scale. Plain white background. No text.`
}

export interface RepaintOptions {
  text: string
  noText: boolean
  noPeople: boolean
  transparent: boolean
  resolution: '' | '1K' | '2K' | '4K'
}

export function repaintPrompt(options: RepaintOptions): string {
  return [
    'Repaint part of reference image 1. Reference image 2 is the same crop with the area to change outlined in red' +
      (options.transparent ? '; in image 1 that area is already cut out to transparency.' : '.'),
    `Inside the outline, paint: ${options.text.trim()}.`,
    'Keep everything outside the outline unchanged, match the existing art style, lighting and pixel scale, and return the whole crop at the same framing and aspect ratio without the red outline.',
    options.noText ? 'Do not add any text, letters or numbers.' : '',
    options.noPeople ? 'Do not add any people or characters.' : '',
    options.transparent ? 'Return a PNG; wherever the new content does not cover the outlined area, leave it transparent.' : '',
    options.resolution ? `Requested resolution: ${options.resolution}.` : '',
  ].filter(Boolean).join('\n')
}
