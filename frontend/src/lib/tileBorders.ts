import { ruleLayout, wangInside, type AutoRule } from './autotiles'

export type BorderKind = 'blob' | 'wang'
export type BorderEdgeStyle = 'straight' | 'rounded' | 'jagged'

/** Two-terrain relation recorded when borders are generated: the base terrain is painted over the border terrain. */
export interface BorderRelation {
  kind: BorderKind
  base: string
  border: string
  /** Atlas index of the pure border-terrain tile. */
  fill: number
  /** Atlas index of the pure base-terrain tile. */
  full: number
  edge: number
  style: BorderEdgeStyle
  outline: boolean
}

export interface BorderOptions {
  kind: BorderKind
  tileWidth: number
  tileHeight: number
  /** Border band width as a percentage of the tile size (blob only). */
  edge: number
  style: BorderEdgeStyle
  outline: boolean
  /** Add one row of flipped interior tiles registered as random variations. */
  variants: boolean
}

export const BORDER_EDGE_MIN = 10
export const BORDER_EDGE_MAX = 45
const OUTLINE_SHADE = 0.62
const BORDER_STYLES: readonly BorderEdgeStyle[] = ['straight', 'rounded', 'jagged']

export function borderRule(kind: BorderKind): AutoRule {
  return kind === 'blob' ? 'terrain47' : 'wang16'
}

/** Pure base and pure border tile indices for a generated set. */
export function borderAnchors(kind: BorderKind): { full: number; fill: number } {
  return kind === 'blob' ? { full: 46, fill: 47 } : { full: 15, fill: 0 }
}

export function isBorderEdgeStyle(value: unknown): value is BorderEdgeStyle {
  return BORDER_STYLES.includes(value as BorderEdgeStyle)
}

function stepHash(step: number, seed: number) {
  let h = Math.imul(step + 1, 0x9e3779b1) ^ Math.imul(seed + 7, 0x85ebca6b)
  h ^= h >>> 15
  h = Math.imul(h, 0xc2b2ae35)
  return (h >>> 0) % 3 - 1
}

/** Pixel-stepped offset in [-1, 1], zero next to the tile ends so neighbouring tiles meet cleanly. */
function jag(style: BorderEdgeStyle, t: number, length: number, seed: number) {
  if (style !== 'jagged' || t < 2 || t > length - 3) return 0
  return stepHash(Math.floor(t / 2), seed)
}

interface Bands {
  width: number
  height: number
  ex: number
  ey: number
  style: BorderEdgeStyle
}

function outsideBands(mask: number, b: Bands, cx: number, cy: number) {
  const { width, height, ex, ey, style } = b
  const px = Math.floor(cx), py = Math.floor(cy)
  if (!(mask & 1) && cy < ey + jag(style, px, width, 1)) return true
  if (!(mask & 4) && cy > height - ey - jag(style, px, width, 3)) return true
  if (!(mask & 8) && cx < ex + jag(style, py, height, 4)) return true
  return !(mask & 2) && cx > width - ex - jag(style, py, height, 2)
}

// [side a, side b, diagonal, corner x (0 or 1), corner y (0 or 1)]
const CORNERS = [[1, 2, 16, 1, 0], [2, 4, 32, 1, 1], [4, 8, 64, 0, 1], [8, 1, 128, 0, 0]] as const

function insideNotch(b: Bands, cx: number, cy: number, kx: number, ky: number) {
  const dx = Math.abs(kx * b.width - cx), dy = Math.abs(ky * b.height - cy)
  if (b.style === 'straight') return dx < b.ex && dy < b.ey
  return (dx / b.ex) ** 2 + (dy / b.ey) ** 2 < 1
}

function outsideRounding(b: Bands, cx: number, cy: number, kx: number, ky: number) {
  if (b.style === 'straight') return false
  const rx = Math.max(1, b.ex * 0.6), ry = Math.max(1, b.ey * 0.6)
  const ox = kx ? b.width - b.ex - rx : b.ex + rx, oy = ky ? b.height - b.ey - ry : b.ey + ry
  const dx = kx ? cx - ox : ox - cx, dy = ky ? cy - oy : oy - cy
  return dx > 0 && dy > 0 && (dx / rx) ** 2 + (dy / ry) ** 2 > 1
}

/**
 * Classify a blob tile pixel (centre at px + 0.5, py + 0.5) as base terrain. Unconnected sides
 * become a border band, missing diagonals at inside corners become a notch and outside corners are rounded.
 */
export function blobInside(mask: number, width: number, height: number, edgePercent: number,
  style: BorderEdgeStyle): (px: number, py: number) => boolean {
  const bands: Bands = {
    width, height, style,
    ex: Math.max(1, Math.round(width * edgePercent / 100)),
    ey: Math.max(1, Math.round(height * edgePercent / 100)),
  }
  return (px, py) => {
    const cx = px + 0.5, cy = py + 0.5
    if (outsideBands(mask, bands, cx, cy)) return false
    for (const [a, b, diagonal, kx, ky] of CORNERS) {
      const sides = (mask & a ? 1 : 0) + (mask & b ? 1 : 0)
      if (sides === 2 && !(mask & diagonal) && insideNotch(bands, cx, cy, kx, ky)) return false
      if (sides === 0 && outsideRounding(bands, cx, cy, kx, ky)) return false
    }
    return true
  }
}

function wangClassifier(mask: number, width: number, height: number, style: BorderEdgeStyle) {
  if (style === 'straight') {
    return (px: number, py: number) => {
      const east = px + 0.5 >= width / 2, south = py + 0.5 >= height / 2
      const bit = east ? (south ? 2 : 1) : (south ? 4 : 8)
      return (mask & bit) !== 0
    }
  }
  const field = wangInside(mask, width, height)
  if (style === 'rounded') return field
  return (px: number, py: number) => {
    const edge = px <= 0 || py <= 0 || px >= width - 1 || py >= height - 1
    return edge ? field(px, py) : field(px + jag('jagged', py, height, 5) * 0.5, py + jag('jagged', px, width, 6) * 0.5)
  }
}

/** Pixel classifier for one tile of a generated border set. */
export function borderClassifier(kind: BorderKind, mask: number,
  options: Pick<BorderOptions, 'tileWidth' | 'tileHeight' | 'edge' | 'style'>): (px: number, py: number) => boolean {
  const { tileWidth: w, tileHeight: h, edge, style } = options
  return kind === 'blob' ? blobInside(mask, w, h, edge, style) : wangClassifier(mask, w, h, style)
}

function composeTile(out: ImageData, base: ImageData, border: ImageData, inside: (px: number, py: number) => boolean, outline: boolean) {
  const { width, height } = out
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    const i = (py * width + px) * 4
    const isBase = inside(px, py)
    const source = isBase ? base : border
    const edge = isBase && outline && (!inside(px - 1, py) || !inside(px + 1, py) || !inside(px, py - 1) || !inside(px, py + 1))
    const shade = edge ? OUTLINE_SHADE : 1
    out.data[i] = source.data[i] * shade
    out.data[i + 1] = source.data[i + 1] * shade
    out.data[i + 2] = source.data[i + 2] * shade
    out.data[i + 3] = source.data[i + 3]
  }
}

function texturePixels(source: CanvasImageSource, width: number, height: number, flipX = false, flipY = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  ctx.translate(flipX ? width : 0, flipY ? height : 0)
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  ctx.drawImage(source, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

const BLOB_VARIANTS = [[false, true], [true, false], [true, true]] as const
const WANG_VARIANTS = [[false, true], [true, false]] as const

function variantRow(kind: BorderKind, columns: number, rows: number) {
  const flips = kind === 'blob' ? BLOB_VARIANTS : WANG_VARIANTS
  const { full, fill } = borderAnchors(kind)
  const start = columns * rows
  const variations: Record<number, number[]> = {
    [full]: flips.map((_, i) => start + i),
    [fill]: flips.map((_, i) => start + flips.length + i),
  }
  return { flips, variations }
}

export interface BuiltBorderSet {
  file: File
  rule: AutoRule
  relation: BorderRelation
  variations: Record<number, number[]>
}

/** Build a two-terrain transition atlas (47 blob + fill tile, or 16 Wang corner tiles). */
export async function buildBorderAtlas(base: CanvasImageSource, border: CanvasImageSource, options: BorderOptions,
  names: { base: string; border: string }): Promise<BuiltBorderSet> {
  const { kind, tileWidth: w, tileHeight: h } = options
  const rule = borderRule(kind)
  const { columns, rows, masks } = ruleLayout(rule)
  const baseData = texturePixels(base, w, h), borderData = texturePixels(border, w, h)
  const extra = options.variants ? variantRow(kind, columns, rows) : undefined
  const atlas = document.createElement('canvas')
  atlas.width = columns * w
  atlas.height = (rows + (extra ? 1 : 0)) * h
  const ctx = atlas.getContext('2d')!
  const { full, fill } = borderAnchors(kind)
  const tile = new ImageData(w, h)
  masks.forEach((mask, index) => {
    composeTile(tile, baseData, borderData, borderClassifier(kind, mask, options), options.outline)
    ctx.putImageData(tile, (index % columns) * w, Math.floor(index / columns) * h)
  })
  if (kind === 'blob') ctx.putImageData(borderData, (fill % columns) * w, Math.floor(fill / columns) * h)
  extra?.flips.forEach(([flipX, flipY], i) => {
    ctx.putImageData(texturePixels(base, w, h, flipX, flipY), i * w, rows * h)
    ctx.putImageData(texturePixels(border, w, h, flipX, flipY), (extra.flips.length + i) * w, rows * h)
  })
  const blob = await new Promise<Blob>((resolve, reject) => atlas.toBlob(b => b ? resolve(b) : reject(new Error('PNG')), 'image/png'))
  return {
    file: new File([blob], `${kind}-borders.png`, { type: 'image/png' }),
    rule,
    relation: { kind, base: names.base, border: names.border, fill, full, edge: options.edge, style: options.style, outline: options.outline },
    variations: extra?.variations ?? {},
  }
}
