/** Mask-based selections (rectangle, ellipse, polygon, freehand) and the pixel operations that use them. */
import type { Point } from './raster'

export type SelectionShape = 'rectangle' | 'ellipse' | 'polygon' | 'freehand'

export type Outline =
  | { kind: 'rect' | 'ellipse'; x: number; y: number; w: number; h: number }
  | { kind: 'polygon'; points: Point[] }

export interface Rect { x: number; y: number; w: number; h: number }

export interface Selection {
  width: number
  height: number
  mask: Uint8Array
  bounds: Rect
  outline: Outline
}

function fromPredicate(width: number, height: number, outline: Outline, box: Rect, inside: (x: number, y: number) => boolean): Selection | null {
  const mask = new Uint8Array(width * height)
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = Math.max(0, box.y); y < Math.min(height, box.y + box.h); y++) {
    for (let x = Math.max(0, box.x); x < Math.min(width, box.x + box.w); x++) {
      if (!inside(x, y)) continue
      mask[y * width + x] = 1
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
  }
  if (maxX < 0) return null
  return { width, height, mask, outline, bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } }
}

function dragBox(a: Point, b: Point): Rect {
  const x = Math.min(Math.floor(a.x), Math.floor(b.x))
  const y = Math.min(Math.floor(a.y), Math.floor(b.y))
  return { x, y, w: Math.max(Math.floor(a.x), Math.floor(b.x)) - x + 1, h: Math.max(Math.floor(a.y), Math.floor(b.y)) - y + 1 }
}

export function rectSelection(a: Point, b: Point, width: number, height: number): Selection | null {
  const box = dragBox(a, b)
  if (box.w < 2 && box.h < 2) return null
  return fromPredicate(width, height, { kind: 'rect', ...box }, box, () => true)
}

export function ellipseSelection(a: Point, b: Point, width: number, height: number): Selection | null {
  const box = dragBox(a, b)
  if (box.w < 2 || box.h < 2) return null
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, rx = box.w / 2, ry = box.h / 2
  return fromPredicate(width, height, { kind: 'ellipse', ...box }, box, (x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1)
}

function insidePolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Polygon and freehand selections: pixel centres inside the closed path (even–odd rule). */
export function polygonSelection(points: readonly Point[], width: number, height: number): Selection | null {
  if (points.length < 3) return null
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
  const box = { x: Math.floor(Math.min(...xs)), y: Math.floor(Math.min(...ys)), w: Math.ceil(Math.max(...xs) - Math.min(...xs)) + 2, h: Math.ceil(Math.max(...ys) - Math.min(...ys)) + 2 }
  return fromPredicate(width, height, { kind: 'polygon', points: [...points] }, box, (x, y) => insidePolygon(x + 0.5, y + 0.5, points))
}

export function selectionContains(sel: Selection, x: number, y: number): boolean {
  const px = Math.floor(x), py = Math.floor(y)
  return px >= 0 && py >= 0 && px < sel.width && py < sel.height && sel.mask[py * sel.width + px] === 1
}

/** Clamps a move so the selection bounds stay on the canvas. */
export function clampOffset(sel: Selection, dx: number, dy: number): { dx: number; dy: number } {
  const { x, y, w, h } = sel.bounds
  return { dx: Math.max(-x, Math.min(sel.width - (x + w), Math.round(dx))), dy: Math.max(-y, Math.min(sel.height - (y + h), Math.round(dy))) }
}

export function translateSelection(sel: Selection, dx: number, dy: number): Selection {
  const mask = new Uint8Array(sel.mask.length)
  for (let y = sel.bounds.y; y < sel.bounds.y + sel.bounds.h; y++) {
    for (let x = sel.bounds.x; x < sel.bounds.x + sel.bounds.w; x++) {
      const nx = x + dx, ny = y + dy
      if (sel.mask[y * sel.width + x] && nx >= 0 && ny >= 0 && nx < sel.width && ny < sel.height) mask[ny * sel.width + nx] = 1
    }
  }
  const o = sel.outline
  const outline: Outline = o.kind === 'polygon' ? { kind: 'polygon', points: o.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : { ...o, x: o.x + dx, y: o.y + dy }
  return { ...sel, mask, outline, bounds: { ...sel.bounds, x: sel.bounds.x + dx, y: sel.bounds.y + dy } }
}

/** True when the selection mask was made for an image of this size (e.g. not stale after an undo that resized the canvas). */
export function fitsImage(sel: Selection, image: { width: number; height: number }): boolean {
  return sel.width === image.width && sel.height === image.height
}

/** Full-size image holding only the selected pixels (empty when the selection does not fit the image). */
export function extractSelected(image: ImageData, sel: Selection): ImageData {
  const out = new Uint8ClampedArray(image.data.length)
  if (!fitsImage(sel, image)) return new ImageData(out, image.width, image.height)
  for (let p = 0; p < sel.mask.length; p++) if (sel.mask[p]) out.set(image.data.subarray(p * 4, p * 4 + 4), p * 4)
  return new ImageData(out, image.width, image.height)
}

/** Clears the selected pixels; returns the input unchanged when the selection does not fit the image. */
export function clearSelected(image: ImageData, sel: Selection): ImageData {
  if (!fitsImage(sel, image)) return image
  const out = new Uint8ClampedArray(image.data)
  for (let p = 0; p < sel.mask.length; p++) if (sel.mask[p]) out.fill(0, p * 4, p * 4 + 4)
  return new ImageData(out, image.width, image.height)
}

/** Cuts the selected pixels and writes them back at the offset (origin becomes transparent); no-op when the selection does not fit. */
export function moveSelected(image: ImageData, sel: Selection, dx: number, dy: number): { image: ImageData; selection: Selection } {
  if (!fitsImage(sel, image)) return { image, selection: sel }
  const out = clearSelected(image, sel)
  const moved = translateSelection(sel, dx, dy)
  for (let y = sel.bounds.y; y < sel.bounds.y + sel.bounds.h; y++) {
    for (let x = sel.bounds.x; x < sel.bounds.x + sel.bounds.w; x++) {
      const nx = x + dx, ny = y + dy
      if (!sel.mask[y * sel.width + x] || nx < 0 || ny < 0 || nx >= sel.width || ny >= sel.height) continue
      out.data.set(image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4), (ny * image.width + nx) * 4)
    }
  }
  return { image: out, selection: moved }
}

/** Selection covering every visible pixel of a pasted layer, outlined by its bounding box. */
export function selectionFromAlpha(image: ImageData): Selection | null {
  const sel = fromPredicate(image.width, image.height, { kind: 'rect', x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: image.width, h: image.height },
    (x, y) => image.data[(y * image.width + x) * 4 + 3]! > 0)
  return sel ? { ...sel, outline: { kind: 'rect', ...sel.bounds } } : null
}
