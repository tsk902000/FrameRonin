import type { Document, Primitive } from '@gltf-transform/core'
import type { AtlasMesh } from './modelAtlas'
import { textureUVChannel } from './modelMaterials'

type Point = number[]
type Triangle = { ids: number[]; points: Point[]; face: number; area: number; keys: string[] }
export type IslandReport = {
  islands: number
  tilted: number
  distorted: number
  collapsed: number
  minDensity: number
  maxDensity: number
  straightened: number
  overlaps: number
  incomplete: boolean
  aligned: number
  blocked: number
}
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const length = (a: Point, b: Point) => Math.hypot(...a.map((v, k) => v - b[k]))
function collapsed([a, b, c]: Point[]) {
  return Math.abs(cross(a, b, c)) <= 1e-9 * Math.max(length(a, b), length(b, c), length(c, a)) ** 2
}

// Separating axes of two convex triangles. Boundary-only contact is allowed.
function intersects(a: Point[], b: Point[]) {
  for (const triangle of [a, b])
    for (let i = 0; i < 3; i++) {
      const p = triangle[i],
        q = triangle[(i + 1) % 3]
      const project = (r: Point) => cross(p, q, r)
      const x = a.map(project),
        y = b.map(project)
      const width = Math.min(Math.max(...x), Math.max(...y)) - Math.max(Math.min(...x), Math.min(...y))
      if (width <= 1e-9 * Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)))
        return false
    }
  return true
}

function overlapPairs(triangles: Triangle[], budget: { left: number }) {
  const boxes = triangles
    .filter((t) => !collapsed(t.points))
    .map((t) => {
      const u = t.points.map((p) => p[0]),
        v = t.points.map((p) => p[1])
      return { t, x: Math.min(...u), right: Math.max(...u), y: Math.min(...v), top: Math.max(...v) }
    })
    .sort((a, b) => a.x - b.x)
  const pairs = new Set<number>()
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j]
      if (b.x >= a.right) break
      if (--budget.left < 0) return { pairs, complete: false }
      if (a.top <= b.y || b.top <= a.y || !intersects(a.t.points, b.t.points)) continue
      pairs.add(Math.min(a.t.face, b.t.face) * 20001 + Math.max(a.t.face, b.t.face))
    }
  return { pairs, complete: true }
}

/** Equalize one coordinate along connected near-horizontal or near-vertical edges. */
function straightenEdges(faces: Triangle[], points: Map<number, Point>, tolerance: number) {
  const slope = Math.tan((tolerance * Math.PI) / 180)
  const proposals = new Map<number, Point>()
  for (const axis of [0, 1]) {
    const parent = new Map<string, string>()
    function root(key: string) {
      while (parent.has(key)) {
        const next = parent.get(key)!
        if (parent.has(next)) parent.set(key, parent.get(next)!)
        key = next
      }
      return key
    }
    const vertices = new Map<string, Set<number>>()
    for (const face of faces)
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3,
          a = points.get(face.ids[k])!,
          b = points.get(face.ids[j])!
        const key = face.keys[k]
        if (!vertices.has(key)) vertices.set(key, new Set())
        vertices.get(key)!.add(face.ids[k])
        if (Math.abs(a[axis] - b[axis]) > slope * Math.abs(a[1 - axis] - b[1 - axis])) continue
        const first = root(key),
          second = root(face.keys[j])
        if (first !== second) parent.set(first, second)
      }
    const groups = new Map<string, { sum: number; count: number }>()
    for (const [key, ids] of vertices) {
      const component = root(key)
      if (!groups.has(component)) groups.set(component, { sum: 0, count: 0 })
      const group = groups.get(component)!
      group.sum += points.get(ids.values().next().value!)![axis]
      group.count++
    }
    for (const [key, ids] of vertices) {
      const group = groups.get(root(key))!
      if (group.count < 2) continue
      const coordinate = Math.fround(group.sum / group.count)
      for (const id of ids) {
        const current = points.get(id)!
        if (current[axis] === coordinate) continue
        if (!proposals.has(id)) proposals.set(id, [...current])
        proposals.get(id)![axis] = coordinate
      }
    }
  }
  for (const [id, point] of proposals) points.set(id, point)
  return proposals.size > 0
}

function islandGeometry(prim: Primitive, report: IslandReport) {
  const channel = 'TEXCOORD_' + textureUVChannel(prim.getMaterial()?.getBaseColorTextureInfo())
  const uv = prim.getAttribute(channel),
    pos = prim.getAttribute('POSITION')!
  if (!uv || prim.getMode() !== 4) return null
  const index = prim.getIndices(),
    count = Math.floor((index ?? pos).getCount() / 3)
  const parent = Array.from({ length: count }, (_, i) => i)
  function root(i: number) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const triangles: Triangle[] = []
  const edges = new Map<string, { face: number; a: Point; b: Point; count: number }>()
  for (let face = 0; face < count; face++) {
    const ids = [0, 1, 2].map((k) => index?.getScalar(3 * face + k) ?? 3 * face + k)
    const points = ids.map((id) => uv.getElement(id, []))
    const positions = ids.map((id) => pos.getElement(id, []))
    const keys = points.map((p, k) => [...positions[k], ...p].join(','))
    const [a, b, c] = positions
    const ax = b[0] - a[0],
      ay = b[1] - a[1],
      az = b[2] - a[2]
    const bx = c[0] - a[0],
      by = c[1] - a[1],
      bz = c[2] - a[2]
    const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
    triangles.push({ face, ids, points, keys, area })
    if (collapsed(points)) report.collapsed++
    else {
      // Compare corresponding interior angles; uniform scaling leaves this metric unchanged.
      for (let k = 0; k < 3; k++) {
        const angle = (v: Point[]) => {
          const o = v[k],
            a = v[(k + 1) % 3],
            b = v[(k + 2) % 3]
          return Math.acos(
            Math.max(
              -1,
              Math.min(
                1,
                a.reduce((n, x, i) => n + (x - o[i]) * (b[i] - o[i]), 0) / (length(a, o) * length(b, o)),
              ),
            ),
          )
        }
        if (Math.abs(angle(points) - angle(positions)) > Math.PI / 9) {
          report.distorted++
          break
        }
      }
    }
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3,
        key = [keys[k], keys[j]].sort().join('|')
      const edge = edges.get(key)
      if (edge) {
        parent[root(face)] = root(edge.face)
        edge.count++
      } else edges.set(key, { face, a: points[k], b: points[j], count: 1 })
    }
  }
  const islands = new Map<number, { x: number; y: number; weight: number; faces: Triangle[] }>()
  for (const t of triangles) {
    const id = root(t.face)
    if (!islands.has(id)) islands.set(id, { x: 0, y: 0, weight: 0, faces: [] })
    islands.get(id)!.faces.push(t)
  }
  for (const edge of edges.values())
    if (edge.count === 1) {
      const island = islands.get(root(edge.face))!,
        w = length(edge.a, edge.b)
      const angle = 4 * Math.atan2(edge.b[1] - edge.a[1], edge.b[0] - edge.a[0])
      island.x += w * Math.cos(angle)
      island.y += w * Math.sin(angle)
      island.weight += w
    }
  return { islands, triangles, uv, channel }
}

function scanPrimitive(
  doc: Document,
  prim: Primitive,
  report: IslandReport,
  budget: { left: number },
  align: boolean,
  tolerance: number,
) {
  const geometry = islandGeometry(prim, report)
  if (!geometry) return
  const { islands, triangles, uv, channel } = geometry
  report.islands += islands.size
  const before = overlapPairs(triangles, budget)
  report.overlaps += before.pairs.size
  if (!before.complete) report.incomplete = true
  const changed = new Map<number, Point>()
  const unchanged = new Set<number>()
  let attempted = 0,
    rotated = 0,
    straightened = 0
  const material = prim.getMaterial()
  const size = material?.getBaseColorTexture()?.getSize()
  const scale = material
    ?.getBaseColorTextureInfo()
    ?.getExtension<import('@gltf-transform/extensions').Transform>('KHR_texture_transform')
    ?.getScale() ?? [1, 1]
  for (const island of islands.values()) {
    const angle = Math.atan2(island.y, island.x) / 4
    if (size) {
      const area = island.faces.reduce((sum, t) => sum + t.area, 0)
      const uvArea = island.faces.reduce(
        (sum, t) => sum + Math.abs(cross(t.points[0], t.points[1], t.points[2])),
        0,
      )
      const density = Math.sqrt((uvArea * size[0] * size[1] * Math.abs(scale[0] * scale[1])) / area)
      if (density > 0 && Number.isFinite(density)) {
        report.minDensity = Math.min(report.minDensity || density, density)
        report.maxDensity = Math.max(report.maxDensity, density)
      }
    }
    const tilted = Math.hypot(island.x, island.y) >= 0.2 * island.weight && Math.abs(angle) >= Math.PI / 60
    if (tilted) report.tilted++
    const rotate = align && tilted
    if (!rotate && !tolerance) {
      for (const t of island.faces) for (const id of t.ids) unchanged.add(id)
      continue
    }
    if (!before.complete) {
      report.blocked++
      continue
    }
    const points = new Map<number, Point>()
    let left = Infinity,
      right = -Infinity,
      top = -Infinity,
      bottom = Infinity
    for (const t of island.faces)
      for (let k = 0; k < 3; k++) {
        const p = t.points[k]
        points.set(t.ids[k], p)
        left = Math.min(left, p[0])
        right = Math.max(right, p[0])
        bottom = Math.min(bottom, p[1])
        top = Math.max(top, p[1])
      }
    const cx = (left + right) / 2,
      cy = (bottom + top) / 2
    if (rotate)
      for (const [id, p] of points) {
        const x = p[0] - cx,
          y = p[1] - cy
        const next = [
          Math.fround(cx + x * Math.cos(angle) + y * Math.sin(angle)),
          Math.fround(cy - x * Math.sin(angle) + y * Math.cos(angle)),
        ]
        points.set(id, next)
      }
    const straight = tolerance > 0 && straightenEdges(island.faces, points, tolerance)
    if (!rotate && !straight) {
      for (const id of points.keys()) unchanged.add(id)
      continue
    }
    attempted++
    if (rotate) rotated++
    if (straight) straightened++
    for (const [id, next] of points) {
      if (changed.has(id) && changed.get(id)!.some((v, k) => v !== next[k])) unchanged.add(id)
      changed.set(id, next)
    }
  }
  if (!attempted) return
  const candidate = triangles.map((t) => ({
    ...t,
    points: t.ids.map((id, k) => changed.get(id) ?? t.points[k]),
  }))
  const after = overlapPairs(candidate, budget)
  if (!after.complete) report.incomplete = true
  if (
    !after.complete ||
    [...unchanged].some((id) => changed.has(id)) ||
    [...after.pairs].some((pair) => !before.pairs.has(pair)) ||
    candidate.some((t, i) => {
      const [a, b, c] = triangles[i].points,
        [u, v, w] = t.points
      return (
        !collapsed([a, b, c]) &&
        (collapsed(t.points) || Math.sign(cross(a, b, c)) !== Math.sign(cross(u, v, w)))
      )
    }) ||
    uv.getCount() > 500000
  ) {
    report.blocked += attempted
    return
  }
  const coords = new Float32Array(uv.getCount() * 2)
  for (let i = 0; i < uv.getCount(); i++) coords.set(changed.get(i) ?? uv.getElement(i, []), 2 * i)
  prim.setAttribute(channel, doc.createAccessor().setType('VEC2').setArray(coords).setBuffer(uv.getBuffer()))
  if (uv.listParents().every((p) => p === doc.getRoot())) uv.dispose()
  report.aligned += rotated
  report.straightened += straightened
}

function emptyReport(): IslandReport {
  return {
    minDensity: 0,
    maxDensity: 0,
    straightened: 0,
    islands: 0,
    tilted: 0,
    distorted: 0,
    collapsed: 0,
    overlaps: 0,
    incomplete: false,
    aligned: 0,
    blocked: 0,
  }
}
export function inspectUVIslands(doc: Document, align = false, tolerance = 0): IslandReport {
  const report = emptyReport()
  const budget = { left: 150000 }
  let total = 0
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      total += (prim.getIndices() ?? prim.getAttribute('POSITION'))!.getCount() / 3
      if (total > 20000) {
        report.incomplete = true
        return report
      }
      scanPrimitive(doc, prim, report, budget, align, Math.min(30, Math.max(0, tolerance)))
    }
  return report
}

/** Pack the existing seam-connected islands on shelves, with equal UV area per mesh area. */
export function packDensityCharts(primitives: Primitive[], size: number, snap: boolean): AtlasMesh[] {
  let faces = 0,
    allocation = 0,
    pixelWork = 0
  const budget = { left: 150000 }
  return primitives.map((prim) => {
    const pos = prim.getAttribute('POSITION')!
    const corners = (prim.getIndices() ?? pos).getCount()
    faces += corners / 3
    const stride = [prim, ...prim.listTargets()]
      .flatMap((target) => target.listAttributes())
      .reduce((sum, attr) => sum + attr.getElementSize() * attr.getArray()!.BYTES_PER_ELEMENT, 0)
    allocation += corners * (stride + 16)
    if (faces > 20000 || allocation > 128 * 1024 * 1024)
      throw new Error('Density packing exceeds its geometry budget.')
    if (!prim.getMaterial()?.getBaseColorTexture())
      throw new Error('Density packing requires a base-color texture on every primitive.')
    const geometry = islandGeometry(prim, emptyReport())
    if (!geometry) throw new Error('Density packing requires mapped triangle primitives.')
    const boxes = Array.from(geometry.islands.values(), (island) => {
      const triangles = island.faces
      const uvArea = triangles.reduce(
        (sum, t) => sum + Math.abs(cross(t.points[0], t.points[1], t.points[2])),
        0,
      )
      const area = triangles.reduce((sum, t) => sum + t.area, 0)
      if (!uvArea || !area || triangles.some((t) => collapsed(t.points)))
        throw new Error('Repair collapsed UV islands before density packing.')
      const scale = Math.sqrt(area / uvArea)
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity
      for (const t of triangles)
        for (const [u, v] of t.points) {
          left = Math.min(left, u)
          right = Math.max(right, u)
          top = Math.min(top, v)
          bottom = Math.max(bottom, v)
        }
      return {
        left,
        top,
        scale,
        triangles,
        width: (right - left) * scale,
        height: (bottom - top) * scale,
        x: 0,
        y: 0,
      }
    }).sort((a, b) => b.height - a.height)
    function fits(density: number) {
      let x = 0,
        y = 0,
        rowHeight = 0
      for (const box of boxes) {
        const w = Math.ceil(box.width * density) + 4,
          h = Math.ceil(box.height * density) + 4
        if (w > size || h > size) return false
        if (x + w > size) {
          x = 0
          y += rowHeight
          rowHeight = 0
        }
        if (y + h > size) return false
        box.x = x + 2
        box.y = y + 2
        x += w
        rowHeight = Math.max(rowHeight, h)
      }
      return true
    }
    let lo = 0,
      hi = size / Math.max(...boxes.map((b) => Math.max(b.width, b.height)))
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2
      if (fits(mid)) lo = mid
      else hi = mid
    }
    if (!lo || !fits(lo)) throw new Error('UV islands require a larger atlas.')
    const uv = new Float32Array(corners * 2),
      source = new Uint32Array(corners),
      indices = new Uint32Array(corners)
    const candidate: Triangle[] = []
    for (const box of boxes)
      for (const t of box.triangles) {
        const points = t.points.map(([u, v], k) => {
          const corner = 3 * t.face + k
          const x = box.x + (u - box.left) * box.scale * lo,
            y = box.y + (v - box.top) * box.scale * lo
          const p = [
            Math.fround((snap ? Math.round(x) : x) / size),
            Math.fround((snap ? Math.round(y) : y) / size),
          ]
          source[corner] = t.ids[k]
          indices[corner] = corner
          uv.set(p, 2 * corner)
          return p
        })
        const u = points.map((p) => p[0] * size),
          v = points.map((p) => p[1] * size)
        pixelWork +=
          (Math.ceil(Math.max(...u)) - Math.floor(Math.min(...u))) *
          (Math.ceil(Math.max(...v)) - Math.floor(Math.min(...v)))
        if (pixelWork > 32_000_000) throw new Error('Density atlas exceeds the pixel processing budget.')
        if (
          collapsed(points) ||
          Math.sign(cross(points[0], points[1], points[2])) !==
            Math.sign(cross(t.points[0], t.points[1], t.points[2]))
        )
          throw new Error(
            'Packing would collapse or flip a UV face. Increase atlas size or disable pixel snapping.',
          )
        candidate.push({ ...t, points })
      }
    const check = overlapPairs(candidate, budget)
    if (!check.complete || check.pairs.size)
      throw new Error('Could not verify an overlap-free density atlas. The source model is unchanged.')
    return { uv, source, indices }
  })
}
