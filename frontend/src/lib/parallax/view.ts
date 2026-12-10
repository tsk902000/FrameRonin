import { context2d, newCanvas } from '../spriteCanvas'
import type { ViewSize } from './types'

/** Pixels per second a preview's camera travels until the user changes it. */
export const DEFAULT_PACE = 60

/** A layer ready to draw: its image as it repeats, and how it moves. */
export interface DrawnLayer {
  canvas: HTMLCanvasElement
  speed: number
  drift: number
}

/**
 * How far a layer has slid to the left, from 0 up to its width, when the camera has travelled `camera` pixels and
 * `seconds` have passed. The layer follows `speed` of the camera's travel and drifts by its own movement on top, so
 * a copy of it starts this far left of the view's left edge. Game engines place their layers by the same rule.
 */
export function layerShift(width: number, speed: number, drift: number, camera: number, seconds: number): number {
  const shift = (camera * speed - drift * seconds) % width
  return shift < 0 ? shift + width : shift
}

/** Draws the view back to front. Every layer stands on the view's bottom edge and repeats across its width. */
export function drawView(ctx: CanvasRenderingContext2D, layers: readonly DrawnLayer[], view: ViewSize, camera: number, seconds: number): void {
  ctx.clearRect(0, 0, view[0], view[1])
  for (const { canvas, speed, drift } of layers) {
    if (!canvas.width) continue
    const top = view[1] - canvas.height
    for (let x = -Math.round(layerShift(canvas.width, speed, drift, camera, seconds)); x < view[0]; x += canvas.width) ctx.drawImage(canvas, x, top)
  }
}

/**
 * All layers in one picture, as the view shows them before the camera moves. When every layer repeats at the same
 * width the picture is that wide and repeats too, so it works as a single looping background (an RPG Maker
 * parallax); otherwise it is one view wide.
 */
export function flatCanvas(layers: readonly DrawnLayer[], view: ViewSize): HTMLCanvasElement {
  const widths = new Set(layers.map(layer => layer.canvas.width))
  const width = widths.size === 1 ? layers[0]!.canvas.width : view[0]
  const canvas = newCanvas(width, view[1])
  drawView(context2d(canvas), layers, [width, view[1]], 0, 0)
  return canvas
}
