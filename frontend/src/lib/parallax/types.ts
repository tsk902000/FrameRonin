/**
 * Background Studio: a scrolling background built from layers that move at different speeds (parallax). Layers are
 * always listed back to front, and each one repeats sideways.
 */

/** How a layer fills its strip: a backdrop covers it, a standing layer rises from the bottom edge, a floating layer hangs free. */
export const LAYER_KINDS = ['fill', 'ground', 'float'] as const
export type LayerKind = typeof LAYER_KINDS[number]

/** How a layer meets its own repeat: as drawn, with its two ends overlapped along their best-matching line, or followed by its mirror image. */
export const WRAP_MODES = ['asDrawn', 'overlap', 'mirror'] as const
export type WrapMode = typeof WRAP_MODES[number]

/** A layer to draw. */
export interface LayerSpec {
  id: string
  /** Shown on the page and written to manifests, in the language it was typed in. */
  label: string
  /** Export name: lowercase ASCII words joined by underscores; may be empty until the result is built. */
  slug: string
  kind: LayerKind
  /** What the model should draw, in English. */
  prompt: string
  /** Standing layers: how far up its strip the layer reaches, from MIN_RISE to 1. */
  rise: number
  /** Share of the camera's travel the layer follows: 0 stays with the camera, 1 moves with the world. */
  speed: number
  /** Movement of its own in pixels per second, to the right when positive (clouds, mist). */
  drift: number
}

/** Pixels of the game view the background is made for. Every generated layer is as tall as the view. */
export type ViewSize = readonly [width: number, height: number]
export const VIEWS: readonly ViewSize[] = [[320, 180], [384, 216], [480, 270], [640, 360], [960, 540]]
export const DEFAULT_VIEW: ViewSize = VIEWS[2]!

/** Layers drawn on one generated sheet. */
export const MAX_LAYERS = 6
/** Layers of a background made from the user's own images. */
export const MAX_IMPORTED_LAYERS = 10
export const MAX_SPEED = 2
export const MAX_DRIFT = 200
export const MIN_RISE = 0.1
export const MAX_PROMPT = 300
export const MAX_LABEL = 40

/** A layer that moves faster than the world is nearer than the game itself, so it is drawn in front of it. */
export function inFront(speed: number): boolean {
  return speed > 1
}
