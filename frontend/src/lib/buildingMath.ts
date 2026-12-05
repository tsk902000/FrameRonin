import type { Part, PartMeshData, TownItem } from './buildingTypes'

/** Row-major 3×3 basis plus origin. The same transform is written to Godot and used by the preview. */
export type Affine = { basis: readonly number[]; origin: readonly [number, number, number] }
export type Vec3 = readonly [number, number, number]
export type MeshFaces = { vertices: Vec3[]; faces: number[][] }

export const DEG = Math.PI / 180
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const

export function multiply(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c])
  }
  return out
}

export function apply(m: readonly number[], v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
}

export function rotationY(radians: number): number[] {
  const c = Math.cos(radians), s = Math.sin(radians)
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
function rotationX(radians: number): number[] {
  const c = Math.cos(radians), s = Math.sin(radians)
  return [1, 0, 0, 0, c, -s, 0, s, c]
}
function rotationZ(radians: number): number[] {
  const c = Math.cos(radians), s = Math.sin(radians)
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}
const scale = (x: number, y: number, z: number): number[] => [x, 0, 0, 0, y, 0, 0, 0, z]

/** Godot's default Euler order YXZ: R = Ry · Rx · Rz. */
export function eulerYXZ(rx = 0, ry = 0, rz = 0): number[] {
  if (!rx && !ry && !rz) return [...IDENTITY]
  return multiply(multiply(rotationY(ry), rotationX(rx)), rotationZ(rz))
}

/** Radius scale that makes a unit cylinder with `segments` sides fill a w × d footprint. */
export function cylinderSpin(part: Part): { sx: number; sz: number; spin: number } {
  const square = (part.segments ?? 8) === 4
  return square ? { sx: part.w / Math.SQRT2, sz: part.d / Math.SQRT2, spin: Math.PI / 4 } : { sx: part.w / 2, sz: part.d / 2, spin: 0 }
}

/** Transform from the mesh resource's space into building space. */
export function partTransform(part: Part): Affine {
  const rotation = eulerYXZ(part.rx, part.ry, part.rz)
  const centre: Vec3 = [part.x, part.y, part.z]
  if (part.shape === 'cylinder') {
    const { sx, sz, spin } = cylinderSpin(part)
    return { basis: multiply(multiply(rotation, scale(sx, 1, sz)), rotationY(spin)), origin: centre }
  }
  if (part.shape === 'dome') {
    const down = apply(rotation, [0, -part.h / 2, 0])
    return { basis: multiply(rotation, scale(part.w / 2, part.h, part.d / 2)), origin: [centre[0] + down[0], centre[1] + down[1], centre[2] + down[2]] }
  }
  return { basis: rotation, origin: centre }
}

export function itemTransform(item: Pick<TownItem, 'x' | 'y' | 'z' | 'rotY'>, groundY = 0): Affine {
  return { basis: rotationY(item.rotY * DEG), origin: [item.x, groundY + item.y, item.z] }
}

export function compose(outer: Affine, inner: Affine): Affine {
  const moved = apply(outer.basis, inner.origin)
  return {
    basis: multiply(outer.basis, inner.basis),
    origin: [outer.origin[0] + moved[0], outer.origin[1] + moved[1], outer.origin[2] + moved[2]],
  }
}

export function transformPoint(t: Affine, v: Vec3): Vec3 {
  const p = apply(t.basis, v)
  return [p[0] + t.origin[0], p[1] + t.origin[1], p[2] + t.origin[2]]
}

function boxMesh(w: number, h: number, d: number): MeshFaces {
  const vertices: Vec3[] = []
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) vertices.push([sx * w / 2, sy * h / 2, sz * d / 2])
  // Index = (sx>0)*4 + (sy>0)*2 + (sz>0)
  return { vertices, faces: [[4, 6, 7, 5], [0, 1, 3, 2], [2, 3, 7, 6], [0, 4, 5, 1], [1, 5, 7, 3], [0, 2, 6, 4]] }
}

function prismMesh(w: number, h: number, d: number, apex: number): MeshFaces {
  const ax = -w / 2 + w * apex
  const vertices: Vec3[] = [
    [-w / 2, -h / 2, d / 2], [w / 2, -h / 2, d / 2], [ax, h / 2, d / 2],
    [-w / 2, -h / 2, -d / 2], [w / 2, -h / 2, -d / 2], [ax, h / 2, -d / 2],
  ]
  return { vertices, faces: [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [0, 2, 5, 3]] }
}

function ring(count: number, radius: number, y: number): Vec3[] {
  return Array.from({ length: count }, (_, i) => [Math.sin(i / count * Math.PI * 2) * radius, y, Math.cos(i / count * Math.PI * 2) * radius] as Vec3)
}

function cylinderMesh(h: number, top: number, segments: number): MeshFaces {
  const bottom = ring(segments, 1, -h / 2)
  const faces: number[][] = [bottom.map((_, i) => i)]
  if (top <= 0.001) {
    const apex = segments
    for (let i = 0; i < segments; i++) faces.push([i, (i + 1) % segments, apex])
    return { vertices: [...bottom, [0, h / 2, 0]], faces }
  }
  const upper = ring(segments, top, h / 2)
  for (let i = 0; i < segments; i++) faces.push([i, (i + 1) % segments, segments + (i + 1) % segments, segments + i])
  faces.push(upper.map((_, i) => segments + i))
  return { vertices: [...bottom, ...upper], faces }
}

function domeMesh(segments: number): MeshFaces {
  const rings = 4
  const vertices: Vec3[] = []
  for (let r = 0; r < rings; r++) {
    const angle = r / rings * Math.PI / 2
    vertices.push(...ring(segments, Math.cos(angle), Math.sin(angle)))
  }
  const apex = vertices.length
  vertices.push([0, 1, 0])
  const faces: number[][] = [Array.from({ length: segments }, (_, i) => i)]
  for (let r = 0; r < rings; r++) for (let i = 0; i < segments; i++) {
    const a = r * segments + i, b = r * segments + (i + 1) % segments
    faces.push(r === rings - 1 ? [a, b, apex] : [a, b, b + segments, a + segments])
  }
  return { vertices, faces }
}

/** Triangles of a 'mesh' part, in their own (outward counter-clockwise) winding. */
function trianglesOf(mesh: PartMeshData): MeshFaces {
  const vertices: Vec3[] = []
  for (let i = 0; i < mesh.positions.length; i += 3) vertices.push([mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]])
  const faces: number[][] = []
  for (let t = 0; t < mesh.triangles.length; t += 3) faces.push([mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]])
  return { vertices, faces }
}

/** Polygon mesh that matches the Godot primitive written for this part (used by the canvas preview). */
export function partMesh(part: Part): MeshFaces {
  if (part.shape === 'mesh' && part.mesh) return trianglesOf(part.mesh)
  if (part.shape === 'prism') return prismMesh(part.w, part.h, part.d, part.apex ?? 0.5)
  if (part.shape === 'cylinder') return cylinderMesh(part.h, part.top ?? 1, part.segments ?? 8)
  if (part.shape === 'dome') return domeMesh(part.segments ?? 10)
  return boxMesh(part.w, part.h, part.d)
}

/** Footprint corners of an item in world space (x, z). */
export function footprintCorners(item: Pick<TownItem, 'x' | 'z' | 'rotY' | 'footprint'>, margin = 0): [number, number][] {
  const c = Math.cos(item.rotY * DEG), s = Math.sin(item.rotY * DEG)
  const hw = item.footprint.w / 2 + margin, hd = item.footprint.d / 2 + margin
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [item.x + c * x + s * z, item.z - s * x + c * z])
}

function projectOnto(corners: [number, number][], axis: [number, number]): [number, number] {
  const values = corners.map(([x, z]) => x * axis[0] + z * axis[1])
  return [Math.min(...values), Math.max(...values)]
}

/** Separating-axis test for two rotated rectangles. */
export function footprintsOverlap(a: [number, number][], b: [number, number][]): boolean {
  for (const shape of [a, b]) for (let i = 0; i < 4; i++) {
    const [x0, z0] = shape[i], [x1, z1] = shape[(i + 1) % 4]
    const axis: [number, number] = [z0 - z1, x1 - x0]
    const [minA, maxA] = projectOnto(a, axis), [minB, maxB] = projectOnto(b, axis)
    if (maxA <= minB || maxB <= minA) return false
  }
  return true
}

export function distanceToSegment(px: number, pz: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x, dz = b.z - a.z
  const length = dx * dx + dz * dz
  const t = length ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / length)) : 0
  return Math.hypot(px - a.x - t * dx, pz - a.z - t * dz)
}

/** Seeded PRNG (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
