import type { SequenceFrame } from './sequenceFrames'

/** GIF reference canvas fitting: whole 32 px steps, transparent padding only, never any scaling. */
export const GIF_CANVAS_STEP = 32
/** Furthest "Expand to fit image" grows any one side, in 32 px steps. */
export const MAX_EDGE_UNITS = 24
export const GIF_CANVAS_MAX_SIDE = 2048
/** Pixels across all GIF frames; keeps the motion guide atlas within the reference budget. */
export const GIF_CANVAS_PIXEL_BUDGET = 32_000_000

export type GifEdge = 'left' | 'right' | 'top' | 'bottom'
export const GIF_EDGES: readonly GifEdge[] = ['left', 'right', 'top', 'bottom']

/** empty: no visible pixel; tooLarge: the image needs more than MAX_EDGE_UNITS per side; limit: canvas too big; minimum: side would drop below 32 px. */
export type GifCanvasProblem = 'empty' | 'tooLarge' | 'limit' | 'minimum'

export class GifCanvasError extends Error {
  readonly problem: GifCanvasProblem
  constructor(problem: GifCanvasProblem) {
    super(problem)
    this.problem = problem
  }
}

export interface CanvasRect { x: number; y: number; width: number; height: number }
export interface CanvasSize { width: number; height: number }

const roundUp = (value: number) => Math.ceil(value / GIF_CANVAS_STEP) * GIF_CANVAS_STEP

/** Union of the visible (alpha > 0) pixels of every frame, or null when all frames are empty. */
export function visibleBounds(frames: readonly SequenceFrame[]): CanvasRect | null {
  let left = Infinity, top = Infinity, right = -1, bottom = -1
  for (const { canvas } of frames) {
    const { data, width, height } = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

/** Every frame redrawn 1:1 on a `rect`-sized canvas whose origin sits at (rect.x, rect.y) of the old one. */
export function reframe(frames: readonly SequenceFrame[], rect: CanvasRect): SequenceFrame[] {
  const { width, height } = rect
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new GifCanvasError('minimum')
  if (width > GIF_CANVAS_MAX_SIDE || height > GIF_CANVAS_MAX_SIDE || width * height * frames.length > GIF_CANVAS_PIXEL_BUDGET) {
    throw new GifCanvasError('limit')
  }
  return frames.map(frame => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(frame.canvas, -rect.x, -rect.y)
    return { ...frame, canvas }
  })
}

/** Trims the transparent margin shared by all frames, then pads it evenly to multiples of 32 px. */
export function fitGifCanvas(frames: readonly SequenceFrame[]): SequenceFrame[] {
  const bounds = visibleBounds(frames)
  if (!bounds) throw new GifCanvasError('empty')
  const width = roundUp(bounds.width), height = roundUp(bounds.height)
  return reframe(frames, {
    x: bounds.x - Math.floor((width - bounds.width) / 2), y: bounds.y - Math.floor((height - bounds.height) / 2), width, height,
  })
}

/** Grows (+1) or crops (-1) one edge by 32 px; a side never drops below 32 px. */
export function adjustGifEdge(frames: readonly SequenceFrame[], edge: GifEdge, direction: 1 | -1): SequenceFrame[] {
  const first = frames[0]?.canvas
  if (!first) throw new GifCanvasError('empty')
  const delta = direction * GIF_CANVAS_STEP
  const horizontal = edge === 'left' || edge === 'right'
  const width = first.width + (horizontal ? delta : 0)
  const height = first.height + (horizontal ? 0 : delta)
  if (width < GIF_CANVAS_STEP || height < GIF_CANVAS_STEP) throw new GifCanvasError('minimum')
  return reframe(frames, { x: edge === 'left' ? -delta : 0, y: edge === 'top' ? -delta : 0, width, height })
}

export function fitsGifCanvas(subject: CanvasSize, canvas: CanvasSize): boolean {
  return subject.width <= canvas.width && subject.height <= canvas.height
}

/** 32 px steps per side (left/right or top/bottom split evenly) that make `subject` fit the canvas. */
export function expansionUnits(subject: CanvasSize, canvas: CanvasSize): Record<GifEdge, number> {
  const steps = (need: number) => Math.max(0, Math.ceil(need / GIF_CANVAS_STEP))
  const across = steps(subject.width - canvas.width), down = steps(subject.height - canvas.height)
  return { left: Math.floor(across / 2), right: across - Math.floor(across / 2), top: Math.floor(down / 2), bottom: down - Math.floor(down / 2) }
}

/** Pads the GIF canvas evenly in 32 px steps until the main image fits; the GIF motion stays centred. */
export function expandGifToFit(frames: readonly SequenceFrame[], subject: CanvasSize): SequenceFrame[] {
  const first = frames[0]?.canvas
  if (!first) throw new GifCanvasError('empty')
  const units = expansionUnits(subject, first)
  if (GIF_EDGES.some(edge => units[edge] > MAX_EDGE_UNITS)) throw new GifCanvasError('tooLarge')
  return reframe(frames, {
    x: -units.left * GIF_CANVAS_STEP, y: -units.top * GIF_CANVAS_STEP,
    width: first.width + (units.left + units.right) * GIF_CANVAS_STEP, height: first.height + (units.top + units.bottom) * GIF_CANVAS_STEP,
  })
}
