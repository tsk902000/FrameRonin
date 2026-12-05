import { validatePolygonPoints, type PixelPoint } from './mapRegionPolygons'
import { isRecord, type TileKey } from './mapStitchCore'

/**
 * Regions drawn on a Map Stitch tile, stored in tile-local pixels.
 * collision: walls the player cannot cross.
 * occlusion: drawn above the player and faded while the player stands inside it.
 * adjust: y-sorted against the player, using the polygon's lowest point as its baseline.
 * top: always drawn above the player.
 */
export const stitchRegionKinds = ['collision', 'occlusion', 'adjust', 'top'] as const
export type StitchRegionKind = (typeof stitchRegionKinds)[number]
export const stitchRegionTools = ['rect', 'polygon', 'free'] as const
export type StitchRegionTool = (typeof stitchRegionTools)[number]

export interface StitchRegion {
  kind: StitchRegionKind
  points: PixelPoint[]
}

export type TileRegions = Partial<Record<TileKey, StitchRegion[]>>

export const REGION_COLORS: Record<StitchRegionKind, string> = {
  collision: '#e5484d',
  occlusion: '#3e8ed0',
  adjust: '#f2a516',
  top: '#8e4ec6',
}

export const MAX_REGIONS_PER_TILE = 64
const MAX_POLYGON_POINTS = 64

export function isStitchRegionKind(value: unknown): value is StitchRegionKind {
  return typeof value === 'string' && (stitchRegionKinds as readonly string[]).includes(value)
}

export function clampPoint(point: readonly [number, number], width: number, height: number): PixelPoint {
  return [Math.max(0, Math.min(width, Math.round(point[0]))), Math.max(0, Math.min(height, Math.round(point[1])))]
}

export function rectPoints(a: readonly [number, number], b: readonly [number, number], width: number, height: number): PixelPoint[] {
  const [x0, y0] = clampPoint(a, width, height)
  const [x1, y1] = clampPoint(b, width, height)
  const left = Math.min(x0, x1), right = Math.max(x0, x1)
  const top = Math.min(y0, y1), bottom = Math.max(y0, y1)
  return [[left, top], [right, top], [right, bottom], [left, bottom]]
}

function distanceToSegment(p: PixelPoint, a: PixelPoint, b: PixelPoint): number {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const lengthSq = dx * dx + dy * dy
  if (!lengthSq) return Math.hypot(p[0] - a[0], p[1] - a[1])
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Ramer–Douglas–Peucker simplification of an open path. */
export function simplifyPath(points: readonly PixelPoint[], tolerance: number): PixelPoint[] {
  if (points.length < 3) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    let farthest = -1, distance = tolerance
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(points[i], points[start], points[end])
      if (d > distance) { distance = d; farthest = i }
    }
    if (farthest < 0) continue
    keep[farthest] = 1
    stack.push([start, farthest], [farthest, end])
  }
  return points.filter((_, i) => keep[i])
}

function dedupe(points: readonly PixelPoint[]): PixelPoint[] {
  const seen = new Set<string>()
  return points.filter(point => {
    const key = point.join(',')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Turn a freehand drag into a closed polygon of at most 64 points. */
export function freehandPolygon(samples: ReadonlyArray<readonly [number, number]>, width: number, height: number): PixelPoint[] {
  const points = dedupe(samples.map(point => clampPoint(point, width, height)))
  let tolerance = Math.max(1, Math.min(width, height) / 200)
  let simplified = simplifyPath(points, tolerance)
  while (simplified.length > MAX_POLYGON_POINTS) {
    tolerance *= 1.5
    simplified = simplifyPath(points, tolerance)
  }
  return simplified
}

export function validateStitchRegion(raw: unknown, width: number, height: number): StitchRegion {
  if (!isRecord(raw) || !isStitchRegionKind(raw.kind)) throw Error('Unknown region type.')
  return { kind: raw.kind, points: validatePolygonPoints(raw.points, width, height) }
}

export function pointInPolygon(point: readonly [number, number], polygon: readonly PixelPoint[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    const crosses = yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    if (crosses) inside = !inside
  }
  return inside
}

/** Index of the most recently drawn region containing the point, or -1. */
export function regionIndexAt(regions: readonly StitchRegion[], point: readonly [number, number]): number {
  for (let i = regions.length - 1; i >= 0; i--) if (pointInPolygon(point, regions[i].points)) return i
  return -1
}

export function scaleRegions(regions: readonly StitchRegion[], scale: number, width: number, height: number): StitchRegion[] {
  return regions.flatMap(region => {
    const points = dedupe(region.points.map(([x, y]) => clampPoint([x * scale, y * scale], width, height)))
    try {
      return [{ kind: region.kind, points: validatePolygonPoints(points, width, height) }]
    } catch {
      return []
    }
  })
}

export function regionBounds(points: readonly PixelPoint[]): { left: number; top: number; right: number; bottom: number } {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

/** Validate saved regions; size(key) returns the tile's pixel box or null when the tile is unknown. */
export function normalizeTileRegions(value: unknown, size: (key: TileKey) => { width: number; height: number } | null): TileRegions {
  if (!isRecord(value)) return {}
  const entries = Object.entries(value).flatMap(([key, raw]) => {
    const box = size(key)
    if (!box || !Array.isArray(raw)) return []
    const regions = raw.slice(0, MAX_REGIONS_PER_TILE).flatMap(item => {
      try {
        return [validateStitchRegion(item, box.width, box.height)]
      } catch {
        return []
      }
    })
    return regions.length ? [[key, regions] as const] : []
  })
  return Object.fromEntries(entries)
}
