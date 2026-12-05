import type { Town, TownItem } from '../../lib/buildingTypes'
import { compose, itemTransform, partMesh, partTransform, transformPoint, type Vec3 } from '../../lib/buildingMath'
import { createRaster, fillPolygon, outlineEdges, type Raster, type Texture } from './raster'
import { partsFor } from '../../lib/buildingEaves'

/** Canvas preview for towns: z-buffered faces, per-pixel picking, night glow and drag projection. */

export type View = 'iso' | 'front' | 'top'
type Face = { pts: Vec3[]; normal: Vec3; color: string; glow: boolean; wall: boolean }
export type Projection = { view: View; scale: number; midU: number; midV: number; width: number; height: number }
export type PaintResult = { projection: Projection; faces: Int32Array; owners: (string | null)[]; width: number; height: number }
export type PaintOptions = {
  texture?: HTMLCanvasElement | null; selected?: string | null; projection?: Projection | null; background?: string
  /** Draws the curved eave meshes instead of the primitive skirts and corner pieces. */
  curvedEaves?: boolean
  /** Ambient brightness of the night preview in percent (DEFAULT_NIGHT_AMBIENT when omitted). */
  ambient?: number
}

/** Night ambient brightness (percent) that gives the original night tint; the slider ranges from 10 to 100. */
export const DEFAULT_NIGHT_AMBIENT = 35
export const MIN_NIGHT_AMBIENT = 10
export const MAX_NIGHT_AMBIENT = 100

const AXES: Record<View, { u: Vec3; v: Vec3; toward: Vec3 }> = {
  iso: { u: [0.866, 0, -0.866], v: [0.42, -1, 0.42], toward: [0.607, 0.51, 0.607] },
  front: { u: [1, 0, 0], v: [0, -1, 0], toward: [0, 0, 1] },
  top: { u: [1, 0, 0], v: [0, 0, 1], toward: [0, 1, 0] },
}
const LIGHT: Vec3 = [-0.46, 0.76, 0.46]
const NIGHT_TINT = [0.3, 0.34, 0.52]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const rgbOf = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
const faceCaches = { straight: new WeakMap<TownItem, Face[]>(), curved: new WeakMap<TownItem, Face[]>() }
const textureCache = new WeakMap<HTMLCanvasElement, Texture>()

function newell(pts: readonly Vec3[]): Vec3 {
  let x = 0, y = 0, z = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    x += (p[1] - q[1]) * (p[2] + q[2]); y += (p[2] - q[2]) * (p[0] + q[0]); z += (p[0] - q[0]) * (p[1] + q[1])
  })
  const length = Math.hypot(x, y, z) || 1
  return [x / length, y / length, z / length]
}

const average = (pts: readonly Vec3[]): Vec3 => {
  const s = pts.reduce<[number, number, number]>((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0])
  return [s[0] / pts.length, s[1] / pts.length, s[2] / pts.length]
}

/**
 * World-space faces of an item (with one of its two eave sets), cached per item object so unchanged buildings are not
 * recomputed. Primitive faces are turned away from the part centre; triangle meshes keep their own winding.
 */
export function itemFaces(item: TownItem, curvedEaves = false): Face[] {
  const cache = curvedEaves ? faceCaches.curved : faceCaches.straight
  const known = cache.get(item)
  if (known) return known
  const frame = itemTransform(item)
  const faces: Face[] = []
  for (const part of partsFor(item.parts, curvedEaves)) {
    const t = compose(frame, partTransform(part)), mesh = partMesh(part), wound = part.shape === 'mesh'
    const world = mesh.vertices.map(v => transformPoint(t, v)), centre = average(world)
    for (const face of mesh.faces) {
      const pts = face.map(i => world[i]), mid = average(pts)
      let normal = newell(pts)
      if (!wound && dot(normal, [mid[0] - centre[0], mid[1] - centre[1], mid[2] - centre[2]]) < 0) normal = [-normal[0], -normal[1], -normal[2]]
      faces.push({ pts, normal, color: part.color, glow: part.role === 'glow', wall: part.role === 'wall' })
    }
  }
  cache.set(item, faces)
  return faces
}

function streetFaces(town: Town): Face[] {
  const faces: Face[] = []
  for (const s of town.streets) s.points.forEach((b, i) => {
    if (i === 0) return
    const a = s.points[i - 1], length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const nx = -(b.z - a.z) / length * s.width / 2, nz = (b.x - a.x) / length * s.width / 2
    const ex = (b.x - a.x) / length * 0.4, ez = (b.z - a.z) / length * 0.4
    const pts: Vec3[] = [[a.x - nx - ex, 0.02, a.z - nz - ez], [b.x - nx + ex, 0.02, b.z - nz + ez], [b.x + nx + ex, 0.02, b.z + nz + ez], [a.x + nx - ex, 0.02, a.z + nz - ez]]
    faces.push({ pts, normal: [0, 1, 0], color: s.color, glow: false, wall: false })
  })
  return faces
}

type Drawable = { face: Face; owner: string | null }

function collect(town: Town, view: View, curvedEaves: boolean): Drawable[] {
  const toward = AXES[view].toward
  const out: Drawable[] = streetFaces(town).map(face => ({ face, owner: null }))
  for (const item of [...town.props, ...town.buildings]) {
    const owner = item.kind === 'building' ? item.id : null
    for (const face of itemFaces(item, curvedEaves)) if (dot(face.normal, toward) > 0.001) out.push({ face, owner })
  }
  return out
}

function fit(drawables: readonly Drawable[], view: View, width: number, height: number): Projection {
  const { u, v } = AXES[view]
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity
  for (const { face } of drawables) for (const p of face.pts) {
    const pu = dot(p, u), pv = dot(p, v)
    minU = Math.min(minU, pu); maxU = Math.max(maxU, pu); minV = Math.min(minV, pv); maxV = Math.max(maxV, pv)
  }
  if (!Number.isFinite(minU)) return { view, scale: 1, midU: 0, midV: 0, width, height }
  const scale = Math.min((width - 40) / Math.max(1, maxU - minU), (height - 36) / Math.max(1, maxV - minV))
  return { view, scale, midU: (minU + maxU) / 2, midV: (minV + maxV) / 2, width, height }
}

export function toScreen(p: Vec3, pr: Projection): [number, number] {
  const { u, v } = AXES[pr.view]
  return [pr.width / 2 + (dot(p, u) - pr.midU) * pr.scale, pr.height / 2 + (dot(p, v) - pr.midV) * pr.scale]
}

function faceColour(face: Face, night: boolean, ambient: number): [number, number, number] {
  const rgb = rgbOf(face.color)
  if (night && face.glow) return [rgb[0] * 1.2 + 40, rgb[1] * 1.15 + 30, rgb[2] + 10]
  const light = face.normal[1] > 0.99 ? 0.92 : 0.5 + 0.5 * Math.max(0, dot(face.normal, LIGHT))
  const scale = ambient / DEFAULT_NIGHT_AMBIENT
  return [0, 1, 2].map(k => rgb[k] * light * (night ? Math.min(1, NIGHT_TINT[k] * scale) : 1)) as [number, number, number]
}

function textureOf(canvas: HTMLCanvasElement): Texture | null {
  const known = textureCache.get(canvas)
  if (known) return known
  const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
  if (!data) return null
  const texture = { width: data.width, height: data.height, data: data.data }
  textureCache.set(canvas, texture)
  return texture
}

function bloom(ctx: CanvasRenderingContext2D, r: Raster): void {
  const glow = document.createElement('canvas')
  glow.width = r.width; glow.height = r.height
  const g = glow.getContext('2d')
  if (!g) return
  const image = g.createImageData(r.width, r.height)
  for (let i = 0; i < r.glow.length; i++) if (r.glow[i]) {
    image.data[i * 4] = r.color[i * 4]; image.data[i * 4 + 1] = r.color[i * 4 + 1]; image.data[i * 4 + 2] = r.color[i * 4 + 2]; image.data[i * 4 + 3] = 255
  }
  g.putImageData(image, 0, 0)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.filter = 'blur(7px)'
  ctx.drawImage(glow, 0, 0)
  ctx.restore()
}

function outline(ctx: CanvasRenderingContext2D, item: TownItem, pr: Projection): void {
  const c = Math.cos(item.rotY * Math.PI / 180), s = Math.sin(item.rotY * Math.PI / 180)
  const hw = item.footprint.w / 2, hd = item.footprint.d / 2
  const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toScreen([item.x + c * x + s * z, item.y + 0.05, item.z - s * x + c * z], pr))
  ctx.save()
  ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#ffcf4a'
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke()
  const front = toScreen([item.x + s * (hd + 1.2), item.y + 0.05, item.z + c * (hd + 1.2)], pr), centre = toScreen([item.x, item.y, item.z], pr)
  ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(centre[0], centre[1]); ctx.lineTo(front[0], front[1]); ctx.stroke()
  ctx.restore()
}

/** Paints the town and returns the projection plus a face/owner buffer for picking. */
export function paintTown(canvas: HTMLCanvasElement, town: Town, view: View, o: PaintOptions = {}): PaintResult {
  const width = canvas.width, height = canvas.height
  const ctx = canvas.getContext('2d')
  const drawables = collect(town, view, !!o.curvedEaves)
  const pr = o.projection && o.projection.view === view ? o.projection : fit(drawables, view, width, height)
  if (!ctx) return { projection: pr, faces: new Int32Array(0), owners: [], width, height }
  const night = town.night
  const ambient = Math.min(MAX_NIGHT_AMBIENT, Math.max(MIN_NIGHT_AMBIENT, o.ambient ?? DEFAULT_NIGHT_AMBIENT))
  const raster = createRaster(width, height, rgbOf(o.background ?? (night ? '#0f1424' : '#202a31')))
  const texture = o.texture ? textureOf(o.texture) : null, toward = AXES[view].toward
  const normals = new Float32Array(drawables.length * 3)
  drawables.forEach(({ face }, index) => {
    normals.set(face.normal, index * 3)
    const pts = face.pts.map(p => { const [x, y] = toScreen(p, pr); return [x, y, dot(p, toward)] as const })
    fillPolygon(raster, pts, { index, rgb: faceColour(face, night, ambient), glow: night && face.glow, texture: face.wall ? texture : null })
  })
  outlineEdges(raster, normals)
  ctx.putImageData(new ImageData(raster.color, width, height), 0, 0)
  if (night) bloom(ctx, raster)
  const selected = o.selected ? town.buildings.find(b => b.id === o.selected) : undefined
  if (selected) outline(ctx, selected, pr)
  return { projection: pr, faces: raster.face, owners: drawables.map(d => d.owner), width, height }
}

/** Building under a canvas pixel, or null. */
export function pickBuilding(result: PaintResult, x: number, y: number): string | null {
  const px = Math.floor(x), py = Math.floor(y)
  if (px < 0 || py < 0 || px >= result.width || py >= result.height) return null
  const face = result.faces[py * result.width + px]
  return face >= 0 ? result.owners[face] ?? null : null
}

/** Converts a screen-space drag (pixels) into a ground-plane move (metres). */
export function dragToGround(pr: Projection, du: number, dv: number): { dx: number; dz: number } {
  const u = du / pr.scale, v = dv / pr.scale
  if (pr.view === 'top') return { dx: u, dz: v }
  if (pr.view === 'front') return { dx: u, dz: 0 }
  const a = u / 0.866, b = v / 0.42
  return { dx: (a + b) / 2, dz: (b - a) / 2 }
}
