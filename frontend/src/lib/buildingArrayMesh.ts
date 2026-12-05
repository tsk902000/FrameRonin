// Godot 4 ArrayMesh surface text for triangle-mesh parts, in the vertex layout Godot 4.2+ itself writes
// (format version 2): float32 positions for every vertex, then an octahedral normal and tangent (2 x uint16 each)
// per vertex, and uint16 indices. Checked by loading the exported scenes in Godot 4.5.1.
import type { PartMeshData } from './buildingTypes'

/** ARRAY_FORMAT_VERTEX | NORMAL | TANGENT | INDEX plus ARRAY_FLAG_FORMAT_VERSION_2 (1 << 35). */
export const ARRAY_MESH_FORMAT = 2 ** 35 + 0x1000 + 0b111
const PRIMITIVE_TRIANGLES = 3
const MAX_VERTICES = 65535
const POSITION_BYTES = 12
const NORMAL_TANGENT_BYTES = 8

type V3 = readonly [number, number, number]

/** Godot's Vector3::octahedron_encode: a unit vector folded onto the unit square. */
function octahedron([x, y, z]: V3): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
  const nx = x / l, ny = y / l, nz = z / l
  const ox = nz >= 0 ? nx : (1 - Math.abs(ny)) * (nx >= 0 ? 1 : -1)
  const oy = nz >= 0 ? ny : (1 - Math.abs(nx)) * (ny >= 0 ? 1 : -1)
  return [ox * 0.5 + 0.5, oy * 0.5 + 0.5]
}

const unorm16 = (v: number) => Math.trunc(Math.min(65535, Math.max(0, v * 65535)))

/** Godot's Vector3::octahedron_tangent_encode with a positive binormal sign, sanitised like Godot does. */
function tangentWords(t: V3): [number, number] {
  const [x, y] = octahedron(t)
  const words: [number, number] = [unorm16(x), unorm16(Math.max(y, 1 / 32767) * 0.5 + 0.5)]
  return words[0] === 0 && words[1] === 65535 ? [65535, 65535] : words
}

/** Any unit vector perpendicular to n (the eaves have no normal maps, so only its validity matters). */
function perpendicular([x, y, z]: V3): V3 {
  const [ax, ay, az] = Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const c: V3 = [y * az - z * ay, z * ax - x * az, x * ay - y * ax]
  const l = Math.hypot(...c) || 1
  return [c[0] / l, c[1] / l, c[2] / l]
}

function check(mesh: PartMeshData): number {
  const count = mesh.positions.length / 3
  if (!Number.isInteger(count) || count < 3 || count > MAX_VERTICES || mesh.normals.length !== mesh.positions.length) throw Error('Invalid mesh part')
  if (mesh.triangles.length % 3 || mesh.triangles.some(i => !Number.isInteger(i) || i < 0 || i >= count)) throw Error('Invalid mesh triangles')
  if ([...mesh.positions, ...mesh.normals].some(v => !Number.isFinite(v))) throw Error('Mesh part has a non-finite value')
  return count
}

function vertexBytes(mesh: PartMeshData, count: number): Uint8Array {
  const bytes = new Uint8Array(count * (POSITION_BYTES + NORMAL_TANGENT_BYTES)), view = new DataView(bytes.buffer)
  mesh.positions.forEach((v, i) => view.setFloat32(i * 4, v, true))
  for (let i = 0; i < count; i++) {
    const n: V3 = [mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]]
    const [nx, ny] = octahedron(n), [tx, ty] = tangentWords(perpendicular(n))
    const at = count * POSITION_BYTES + i * NORMAL_TANGENT_BYTES
    ;[unorm16(nx), unorm16(ny), tx, ty].forEach((word, k) => view.setUint16(at + k * 2, word, true))
  }
  return bytes
}

/** Godot treats clockwise triangles as front faces; part meshes wind counter-clockwise, so b and c swap. */
function indexBytes(mesh: PartMeshData): Uint8Array {
  const bytes = new Uint8Array(mesh.triangles.length * 2), view = new DataView(bytes.buffer)
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    ;[mesh.triangles[t], mesh.triangles[t + 2], mesh.triangles[t + 1]].forEach((index, k) => view.setUint16((t + k) * 2, index, true))
  }
  return bytes
}

function aabb(mesh: PartMeshData, fmt: (n: number) => string): string {
  const axis = (k: number) => mesh.positions.filter((_, i) => i % 3 === k)
  const low = [0, 1, 2].map(k => Math.min(...axis(k))), high = [0, 1, 2].map(k => Math.max(...axis(k)))
  return `AABB(${[...low, ...high.map((h, k) => Math.max(1e-5, h - low[k]))].map(fmt).join(', ')})`
}

/** Body of an ArrayMesh sub-resource with one triangle surface using the given material. Throws on invalid data. */
export function arrayMeshBody(mesh: PartMeshData, materialId: string, fmt: (n: number) => string): string {
  const count = check(mesh)
  const list = (bytes: Uint8Array) => Array.from(bytes).join(', ')
  return [
    '_surfaces = [{',
    `"aabb": ${aabb(mesh, fmt)},`,
    `"format": ${ARRAY_MESH_FORMAT},`,
    `"index_count": ${mesh.triangles.length},`,
    `"index_data": PackedByteArray(${list(indexBytes(mesh))}),`,
    `"material": SubResource("${materialId}"),`,
    `"primitive": ${PRIMITIVE_TRIANGLES},`,
    '"uv_scale": Vector4(0, 0, 0, 0),',
    `"vertex_count": ${count},`,
    `"vertex_data": PackedByteArray(${list(vertexBytes(mesh, count))})`,
    '}]',
  ].join('\n')
}
