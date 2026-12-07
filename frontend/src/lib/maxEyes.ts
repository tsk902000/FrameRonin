/**
 * Optional eyes overlay for standard Max+1 / Max+2 sheets. Each cell's facing comes from the published action
 * map (max-layouts.json clip names); the face anchor comes from the cell's own pixels: the head is the topmost
 * sizeable solid blob that survives a small erosion (which drops weapon handles, hair strands and thin limbs), cut at
 * the neck. Eyes are only painted onto opaque pixels, and cells whose head is unclear (for example a weapon head
 * raised over the figure) are left off until enabled by hand.
 */
import standard from '../../../skills/spritebook-local/assets/hd2d/max-layouts.json'

export const EYE_CELL = standard.cellSize
export const EYE_FACINGS = ['front', 'threeQuarter', 'side', 'back'] as const
export type EyeFacing = typeof EYE_FACINGS[number]

export interface MaxEyeClip { name: string; row: number; column: number; count: number; facing: EyeFacing; closed: boolean }

export interface HeadBox { left: number; top: number; width: number; height: number; confident: boolean }

export interface EyeStyle {
  color: string
  width: number
  height: number
  highlight: boolean
  /** Eye line as a fraction of the head height, from its top. */
  line: number
  /** Horizontal eye offset from the head centre, as a fraction of the head width. */
  spacing: number
}

export interface EyeCellOverride { dx: number; dy: number; enabled?: boolean }

export interface EyeSettings {
  style: EyeStyle
  nudge: { dx: number; dy: number }
  facings: Readonly<Record<string, EyeFacing>>
  cells: Readonly<Record<string, EyeCellOverride>>
}

export interface EyeCellPlan {
  key: string
  /** Cell origin in sheet pixels. */
  x: number
  y: number
  clip: string
  facing: EyeFacing
  closed: boolean
  head: HeadBox | null
  enabled: boolean
  dx: number
  dy: number
}

export interface EyeStamp { x: number; y: number; color: string }

export const DEFAULT_EYE_STYLE: EyeStyle = { color: '#1f1a2e', width: 1, height: 2, highlight: false, line: 0.58, spacing: 0.2 }
export const EYE_NUDGE_LIMIT = 8
const SOLID = 128
const ERODE = 2
const MIN_BLOB = 12
const NECK_RATIO = 0.7
/** A head candidate has at least this share of the largest centred blob's area. */
const HEAD_SHARE = 0.3

/** Facing from a standard clip name: 朝下 front, 朝左 profile, 朝上 / 左上 back, everything else three-quarter left. */
export function clipFacing(name: string): EyeFacing {
  if (/朝上|左上/.test(name)) return 'back'
  if (/朝左/.test(name)) return 'side'
  if (/朝下/.test(name)) return 'front'
  return 'threeQuarter'
}

export function maxEyeClips(width: number, height: number): MaxEyeClip[] | null {
  const layout = Object.values(standard.layouts).find(item => item.width === width && item.height === height)
  return layout ? layout.clips.map(clip => ({ ...clip, facing: clipFacing(clip.name), closed: /闭眼|眨眼/.test(clip.name) })) : null
}

function cellMask(image: ImageData, x0: number, y0: number, size: number): Uint8Array {
  const mask = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = x0 + x, sy = y0 + y
    if (sx < image.width && sy < image.height && image.data[(sy * image.width + sx) * 4 + 3] >= SOLID) mask[y * size + x] = 1
  }
  return mask
}

/** Square min filter (separable): a pixel survives when every pixel within `radius` is solid. */
function erode(mask: Uint8Array, size: number, radius: number): Uint8Array {
  const pass = (source: Uint8Array, horizontal: boolean) => source.map((_, i) => {
    const x = i % size, y = Math.floor(i / size)
    for (let d = -radius; d <= radius; d++) {
      const nx = horizontal ? x + d : x, ny = horizontal ? y : y + d
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || !source[ny * size + nx]) return 0
    }
    return 1
  })
  return pass(pass(mask, true), false)
}

interface Blob { top: number; bottom: number; area: number; minX: number; maxX: number; rows: Map<number, { min: number; max: number }> }

/** 4-connected components with their row extents. */
function blobs(mask: Uint8Array, size: number): Blob[] {
  const seen = new Uint8Array(mask.length)
  const out: Blob[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue
    const blob: Blob = { top: size, bottom: -1, area: 0, minX: size, maxX: -1, rows: new Map() }
    const stack = [start]
    seen[start] = 1
    while (stack.length) {
      const i = stack.pop()!
      const x = i % size, y = Math.floor(i / size)
      const row = blob.rows.get(y)
      blob.rows.set(y, row ? { min: Math.min(row.min, x), max: Math.max(row.max, x) } : { min: x, max: x })
      blob.area++
      blob.top = Math.min(blob.top, y); blob.bottom = Math.max(blob.bottom, y)
      blob.minX = Math.min(blob.minX, x); blob.maxX = Math.max(blob.maxX, x)
      for (const next of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
        if (next >= 0 && next < mask.length && mask[next] && !seen[next]) { seen[next] = 1; stack.push(next) }
      }
    }
    out.push(blob)
  }
  return out
}

/** Mean x of solid pixels in the lowest 35 % of the figure (feet and legs), and the figure's lowest row. */
function bodyBase(mask: Uint8Array, size: number): { center: number; bottom: number } | null {
  let top = -1, bottom = -1
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const y = Math.floor(i / size); if (top < 0) top = y; bottom = y }
  if (top < 0) return null
  const from = bottom - Math.max(1, Math.round((bottom - top) * 0.35))
  let sum = 0, count = 0
  for (let y = from; y <= bottom; y++) for (let x = 0; x < size; x++) if (mask[y * size + x]) { sum += x; count++ }
  return { center: sum / count, bottom }
}

/**
 * Head rows of a blob. The neck is the row, between 22 % and 60 % of the figure height, that is narrowest relative
 * to the widest row above it (so a wide hat brim over a narrower face is not mistaken for the neck). A short blob
 * that ends well above the feet is a head the erosion already cut free. Otherwise fall back to chibi proportions
 * and report low confidence.
 */
function headRows(blob: Blob, base: { bottom: number }): { bottom: number; neck: boolean } {
  const figure = base.bottom - blob.top + 1
  const from = blob.top + Math.max(4, Math.round(figure * 0.22)), to = Math.min(blob.bottom, blob.top + Math.round(figure * 0.6))
  const width = (y: number) => { const row = blob.rows.get(y); return row ? row.max - row.min + 1 : 0 }
  let widest = 0, neck = -1, best = NECK_RATIO
  for (let y = blob.top; y <= to; y++) {
    if (y >= from && widest >= 4 && width(y) / widest < best) { best = width(y) / widest; neck = y }
    widest = Math.max(widest, width(y))
  }
  if (neck > 0) return { bottom: neck - 1, neck: true }
  const separated = blob.bottom - blob.top + 1 <= figure * 0.6 && blob.bottom + ERODE < base.bottom - 2
  if (separated) return { bottom: blob.bottom, neck: true }
  return { bottom: Math.min(blob.bottom, blob.top + Math.round(figure * 0.42)), neck: false }
}

/**
 * Head blob: the topmost blob with at least HEAD_SHARE of the largest one's area. A weapon head raised over the
 * figure is small after erosion and is skipped, while a head that the erosion cut free from a bigger torso still
 * wins. The pick is clear only when it is also the topmost and the largest blob; otherwise a raised weapon or a
 * small head could be the real one, so the cell is reported as unclear.
 */
function pickHead(pool: readonly Blob[]): { blob: Blob; clear: boolean } {
  const largest = pool.reduce((best, item) => item.area > best.area ? item : best)
  const blob = pool
    .filter(item => item.area >= largest.area * HEAD_SHARE)
    .reduce((best, item) => item.top < best.top || (item.top === best.top && item.area > best.area) ? item : best)
  return { blob, clear: blob.area === largest.area && pool.every(item => item.top >= blob.top) }
}

/** Head box (cell-local pixels) of the figure in one cell, or null for an empty cell. */
export function detectHead(image: ImageData, x0: number, y0: number, size = EYE_CELL): HeadBox | null {
  const mask = cellMask(image, x0, y0, size)
  const base = bodyBase(mask, size)
  if (!base) return null
  let radius = ERODE
  let found = blobs(erode(mask, size, ERODE), size).filter(blob => blob.area >= MIN_BLOB)
  if (!found.length) { radius = 0; found = blobs(mask, size).filter(blob => blob.area >= MIN_BLOB) }
  if (!found.length) return null
  const centred = found.filter(blob => Math.abs((blob.minX + blob.maxX) / 2 - base.center) <= size * 0.3)
  const pool = centred.length ? centred : found
  const { blob, clear } = pickHead(pool)
  const rows = headRows(blob, base)
  let minX = size, maxX = -1
  for (let y = blob.top; y <= rows.bottom; y++) { const row = blob.rows.get(y); if (row) { minX = Math.min(minX, row.min); maxX = Math.max(maxX, row.max) } }
  const left = Math.max(0, minX - radius), top = Math.max(0, blob.top - radius)
  const width = Math.min(size - 1, maxX + radius) - left + 1, height = Math.min(size - 1, rows.bottom + radius) - top + 1
  const aspect = width / height
  const confident = clear && rows.neck && centred.length > 0 && width >= 6 && width <= size * 0.8 && height >= 5 && height <= size * 0.7 && aspect >= 0.6 && aspect <= 2.4
  return { left, top, width, height, confident }
}

/** Every standard clip cell with its detected head (independent of the eye settings). */
export function detectMaxHeads(image: ImageData, clips: readonly MaxEyeClip[]): Map<string, HeadBox | null> {
  const heads = new Map<string, HeadBox | null>()
  for (const clip of clips) for (let i = 0; i < clip.count; i++) {
    const column = clip.column + i
    heads.set(`${clip.row},${column}`, detectHead(image, column * EYE_CELL, clip.row * EYE_CELL))
  }
  return heads
}

export function planEyes(clips: readonly MaxEyeClip[], heads: ReadonlyMap<string, HeadBox | null>, settings: EyeSettings): EyeCellPlan[] {
  return clips.flatMap(clip => Array.from({ length: clip.count }, (_, i) => {
    const column = clip.column + i, key = `${clip.row},${column}`
    const head = heads.get(key) ?? null
    const facing = settings.facings[clip.name] ?? clip.facing
    const cell = settings.cells[key]
    const enabled = facing !== 'back' && head !== null && (cell?.enabled ?? head.confident)
    return { key, x: column * EYE_CELL, y: clip.row * EYE_CELL, clip: clip.name, facing, closed: clip.closed, head, enabled, dx: cell?.dx ?? 0, dy: cell?.dy ?? 0 }
  }))
}

/** Eye centres in cell-local pixels for a head and facing. */
export function eyeCenters(head: HeadBox, facing: EyeFacing, style: EyeStyle): { x: number; y: number }[] {
  const y = head.top + head.height * style.line
  const cx = head.left + head.width / 2, w = head.width
  if (facing === 'front') return [{ x: cx - w * style.spacing, y }, { x: cx + w * style.spacing, y }]
  if (facing === 'threeQuarter') return [{ x: cx - w * (style.spacing + 0.1), y }, { x: cx + w * (style.spacing - 0.12), y }]
  if (facing === 'side') return [{ x: head.left + w * 0.22, y }]
  return []
}

/** Sheet pixels painted for one cell (before the opaque-pixel check). */
export function eyeStamps(plan: EyeCellPlan, style: EyeStyle, nudge: { dx: number; dy: number }): EyeStamp[] {
  if (!plan.enabled || !plan.head) return []
  return eyeCenters(plan.head, plan.facing, style).flatMap(center => {
    const left = plan.x + Math.round(center.x) - Math.floor(style.width / 2) + nudge.dx + plan.dx
    const top = plan.y + Math.round(center.y) - Math.floor(style.height / 2) + nudge.dy + plan.dy
    if (plan.closed) return Array.from({ length: style.width + 1 }, (_, i) => ({ x: left + i, y: top + Math.floor(style.height / 2), color: style.color }))
    const stamps: EyeStamp[] = []
    for (let y = 0; y < style.height; y++) for (let x = 0; x < style.width; x++) {
      const shine = style.highlight && style.width >= 2 && style.height >= 2 && x === style.width - 1 && y === 0
      stamps.push({ x: left + x, y: top + y, color: shine ? '#ffffff' : style.color })
    }
    return stamps
  })
}

function rgb(hex: string): [number, number, number] {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000'
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)]
}

/** New image with the eyes painted onto opaque pixels inside each enabled cell; `painted` counts changed pixels. */
export function applyEyes(image: ImageData, plans: readonly EyeCellPlan[], settings: Pick<EyeSettings, 'style' | 'nudge'>): { image: ImageData; painted: number } {
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  let painted = 0
  for (const plan of plans) for (const stamp of eyeStamps(plan, settings.style, settings.nudge)) {
    if (stamp.x < plan.x || stamp.y < plan.y || stamp.x >= plan.x + EYE_CELL || stamp.y >= plan.y + EYE_CELL) continue
    if (stamp.x >= image.width || stamp.y >= image.height) continue
    const i = (stamp.y * image.width + stamp.x) * 4
    if (image.data[i + 3] < SOLID) continue
    out.data.set([...rgb(stamp.color), 255], i)
    painted++
  }
  return { image: out, painted }
}
