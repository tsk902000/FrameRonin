// Places a generated town on a world site: the main street faces a road entrance (or the pad's long side),
// the terrain is flattened and blended under the town footprint, and the roster gets street-side spots.
import { buildTown, getClass, rectPointDistance, type Street, type Town, type TownItem, type Vec2 } from './buildingGenerator'
import { townBounds } from './townLayout'
import { smoothstep } from './worldNoise'
import { hydrateWorld, sampleHeight, worldData, worldField } from './worldSample'
import type { GeneratedWorld, WorldField, WorldSite } from './worldTypes'
import { WUXIA_SLOTS, type WuxiaSlot, type WuxiaTownPlan } from './wuxiaProject'

/** World position and Godot yaw (radians) of the town's local origin. */
export interface TownFrame { x: number; y: number; z: number; yaw: number }

export interface SiteEntranceChoice { x: number; y: number; z: number; bearing: number; roads: string[] }

export type TownIssue = 'water' | 'edge'

export interface ActorSpot { slot: WuxiaSlot; local: Vec2; x: number; y: number; z: number }

export interface PlacedTown {
  site: WorldSite
  frame: TownFrame
  /** Town in local coordinates, including the approach street to the road entrance. */
  town: Town
  /** The world with its terrain flattened under the town (vegetation removed, roads and markers re-grounded). */
  world: GeneratedWorld
  /** Main street in local coordinates, from the entrance end to the far end. */
  mainStreet: Vec2[]
  entrances: SiteEntranceChoice[]
  issues: TownIssue[]
  spots: ActorSpot[]
}

/** Metres of flat ground kept around the town's buildings and streets. */
const TOWN_MARGIN = 3
const MIN_SKIRT = 10
const ACTOR_CLEARANCE = 0.5

export function toWorld(frame: TownFrame, lx: number, lz: number): Vec2 {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw)
  return { x: frame.x + c * lx + s * lz, z: frame.z - s * lx + c * lz }
}

export function toLocal(frame: TownFrame, x: number, z: number): Vec2 {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw), dx = x - frame.x, dz = z - frame.z
  return { x: c * dx - s * dz, z: s * dx + c * dz }
}

/** Road entrances of a site with the same exit point merged. */
export function siteEntrances(site: WorldSite): SiteEntranceChoice[] {
  return site.entrances.reduce<SiteEntranceChoice[]>((out, e) => {
    const index = out.findIndex(o => Math.hypot(o.x - e.x, o.z - e.z) < 1)
    if (index < 0) return [...out, { x: e.x, y: e.y, z: e.z, bearing: e.bearing, roads: [e.roadId] }]
    return out.map((o, i) => i === index ? { ...o, roads: [...o.roads, e.roadId] } : o)
  }, [])
}

export function chooseSite(world: GeneratedWorld, siteId: string): WorldSite | null {
  return world.sites.find(site => site.id === siteId) ?? world.sites[0] ?? null
}

function townFrame(site: WorldSite, plan: WuxiaTownPlan, entrance: SiteEntranceChoice | null): TownFrame {
  const yaw = plan.facing === 'road' && entrance ? entrance.bearing : site.footprint.rotation
  return { x: site.x, y: site.y, z: site.z, yaw }
}

interface Box { cx: number; cz: number; hw: number; hd: number }

function townBox(town: Town): Box {
  const b = town.bounds
  return { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, hw: (b.maxX - b.minX) / 2 + TOWN_MARGIN, hd: (b.maxZ - b.minZ) / 2 + TOWN_MARGIN }
}

/** Signed distance (metres) from a local point to the town box; negative inside. */
function boxDistance(box: Box, lx: number, lz: number): number {
  const qx = Math.abs(lx - box.cx) - box.hw, qz = Math.abs(lz - box.cz) - box.hd
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0)
}

interface Flattened { heights: Float32Array; issues: TownIssue[] }

/** New height grid: flat at the site height inside the town box, blended back to the terrain over a skirt. Water cells are kept. */
function flattenHeights(world: GeneratedWorld, frame: TownFrame, box: Box): Flattened {
  const { side, span, relief } = world.terrain
  const skirt = Math.max(MIN_SKIRT, 3 * world.step), target = frame.y / relief
  const heights = Float32Array.from(world.terrain.heights)
  let water = false
  for (let i = 0; i < heights.length; i++) {
    const local = toLocal(frame, (i % side) * world.step - span / 2, Math.floor(i / side) * world.step - span / 2)
    const d = boxDistance(box, local.x, local.z)
    if (d > skirt) continue
    if (world.water[i]) { water ||= d <= 0; continue }
    const blend = d <= 0 ? 1 : smoothstep(0, 1, 1 - d / skirt)
    heights[i] += (target - heights[i]) * blend
  }
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => toWorld(frame, box.cx + u * box.hw, box.cz + v * box.hd))
  const edge = corners.some(p => Math.abs(p.x) > span / 2 || Math.abs(p.z) > span / 2)
  return { heights, issues: [...(water ? ['water' as const] : []), ...(edge ? ['edge' as const] : [])] }
}

/** Copies the world with new heights: vegetation inside the town is removed, everything else keeps its height above ground. */
function reground(world: GeneratedWorld, heights: Float32Array, frame: TownFrame, box: Box): GeneratedWorld {
  const before: WorldField = worldField(world), after: WorldField = { ...before, heights }
  const delta = (x: number, z: number) => sampleHeight(after, x, z) - sampleHeight(before, x, z)
  const lift = <T extends { x: number; y: number; z: number }>(p: T): T => ({ ...p, y: p.y + delta(p.x, p.z) })
  const inside = (x: number, z: number) => { const l = toLocal(frame, x, z); return boxDistance(box, l.x, l.z) <= 1.5 }
  const data = worldData(world)
  return hydrateWorld({
    ...data,
    terrain: { ...data.terrain, heights },
    vegetation: data.vegetation.filter(v => !inside(v.x, v.z)).map(lift),
    roads: data.roads.map(road => ({ ...road, points: road.points.map(lift) })),
    hotspots: data.hotspots.map(spot => spot.type === 'lake' ? spot : lift(spot)),
    sites: data.sites.map(site => ({ ...lift(site), entrances: site.entrances.map(lift) })),
  })
}

const polylineLength = (points: readonly Vec2[]) => points.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : sum, 0)

/** The street most aligned with local +x (the entrance direction), oriented from its +x end. */
function mainStreetOf(streets: readonly Street[]): Vec2[] {
  const score = (s: Street) => {
    const a = s.points[0], b = s.points[s.points.length - 1]
    return Math.abs(b.x - a.x) / (Math.hypot(b.x - a.x, b.z - a.z) || 1) * polylineLength(s.points)
  }
  const best = [...streets].sort((a, b) => score(b) - score(a))[0]
  if (!best) return []
  const points = best.points.map(p => ({ ...p }))
  return points[0].x >= points[points.length - 1].x ? points : [...points].reverse()
}

function clearOfBuildings(items: readonly TownItem[], a: Vec2, b: Vec2): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)))
  for (let k = 0; k <= steps; k++) {
    const x = a.x + (b.x - a.x) * k / steps, z = a.z + (b.z - a.z) * k / steps
    if (items.some(item => rectPointDistance(item, x, z) < 0.3)) return false
  }
  return true
}

/** Adds a street from the nearest street end to the road entrance when the entrance lies outside the town. */
function withApproach(town: Town, entrance: Vec2 | null, width: number): Town {
  if (!entrance || !town.streets.length || boxDistance(townBox(town), entrance.x, entrance.z) <= 0) return town
  const distance = (p: Vec2) => Math.hypot(p.x - entrance.x, p.z - entrance.z)
  const ends = town.streets.flatMap(s => [s.points[0], s.points[s.points.length - 1]])
  const start = ends.reduce((best, p) => distance(p) < distance(best) ? p : best)
  if (distance(start) < 2 || !clearOfBuildings([...town.buildings, ...town.props], start, entrance)) return town
  const end = { x: Math.round(entrance.x * 1000) / 1000, z: Math.round(entrance.z * 1000) / 1000 }
  const streets = [...town.streets, { id: 'approach', points: [{ ...start }, end], width, color: town.streets[0].color }]
  return { ...town, streets, bounds: townBounds([...town.buildings, ...town.props], streets) }
}

/** Point at fraction t of a polyline and the unit normal to its left. */
function along(points: readonly Vec2[], t: number): { p: Vec2; nx: number; nz: number } {
  const lengths = points.map((p, i) => i ? Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0)
  let s = t * lengths.reduce((a, b) => a + b, 0), i = 1
  while (i < points.length - 1 && s > lengths[i]) { s -= lengths[i]; i++ }
  const a = points[i - 1], b = points[i], len = lengths[i] || 1, k = Math.min(1, s / len)
  return { p: { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len }
}

/** Spot just in front of the shop or inn nearest to a point (buildings face the street with their local +z). */
function shopFront(town: Town, near: Vec2): Vec2 | null {
  const shops = town.buildings.filter(b => ['shop', 'inn'].includes(getClass(b.classId)?.category ?? ''))
  const best = [...shops].sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0]
  if (!best) return null
  const yaw = best.rotY * Math.PI / 180, reach = best.footprint.d / 2 + 0.9
  return { x: best.x + Math.sin(yaw) * reach, z: best.z + Math.cos(yaw) * reach }
}

/** Local spots for the roster: hero at the entrance end of the main street, companion and merchant beside it, rival at the far end. */
function actorSpots(town: Town, street: readonly Vec2[], width: number): Record<WuxiaSlot, Vec2> {
  if (street.length < 2) {
    // No street (a single building): everyone stands in front of the town, which faces local +z.
    const front = town.bounds.maxZ
    return { hero: { x: 0, z: front + 3 }, companion: { x: 2.5, z: front + 4 }, merchant: { x: -2.5, z: front + 1.5 }, rival: { x: 0, z: front + 10 } }
  }
  const side = Math.max(0, width / 2 - 0.8)
  const at = (t: number, offset: number) => { const f = along(street, t); return { x: f.p.x + f.nx * offset, z: f.p.z + f.nz * offset } }
  const items = [...town.buildings, ...town.props]
  const free = (p: Vec2 | null, fallback: Vec2) => p && items.every(item => rectPointDistance(item, p.x, p.z) > ACTOR_CLEARANCE) ? p : fallback
  const heroT = Math.min(0.2, 2 / Math.max(1, polylineLength(street)))
  return {
    hero: at(heroT, 0),
    companion: free(at(0.32, side), at(0.32, 0)),
    merchant: free(shopFront(town, at(0.55, 0)), free(at(0.55, -side), at(0.55, 0))),
    rival: at(0.85, 0),
  }
}

/** Places the plan's town on its site. Returns null when the world has no town site. */
export function placeTown(world: GeneratedWorld, plan: WuxiaTownPlan): PlacedTown | null {
  const site = chooseSite(world, plan.siteId)
  if (!site) return null
  const entrances = siteEntrances(site)
  const entrance = entrances.length ? entrances[plan.entrance % entrances.length] : null
  const frame = townFrame(site, plan, entrance)
  const town = withApproach(buildTown(plan.recipe, plan.overrides), entrance ? toLocal(frame, entrance.x, entrance.z) : null, plan.recipe.streetWidth)
  const box = townBox(town)
  const flat = flattenHeights(world, frame, box)
  const placedWorld = reground(world, flat.heights, frame, box)
  const mainStreet = mainStreetOf(town.streets.filter(s => s.id !== 'approach'))
  const localSpots = actorSpots(town, mainStreet, plan.recipe.streetWidth)
  const spots = WUXIA_SLOTS.map(slot => {
    const p = toWorld(frame, localSpots[slot].x, localSpots[slot].z)
    return { slot, local: localSpots[slot], x: p.x, y: placedWorld.heightAt(p.x, p.z), z: p.z }
  })
  return { site, frame, town, world: placedWorld, mainStreet, entrances, issues: flat.issues, spots }
}

/** Ground height relative to the town origin at a local point, for renderTownScene. */
export function localGround(placed: Pick<PlacedTown, 'frame' | 'world'>): (x: number, z: number) => number {
  return (x, z) => {
    const p = toWorld(placed.frame, x, z)
    return placed.world.heightAt(p.x, p.z) - placed.frame.y
  }
}

/** Town pad options that cover the town: a rectangle whose half-length and depth ratio fit the town bounds. */
export function padForTown(town: Town, span: number): { padShape: 'rect'; padRadius: number; padAspect: number } {
  // The approach street only reaches the old pad edge, so it does not count towards the town's size.
  const b = townBounds([...town.buildings, ...town.props], town.streets.filter(s => s.id !== 'approach'))
  const w = b.maxX - b.minX + 2 * TOWN_MARGIN, d = b.maxZ - b.minZ + 2 * TOWN_MARGIN
  const padRadius = Math.max(4, Math.min(Math.floor(Math.min(80, span * 0.2)), Math.ceil(Math.max(w, d) / 2)))
  const padAspect = Math.round(Math.min(1, Math.max(0.3, Math.min(w, d) / (2 * padRadius))) * 20) / 20
  return { padShape: 'rect', padRadius, padAspect }
}
