import { decodeBoundedRaster } from './rasterDimensions'
import type { CanvasSize, PoseLayout } from './sequencePoseLayout'

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left'

export interface SubjectBounds { x: number; y: number; width: number; height: number }

export interface EdgeRisk {
  sides: CanvasSide[]
  subject: SubjectBounds | null
  canvas: CanvasSize
}

const SUBJECT_ALPHA = 32
const BACKDROP_DISTANCE = 24
const MIN_PAD = 16
const PAD_STEP = 8

/** Pixels within this distance of a canvas edge put a moving subject at risk of clipping. */
export function riskMargin(canvas: CanvasSize): number {
  return Math.max(2, Math.round(Math.max(canvas.width, canvas.height) * 0.04))
}

function backdropRgb(background: string): number[] | null {
  return /^#[0-9a-f]{6}$/i.test(background) ? [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16)) : null
}

/** Bounding box of pixels that are visible and differ from the fill colour of the prepared canvas. */
export function subjectBounds(image: ImageData, background: string): SubjectBounds | null {
  const { width, height, data } = image
  const fill = backdropRgb(background)
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (data[i + 3] <= SUBJECT_ALPHA) continue
      if (fill && Math.hypot(data[i] - fill[0], data[i + 1] - fill[1], data[i + 2] - fill[2]) <= BACKDROP_DISTANCE) continue
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

export function edgeRisk(image: ImageData, background: string): EdgeRisk {
  const canvas = { width: image.width, height: image.height }
  const subject = subjectBounds(image, background)
  if (!subject) return { sides: [], subject, canvas }
  const margin = riskMargin(canvas)
  const sides: CanvasSide[] = []
  if (subject.y < margin) sides.push('top')
  if (canvas.width - (subject.x + subject.width) < margin) sides.push('right')
  if (canvas.height - (subject.y + subject.height) < margin) sides.push('bottom')
  if (subject.x < margin) sides.push('left')
  return { sides, subject, canvas }
}

export async function analyzeEdgeRisk(file: File, background: string): Promise<EdgeRisk> {
  const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 32_000_000)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    return edgeRisk(ctx.getImageData(0, 0, canvas.width, canvas.height), background)
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 1
  }
}

/** Adds padding on every risky side, sized from the subject and rounded to 8 px steps. */
export function suggestPadding(layout: PoseLayout, risk: EdgeRisk): PoseLayout {
  if (!risk.subject || !risk.sides.length) return layout
  const pad = Math.max(MIN_PAD, Math.ceil(Math.max(risk.subject.width, risk.subject.height) * 0.25 / PAD_STEP) * PAD_STEP)
  const next = { ...layout }
  for (const side of risk.sides) next[side] = layout[side] + pad
  return next
}
