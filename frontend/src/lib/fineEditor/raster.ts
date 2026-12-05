/** Pixel drawing primitives for the fine editor. `paint*` mutate a working buffer; the rest return new images. */
export type Rgba = [number, number, number, number]
export interface Point { x: number; y: number }

export function hexToRgba(hex: string): Rgba {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim())
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16), 255] : [0, 0, 0, 255]
}

export function rgbaToHex([r, g, b]: Rgba | number[]): string {
  return '#' + [r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')
}

/** Stamps a disc of `size` pixels centred on (px, py); colour null erases. Mutates `buf`. */
export function stampDisc(buf: ImageData, px: number, py: number, size: number, color: Rgba | null): void {
  const r = Math.max(0.5, size / 2)
  const cx = Math.floor(px) + 0.5
  const cy = Math.floor(py) + 0.5
  const reach = Math.ceil(r)
  for (let y = Math.max(0, Math.floor(py) - reach); y <= Math.min(buf.height - 1, Math.floor(py) + reach); y++) {
    for (let x = Math.max(0, Math.floor(px) - reach); x <= Math.min(buf.width - 1, Math.floor(px) + reach); x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r && size > 1) continue
      if (size <= 1 && (x !== Math.floor(px) || y !== Math.floor(py))) continue
      const i = (y * buf.width + x) * 4
      if (color) buf.data.set(color, i)
      else buf.data[i + 3] = 0
    }
  }
}

/** Integer points from a to b inclusive (Bresenham). */
export function linePoints(a: Point, b: Point): Point[] {
  let x0 = Math.floor(a.x), y0 = Math.floor(a.y)
  const x1 = Math.floor(b.x), y1 = Math.floor(b.y)
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  const out: Point[] = []
  for (;;) {
    out.push({ x: x0, y: y0 })
    if (x0 === x1 && y0 === y1) return out
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x0 += sx }
    if (e2 <= dx) { err += dx; y0 += sy }
  }
}

/** Stamps along a segment so fast pointer moves still draw a continuous stroke. Mutates `buf`. */
export function paintSegment(buf: ImageData, a: Point, b: Point, size: number, color: Rgba | null): void {
  for (const p of linePoints(a, b)) stampDisc(buf, p.x, p.y, size, color)
}

function normRect(a: Point, b: Point) {
  return { x0: Math.min(Math.floor(a.x), Math.floor(b.x)), y0: Math.min(Math.floor(a.y), Math.floor(b.y)), x1: Math.max(Math.floor(a.x), Math.floor(b.x)), y1: Math.max(Math.floor(a.y), Math.floor(b.y)) }
}

export function rectPoints(a: Point, b: Point, filled: boolean): Point[] {
  const { x0, y0, x1, y1 } = normRect(a, b)
  const out: Point[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (filled || x === x0 || x === x1 || y === y0 || y === y1) out.push({ x, y })
  }
  return out
}

function insideEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean {
  return ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1
}

/** Pixels of the ellipse inscribed in the drag box; outline keeps pixels with an outside 4-neighbour. */
export function ellipsePoints(a: Point, b: Point, filled: boolean): Point[] {
  const { x0, y0, x1, y1 } = normRect(a, b)
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2
  const rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2
  const out: Point[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!insideEllipse(x, y, cx, cy, rx, ry)) continue
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !insideEllipse(x + dx!, y + dy!, cx, cy, rx, ry))
    if (filled || edge) out.push({ x, y })
  }
  return out
}

/** Returns a copy with the points painted (stamped with `size` when larger than one pixel). */
export function paintPoints(image: ImageData, points: readonly Point[], size: number, color: Rgba | null): ImageData {
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  for (const p of points) stampDisc(out, p.x, p.y, size, color)
  return out
}

/** Paint bucket: fills the 4-connected region whose RGBA is within `tolerance` of the seed. */
export function floodFill(image: ImageData, x: number, y: number, color: Rgba, tolerance: number): ImageData | null {
  const { width: w, height: h, data } = image
  const px = Math.floor(x), py = Math.floor(y)
  if (px < 0 || py < 0 || px >= w || py >= h) return null
  const seed = (py * w + px) * 4
  const s = [data[seed]!, data[seed + 1]!, data[seed + 2]!, data[seed + 3]!]
  const limit = tolerance * tolerance
  const near = (i: number) => (data[i]! - s[0]!) ** 2 + (data[i + 1]! - s[1]!) ** 2 + (data[i + 2]! - s[2]!) ** 2 + (data[i + 3]! - s[3]!) ** 2 <= limit
  const out = new Uint8ClampedArray(data)
  const seen = new Uint8Array(w * h)
  const stack = [py * w + px]
  seen[py * w + px] = 1
  while (stack.length) {
    const p = stack.pop()!
    out.set(color, p * 4)
    const cx = p % w
    for (const n of [cx > 0 ? p - 1 : -1, cx < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p + w < w * h ? p + w : -1]) {
      if (n < 0 || seen[n]) continue
      seen[n] = 1
      if (near(n * 4)) stack.push(n)
    }
  }
  return new ImageData(out, w, h)
}

/**
 * Edge clean-up for AI sprites: edge pixels (touching transparency) take the most common colour of their opaque
 * interior neighbours, and alpha is snapped to 0/255 so halos and colour fringes disappear.
 */
export function cleanEdges(image: ImageData): ImageData {
  const { width: w, height: h, data } = image
  const out = new Uint8ClampedArray(data)
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3]! >= 128
  const interior = (x: number, y: number) => solid(x, y) && solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4
    if (data[i + 3]! < 128) { out.fill(0, i, i + 4); continue }
    out[i + 3] = 255
    if (interior(x, y)) continue
    const votes = new Map<number, number>()
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!interior(x + dx, y + dy)) continue
      const j = ((y + dy) * w + x + dx) * 4
      const key = (data[j]! << 16) | (data[j + 1]! << 8) | data[j + 2]!
      votes.set(key, (votes.get(key) ?? 0) + 1)
    }
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]
    if (best) out.set([(best[0] >> 16) & 255, (best[0] >> 8) & 255, best[0] & 255], i)
  }
  return new ImageData(out, w, h)
}
