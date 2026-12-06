import type { BuildingClass, BuildingOverride, BuildingOverrides, BuildParams, Part, Street, Town, TownBounds, TownItem, Vec2 } from './buildingTypes'
import { BUILDING_CLASSES, classesForStyle, classWave, getClass } from './buildingCatalog'
import { resolveParams, roofFor, type BuildingRecipe } from './buildingRecipe'
import { DEG, distanceToSegment, footprintCorners, footprintsOverlap, partMesh, partTransform, seededRandom, transformPoint } from './buildingMath'
import { uniqueNames } from './buildingParts'
import { partsFor } from './buildingEaves'
import { FOURTH_CENTREPIECE_TOWERS } from './styleBuildingsFourth'
import { enclosureItems, enclosurePolygon, LANDMARK_RADIUS, landmarkParts, segmentCrossing, STREET_COLORS, streetRunOut } from './townFeatures'

/** Town generator: street geometry first, then street-facing plots, a landmark plaza and an optional enclosure. */

const round = (n: number) => Math.round(n * 1000) / 1000
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

export function hashSeed(seed: number, key: string): number {
  let h = (seed ^ 0x9e3779b9) >>> 0
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return h
}

/** Symmetric footprint (w along local x, d along local z) that contains every part. */
export function localExtents(parts: readonly Part[]): { w: number; d: number } {
  let hx = 0.5, hz = 0.5
  // Footprints come from the primitive eaves, so choosing curved eaves never moves or renumbers buildings.
  for (const part of partsFor(parts, false)) {
    const t = partTransform(part)
    for (const v of partMesh(part).vertices) {
      const p = transformPoint(t, v)
      hx = Math.max(hx, Math.abs(p[0])); hz = Math.max(hz, Math.abs(p[2]))
    }
  }
  return { w: round(2 * hx), d: round(2 * hz) }
}

type Body = Pick<TownItem, 'classId' | 'style' | 'parts' | 'footprint' | 'floors' | 'params'>

export function buildBody(cls: BuildingClass, params: BuildParams, seed: number): Body {
  const parts = uniqueNames(cls.build({ p: params, rand: seededRandom(seed), style: cls.style }))
  return { classId: cls.id, style: cls.style, parts, footprint: localExtents(parts), floors: params.floors, params }
}

const WEIGHTS: Record<string, (rank: number) => number> = {
  shop: r => r < 0.45 ? 3 : 0.6, inn: r => r < 0.45 ? 2 : 0.4, dwelling: r => r < 0.3 ? 1 : 3,
  sacred: r => r > 0.5 ? 1.2 : 0.3, workshop: r => r > 0.5 ? 0.8 : 0.2, water: r => r > 0.6 ? 0.8 : 0.05, civic: () => 0.4,
}

/**
 * Plot classes a town mixes: those of the recipe's catalogue wave or older, so a saved town keeps its classes and street
 * pitch when the catalogue grows, plus the recipe's own class.
 */
function plotPool(recipe: BuildingRecipe): BuildingClass[] {
  return (recipe.style === 'mixed' ? BUILDING_CLASSES : classesForStyle(recipe.style))
    .filter(c => c.plot && (classWave(c) <= recipe.catalogue || c.id === recipe.classId))
}

/** Plot class that lines the streets of an unmixed town whose selected class cannot take a plot: the style's first dwelling. */
function standIn(cls: BuildingClass): BuildingClass {
  const plots = BUILDING_CLASSES.filter(c => c.plot && c.style === cls.style)
  return plots.find(c => c.category === 'dwelling') ?? plots[0] ?? BUILDING_CLASSES.find(c => c.plot)!
}

function chooseClass(recipe: BuildingRecipe, rank: number, rand: () => number): BuildingClass {
  const primary = getClass(recipe.classId)
  if (primary && !recipe.mixClasses) return primary.plot ? primary : standIn(primary)
  const pool = plotPool(recipe)
  const weight = (c: BuildingClass) => (WEIGHTS[c.category]?.(rank) ?? 0.5) * (c.id === recipe.classId ? 2.5 : 1) * (c.footprint.w[1] > 15 ? 0.5 : 1)
  const total = pool.reduce((sum, c) => sum + weight(c), 0)
  let pick = rand() * total
  for (const c of pool) { pick -= weight(c); if (pick <= 0) return c }
  return pool[pool.length - 1]
}

function paramsFor(recipe: BuildingRecipe, cls: BuildingClass, rand: () => number): BuildParams {
  const primary = cls.id === recipe.classId
  const params = resolveParams(recipe, cls, primary, rand)
  return primary ? { ...params, floors: Math.max(1, params.floors - (rand() < 0.35 ? 1 : 0)) } : params
}

/** `extend`: which ends of a main street run out through the enclosure: both, or only the outer end of a spoke that starts at the plaza. */
type Track = { street: Street; main: boolean; closed: boolean; jitter: number; turn: number; extend: 'end' | 'both' }
type Frame = { x: number; z: number; tx: number; tz: number }

function lengths(points: readonly Vec2[]): number[] {
  const out = [0]
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  return out
}

function frameAt(points: readonly Vec2[], cumulative: readonly number[], s: number): Frame {
  let i = 1
  while (i < points.length - 1 && cumulative[i] < s) i++
  const a = points[i - 1], b = points[i], span = cumulative[i] - cumulative[i - 1] || 1
  const t = clamp((s - cumulative[i - 1]) / span, 0, 1), length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / length, tz: (b.z - a.z) / length }
}

function polyline(id: string, points: Vec2[], recipe: BuildingRecipe): Street {
  return { id, points: points.map(p => ({ x: round(p.x), z: round(p.z) })), width: recipe.streetWidth, color: STREET_COLORS[recipe.style] }
}

/** Mean wall footprint of the classes a town will use, plus typical eaves (about 4 m). */
function averageSize(recipe: BuildingRecipe): { w: number; d: number } {
  const primary = getClass(recipe.classId)
  const pool = recipe.mixClasses ? plotPool(recipe) : primary && !primary.plot ? [standIn(primary)] : []
  if (!pool.length) return { w: recipe.width + 4, d: recipe.depth + 4 }
  const mean = (pick: (c: BuildingClass) => readonly [number, number]) => pool.reduce((sum, c) => sum + (pick(c)[0] + pick(c)[1]) / 2, 0) / pool.length + 4
  return { w: mean(c => c.footprint.w), d: mean(c => c.footprint.d) }
}

function layoutTracks(recipe: BuildingRecipe, rand: () => number, plaza?: { radius: number }): Track[] {
  const size = averageSize(recipe), pitch = size.w + 1.8
  if (recipe.layout === 'grid') return gridTracks(recipe, pitch, size.d)
  if (recipe.layout === 'cluster') return clusterTracks(recipe, rand, pitch, plaza)
  const reach = recipe.count / 2 * pitch * 1.4 / 2 + (plaza ? plaza.radius * 2 : 0) + 8
  const steps = Math.max(4, Math.ceil(reach * 2 / 4))
  const phase = rand() * Math.PI * 2, amp = recipe.layout === 'curve' ? reach * 0.22 : 0
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const x = -reach + i * reach * 2 / steps
    return { x, z: amp * Math.sin(x / reach * Math.PI * 1.1 + phase) - amp * Math.sin(phase) + (amp ? (rand() - 0.5) * 0.8 : 0) }
  })
  const curve = recipe.layout === 'curve'
  return [{ street: polyline('street1', points, recipe), main: true, closed: false, jitter: curve ? 1.5 : 0, turn: curve ? 4 : 0, extend: 'both' }]
}

function gridTracks(recipe: BuildingRecipe, pitch: number, depth: number): Track[] {
  const cell = (depth + 1.5) * 2 + recipe.streetWidth + 1
  let lines = 2
  while (lines < 6 && 4 * lines * lines * cell / pitch < recipe.count * 2.6) lines++
  const extent = (lines - 1) * cell / 2 + cell * 0.6, centre = Math.floor((lines - 1) / 2)
  const tracks: Track[] = []
  for (let i = 0; i < lines; i++) {
    const offset = (i - (lines - 1) / 2) * cell
    tracks.push({ street: polyline(`street${tracks.length + 1}`, [{ x: -extent, z: offset }, { x: extent, z: offset }], recipe), main: i === centre, closed: false, jitter: 0, turn: 0, extend: 'both' })
    tracks.push({ street: polyline(`street${tracks.length + 1}`, [{ x: offset, z: -extent }, { x: offset, z: extent }], recipe), main: i === centre, closed: false, jitter: 0, turn: 0, extend: 'both' })
  }
  return tracks
}

function clusterTracks(recipe: BuildingRecipe, rand: () => number, pitch: number, plaza?: { radius: number }): Track[] {
  const inner = (plaza?.radius ?? 5) + recipe.streetWidth / 2 + 0.5
  const spokes = 4 + Math.floor(rand() * 2), length = recipe.count / spokes / 2 * pitch * 2.2 + 10
  const ring = Array.from({ length: 17 }, (_, k) => ({ x: Math.sin(k / 16 * Math.PI * 2) * inner, z: Math.cos(k / 16 * Math.PI * 2) * inner }))
  const tracks: Track[] = [{ street: polyline('street1', ring, recipe), main: false, closed: true, jitter: 1.2, turn: 10, extend: 'both' }]
  for (let k = 0; k < spokes; k++) {
    let angle = (k + 0.5 + (rand() - 0.5) * 0.4) / spokes * Math.PI * 2
    const points: Vec2[] = [{ x: Math.sin(angle) * inner, z: Math.cos(angle) * inner }]
    for (let s = 1; s <= 5; s++) {
      angle += (rand() - 0.5) * 0.25
      const r = inner + length * s / 5
      points.push({ x: Math.sin(angle) * r, z: Math.cos(angle) * r })
    }
    tracks.push({ street: polyline(`street${tracks.length + 1}`, points, recipe), main: k < 2, closed: false, jitter: 1.8, turn: 12, extend: 'end' })
  }
  return tracks
}

type Candidate = { body: Body; x: number; z: number; rotY: number; seed: number; dist: number }

function trackCandidates(recipe: BuildingRecipe, track: Track, index: number, rand: () => number): Candidate[] {
  const { points, width } = track.street, cumulative = lengths(points), total = cumulative[cumulative.length - 1]
  const reach = Math.max(20, ...points.map(p => Math.hypot(p.x, p.z)))
  const out: Candidate[] = []
  for (const side of [-1, 1]) {
    let s = 1.5 + rand() * 2, k = 0
    while (s < total - 2 && k < 80) {
      const probe = frameAt(points, cumulative, s)
      const cls = chooseClass(recipe, clamp(Math.hypot(probe.x, probe.z) / reach, 0, 1), rand)
      const seed = hashSeed(recipe.seed, `${index}:${side}:${k++}`)
      const body = buildBody(cls, paramsFor(recipe, cls, rand), seed)
      const f = frameAt(points, cumulative, s + body.footprint.w / 2)
      const offset = width / 2 + 0.8 + rand() * track.jitter + body.footprint.d / 2
      const nx = -f.tz * side, nz = f.tx * side
      const rotY = Math.atan2(-nx, -nz) / DEG + (rand() - 0.5) * 2 * track.turn
      const x = f.x + nx * offset, z = f.z + nz * offset
      out.push({ body, x: round(x), z: round(z), rotY: round(rotY), seed, dist: Math.hypot(x, z) })
      s += body.footprint.w + 1 + rand() * 1.5
    }
  }
  return out
}

function insideQuad(corners: readonly [number, number][], x: number, z: number): boolean {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]
    const cross = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax))
    if (cross === 0) continue
    if (sign && cross !== sign) return false
    sign = cross
  }
  return true
}

/** Smallest distance between a rotated rectangle and a segment (0 when they touch). */
export function rectSegmentDistance(corners: readonly [number, number][], a: Vec2, b: Vec2): number {
  if (insideQuad(corners, a.x, a.z) || insideQuad(corners, b.x, b.z)) return 0
  let best = Infinity
  for (let i = 0; i < 4; i++) {
    const p = { x: corners[i][0], z: corners[i][1] }, q = { x: corners[(i + 1) % 4][0], z: corners[(i + 1) % 4][1] }
    if (segmentCrossing(p, q, a, b) !== null) return 0
    best = Math.min(best, distanceToSegment(p.x, p.z, a, b), distanceToSegment(a.x, a.z, p, q), distanceToSegment(b.x, b.z, p, q))
  }
  return best
}

/** Distance from a world point to an item's footprint rectangle. */
export function rectPointDistance(item: Pick<TownItem, 'x' | 'z' | 'rotY' | 'footprint'>, px: number, pz: number): number {
  const c = Math.cos(item.rotY * DEG), s = Math.sin(item.rotY * DEG), dx = px - item.x, dz = pz - item.z
  const lx = c * dx - s * dz, lz = s * dx + c * dz
  return Math.hypot(Math.max(Math.abs(lx) - item.footprint.w / 2, 0), Math.max(Math.abs(lz) - item.footprint.d / 2, 0))
}

function clearOfStreets(corners: readonly [number, number][], streets: readonly Street[]): boolean {
  return streets.every(s => s.points.every((p, i) => i === 0 || rectSegmentDistance(corners, s.points[i - 1], p) >= s.width / 2 + 0.25))
}

function select(candidates: readonly Candidate[], streets: readonly Street[], count: number, plaza?: { radius: number }): TownItem[] {
  const placed: TownItem[] = [], shapes: [number, number][][] = []
  for (const c of [...candidates].sort((a, b) => a.dist - b.dist)) {
    if (placed.length >= count) break
    const item: TownItem = { id: '', kind: 'building', ...c.body, x: c.x, y: 0, z: c.z, rotY: c.rotY, seed: c.seed }
    const corners = footprintCorners(item, 0.3)
    if (shapes.some(s => footprintsOverlap(s, corners)) || !clearOfStreets(footprintCorners(item), streets)) continue
    if (plaza && rectPointDistance(item, 0, 0) < plaza.radius + 0.5) continue
    shapes.push(corners)
    placed.push({ ...item, id: `b${placed.length + 1}` })
  }
  return placed
}

function project(points: readonly Vec2[], x: number, z: number): { s: number; dist: number } {
  const cumulative = lengths(points)
  let best = { s: 0, dist: Infinity }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1)
    const dist = Math.hypot(a.x + dx * t - x, a.z + dz * t - z)
    if (dist < best.dist) best = { s: cumulative[i - 1] + t * Math.sqrt(len2), dist }
  }
  return best
}

function slice(points: readonly Vec2[], s0: number, s1: number): Vec2[] {
  const cumulative = lengths(points)
  const inner = points.filter((_, i) => cumulative[i] > s0 && cumulative[i] < s1)
  const at = (s: number) => { const f = frameAt(points, cumulative, s); return { x: round(f.x), z: round(f.z) } }
  return [at(s0), ...inner, at(s1)]
}

/** Trims each street to the stretch that serves buildings (closed rings are kept whole). */
function trimTracks(tracks: readonly Track[], buildings: readonly TownItem[]): Track[] {
  return tracks.flatMap(track => {
    if (track.closed) return [track]
    const total = lengths(track.street.points).at(-1) ?? 0
    const near = buildings.map(b => ({ b, ...project(track.street.points, b.x, b.z) })).filter(n => n.dist <= track.street.width / 2 + n.b.footprint.d + 4)
    const keep = (s0: number, s1: number) => [{ ...track, street: { ...track.street, points: slice(track.street.points, s0, s1) } }]
    if (!near.length) return track.main ? keep(Math.max(0, total / 2 - 8), Math.min(total, total / 2 + 8)) : []
    return keep(Math.max(0, Math.min(...near.map(n => n.s - n.b.footprint.w / 2)) - 6), Math.min(total, Math.max(...near.map(n => n.s + n.b.footprint.w / 2)) + 6))
  })
}

function insidePolygon(polygon: readonly Vec2[], p: Vec2): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/** Main streets run out through the enclosure (gates) `runOut` metres at their outer ends; side streets stop 2 m inside it. */
function fitToEnclosure(track: Track, polygon: readonly Vec2[], runOut: number): Track | null {
  if (track.closed) return track
  const pts = track.street.points, n = pts.length
  if (track.main) {
    const grow = (end: Vec2, prev: Vec2): Vec2 => {
      const length = Math.hypot(end.x - prev.x, end.z - prev.z) || 1, dx = (end.x - prev.x) / length, dz = (end.z - prev.z) / length
      let k = 0
      while (k < 150 && insidePolygon(polygon, { x: end.x + dx * k, z: end.z + dz * k })) k += 2
      return { x: round(end.x + dx * (k + runOut)), z: round(end.z + dz * (k + runOut)) }
    }
    const start = track.extend === 'both' ? grow(pts[0], pts[1]) : pts[0]
    return { ...track, street: { ...track.street, points: [start, ...pts.slice(1, n - 1), grow(pts[n - 1], pts[n - 2])] } }
  }
  const cumulative = lengths(pts), total = cumulative[n - 1]
  const inside = (s: number) => { const f = frameAt(pts, cumulative, s); return insidePolygon(polygon, f) }
  let s0 = 0, s1 = total
  while (s0 < total && !(inside(s0) && inside(s0 + 2))) s0 += 1
  while (s1 > s0 && !(inside(s1) && inside(s1 - 2))) s1 -= 1
  return s1 - s0 > 6 ? { ...track, street: { ...track.street, points: slice(pts, s0 + 2, s1 - 2) } } : null
}

export function townBounds(items: readonly TownItem[], streets: readonly Street[]): TownBounds {
  const xs: number[] = [], zs: number[] = []
  for (const item of items) for (const [x, z] of footprintCorners(item)) { xs.push(x); zs.push(z) }
  for (const s of streets) for (const p of s.points) { xs.push(p.x - s.width / 2, p.x + s.width / 2); zs.push(p.z - s.width / 2, p.z + s.width / 2) }
  if (!xs.length) return { minX: -5, maxX: 5, minZ: -5, maxZ: 5 }
  return { minX: round(Math.min(...xs)), maxX: round(Math.max(...xs)), minZ: round(Math.min(...zs)), maxZ: round(Math.max(...zs)) }
}

/** Categories whose non-plot classes (pagodas, pavilions, archways, clock towers) can stand at the town centre. */
const CENTREPIECE_CATEGORIES = ['sacred', 'civic']
/** Defence towers that can also stand at the town centre (gate towers, wall segments and bridges cannot). */
const CENTREPIECE_TOWERS = ['wx-watchtower', 'wl-lookout', 'wx-beacon-tower', ...FOURTH_CENTREPIECE_TOWERS]

function isCentrepiece(cls: BuildingClass): boolean {
  return !cls.plot && (CENTREPIECE_CATEGORIES.includes(cls.category) || CENTREPIECE_TOWERS.includes(cls.id))
}

/** Whether a generated town can contain the class: on a street plot, or as the centrepiece when no landmark is chosen. */
export function placedInTown(cls: BuildingClass): boolean {
  return cls.plot || isCentrepiece(cls)
}

/** The selected class itself as the town centrepiece, when it cannot occupy a street plot and no landmark is chosen. */
function centrepieceOf(recipe: BuildingRecipe, primary: BuildingClass, rand: () => number): TownItem | null {
  if (recipe.center !== 'none' || !isCentrepiece(primary)) return null
  const body = buildBody(primary, resolveParams(recipe, primary, true, rand), hashSeed(recipe.seed, 'centre'))
  const rotY = body.footprint.w > body.footprint.d * 2.5 ? 90 : 0
  return { id: 'landmark', kind: 'landmark', ...body, x: 0, y: 0, z: 0, rotY }
}

function townProps(recipe: BuildingRecipe, buildings: readonly TownItem[], tracks: readonly Track[], centrepiece: TownItem | null): { props: TownItem[]; tracks: Track[] } {
  const cls = getClass(recipe.classId)
  if (!cls) return { props: [], tracks: [...tracks] }
  const p = resolveParams(recipe, cls, true, seededRandom(recipe.seed))
  const props: TownItem[] = centrepiece ? [centrepiece] : []
  if (recipe.center !== 'none') {
    const parts = landmarkParts(recipe.center, recipe.style, p)
    props.push({ id: 'landmark', kind: 'landmark', classId: `landmark-${recipe.center}`, style: recipe.style, x: 0, y: 0, z: 0, rotY: 0, footprint: localExtents(parts), floors: 1, parts })
  }
  if (recipe.enclosure === 'none') return { props, tracks: [...tracks] }
  const corners = [...buildings, ...props].flatMap(item => footprintCorners(item)).map(([x, z]) => ({ x, z }))
  const polygon = enclosurePolygon(recipe.layout, corners.length ? corners : [{ x: 0, z: 0 }], 5)
  const fitted = tracks.map(t => fitToEnclosure(t, polygon, streetRunOut(recipe.enclosure))).filter((t): t is Track => t !== null)
  const gates = fitted.filter(t => t.main && !t.closed).map(t => t.street)
  props.push(...enclosureItems({ kind: recipe.enclosure, polygon, streets: gates, style: recipe.style, p }))
  return { props, tracks: fitted }
}

/** Procedural town before per-building overrides. Deterministic for a given recipe. */
export function generateTown(recipe: BuildingRecipe): Town {
  const rand = seededRandom(hashSeed(recipe.seed, recipe.layout))
  const primary = getClass(recipe.classId)
  if (!primary) throw Error('Unknown building class')
  if (recipe.layout === 'single') {
    const seed = hashSeed(recipe.seed, 'b1')
    const body = buildBody(primary, resolveParams(recipe, primary, true, rand), seed)
    const building: TownItem = { id: 'b1', kind: 'building', ...body, x: 0, y: 0, z: 0, rotY: 0, seed }
    return { buildings: [building], props: [], streets: [], bounds: townBounds([building], []), night: recipe.night }
  }
  const centrepiece = centrepieceOf(recipe, primary, rand)
  const plaza = recipe.center !== 'none' ? { x: 0, z: 0, radius: LANDMARK_RADIUS[recipe.center] }
    : centrepiece ? { x: 0, z: 0, radius: Math.hypot(centrepiece.footprint.w, centrepiece.footprint.d) / 2 + 1 } : undefined
  const tracks = layoutTracks(recipe, rand, plaza)
  const candidates = tracks.flatMap((track, i) => trackCandidates(recipe, track, i, rand))
  const buildings = select(candidates, tracks.map(t => t.street), recipe.count, plaza)
  const { props, tracks: finalTracks } = townProps(recipe, buildings, trimTracks(tracks, buildings), centrepiece)
  const streets = finalTracks.map(t => t.street)
  return { buildings, props, streets, plaza, bounds: townBounds([...buildings, ...props], streets), night: recipe.night }
}

/** Rebuilds one generated building with its class, floor and parameter overrides, keeping its seed for the random details. */
function rebuilt(b: TownItem, recipe: BuildingRecipe, o: BuildingOverride): TownItem {
  const classChanged = !!o.classId && o.classId !== b.classId
  const patch = o.params && Object.keys(o.params).length ? o.params : null
  if (!classChanged && !patch && (o.floors === undefined || o.floors === b.floors)) return b
  const cls = getClass(o.classId ?? b.classId)
  if (!cls) return b
  const seed = b.seed ?? hashSeed(recipe.seed, b.id)
  const base = classChanged || !b.params ? resolveParams(recipe, cls, cls.id === recipe.classId, seededRandom(seed)) : b.params
  const roof = patch?.roof ? roofFor(cls, patch.roof) : base.roof
  return { ...b, ...buildBody(cls, { ...base, ...patch, roof, floors: o.floors ?? base.floors }, seed) }
}

/** Applies per-building transforms and class, floor and parameter overrides (keyed by building id) to a generated town. */
export function applyOverrides(town: Town, recipe: BuildingRecipe, overrides: BuildingOverrides): Town {
  if (!Object.keys(overrides).length) return town
  const buildings = town.buildings.map(b => {
    const o = overrides[b.id]
    if (!o) return b
    const item = rebuilt(b, recipe, o)
    return { ...item, x: o.x ?? b.x, z: o.z ?? b.z, rotY: o.rotY ?? b.rotY, y: o.y ?? b.y, overridden: true }
  })
  return { ...town, buildings, bounds: townBounds([...buildings, ...town.props], town.streets) }
}

/** Yaw in degrees that turns a building at (x, z) to face the nearest street point, or null without streets. */
export function nearestStreetYaw(streets: readonly Street[], x: number, z: number): number | null {
  let best: { x: number; z: number; dist: number } | null = null
  for (const s of streets) for (let i = 1; i < s.points.length; i++) {
    const a = s.points[i - 1], b = s.points[i], dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1), px = a.x + dx * t, pz = a.z + dz * t
    const dist = Math.hypot(px - x, pz - z)
    if (!best || dist < best.dist) best = { x: px, z: pz, dist }
  }
  return best && best.dist > 0.01 ? round(Math.atan2(best.x - x, best.z - z) / DEG) : null
}

/**
 * Public API: a town for the recipe with overrides applied.
 * Buildings carry x, z (metres), rotY (degrees), footprint {w, d}, classId and their parts in local space.
 */
export function buildTown(recipe: BuildingRecipe, overrides: BuildingOverrides = {}): Town {
  return applyOverrides(generateTown(recipe), recipe, overrides)
}
