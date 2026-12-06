// three.js content for the world 3D preview: terrain, sea, rivers, lakes, roads, pads, hotspots and vegetation.
import * as THREE from 'three'
import { surfaceColors } from '../lib/worldClimate'
import { worldField } from '../lib/worldGodotExport'
import { lakeMesh, riverMesh, roadMesh, type MeshData } from '../lib/worldMeshes'
import type { GeneratedWorld, VegetationKind, WorldSite } from '../lib/worldTypes'
import { HOTSPOT_STYLE } from './worldMapPainter'

const toLinear = (c: number) => Math.pow(c / 255, 2.2)

/** Most preview cells per side: a large world (513/1025 grid) shows every 2nd or 4th sample. */
const PREVIEW_CELLS = 256

function terrainMesh(world: GeneratedWorld): THREE.Mesh {
  const { side: full, span, heights, relief } = world.terrain
  let stride = 1
  while ((full - 1) / stride > PREVIEW_CELLS && (full - 1) % (stride * 2) === 0) stride *= 2
  const side = (full - 1) / stride + 1
  const positions = new Float32Array(side * side * 3)
  const colors = new Float32Array(side * side * 3)
  const surface = surfaceColors(worldField(world), world.biomes)
  const indices: number[] = []
  for (let i = 0; i < side * side; i++) {
    const x = i % side, z = Math.floor(i / side), at = z * stride * full + x * stride
    positions.set([(x / (side - 1) - 0.5) * span, heights[at] * relief, (z / (side - 1) - 0.5) * span], i * 3)
    colors.set([toLinear(surface[at * 3]), toLinear(surface[at * 3 + 1]), toLinear(surface[at * 3 + 2])], i * 3)
    if (x + 1 < side && z + 1 < side) indices.push(i, i + side, i + 1, i + 1, i + side, i + side + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  mesh.name = 'Terrain'
  return mesh
}

function dataMesh(name: string, data: MeshData, material: THREE.Material): THREE.Mesh | null {
  if (!data.indices.length) { material.dispose(); return null }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3))
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  return mesh
}

function waterMaterial(opacity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x2f7fa6, roughness: 0.15, transparent: true, opacity, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })
}

function seaMesh(world: GeneratedWorld): THREE.Mesh {
  const span = world.terrain.span
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2), waterMaterial(0.78))
  mesh.position.y = world.seaLevel
  mesh.name = 'Sea'
  return mesh
}

type PlantPart = VegetationKind | 'trunk'
const PLANT_GEOMETRY: Record<PlantPart, () => THREE.BufferGeometry> = {
  conifer: () => new THREE.ConeGeometry(1.3, 4.2, 7).translate(0, 2.9, 0),
  broadleaf: () => new THREE.SphereGeometry(1.6, 8, 6).scale(1, 0.875, 1).translate(0, 3.2, 0),
  shrub: () => new THREE.SphereGeometry(0.8, 6, 4).scale(1, 0.625, 1).translate(0, 0.4, 0),
  rock: () => new THREE.DodecahedronGeometry(0.6).scale(1, 0.6, 1).translate(0, 0.15, 0),
  flower: () => new THREE.SphereGeometry(0.3, 6, 3).scale(1, 0.7, 1).translate(0, 0.25, 0),
  trunk: () => new THREE.CylinderGeometry(0.14, 0.22, 2, 5).translate(0, 1, 0),
}

function vegetationMesh(world: GeneratedWorld, part: PlantPart): THREE.InstancedMesh | null {
  const plants = part === 'trunk'
    ? world.vegetation.filter(v => v.kind === 'conifer' || v.kind === 'broadleaf')
    : world.vegetation.filter(v => v.kind === part)
  if (!plants.length) return null
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), color = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  const mesh = new THREE.InstancedMesh(PLANT_GEOMETRY[part](), new THREE.MeshStandardMaterial({ roughness: 0.9 }), plants.length)
  plants.forEach((plant, index) => {
    const tall = part === 'trunk' && plant.kind === 'conifer' ? 0.5 : 1
    rotation.setFromAxisAngle(up, plant.rotation)
    matrix.compose(new THREE.Vector3(plant.x, plant.y, plant.z), rotation, new THREE.Vector3(plant.scale, plant.scale * tall, plant.scale))
    mesh.setMatrixAt(index, matrix)
    const [r, g, b] = part === 'trunk' ? [0.33, 0.24, 0.17] : plant.tint
    mesh.setColorAt(index, color.setRGB(r, g, b, THREE.SRGBColorSpace))
  })
  mesh.name = 'Vegetation_' + part
  return mesh
}

function padOutline(site: WorldSite): THREE.LineLoop {
  const f = site.footprint
  const points = f.shape === 'circle'
    ? Array.from({ length: 48 }, (_, k) => new THREE.Vector3(Math.cos(k / 48 * Math.PI * 2) * f.width / 2, 0, Math.sin(k / 48 * Math.PI * 2) * f.width / 2))
    : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => new THREE.Vector3(u * f.width / 2, 0, v * f.depth / 2))
  const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xfff3c7 }))
  line.position.set(site.x, site.y + 0.3, site.z)
  line.rotation.y = f.rotation
  line.name = site.id
  return line
}

function hotspotMarkers(world: GeneratedWorld): THREE.Mesh[] {
  const size = Math.max(1.5, world.step * 0.8)
  return world.hotspots.map(spot => {
    const marker = new THREE.Mesh(new THREE.ConeGeometry(size, size * 3, 6).rotateX(Math.PI),
      new THREE.MeshStandardMaterial({ color: HOTSPOT_STYLE[spot.type].color, roughness: 0.5 }))
    marker.position.set(spot.x, spot.y + size * 2.5, spot.z)
    marker.name = spot.id
    return marker
  })
}

/** Builds every preview object for a world; the caller owns disposal. */
export function buildWorldGroup(world: GeneratedWorld): THREE.Group {
  const group = new THREE.Group()
  const road = new THREE.MeshStandardMaterial({ color: 0x9c8058, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
  const plants = (Object.keys(PLANT_GEOMETRY) as PlantPart[]).map(part => vegetationMesh(world, part))
  const parts = [
    terrainMesh(world), seaMesh(world),
    dataMesh('Rivers', riverMesh(world), waterMaterial(0.88)), dataMesh('Lakes', lakeMesh(world), waterMaterial(0.85)),
    dataMesh('Roads', roadMesh(world), road), ...plants, ...world.sites.map(padOutline), ...hotspotMarkers(world),
  ]
  for (const part of parts) if (part) group.add(part)
  return group
}

/** Frees every geometry, material and instance buffer in the group, then empties it. */
export function disposeGroup(group: THREE.Group): void {
  group.traverse(object => {
    const item = object as THREE.Mesh
    // InstancedMesh.dispose() is what releases the instanceMatrix and instanceColor GPU buffers.
    if ((object as THREE.InstancedMesh).isInstancedMesh) (object as THREE.InstancedMesh).dispose()
    item.geometry?.dispose()
    const materials = Array.isArray(item.material) ? item.material : item.material ? [item.material] : []
    for (const material of materials) material.dispose()
  })
  group.clear()
}
