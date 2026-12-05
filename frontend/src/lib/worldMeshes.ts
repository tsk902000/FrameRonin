// Ribbon and surface meshes for rivers, lakes and roads; shared by the GLB export and the 3D preview.
import { Document, WebIO } from '@gltf-transform/core'
import { ensureDefaultScene } from './gltfScene'
import { WATER_LAKE, type GeneratedWorld, type WorldPoint } from './worldTypes'

export interface MeshData { positions: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> }

const EMPTY: MeshData = { positions: new Float32Array(0), indices: new Uint32Array(0) }

/** Builds a flat ribbon along a polyline; `lift` raises it above the given point heights. */
export function ribbon(points: readonly WorldPoint[], widthAt: (k: number) => number, lift: number): MeshData {
  if (points.length < 2) return EMPTY
  const positions = new Float32Array(points.length * 6)
  const indices = new Uint32Array((points.length - 1) * 6)
  points.forEach((p, k) => {
    const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length, half = widthAt(k) / 2
    positions.set([p.x + nx * half, p.y + lift, p.z + nz * half, p.x - nx * half, p.y + lift, p.z - nz * half], k * 6)
    if (k < points.length - 1) {
      const l = k * 2
      indices.set([l, l + 2, l + 1, l + 1, l + 2, l + 3], k * 6)
    }
  })
  return { positions, indices }
}

export function mergeMeshes(meshes: readonly MeshData[]): MeshData {
  const vertexCount = meshes.reduce((sum, m) => sum + m.positions.length / 3, 0)
  const positions = new Float32Array(vertexCount * 3)
  const indices = new Uint32Array(meshes.reduce((sum, m) => sum + m.indices.length, 0))
  let vertex = 0, index = 0
  for (const m of meshes) {
    positions.set(m.positions, vertex * 3)
    indices.set(m.indices.map(i => i + vertex), index)
    vertex += m.positions.length / 3
    index += m.indices.length
  }
  return { positions, indices }
}

export function riverMesh(world: GeneratedWorld): MeshData {
  return mergeMeshes(world.rivers.map(r => ribbon(r.points, k => r.points[k].width, 0)))
}

/** Road ribbons lifted slightly (5% of a grid step) above the flattened corridor. */
export function roadMesh(world: GeneratedWorld): MeshData {
  return mergeMeshes(world.roads.map(r => ribbon(r.points, () => r.width, world.step * 0.05)))
}

/** One square per lake cell plus the dry-but-lower shore cells around it, at the lake level. */
export function lakeMesh(world: GeneratedWorld): MeshData {
  const { side, span, heights, relief } = world.terrain
  const step = span / (side - 1), half = step / 2
  const squares: MeshData[] = []
  for (const lake of world.lakes) {
    const cells = new Set(lake.cells)
    for (const c of lake.cells) {
      const x = c % side, z = Math.floor(c / side)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (z + dz) * side + x + dx
        if (x + dx >= 0 && z + dz >= 0 && x + dx < side && z + dz < side && world.water[n] !== WATER_LAKE && heights[n] * relief < lake.level) cells.add(n)
      }
    }
    for (const c of cells) {
      const cx = (c % side) * step - span / 2, cz = Math.floor(c / side) * step - span / 2, y = lake.level
      squares.push({
        positions: new Float32Array([cx - half, y, cz - half, cx + half, y, cz - half, cx - half, y, cz + half, cx + half, y, cz + half]),
        indices: new Uint32Array([0, 2, 1, 1, 2, 3]),
      })
    }
  }
  return mergeMeshes(squares)
}

export interface GlbPart { name: string; mesh: MeshData; color: [number, number, number, number]; roughness: number }

/** Writes non-empty parts as separate nodes of one GLB; returns null when every part is empty. */
export async function partsGLB(parts: readonly GlbPart[]): Promise<Uint8Array | null> {
  const used = parts.filter(p => p.mesh.indices.length > 0)
  if (!used.length) return null
  const doc = new Document(), buffer = doc.createBuffer()
  const scene = doc.createScene('Features')
  for (const part of used) {
    const normals = new Float32Array(part.mesh.positions.length)
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1
    const material = doc.createMaterial(part.name).setBaseColorFactor(part.color).setRoughnessFactor(part.roughness)
      .setMetallicFactor(0).setDoubleSided(true).setAlphaMode(part.color[3] < 1 ? 'BLEND' : 'OPAQUE')
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(part.mesh.positions).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(part.mesh.indices).setBuffer(buffer))
    scene.addChild(doc.createNode(part.name).setMesh(doc.createMesh(part.name).addPrimitive(prim)))
  }
  return new Uint8Array(await new WebIO().writeBinary(ensureDefaultScene(doc)))
}
