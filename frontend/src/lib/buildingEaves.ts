// Curved, upturned eaves (飞檐 / 翼角) as one triangle mesh per roof: the optional alternative to the primitive
// eave skirts and corner pieces. Original geometry; roofs carry both sets and exporters pick one with partsFor.
import type { EaveSet, Part, PartMeshData } from './buildingTypes'

type P2 = readonly [number, number]
type V3 = [number, number, number]

export interface EaveSpec {
  name: string
  color: string
  /** Inner edge of the eave where it meets the roof, in order around the roof (roof space, centre at x = z = 0). */
  corners: readonly P2[]
  /** Closed ring (hip and pyramid roofs) or an open strip (one side of a gable roof). */
  closed: boolean
  /** Height of the inner edge. */
  y: number
  /** Horizontal reach of the eave beyond the roof edge. */
  flare: number
  /** How far the outer edge sags below `y` in the middle of a side. */
  drop: number
  /** Rise of the outer corners above the sagging edge (the upturn). */
  lift: number
  /** Extra horizontal reach of the outer corners along their bisector. */
  reach: number
  thickness: number
}

/** Rows across the eave from the roof edge to the outer edge. */
const ROWS = 3
/** Samples along the whole outline; split evenly between the sides. */
const OUTLINE_SAMPLES = 32
const MIN_SIDE_SAMPLES = 3

type Sample = { ix: number; iz: number; ox: number; oz: number; corner: number; out: P2 }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const unit = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] }

/** Outward unit normal of the side a → b (away from the roof centre at the origin). */
function sideNormal(a: P2, b: P2): P2 {
  const n = unit(b[1] - a[1], a[0] - b[0])
  return n[0] * (a[0] + b[0]) + n[1] * (a[1] + b[1]) < 0 ? [-n[0], -n[1]] : n
}

/** Per corner: bisector direction and the mitre length factor that keeps the outer edge parallel to each side. */
function cornerFrames(s: EaveSpec): { dir: P2; mitre: number }[] {
  const n = s.corners.length, sides = s.closed ? n : n - 1
  const normals = Array.from({ length: sides }, (_, i) => sideNormal(s.corners[i], s.corners[(i + 1) % n]))
  return s.corners.map((_, i) => {
    const before = s.closed ? normals[(i - 1 + sides) % sides] : normals[Math.max(0, i - 1)]
    const after = s.closed ? normals[i % sides] : normals[Math.min(sides - 1, i)]
    const dir = unit(before[0] + after[0], before[1] + after[1])
    return { dir, mitre: 1 / Math.max(0.35, dir[0] * after[0] + dir[1] * after[1]) }
  })
}

/** Inner and outer edge points around the outline; `corner` is 1 at a corner and 0 mid-side. */
function outline(s: EaveSpec): Sample[] {
  const n = s.corners.length, sides = s.closed ? n : n - 1
  const frames = cornerFrames(s)
  const steps = Math.max(MIN_SIDE_SAMPLES, Math.round(OUTLINE_SAMPLES / sides))
  const outer = (i: number): P2 => [s.corners[i][0] + frames[i].dir[0] * s.flare * frames[i].mitre, s.corners[i][1] + frames[i].dir[1] * s.flare * frames[i].mitre]
  const samples: Sample[] = []
  for (let side = 0; side < sides; side++) {
    const a = side, b = (side + 1) % n, last = !s.closed && side === sides - 1
    for (let k = 0; k <= (last ? steps : steps - 1); k++) {
      const t = k / steps, corner = Math.abs(2 * t - 1) ** 3, near = frames[t < 0.5 ? a : b].dir
      const oa = outer(a), ob = outer(b)
      const ox = lerp(oa[0], ob[0], t) + near[0] * s.reach * corner, oz = lerp(oa[1], ob[1], t) + near[1] * s.reach * corner
      const ix = lerp(s.corners[a][0], s.corners[b][0], t), iz = lerp(s.corners[a][1], s.corners[b][1], t)
      samples.push({ ix, iz, ox, oz, corner, out: unit(ox - ix, oz - iz) })
    }
  }
  return samples
}

/** Concave sag across the eave that turns upward towards the corners. */
function eaveHeight(s: EaveSpec, r: number, corner: number): number {
  return s.y - s.drop * (2 * r - r * r) + s.lift * corner * r * r
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

type Builder = { positions: number[]; triangles: number[] }

function vertex(m: Builder, p: V3): number {
  m.positions.push(p[0], p[1], p[2])
  return m.positions.length / 3 - 1
}

const point = (m: Builder, i: number): V3 => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]

/** Two triangles for the quad a-b-c-d, wound so that their normals point along `want`. */
function quad(m: Builder, a: number, b: number, c: number, d: number, want: V3): void {
  for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
    const n = cross(sub(point(m, q), point(m, p)), sub(point(m, r), point(m, p)))
    m.triangles.push(...(dot(n, want) >= 0 ? [p, q, r] : [p, r, q]))
  }
}

/** Area-weighted unit normal per vertex. */
function vertexNormals(m: Builder): number[] {
  const sums = new Array<number>(m.positions.length).fill(0)
  for (let t = 0; t < m.triangles.length; t += 3) {
    const [a, b, c] = [m.triangles[t], m.triangles[t + 1], m.triangles[t + 2]]
    const n = cross(sub(point(m, b), point(m, a)), sub(point(m, c), point(m, a)))
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) sums[v * 3 + k] += n[k]
  }
  for (let v = 0; v < sums.length; v += 3) {
    const l = Math.hypot(sums[v], sums[v + 1], sums[v + 2]) || 1
    for (let k = 0; k < 3; k++) sums[v + k] /= l
  }
  return sums
}

function sheet(m: Builder, samples: readonly Sample[], s: EaveSpec, offset: number): number[][] {
  return samples.map(p => Array.from({ length: ROWS + 1 }, (_, j) => {
    const r = j / ROWS
    return vertex(m, [lerp(p.ix, p.ox, r), eaveHeight(s, r, p.corner) - offset, lerp(p.iz, p.oz, r)])
  }))
}

/** Separate vertices (for hard edges) along one row of the top and bottom sheets. */
const copyRow = (m: Builder, grid: readonly number[][], row: number) => grid.map(column => vertex(m, point(m, column[row])))

function eaveMesh(s: EaveSpec): PartMeshData {
  const samples = outline(s), m: Builder = { positions: [], triangles: [] }
  const top = sheet(m, samples, s, 0), bottom = sheet(m, samples, s, s.thickness)
  const rimTop = copyRow(m, top, ROWS), rimBottom = copyRow(m, bottom, ROWS)
  const count = samples.length, spans = s.closed ? count : count - 1
  for (let k = 0; k < spans; k++) {
    const k1 = (k + 1) % count, out = samples[k].out
    for (let j = 0; j < ROWS; j++) {
      quad(m, top[k][j], top[k1][j], top[k1][j + 1], top[k][j + 1], [0, 1, 0])
      quad(m, bottom[k][j], bottom[k1][j], bottom[k1][j + 1], bottom[k][j + 1], [0, -1, 0])
    }
    quad(m, rimTop[k], rimTop[k1], rimBottom[k1], rimBottom[k], [out[0], 0, out[1]])
  }
  if (!s.closed) endCaps(m, samples, top, bottom)
  return { positions: m.positions, normals: vertexNormals(m), triangles: m.triangles }
}

/** Closes both ends of an open strip. */
function endCaps(m: Builder, samples: readonly Sample[], top: readonly number[][], bottom: readonly number[][]): void {
  const last = samples.length - 1
  for (const [end, next] of [[0, 1], [last, last - 1]]) {
    const along: V3 = [samples[end].ix - samples[next].ix, 0, samples[end].iz - samples[next].iz]
    const upper = top[end].map(v => vertex(m, point(m, v))), lower = bottom[end].map(v => vertex(m, point(m, v)))
    for (let j = 0; j < ROWS; j++) quad(m, upper[j], upper[j + 1], lower[j + 1], lower[j], along)
  }
}

/** One curved eave as a 'mesh' part (marked as the curved eave set). */
export function curvedEave(s: EaveSpec): Part {
  const mesh = eaveMesh(s)
  const axis = (k: number) => mesh.positions.filter((_, i) => i % 3 === k)
  const size = (k: number) => Math.max(0.01, Math.max(...axis(k)) - Math.min(...axis(k)))
  return { name: s.name, shape: 'mesh', x: 0, y: 0, z: 0, w: size(0), h: size(1), d: size(2), color: s.color, mesh, eaves: 'curved' }
}

/** Marks primitive eave pieces as the straight set. */
export function straightEaves(parts: readonly Part[]): Part[] {
  return parts.map(p => ({ ...p, eaves: 'straight' as const }))
}

/** The parts to draw or export: every ordinary part plus one eave set. */
export function partsFor(parts: readonly Part[], curvedEaves: boolean): Part[] {
  const keep: EaveSet = curvedEaves ? 'curved' : 'straight'
  return parts.filter(p => !p.eaves || p.eaves === keep)
}
