// Wuxia Dream previews: town boxes, street ribbons and actor billboards for the 3D view, and the town overlay for the 2D map.
import * as THREE from 'three'
import type { TownItem } from '../../lib/buildingGenerator'
import type { GeneratedWorld } from '../../lib/worldTypes'
import type { WuxiaSlot } from '../../lib/wuxiaProject'
import { toWorld, type PlacedTown } from '../../lib/wuxiaTown'
import { paintWorldMap } from '../worldMapPainter'
import type { ActorFrames } from './wuxiaHooks'

export const SLOT_COLORS: Readonly<Record<WuxiaSlot, string>> = { hero: '#3d7770', companion: '#b68150', rival: '#7d465c', merchant: '#586891' }
const ACTOR_HEIGHT = 1.9
const DEG = Math.PI / 180

/** Box body and four-sided roof for one building or prop, standing on the placed ground. */
function itemMesh(placed: PlacedTown, item: TownItem): THREE.Group {
  const w = item.params?.width ?? item.footprint.w * 0.8, d = item.params?.depth ?? item.footprint.d * 0.8
  const body = Math.max(1, (item.params?.floorHeight ?? 2.6) * item.floors + (item.params?.plinth ?? 0))
  const roofHeight = Math.max(1.2, w * 0.28), long = Math.max(item.footprint.w, item.footprint.d)
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, body, d), new THREE.MeshStandardMaterial({ color: item.params?.wall ?? '#d8cbb0', roughness: 0.9 }))
  walls.position.y = body / 2
  const roofShape = new THREE.ConeGeometry(Math.SQRT1_2 * long, roofHeight, 4, 1).rotateY(Math.PI / 4).scale(item.footprint.w / long, 1, item.footprint.d / long)
  const roof = new THREE.Mesh(roofShape, new THREE.MeshStandardMaterial({ color: item.params?.tile ?? '#4b5560', roughness: 0.8 }))
  roof.position.y = body + roofHeight / 2
  const group = new THREE.Group()
  group.add(walls, roof)
  if (item.y > 0.05) {
    // A raised building stands on a stone footing down to the ground, as in the Godot export.
    const footing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, item.y, d + 0.6), new THREE.MeshStandardMaterial({ color: '#9b968b', roughness: 1 }))
    footing.position.y = -item.y / 2
    group.add(footing)
  }
  const at = toWorld(placed.frame, item.x, item.z)
  group.position.set(at.x, placed.world.heightAt(at.x, at.z) + item.y, at.z)
  group.rotation.y = placed.frame.yaw + item.rotY * DEG
  group.name = item.id
  return group
}

function streetMeshes(placed: PlacedTown): THREE.Mesh[] {
  const color = placed.town.streets[0]?.color ?? '#9c8058'
  return placed.town.streets.flatMap(street => street.points.slice(1).map((b, i) => {
    const a = street.points[i], pa = toWorld(placed.frame, a.x, a.z), pb = toWorld(placed.frame, b.x, b.z)
    const length = Math.hypot(pb.x - pa.x, pb.z - pa.z)
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(street.width, length + 0.2).rotateX(-Math.PI / 2), material)
    const mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2
    mesh.position.set(mx, placed.world.heightAt(mx, mz) + 0.06, mz)
    mesh.rotation.y = Math.atan2(pb.x - pa.x, pb.z - pa.z)
    mesh.name = street.id
    return mesh
  }))
}

function billboard(placed: PlacedTown, slot: WuxiaSlot, frame: HTMLCanvasElement | undefined): THREE.Sprite | null {
  const spot = placed.spots.find(s => s.slot === slot)
  if (!spot) return null
  const texture = frame ? new THREE.CanvasTexture(frame) : null
  if (texture) { texture.magFilter = THREE.NearestFilter; texture.colorSpace = THREE.SRGBColorSpace }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial(texture ? { map: texture, alphaTest: 0.5 } : { color: SLOT_COLORS[slot] }))
  const aspect = frame ? frame.width / frame.height : 0.45
  sprite.scale.set(ACTOR_HEIGHT * aspect, ACTOR_HEIGHT, 1)
  sprite.position.set(spot.x, spot.y + ACTOR_HEIGHT / 2, spot.z)
  sprite.name = 'actor-' + slot
  return sprite
}

/** 3D objects for the placed town and its roster (the preview disposes geometries and materials; see disposeTextures). */
export function townObjects(placed: PlacedTown, frames: ActorFrames): THREE.Object3D[] {
  const actors = placed.spots.map(spot => billboard(placed, spot.slot, frames[spot.slot])).filter((s): s is THREE.Sprite => s !== null)
  return [...placed.town.buildings.map(item => itemMesh(placed, item)), ...placed.town.props.map(item => itemMesh(placed, item)), ...streetMeshes(placed), ...actors]
}

/** Frees the billboard textures, which disposing a material does not do. */
export function disposeTextures(objects: readonly THREE.Object3D[]): void {
  for (const object of objects) if (object instanceof THREE.Sprite) object.material.map?.dispose()
}

export type MapView = 'world' | 'town'

interface Viewport { cx: number; cz: number; span: number; size: number }
const project = (v: Viewport, x: number, z: number): [number, number] => [((x - v.cx) / v.span + 0.5) * v.size, ((z - v.cz) / v.span + 0.5) * v.size]

function townRect(ctx: CanvasRenderingContext2D, v: Viewport, placed: PlacedTown, item: TownItem): void {
  const at = toWorld(placed.frame, item.x, item.z), [x, y] = project(v, at.x, at.z), k = v.size / v.span
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-(placed.frame.yaw + item.rotY * DEG))
  ctx.fillStyle = item.params?.tile ?? '#5b5048'
  ctx.strokeStyle = 'rgba(255, 248, 230, 0.9)'
  ctx.lineWidth = 1
  ctx.fillRect(-item.footprint.w / 2 * k, -item.footprint.d / 2 * k, item.footprint.w * k, item.footprint.d * k)
  ctx.strokeRect(-item.footprint.w / 2 * k, -item.footprint.d / 2 * k, item.footprint.w * k, item.footprint.d * k)
  ctx.restore()
}

function drawTown(ctx: CanvasRenderingContext2D, v: Viewport, placed: PlacedTown, frames: ActorFrames): void {
  const k = v.size / v.span
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const street of placed.town.streets) {
    ctx.strokeStyle = street.id === 'approach' ? '#e9d8ae' : '#d9c49a'
    ctx.lineWidth = Math.max(2, street.width * k)
    ctx.beginPath()
    street.points.forEach((p, i) => { const w = toWorld(placed.frame, p.x, p.z), [x, y] = project(v, w.x, w.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
    ctx.stroke()
  }
  for (const item of [...placed.town.buildings, ...placed.town.props]) townRect(ctx, v, placed, item)
  const radius = Math.max(5, 1.4 * k)
  for (const spot of placed.spots) {
    const [x, y] = project(v, spot.x, spot.z), frame = frames[spot.slot]
    ctx.fillStyle = SLOT_COLORS[spot.slot]
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    if (frame && radius >= 9) ctx.drawImage(frame, x - radius * 0.7, y - radius * 0.9, radius * 1.4, radius * 1.4 * frame.height / frame.width)
  }
}

/** Paints the world map with the town and actors on top, either the whole world or a close-up of the town. */
export function paintWuxiaMap(canvas: HTMLCanvasElement, base: HTMLCanvasElement, placed: PlacedTown, frames: ActorFrames, view: MapView): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const span = placed.world.terrain.span, size = canvas.width, b = placed.town.bounds
  const extent = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 1.5
  const v: Viewport = view === 'world' ? { cx: 0, cz: 0, span, size } : { cx: placed.frame.x, cz: placed.frame.z, span: Math.min(span, Math.max(40, extent)), size }
  const scale = base.width / span
  ctx.imageSmoothingEnabled = true
  ctx.clearRect(0, 0, size, size)
  ctx.drawImage(base, (v.cx - v.span / 2 + span / 2) * scale, (v.cz - v.span / 2 + span / 2) * scale, v.span * scale, v.span * scale, 0, 0, size, size)
  drawTown(ctx, v, placed, frames)
}

/** The world map without the town, painted once per world. */
export function worldBase(world: GeneratedWorld, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paintWorldMap(canvas, world, 'relief', { water: true, roads: true, ecology: true, hotspots: false, pads: false })
  return canvas
}
