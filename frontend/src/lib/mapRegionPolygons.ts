export type PixelPoint = [number, number]
export type RegionPolygon = { kind: 'collision' | 'occlusion'; points: PixelPoint[] }

function cross(a: PixelPoint, b: PixelPoint, c: PixelPoint) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function intersects(a: PixelPoint, b: PixelPoint, c: PixelPoint, d: PixelPoint) {
  const overlaps = (axis: 0 | 1) => Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis])) <=
    Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]))
  return overlaps(0) && overlaps(1) && Math.sign(cross(a,b,c)) * Math.sign(cross(a,b,d)) <= 0 &&
    Math.sign(cross(c,d,a)) * Math.sign(cross(c,d,b)) <= 0
}

export function validateRegionPolygon(raw: unknown, width: number, height: number): RegionPolygon {
  if (!raw || typeof raw !== 'object' || !('kind' in raw) || !('points' in raw) ||
      (raw.kind !== 'collision' && raw.kind !== 'occlusion')) throw Error('A polygon needs 3–64 points.')
  return { kind: raw.kind, points: validatePolygonPoints(raw.points, width, height) }
}

/** Validate a simple polygon of 3–64 distinct whole-pixel points inside a width × height box. */
export function validatePolygonPoints(raw: unknown, width: number, height: number): PixelPoint[] {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 64) throw Error('A polygon needs 3–64 points.')
  const points: PixelPoint[] = raw.map(p => {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isInteger) ||
        p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) throw Error('Points must be within the region in whole pixels.')
    return [p[0], p[1]]
  })
  const n = points.length
  if (new Set(points.map(p => p.join(','))).size !== n) throw Error('Polygon vertices must be distinct.')
  let area = 0
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n]
    area += a[0] * b[1] - b[0] * a[1]
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (intersects(a, b, points[j], points[(j + 1) % n])) throw Error('Polygon edges must not cross.')
    }
  }
  if (!area) throw Error('Polygon must enclose an area.')
  return points
}
