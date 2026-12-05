// Meshes of a region-tiled world terrain: for every region and level of detail a patch of the mesh grid, with skirts
// hanging under its four edges so no crack opens where neighbours show different levels, written as GLB files.
// Vertices keep whole-terrain coordinates and UVs, so the splat material tiles and blends across region borders.
import { Document, WebIO } from '@gltf-transform/core'
import { ensureDefaultScene } from './gltfScene'

export interface RegionGrid {
  /** Mesh grid: side × side normalised heights over span metres, relief metres high. */
  side: number
  span: number
  relief: number
  heights: Float32Array
  /** Hole flags on the mesh grid (painted worlds, which tile on their own grid). */
  holes?: Uint8Array
  /** sRGB 0-255 colours (3 per sample) on a colorSide × colorSide grid, sampled bilinearly. */
  colors: Float32Array
  colorSide: number
}

export interface PatchMesh {
  positions: Float32Array<ArrayBuffer>
  normals: Float32Array<ArrayBuffer>
  uvs: Float32Array<ArrayBuffer>
  colors: Float32Array<ArrayBuffer>
  indices: Uint32Array<ArrayBuffer>
}

export interface PatchPart { name: string; mesh: PatchMesh }

/** Smallest skirt (metres) under a region edge. */
export const MIN_SKIRT = 0.25
/** A skirt hangs this many times the largest level gap of its region's edges, plus SKIRT_PAD metres. */
export const SKIRT_GAP_SCALE = 2
export const SKIRT_PAD = 0.1

const linear = (byte: number): number => {
  const s = byte / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** Unit normal at a mesh-grid sample from central differences over the whole grid (seamless across regions). */
function gridNormal(grid: RegionGrid, gx: number, gz: number): [number, number, number] {
  const { side, heights, relief, span } = grid, step = span / (side - 1)
  const x0 = Math.max(0, gx - 1), x1 = Math.min(side - 1, gx + 1), z0 = Math.max(0, gz - 1), z1 = Math.min(side - 1, gz + 1)
  const dx = (heights[gz * side + x1] - heights[gz * side + x0]) * relief / ((x1 - x0) * step)
  const dz = (heights[z1 * side + gx] - heights[z0 * side + gx]) * relief / ((z1 - z0) * step)
  const length = Math.hypot(dx, 1, dz)
  return [-dx / length, 1 / length, -dz / length]
}

/** Linear-light colour at grid fractions (u, v) of the colour grid. */
function gridColor(grid: RegionGrid, u: number, v: number): [number, number, number] {
  const n = grid.colorSide, gx = u * (n - 1), gz = v * (n - 1)
  const ix = Math.min(n - 2, Math.floor(gx)), iz = Math.min(n - 2, Math.floor(gz)), fx = gx - ix, fz = gz - iz
  const at = (x: number, z: number, c: number) => grid.colors[(z * n + x) * 3 + c]
  const channel = (c: number) => linear((at(ix, iz, c) * (1 - fx) + at(ix + 1, iz, c) * fx) * (1 - fz) + (at(ix, iz + 1, c) * (1 - fx) + at(ix + 1, iz + 1, c) * fx) * fz)
  return [channel(0), channel(1), channel(2)]
}

/** True when a hole sample lies in the step × step footprint of the cell at (gx, gz). */
function footprintCut(grid: RegionGrid, gx: number, gz: number, step: number): boolean {
  if (!grid.holes) return false
  for (let z = gz; z <= gz + step; z++) for (let x = gx; x <= gx + step; x++) if (grid.holes[z * grid.side + x]) return true
  return false
}

/** Local vertex index of point k along edge e of an n-cell patch: 0 top, 1 bottom, 2 left, 3 right. */
function edgeVertex(e: number, k: number, n: number): number {
  const row = n + 1
  return e === 0 ? k : e === 1 ? n * row + k : e === 2 ? k * row : k * row + n
}

/** Largest gap (metres) between the full-resolution edges of a region and any coarser level's straight segments. */
export function skirtDepth(grid: RegionGrid, cells: number, rx: number, rz: number, steps: readonly number[]): number {
  const { side, heights, relief } = grid
  const x0 = rx * cells, z0 = rz * cells
  const h = (x: number, z: number) => heights[z * side + x] * relief
  let worst = 0
  for (const step of steps.filter(s => s > 1)) {
    for (let k = 0; k <= cells; k++) {
      const a = Math.floor(k / step) * step, b = Math.min(cells, a + step), t = b > a ? (k - a) / (b - a) : 0
      const edges: readonly (readonly [number, number, number, number, number, number])[] = [
        [x0 + k, z0, x0 + a, z0, x0 + b, z0], [x0 + k, z0 + cells, x0 + a, z0 + cells, x0 + b, z0 + cells],
        [x0, z0 + k, x0, z0 + a, x0, z0 + b], [x0 + cells, z0 + k, x0 + cells, z0 + a, x0 + cells, z0 + b],
      ]
      for (const [px, pz, ax, az, bx, bz] of edges) worst = Math.max(worst, Math.abs(h(px, pz) - (h(ax, az) * (1 - t) + h(bx, bz) * t)))
    }
  }
  return Math.max(MIN_SKIRT, worst * SKIRT_GAP_SCALE + SKIRT_PAD)
}

/** Writes vertex v from mesh-grid sample (gx, gz), lowered by `drop` metres (skirt vertices). */
function putVertex(mesh: PatchMesh, grid: RegionGrid, v: number, gx: number, gz: number, drop: number): void {
  const { side, span, relief, heights } = grid, u = gx / (side - 1), w = gz / (side - 1)
  mesh.positions.set([(u - 0.5) * span, heights[gz * side + gx] * relief - drop, (w - 0.5) * span], v * 3)
  mesh.normals.set(gridNormal(grid, gx, gz), v * 3)
  mesh.uvs.set([u, w], v * 2)
  mesh.colors.set(gridColor(grid, u, w), v * 3)
}

/** Grid triangles (glTF counter-clockwise, like terrain.glb), leaving out cells that touch a hole. */
function patchTriangles(grid: RegionGrid, n: number, x0: number, z0: number, step: number, out: number[]): void {
  const row = n + 1
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (footprintCut(grid, x0 + i * step, z0 + j * step, step)) continue
    const a = j * row + i
    out.push(a, a + row, a + 1, a + 1, a + row, a + row + 1)
  }
}

/** Skirt quads along every edge, in both windings so they show from either side; segments at a hole are left out. */
function skirtTriangles(grid: RegionGrid, n: number, x0: number, z0: number, step: number, out: number[]): void {
  const row = n + 1, base = row * row
  const cut = (local: number) => Boolean(grid.holes?.[(z0 + Math.floor(local / row) * step) * grid.side + x0 + (local % row) * step])
  for (let e = 0; e < 4; e++) for (let k = 0; k < n; k++) {
    const t0 = edgeVertex(e, k, n), t1 = edgeVertex(e, k + 1, n), b0 = base + e * row + k, b1 = b0 + 1
    if (cut(t0) || cut(t1)) continue
    out.push(t0, b0, t1, t1, b0, b1, t0, t1, b0, t1, b1, b0)
  }
}

/** The patch of region (rx, rz) at sample step `step`, with skirts `skirt` metres deep. */
export function regionPatch(grid: RegionGrid, cells: number, rx: number, rz: number, step: number, skirt: number): PatchMesh {
  const n = cells / step, row = n + 1, base = row * row, count = base + 4 * row
  const x0 = rx * cells, z0 = rz * cells
  const mesh: PatchMesh = {
    positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), uvs: new Float32Array(count * 2),
    colors: new Float32Array(count * 3), indices: new Uint32Array(0),
  }
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) putVertex(mesh, grid, j * row + i, x0 + i * step, z0 + j * step, 0)
  for (let e = 0; e < 4; e++) for (let k = 0; k <= n; k++) {
    const local = edgeVertex(e, k, n)
    putVertex(mesh, grid, base + e * row + k, x0 + (local % row) * step, z0 + Math.floor(local / row) * step, skirt)
  }
  const indices: number[] = []
  patchTriangles(grid, n, x0, z0, step, indices)
  skirtTriangles(grid, n, x0, z0, step, indices)
  return { ...mesh, indices: Uint32Array.from(indices) }
}

/** One GLB with a node per non-empty part; null when every part is empty (a region cut away entirely). */
export async function patchesGLB(parts: readonly PatchPart[]): Promise<Uint8Array | null> {
  const used = parts.filter(p => p.mesh.indices.length > 0)
  if (!used.length) return null
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Terrain')
  const material = doc.createMaterial('Terrain').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1)
  for (const { name, mesh } of used) {
    const prim = doc.createPrimitive().setMaterial(material)
    for (const [key, type, data] of [
      ['COLOR_0', 'VEC3', mesh.colors], ['POSITION', 'VEC3', mesh.positions], ['NORMAL', 'VEC3', mesh.normals], ['TEXCOORD_0', 'VEC2', mesh.uvs],
    ] as const) prim.setAttribute(key, doc.createAccessor().setType(type).setArray(data).setBuffer(buffer))
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(mesh.indices).setBuffer(buffer))
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
  }
  return new Uint8Array(await new WebIO().writeBinary(ensureDefaultScene(doc)))
}
