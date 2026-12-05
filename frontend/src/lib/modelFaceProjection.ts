import type { Accessor, Document, Primitive } from '@gltf-transform/core'
import { textureUVChannel } from './modelMaterials'
import { Vector3 } from 'three'
import { remap } from './modelAtlas'

export type Face = { mesh: number; primitive: number; face: number }
export type FaceEdit = { faces: Face[]; projection: 'planar' | 'box' | 'cylindrical'; axis: 'auto' | 'x' | 'y' | 'z' }
export const faceKey = (f: Face) => [f.mesh, f.primitive, f.face].join('/')

function strongest(values: number[]) {
  return values.indexOf(Math.max(...values))
}

function project(doc: Document, prim: Primitive, faces: number[], edit: Pick<FaceEdit, 'projection' | 'axis'>) {
  const position = prim.getAttribute('POSITION')!
  const index = prim.getIndices()
  const corners = index?.getCount() ?? position.getCount()
  const at = (corner: number) => index?.getScalar(corner) ?? corner
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const normals = [0, 0, 0]
  const points: number[][] = [[], [], []]
  const edgeA = new Vector3(), edgeB = new Vector3(), origin = new Vector3()
  const normal = [0, 0, 0]
  function absoluteNormal() {
    origin.fromArray(points[0])
    edgeA.fromArray(points[1]).sub(origin).cross(edgeB.fromArray(points[2]).sub(origin))
    normal[0] = Math.abs(edgeA.x)
    normal[1] = Math.abs(edgeA.y)
    normal[2] = Math.abs(edgeA.z)
    return normal
  }
  function readFace(face: number) {
    for (let i = 0; i < 3; i++) position.getElement(at(face * 3 + i), points[i])
  }
  for (const face of faces) {
    if (prim.getMode() !== 4 || !Number.isInteger(face) || face < 0 || face * 3 + 2 >= corners) throw new Error('Invalid triangle selection.')
    readFace(face)
    for (const p of points) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k])
      max[k] = Math.max(max[k], p[k])
    }
    if (edit.axis === 'auto' && edit.projection === 'planar') {
      absoluteNormal()
      for (let k = 0; k < 3; k++) normals[k] += normal[k]
    }
  }
  const size = max.map((v, k) => v - min[k])
  const axis = edit.axis === 'auto' ? strongest(edit.projection === 'cylindrical' ? size : normals) : ['x', 'y', 'z'].indexOf(edit.axis)
  const source = new Uint32Array(position.getCount() + faces.length * 3)
  const indices = new Uint32Array(corners)
  const info = prim.getMaterial()?.getBaseColorTextureInfo()
  const channel = 'TEXCOORD_' + textureUVChannel(info)
  const oldUV = prim.getAttribute(channel)
  const uv = new Float32Array(source.length * 2)
  const existingUV: number[] = []
  for (let i = 0; i < position.getCount(); i++) {
    source[i] = i
    if (oldUV) uv.set(oldUV.getElement(i, existingUV), i * 2)
  }
  for (let i = 0; i < corners; i++) indices[i] = at(i)
  let next = position.getCount()
  for (const face of faces) {
    readFace(face)
    const k = edit.projection === 'box' ? strongest(absoluteNormal()) : axis
    const u = (k + 1) % 3, v = (k + 2) % 3
    const pairs = points.map(p => edit.projection === 'cylindrical'
      ? [0.5 + Math.atan2(p[v] - (min[v] + max[v]) / 2, p[u] - (min[u] + max[u]) / 2) / (2 * Math.PI), (p[k] - min[k]) / (size[k] || 1)]
      : [(p[u] - min[u]) / (size[u] || 1), (p[v] - min[v]) / (size[v] || 1)])
    const wraps = edit.projection === 'cylindrical' && Math.max(...pairs.map(p => p[0])) - Math.min(...pairs.map(p => p[0])) > 0.5
    for (let i = 0; i < 3; i++) {
      const corner = face * 3 + i
      source[next] = at(corner)
      indices[corner] = next
      if (wraps && pairs[i][0] < 0.5) pairs[i][0]++
      uv.set(pairs[i], next++ * 2)
    }
  }
  const replaced = new Set<Accessor>()
  for (const target of [prim, ...prim.listTargets()]) for (const semantic of target.listSemantics()) {
    const attr = target.getAttribute(semantic)!
    replaced.add(attr)
    if (target !== prim || semantic !== channel) target.setAttribute(semantic, remap(attr, source))
  }
  if (index) replaced.add(index)
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(source.length <= 65535 ? new Uint16Array(indices) : indices))
  prim.setAttribute(channel, doc.createAccessor().setType('VEC2').setArray(uv))
  for (const attr of replaced) if (attr.listParents().every(p => p === doc.getRoot())) attr.dispose()
}

export function applyFaceEdits(doc: Document, edits: FaceEdit[]) {
  for (const edit of edits) {
    const groups = new Map<Primitive, number[]>()
    for (const f of edit.faces) {
      const prim = doc.getRoot().listMeshes()[f.mesh]?.listPrimitives()[f.primitive]
      if (!prim) throw new Error('Missing selected primitive.')
      if (!groups.has(prim)) groups.set(prim, [])
      groups.get(prim)!.push(f.face)
    }
    for (const [prim, faces] of groups) project(doc, prim, faces, edit)
  }
}
/** Scan the material's effective base-color channel once and project only unusable triangles. */
export function repairFaceUVs(doc: Document) {
  let scanned = 0, repaired = 0, skipped = 0, allocated = 0
  const uvPoints = [[], [], []] as number[][]
  const points = [new Vector3(), new Vector3(), new Vector3()]
  const corners = [0, 0, 0]
  const value: number[] = []
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    if (!pos || prim.getMode() !== 4) continue
    const index = prim.getIndices()
    const count = (index ?? pos).getCount() / 3
    scanned += count
    if (scanned > 200_000) throw new Error('Selective UV repair supports up to 200,000 triangles.')
    const uv = prim.getAttribute('TEXCOORD_' + textureUVChannel(prim.getMaterial()?.getBaseColorTextureInfo()))
    const faces: number[] = []
    for (let f = 0; f < count; f++) {
      for (let j = 0; j < 3; j++) corners[j] = index?.getScalar(3 * f + j) ?? 3 * f + j
      if (uv) {
        for (let j = 0; j < 3; j++) uv.getElement(corners[j], uvPoints[j])
        const [a,b,c] = uvPoints
        const x = b[0]-a[0], y = b[1]-a[1], u = c[0]-a[0], v = c[1]-a[1]
        // Scale-relative area keeps tiny, well-shaped UV islands intact.
        if (Math.abs(x*v-y*u) > 1e-10 * Math.max(x*x+y*y, u*u+v*v)) continue
      }
      for (let j = 0; j < 3; j++) points[j].fromArray(pos.getElement(corners[j], value))
      const [a,b,c] = points
      if (!(b.sub(a).cross(c.sub(a)).lengthSq() > 0)) { skipped++; continue }
      faces.push(f)
    }
    if (!faces.length) continue
    const attrs = [prim, ...prim.listTargets()].flatMap(target => target.listAttributes())
    const stride = attrs.reduce((n, attr) => n + attr.getElementSize() * attr.getArray()!.BYTES_PER_ELEMENT, 0)
    allocated += (pos.getCount() + faces.length*3) * (stride + 12) + count*12
    if (allocated > 128*1024*1024) throw new Error('Selective UV repair exceeds the 128 MiB geometry budget.')
    project(doc, prim, faces, {projection:'box', axis:'auto'})
    repaired += faces.length
  }
  return { repaired, skipped }
}
export interface UVSurface {
  mesh: number
  primitive: number
  label: string
  coords: Float32Array
  bounds: [number, number, number, number]
}

export function collectUVSurfaces(doc: Document): UVSurface[] | null {
  const surfaces: UVSurface[] = []
  let total = 0
  for (const [mesh, group] of doc.getRoot().listMeshes().entries()) for (const [primitive, prim] of group.listPrimitives().entries()) {
    const uv = prim.getAttribute('TEXCOORD_' + textureUVChannel(prim.getMaterial()?.getBaseColorTextureInfo()))
    if (prim.getMode() !== 4 || !uv) continue
    const index = prim.getIndices()
    const corners = (index ?? uv).getCount()
    total += corners / 3
    if (total > 20_000) return null
    const bounds: UVSurface['bounds'] = [0,0,1,1]
    const coords = new Float32Array(corners * 2)
    const point: number[] = []
    for (let i = 0; i < corners; i++) {
      uv.getElement(index?.getScalar(i) ?? i, point)
      coords.set(point, 2*i)
      bounds[0] = Math.min(bounds[0], point[0]); bounds[2] = Math.max(bounds[2], point[0])
      bounds[1] = Math.min(bounds[1], point[1]); bounds[3] = Math.max(bounds[3], point[1])
    }
    surfaces.push({ mesh, primitive, label: (group.getName() || 'Mesh ' + (mesh+1)) + ' / ' + (primitive+1), coords, bounds })
  }
  return surfaces
}
