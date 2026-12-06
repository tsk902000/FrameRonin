/**
 * Framing of the themed terrain atlas reference for local image agents. The agents draw on fixed canvases (Codex and
 * the Gemini renderer behind Antigravity and Claude both offer 3:2), so the 2:1 and 16:9 layout references are padded
 * onto that canvas before the run and the padding is cropped off the result again. Results with another shape are
 * fitted instead of refused: flat letterbox bands are trimmed, and what is left is read from the same relative area.
 */

export interface FrameSize {
  width: number
  height: number
}

export interface FrameRect extends FrameSize {
  x: number
  y: number
}

/** A reference scaled by `scale` and centred on a padded canvas of `width` × `height`; `inner` is where it sits. */
export interface ThemeFrame extends FrameSize {
  scale: number
  inner: FrameRect
}

/** How a result was read back: as is, from inside the agent padding, from inside letterbox bands, or approximately. */
export type ThemeFit = 'whole' | 'padding' | 'letterbox' | 'approximate'

export interface ThemeCrop {
  rect: FrameRect
  fit: ThemeFit
}

/** Canvas shape the local agents draw at (Codex 1536 × 1024; the Gemini renderer offers 3:2 too). */
export const THEME_AGENT_ASPECT: FrameSize = { width: 3, height: 2 }
/** Relative aspect drift still read as the same shape (resampling and rounding by the agent). */
export const THEME_FRAME_TOLERANCE = 0.03
/** Flat colour of the padding bands, so an agent can tell padding from the layout's checkerboard. */
export const THEME_PADDING_COLOUR = '#bdbdbd'
const MAX_SCALE = 8
/** Per-channel difference within which a row or column of pixels counts as one flat band colour. */
const FLAT_TOLERANCE = 12
/** Letterbox bands may cover at most this share of a side. */
const MAX_BAND_SHARE = 0.45

export function aspectFits(size: FrameSize, target: FrameSize, tolerance = THEME_FRAME_TOLERANCE): boolean {
  const ratio = (size.width * target.height) / (size.height * target.width)
  return ratio <= 1 + tolerance && ratio >= 1 / (1 + tolerance)
}

/**
 * The smallest whole scale at which `reference` sits centred on an exact `aspect` canvas with whole-pixel padding
 * (nine-grid 256 × 128 → 768 × 512, Tile16 256 × 144 → 768 × 512). A reference that already has the shape is unpadded.
 */
export function paddedFrame(reference: FrameSize, aspect: FrameSize = THEME_AGENT_ASPECT): ThemeFrame {
  for (let scale = 1; scale <= MAX_SCALE; scale++) {
    const w = reference.width * scale, h = reference.height * scale
    const wide = w * aspect.height >= h * aspect.width
    const width = wide ? w : h * aspect.width / aspect.height
    const height = wide ? w * aspect.height / aspect.width : h
    if (!Number.isInteger(width) || !Number.isInteger(height) || (width - w) % 2 || (height - h) % 2) continue
    return { width, height, scale, inner: { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h } }
  }
  return { ...reference, scale: 1, inner: { x: 0, y: 0, ...reference } }
}

/** `frame.inner` at the same relative place on an image of `size` (the agent may have drawn the frame at any scale). */
function relativeInner(frame: ThemeFrame, size: FrameSize, offset: { x: number; y: number } = { x: 0, y: 0 }): FrameRect {
  const sx = size.width / frame.width, sy = size.height / frame.height
  return {
    x: offset.x + Math.round(frame.inner.x * sx), y: offset.y + Math.round(frame.inner.y * sy),
    width: Math.max(1, Math.round(frame.inner.width * sx)), height: Math.max(1, Math.round(frame.inner.height * sy)),
  }
}

function sameColour(data: Uint8ClampedArray, a: number, b: number): boolean {
  if (data[a + 3] === 0 && data[b + 3] === 0) return true
  for (let c = 0; c < 4; c++) if (Math.abs(data[a + c] - data[b + c]) > FLAT_TOLERANCE) return false
  return true
}

interface PixelLine {
  start: number
  step: number
  count: number
}

/** Whether every pixel of a row (or column) matches the band colour at byte offset `colour`. */
function flatLine(image: ImageData, colour: number, { start, step, count }: PixelLine): boolean {
  for (let i = 0, at = start; i < count; i++, at += step) if (!sameColour(image.data, colour, at * 4)) return false
  return true
}

/** Thickness of a flat band of one colour along one edge; `line(i)` is the i-th row or column in from that edge. */
function bandDepth(image: ImageData, lines: number, line: (index: number) => PixelLine): number {
  const limit = Math.floor(lines * MAX_BAND_SHARE)
  const colour = line(0).start * 4
  let depth = 0
  while (depth < limit && flatLine(image, colour, line(depth))) depth++
  return depth
}

/** The image without flat letterbox or pillarbox bands along its edges. */
export function trimFlatBands(image: ImageData): FrameRect {
  const { width: w, height: h } = image
  const top = bandDepth(image, h, row => ({ start: row * w, step: 1, count: w }))
  const bottom = bandDepth(image, h, row => ({ start: (h - 1 - row) * w, step: 1, count: w }))
  const y = top, height = Math.max(1, h - top - bottom)
  const left = bandDepth(image, w, column => ({ start: y * w + column, step: w, count: height }))
  const right = bandDepth(image, w, column => ({ start: y * w + w - 1 - column, step: w, count: height }))
  return { x: left, y, width: Math.max(1, w - left - right), height }
}

/**
 * Where the layout reference is on a restyled image. `frame` is the padded canvas the agent was given (null when the
 * plain reference was used). Only a shape that matches nothing is read approximately: from the padded frame's
 * relative place when one was sent, otherwise from the whole image, stretched to the reference.
 */
export function locateReference(image: ImageData, reference: FrameSize, frame: ThemeFrame | null): ThemeCrop {
  const whole: FrameRect = { x: 0, y: 0, width: image.width, height: image.height }
  const padded = frame ?? paddedFrame(reference)
  if (aspectFits(whole, reference)) return { rect: whole, fit: 'whole' }
  if (aspectFits(whole, padded)) return { rect: relativeInner(padded, whole), fit: 'padding' }
  const trimmed = trimFlatBands(image)
  if (aspectFits(trimmed, reference)) return { rect: trimmed, fit: 'letterbox' }
  if (aspectFits(trimmed, padded)) return { rect: relativeInner(padded, trimmed, trimmed), fit: 'letterbox' }
  return { rect: frame ? relativeInner(frame, whole) : whole, fit: 'approximate' }
}
