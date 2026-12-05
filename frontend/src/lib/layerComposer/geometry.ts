import type {
  FrameMode, FrameRef, Grid, PixelRect, Placement, ResolvedAsset, ResolvedTransform, SheetAsset, Viewport,
} from './types'

export const SCALE_MIN = 0.1
export const SCALE_MAX = 8
export const MAX_GRID = 64
export const MAX_FRAMES = 512
/** Largest |x|, |y| and |pivot| of a placed layer, in character-frame pixels (UI and loaded files alike). */
export const POSITION_LIMIT = 8192
/** Largest shared output frame; beyond this the preview canvas and exported sheets stop working. */
export const MAX_VIEWPORT_SIDE = 8192
export const MAX_VIEWPORT_PIXELS = 32_000_000

export function clampInt(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min
}

export function clampNumber(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** A whole-pixel coordinate within ±POSITION_LIMIT; non-finite values become 0. */
export function clampCoord(value: number): number {
  return Number.isFinite(value) ? Math.min(POSITION_LIMIT, Math.max(-POSITION_LIMIT, Math.round(value))) : 0
}

/** Keeps position and pivot inside ±POSITION_LIMIT so a placement cannot blow up the shared viewport. */
export function clampPosition(p: Placement): Placement {
  const pivot = (value: number | undefined) => (value === undefined || !Number.isFinite(value) ? undefined : clampCoord(value))
  return { ...p, x: clampCoord(p.x), y: clampCoord(p.y), pivotX: pivot(p.pivotX), pivotY: pivot(p.pivotY) }
}

export function sheetGrid(width: number, height: number, cols: number, rows: number): Grid | null {
  const c = clampInt(cols, 1, MAX_GRID)
  const r = clampInt(rows, 1, MAX_GRID)
  const frameW = Math.floor(width / c)
  const frameH = Math.floor(height / r)
  return frameW > 0 && frameH > 0 ? { cols: c, rows: r, frameW, frameH, frameCount: c * r } : null
}

export function resolveAsset(asset: SheetAsset): ResolvedAsset | null {
  const grid = sheetGrid(asset.sheet.width, asset.sheet.height, asset.cols, asset.rows)
  return grid ? { asset, grid } : null
}

export function gridCell(grid: Grid, index: number): PixelRect {
  return { x: (index % grid.cols) * grid.frameW, y: Math.floor(index / grid.cols) * grid.frameH, w: grid.frameW, h: grid.frameH }
}

/** Output frame → source frame of a weapon/effect sheet ("loop" repeats, "clamp" holds the last frame). */
export function sourceFrameIndex(outputIndex: number, count: number, mode: FrameMode): number {
  if (count <= 1) return 0
  return mode === 'clamp' ? Math.min(outputIndex, count - 1) : outputIndex % count
}

export function frameRefValid(ref: FrameRef, grid: Grid | null, width: number, height: number): boolean {
  if (ref.kind === 'grid') return !!grid && ref.index >= 0 && ref.index < grid.frameCount
  const { x, y, w, h } = ref.rect
  return w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height
}

export function frameRefSize(ref: FrameRef, grid: Grid | null): { w: number; h: number } | null {
  if (ref.kind === 'rect') return { w: ref.rect.w, h: ref.rect.h }
  return grid ? { w: grid.frameW, h: grid.frameH } : null
}

export function frameRefRect(ref: FrameRef, grid: Grid | null): PixelRect | null {
  if (ref.kind === 'rect') return { ...ref.rect }
  return grid ? gridCell(grid, ref.index) : null
}

export function defaultPlacement(): Placement {
  return { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, visible: true, rects: [], strokes: [], behind: false }
}

export function clonePlacement(p: Placement): Placement {
  return {
    ...p,
    rects: p.rects.map(rect => ({ ...rect })),
    strokes: p.strokes.map(stroke => ({ ...stroke, points: stroke.points.map(point => ({ ...point })) })),
  }
}

/** A list with exactly `length` placements: existing ones are kept, missing ones are defaults. */
export function fitPlacements(list: readonly Placement[], length: number): Placement[] {
  return Array.from({ length: Math.max(0, length) }, (_, i) => (list[i] ? list[i] : defaultPlacement()))
}

export function pickAsset(placement: Placement | undefined, assets: readonly ResolvedAsset[]): ResolvedAsset | null {
  if (!assets.length || placement?.visible === false) return null
  if (placement?.assetId) return assets.find(item => item.asset.id === placement.assetId) ?? assets[0]
  return assets[0]
}

export function resolveTransform(p: Placement, w: number, h: number): ResolvedTransform {
  const rotationDeg = Number.isFinite(p.rotation) ? p.rotation : 0
  return {
    x: Math.round(p.x || 0),
    y: Math.round(p.y || 0),
    pivotX: Math.round(p.pivotX ?? w / 2),
    pivotY: Math.round(p.pivotY ?? h / 2),
    rotationDeg,
    rotationRad: (rotationDeg * Math.PI) / 180,
    scale: round3(clampNumber(Number.isFinite(p.scale) ? p.scale : 1, SCALE_MIN, SCALE_MAX)),
  }
}

/** Character-space bounds of a transformed w×h layer. */
export function transformedBounds(p: Placement, w: number, h: number) {
  const t = resolveTransform(p, w, h)
  const cos = Math.cos(t.rotationRad)
  const sin = Math.sin(t.rotationRad)
  const corners = [[0, 0], [w, 0], [w, h], [0, h]].map(([cx, cy]) => {
    const dx = (cx - t.pivotX) * t.scale
    const dy = (cy - t.pivotY) * t.scale
    return { x: t.x + t.pivotX + dx * cos - dy * sin, y: t.y + t.pivotY + dx * sin + dy * cos }
  })
  const xs = corners.map(c => c.x)
  const ys = corners.map(c => c.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/** Inverse transform: character-space point → point inside the w×h layer image. */
export function toLayerPoint(worldX: number, worldY: number, p: Placement, w: number, h: number) {
  const t = resolveTransform(p, w, h)
  const dx = worldX - (t.x + t.pivotX)
  const dy = worldY - (t.y + t.pivotY)
  const cos = Math.cos(-t.rotationRad)
  const sin = Math.sin(-t.rotationRad)
  return { x: t.pivotX + (dx * cos - dy * sin) / t.scale, y: t.pivotY + (dx * sin + dy * cos) / t.scale }
}

/** Forward transform: point inside the w×h layer image → character-space point. */
export function toWorldPoint(localX: number, localY: number, p: Placement, w: number, h: number) {
  const t = resolveTransform(p, w, h)
  const dx = (localX - t.pivotX) * t.scale
  const dy = (localY - t.pivotY) * t.scale
  const cos = Math.cos(t.rotationRad)
  const sin = Math.sin(t.rotationRad)
  return { x: t.x + t.pivotX + dx * cos - dy * sin, y: t.y + t.pivotY + dx * sin + dy * cos }
}

/** Moves the pivot to a character-space point without moving the drawn layer. */
export function pivotAt(p: Placement, worldX: number, worldY: number, w: number, h: number): Placement {
  const local = toLayerPoint(worldX, worldY, p, w, h)
  const pivotX = Math.round(local.x)
  const pivotY = Math.round(local.y)
  return { ...p, pivotX, pivotY, x: Math.round(worldX - pivotX), y: Math.round(worldY - pivotY) }
}

interface ViewportInput {
  frameW: number
  frameH: number
  frameCount: number
  weapons: readonly ResolvedAsset[]
  effects: readonly ResolvedAsset[]
  placements: readonly Placement[]
  effectPlacements: readonly Placement[]
}

/** A frame size shared by every output frame: the character box plus every placed layer and a margin. */
export function computeViewport(input: ViewportInput): Viewport {
  const dims = [...input.weapons, ...input.effects].flatMap(item => [item.grid.frameW, item.grid.frameH])
  const padding = Math.max(8, Math.ceil(Math.max(1, ...dims) * 0.25))
  let minX = 0
  let minY = 0
  let maxX = input.frameW
  let maxY = input.frameH
  const include = (p: Placement | undefined, assets: readonly ResolvedAsset[]) => {
    const picked = pickAsset(p, assets)
    if (!picked || !p) return
    const b = transformedBounds(p, picked.grid.frameW, picked.grid.frameH)
    minX = Math.min(minX, b.minX)
    minY = Math.min(minY, b.minY)
    maxX = Math.max(maxX, b.maxX)
    maxY = Math.max(maxY, b.maxY)
  }
  for (let i = 0; i < Math.max(1, input.frameCount); i++) {
    include(input.placements[i] ?? defaultPlacement(), input.weapons)
    include(input.effectPlacements[i] ?? defaultPlacement(), input.effects)
  }
  const originX = Math.floor(minX - padding)
  const originY = Math.floor(minY - padding)
  return {
    originX,
    originY,
    width: Math.max(1, Math.ceil(maxX + padding) - originX),
    height: Math.max(1, Math.ceil(maxY + padding) - originY),
    padding,
  }
}

/** Whether every per-frame canvas of this viewport stays within the browser and export limits. */
export function viewportFits(viewport: Viewport): boolean {
  return viewport.width <= MAX_VIEWPORT_SIDE && viewport.height <= MAX_VIEWPORT_SIDE && viewport.width * viewport.height <= MAX_VIEWPORT_PIXELS
}

export function makeId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${random}`
}

export function uniqueAssetId(prefix: string, name: string, taken: readonly { id: string }[]): string {
  const base = `${prefix}_${safeSlug(name, prefix)}`
  let id = base
  for (let n = 2; taken.some(item => item.id === id); n++) id = `${base}_${n}`
  return id
}

/** File-system and Godot friendly slug (ASCII letters, digits, underscores). */
export function safeSlug(text: string, fallback: string): string {
  const slug = text.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48)
  return slug || fallback
}
