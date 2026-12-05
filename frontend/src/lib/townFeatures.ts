import type { BuildingStyle, BuildParams, Enclosure, Landmark, Part, RoofKind, Street, TownItem, TownLayout, Vec2 } from './buildingTypes'
import { beam, box, column, DARK, GLASS, lantern, rotatePartsY, STONE, translateParts, uniqueNames } from './buildingParts'
import { buildRoof, shade } from './buildingBodies'
import { getClass } from './buildingCatalog'
import { seededRandom } from './buildingMath'

/** Town-centre landmarks, enclosures and gates (original primitive geometry). */

const WATER = '#4f86a0'
const BRONZE = '#7a6a4a'
export const PLAZA_COLORS: Record<BuildingStyle, string> = { wuxia: '#b8b0a0', forest: '#a89a7c', city: '#b5b2ab', desert: '#d9c39a', wasteland: '#8d877b', mixed: '#b9ae98' }
export const STREET_COLORS: Record<BuildingStyle, string> = { wuxia: '#8f8a80', forest: '#8a7457', city: '#55585c', desert: '#c8ad80', wasteland: '#6f665a', mixed: '#8b8070' }

export const LANDMARK_RADIUS: Record<Exclude<Landmark, 'none'>, number> = {
  well: 4, fountain: 5, plaza: 7, stage: 7, market: 8, tree: 5, pagoda: 5.5, shrine: 5, noticeBoard: 3.5, statue: 4.5, bellTower: 5, pond: 7,
}

const miniRoof = (style: BuildingStyle): RoofKind => style === 'wuxia' ? 'xieshan' : style === 'desert' ? 'flat' : style === 'wasteland' ? 'shed' : 'gable'
const small = (p: BuildParams): BuildParams => ({ ...p, overhang: 0.3, roofPitch: Math.max(0.6, p.roofPitch) })
const fromClass = (id: string, p: BuildParams, patch: Partial<BuildParams>): Part[] => {
  const cls = getClass(id)
  return cls ? cls.build({ p: { ...p, ...patch }, rand: seededRandom(7), style: cls.style }) : []
}

function stall(i: number, p: BuildParams): Part[] {
  const cloth = [p.accent, p.trim, '#c9a64a', '#5f7f9a'][i % 4]
  return [
    box('Table', 0, 0.45, 0.3, 2, 0.9, 1, shade(p.trim, -0.1), { solid: true }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => box(`Pole${k}`, sx * 0.95, 1.1, sz * 0.6 + 0.3, 0.1, 2.2, 0.1, DARK)),
    beam('Canopy', [0, 2.3, -0.5], [0, 1.9, 1.3], 2.4, 0.06, cloth),
  ]
}

const LANDMARKS: Record<Exclude<Landmark, 'none'>, (style: BuildingStyle, p: BuildParams) => Part[]> = {
  well: (style, p) => [
    { name: 'WellRing', shape: 'cylinder', segments: 12, x: 0, y: 0.4, z: 0, w: 1.8, h: 0.8, d: 1.8, color: STONE, solid: true },
    { name: 'WellWater', shape: 'cylinder', segments: 12, x: 0, y: 0.79, z: 0, w: 1.3, h: 0.04, d: 1.3, color: WATER },
    box('WellPostL', -1, 1.1, 0, 0.18, 2.2, 0.18, p.trim), box('WellPostR', 1, 1.1, 0, 0.18, 2.2, 0.18, p.trim), box('Windlass', 0, 1.6, 0, 2, 0.14, 0.14, DARK),
    ...buildRoof(small(p), miniRoof(style), 2.4, 1.4, 2.2, 'Well').parts,
  ],
  fountain: () => [
    { name: 'Basin', shape: 'cylinder', segments: 16, x: 0, y: 0.3, z: 0, w: 4.4, h: 0.6, d: 4.4, color: STONE, solid: true },
    { name: 'Water', shape: 'cylinder', segments: 16, x: 0, y: 0.59, z: 0, w: 4, h: 0.04, d: 4, color: WATER },
    { name: 'Pillar', shape: 'cylinder', segments: 8, x: 0, y: 1.2, z: 0, w: 0.5, h: 1.6, d: 0.5, color: STONE },
    { name: 'Bowl', shape: 'cylinder', segments: 12, top: 1.8, x: 0, y: 2.1, z: 0, w: 0.9, h: 0.35, d: 0.9, color: STONE },
  ],
  plaza: (_s, p) => [0, 1, 2, 3].flatMap(i => {
    const a = i * Math.PI / 2 + Math.PI / 4, x = Math.sin(a) * 4.5, z = Math.cos(a) * 4.5
    return [box(`LampPost${i}`, x, 1.5, z, 0.15, 3, 0.15, DARK), box(`Lamp${i}`, x, 3.1, z, 0.35, 0.45, 0.35, GLASS, { role: 'glow' }), box(`Bench${i}`, x * 0.7, 0.25, z * 0.7, 1.6, 0.5, 0.5, shade(p.trim, 0.1), { ry: a })]
  }),
  stage: (style, p) => [
    box('Stage', 0, 0.6, 0, 6, 1.2, 4.5, shade(p.trim, -0.15), { solid: true }),
    box('Backdrop', 0, 2.7, -2.1, 6, 3, 0.2, p.wall),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => column(`StageColumn${k}`, sx * 2.8, sz * 2.05, 1.2, 3, 0.3, p.trim)),
    box('StageSteps', 0, 0.3, 2.7, 1.8, 0.6, 0.9, STONE, { solid: true }),
    ...buildRoof(small(p), style === 'wuxia' ? 'xieshan' : 'gable', 6, 4.5, 4.2, 'Stage').parts,
    ...lantern('StageLanternL', -2.6, 3.5, 2.3), ...lantern('StageLanternR', 2.6, 3.5, 2.3),
  ],
  market: (_s, p) => [0, 1, 2, 3, 4].flatMap(i => {
    const a = i / 5 * Math.PI * 2
    return translateParts(rotatePartsY(stall(i, p), a + Math.PI), Math.sin(a) * 4.6, 0, Math.cos(a) * 4.6, `Stall${i}`)
  }),
  tree: () => [
    { name: 'Planter', shape: 'cylinder', segments: 12, x: 0, y: 0.25, z: 0, w: 3.2, h: 0.5, d: 3.2, color: STONE, solid: true },
    { name: 'Trunk', shape: 'cylinder', segments: 8, top: 0.7, x: 0, y: 2.2, z: 0, w: 0.8, h: 3.6, d: 0.8, color: '#5b4330', solid: true },
    { name: 'Canopy', shape: 'cylinder', segments: 10, top: 0.6, x: 0, y: 4.6, z: 0, w: 6, h: 1.8, d: 6, color: '#4c7a3e' },
    { name: 'CanopyTop', shape: 'dome', segments: 10, x: 0, y: 6.2, z: 0, w: 4, h: 1.6, d: 4, color: '#5a8a46' },
  ],
  pagoda: (_s, p) => fromClass('wx-pagoda-square', p, { width: 3.4, depth: 3.4, floors: 5, floorHeight: 2.4, plinth: 0.6, eaveCurve: Math.max(0.4, p.eaveCurve) }),
  shrine: (style, p) => [
    box('ShrineBase', 0, 0.2, 0, 3.6, 0.4, 3, STONE, { solid: true }),
    box('ShrineWalls', 0, 1.5, -0.2, 3, 2.2, 2.2, p.wall, { solid: true, role: 'wall' }),
    box('ShrineDoor', 0, 1.2, 0.92, 1, 1.5, 0.08, DARK),
    ...buildRoof(small(p), style === 'wuxia' ? 'yingshan' : miniRoof(style), 3, 2.2, 2.6, 'Shrine').parts,
    { name: 'Censer', shape: 'cylinder', segments: 8, x: 0, y: 0.45, z: 2.2, w: 0.7, h: 0.9, d: 0.7, color: BRONZE },
  ],
  noticeBoard: (style, p) => [
    box('PostL', -1.3, 1.3, 0, 0.18, 2.6, 0.18, p.trim), box('PostR', 1.3, 1.3, 0, 0.18, 2.6, 0.18, p.trim),
    box('Board', 0, 1.6, 0, 2.4, 1.3, 0.1, p.wall),
    ...[[-0.6, 1.8], [0.4, 1.7], [0.1, 1.3], [-0.5, 1.35]].map(([x, y], i) => box(`Notice${i}`, x, y, 0.07, 0.5, 0.6, 0.02, '#f1ead6')),
    ...buildRoof(small(p), miniRoof(style), 2.8, 0.6, 2.6, 'Board').parts,
  ],
  statue: () => [
    box('Pedestal', 0, 0.8, 0, 2, 1.6, 2, STONE, { solid: true }),
    { name: 'Figure', shape: 'cylinder', segments: 8, top: 0.75, x: 0, y: 2.5, z: 0, w: 0.9, h: 1.8, d: 0.7, color: BRONZE },
    { name: 'Head', shape: 'dome', segments: 8, x: 0, y: 3.6, z: 0, w: 0.55, h: 0.5, d: 0.55, color: BRONZE },
  ],
  bellTower: (_s, p) => [
    box('BellBase', 0, 0.3, 0, 3.6, 0.6, 3.6, STONE, { solid: true }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => column(`BellColumn${k}`, sx * 1.5, sz * 1.5, 0.6, 3.6, 0.3, p.trim)),
    box('BellBeam', 0, 3.9, 0, 3.4, 0.25, 0.3, p.accent),
    { name: 'Bell', shape: 'cylinder', segments: 12, top: 0.6, x: 0, y: 3.1, z: 0, w: 1.2, h: 1.3, d: 1.2, color: BRONZE },
    ...buildRoof(small(p), 'cuanjian', 3.4, 3.4, 4.2, 'Bell').parts,
  ],
  pond: (_s, p) => [
    { name: 'PondRim', shape: 'cylinder', segments: 16, x: 0, y: 0.15, z: 0, w: 10, h: 0.3, d: 8, color: STONE },
    { name: 'PondWater', shape: 'cylinder', segments: 16, x: 0, y: 0.31, z: 0, w: 9.2, h: 0.04, d: 7.2, color: WATER },
    ...[[-2.5, 1.5], [2.8, -1.2], [-1.2, -2.2]].map(([x, z], i) => ({ name: `Lotus${i}`, shape: 'cylinder' as const, segments: 8, x, y: 0.35, z, w: 0.8, h: 0.04, d: 0.8, color: '#5f8f4a' })),
    ...translateParts(fromClass('wx-stonebridge', p, { width: 9, depth: 1.6 }), 0, 0, 0, 'PondBridge'),
  ],
}

/** Landmark parts at the town centre, on top of a paved plaza of the landmark's radius. */
export function landmarkParts(kind: Exclude<Landmark, 'none'>, style: BuildingStyle, p: BuildParams): Part[] {
  const radius = LANDMARK_RADIUS[kind]
  const paving: Part = { name: 'Paving', shape: 'cylinder', segments: 16, x: 0, y: 0.03, z: 0, w: radius * 2, h: 0.06, d: radius * 2, color: PLAZA_COLORS[style] }
  return uniqueNames([paving, ...LANDMARKS[kind](style, p)])
}

/**
 * Polygon that contains every given point plus a margin: a rectangle for lane and grid towns, and an
 * 8-direction bounding polygon (octagon fitted to the points) for organic layouts.
 */
export function enclosurePolygon(layout: TownLayout, points: readonly Vec2[], margin: number): Vec2[] {
  const directions = layout === 'lane' || layout === 'grid' ? 4 : 8
  const lines = Array.from({ length: directions }, (_, k) => {
    const angle = k * Math.PI * 2 / directions, nx = Math.cos(angle), nz = Math.sin(angle)
    return { nx, nz, d: Math.max(...points.map(p => p.x * nx + p.z * nz)) + margin }
  })
  const vertices = lines.map((a, k) => {
    const b = lines[(k + 1) % lines.length], det = a.nx * b.nz - a.nz * b.nx
    return { x: (a.d * b.nz - b.d * a.nz) / det, z: (a.nx * b.d - b.nx * a.d) / det }
  })
  return vertices.filter((v, k) => { const next = vertices[(k + 1) % vertices.length]; return Math.hypot(next.x - v.x, next.z - v.z) > 0.5 })
}

/** Parameter t on segment a→b where it crosses segment c→d, or null. */
export function segmentCrossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | null {
  const r = { x: b.x - a.x, z: b.z - a.z }, s = { x: d.x - c.x, z: d.z - c.z }
  const denom = r.x * s.z - r.z * s.x
  if (Math.abs(denom) < 1e-9) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / denom, u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / denom
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

type Gap = { at: number; width: number }

function edgeGaps(a: Vec2, b: Vec2, streets: readonly Street[], gateWidth: (street: Street) => number): Gap[] {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const gaps: Gap[] = []
  for (const street of streets) for (let i = 1; i < street.points.length; i++) {
    const t = segmentCrossing(a, b, street.points[i - 1], street.points[i])
    if (t !== null) gaps.push({ at: t * length, width: gateWidth(street) })
  }
  return gaps.sort((g, h) => g.at - h.at)
}

function solidRuns(length: number, gaps: readonly Gap[], pad: number): [number, number][] {
  const runs: [number, number][] = []
  let start = pad
  for (const gap of gaps) {
    if (gap.at - gap.width / 2 > start + 0.5) runs.push([start, gap.at - gap.width / 2])
    start = Math.max(start, gap.at + gap.width / 2)
  }
  if (length - pad > start + 0.5) runs.push([start, length - pad])
  return runs
}

function fenceParts(kind: Exclude<Enclosure, 'none'>, length: number, p: BuildParams): Part[] {
  if (kind === 'wall') return fromClass('wx-wall', p, { width: length, depth: 2.2, floorHeight: 2.6 })
  const timber = shade(p.trim, -0.25)
  if (kind === 'fence') {
    const posts = Math.max(1, Math.round(length / 2))
    return [
      ...Array.from({ length: posts + 1 }, (_, i) => box(`FencePost${i}`, -length / 2 + i * length / posts, 0.6, 0, 0.16, 1.2, 0.16, timber)),
      box('FenceRailTop', 0, 1.05, 0, length, 0.1, 0.08, timber, { solid: true }), box('FenceRailLow', 0, 0.55, 0, length, 0.1, 0.08, timber),
    ]
  }
  const logs = Math.max(2, Math.round(length / 0.75))
  return [
    box('PalisadeCore', 0, 1.3, 0, length, 2.6, 0.3, shade(timber, -0.2), { solid: true }),
    ...Array.from({ length: logs }, (_, i) => {
      const x = -length / 2 + (i + 0.5) * length / logs
      return [
        { name: `Log${i}`, shape: 'cylinder' as const, segments: 6, x, y: 1.4, z: 0, w: 0.5, h: 2.8, d: 0.5, color: timber },
        { name: `LogTip${i}`, shape: 'cylinder' as const, segments: 6, top: 0, x, y: 3.05, z: 0, w: 0.5, h: 0.5, d: 0.5, color: shade(timber, 0.15) },
      ]
    }).flat(),
  ]
}

function gateParts(kind: Exclude<Enclosure, 'none'>, width: number, style: BuildingStyle, p: BuildParams): Part[] {
  if (kind === 'wall' && style === 'wuxia') return fromClass('wx-gatetower', p, { width, depth: 6, floors: 1, doubleEave: false, sign: true, floorHeight: 2.8 })
  if (style === 'wuxia') return fromClass('wx-pailou', p, { width, depth: 1.6, floorHeight: 2.6, roof: 'wudian', sign: true })
  if (kind === 'wall') {
    const stone = shade(p.wall, -0.38)
    return [
      box('GateTowerL', -width / 2 + 1.25, 2.9, 0, 2.5, 5.8, 3, stone, { solid: true }), box('GateTowerR', width / 2 - 1.25, 2.9, 0, 2.5, 5.8, 3, stone, { solid: true }),
      box('GateLintel', 0, 5, 0, width, 1.6, 2.4, stone, { solid: true }),
    ]
  }
  return [
    box('GatePostL', -width / 2, 1.6, 0, 0.4, 3.2, 0.4, p.trim, { solid: true }), box('GatePostR', width / 2, 1.6, 0, 0.4, 3.2, 0.4, p.trim, { solid: true }),
    box('GateLintel', 0, 3.25, 0, width + 0.8, 0.3, 0.35, p.trim), box('GateSign', 0, 2.75, 0.2, 1.6, 0.5, 0.06, p.accent),
  ]
}

export type EnclosureOptions = { kind: Exclude<Enclosure, 'none'>; polygon: readonly Vec2[]; streets: readonly Street[]; style: BuildingStyle; p: BuildParams }

/** Moat outside a walled town: centre line `offset` metres beyond the wall, `width` metres of water. */
export const MOAT = { offset: 7, width: 5 } as const
/** How far main streets run on beyond the enclosure, so they cross the moat and its bridges. */
export const streetRunOut = (enclosure: Enclosure): number => enclosure === 'moat' ? MOAT.offset + MOAT.width / 2 + 6 : 6
/** Bridge class that carries each gate street over the moat: the wooden gallery bridge in wuxia towns, the pier bridge elsewhere. */
export const moatBridgeClass = (style: BuildingStyle): string => style === 'wuxia' ? 'wx-woodbridge' : 'mx-bridge'

type Edge = { a: Vec2; b: Vec2; length: number; rotY: number; normal: Vec2 }

function moatItems(edges: readonly Edge[], streets: readonly Street[], style: BuildingStyle, p: BuildParams): TownItem[] {
  const items: TownItem[] = []
  const reach = MOAT.offset + MOAT.width / 2
  edges.forEach((e, i) => {
    const along = { x: (e.b.x - e.a.x) / e.length, z: (e.b.z - e.a.z) / e.length }, length = e.length + 2 * reach
    const mid = { x: (e.a.x + e.b.x) / 2 + e.normal.x * MOAT.offset, z: (e.a.z + e.b.z) / 2 + e.normal.z * MOAT.offset }
    const water: Part[] = [
      box('MoatWater', 0, 0.04 + (i % 2) * 0.004, 0, length, 0.06, MOAT.width, WATER),
      box('MoatKerbIn', 0, 0.1, -MOAT.width / 2 - 0.2, length, 0.2, 0.4, STONE), box('MoatKerbOut', 0, 0.1, MOAT.width / 2 + 0.2, length, 0.2, 0.4, STONE),
    ]
    items.push({ id: `moat${i + 1}`, kind: 'enclosure', classId: 'enclosure-moat', style, x: mid.x, y: 0, z: mid.z, rotY: e.rotY, footprint: { w: length, d: MOAT.width + 0.8 }, floors: 1, parts: uniqueNames(water) })
    for (const gap of edgeGaps(e.a, e.b, streets, street => street.width + 1)) {
      const at = { x: e.a.x + along.x * gap.at + e.normal.x * MOAT.offset, z: e.a.z + along.z * gap.at + e.normal.z * MOAT.offset }
      const classId = moatBridgeClass(style), span = MOAT.width + 3
      const parts = fromClass(classId, p, { width: span, depth: gap.width, columns: true, roof: style === 'wuxia' ? 'yingshan' : p.roof })
      items.push({ id: `bridge${items.length + 1}`, kind: 'gate', classId, style, x: at.x, y: 0, z: at.z, rotY: e.rotY + 90, footprint: { w: span + 4, d: gap.width }, floors: 1, parts: uniqueNames(parts) })
    }
  })
  return items
}

function edgeYaw(a: Vec2, b: Vec2, centre: Vec2): number {
  const length = Math.hypot(b.x - a.x, b.z - a.z), ex = (b.x - a.x) / length, ez = (b.z - a.z) / length
  const yaw = Math.atan2(-ez, ex)
  const mx = (a.x + b.x) / 2 - centre.x, mz = (a.z + b.z) / 2 - centre.z
  return (Math.sin(yaw) * mx + Math.cos(yaw) * mz >= 0 ? yaw : yaw + Math.PI) * 180 / Math.PI
}

/**
 * Builds wall, fence or palisade segments along the polygon (fronts facing outwards) with gates where streets cross it.
 * A moat is a wall plus a ring of water outside it with a bridge carrying every gate street across.
 */
export function enclosureItems(o: EnclosureOptions): TownItem[] {
  const { polygon, streets, style, p } = o, kind = o.kind === 'moat' ? 'wall' : o.kind
  const centre = polygon.reduce((acc, v) => ({ x: acc.x + v.x / polygon.length, z: acc.z + v.z / polygon.length }), { x: 0, z: 0 })
  const edges: Edge[] = []
  const gateWidth = (street: Street) => kind === 'wall' && style === 'wuxia' ? Math.max(14, street.width + 10) : street.width + 2
  const items: TownItem[] = []
  const add = (id: string, kindOf: TownItem['kind'], classId: string, at: Vec2, rotY: number, size: [number, number], parts: Part[]) =>
    items.push({ id, kind: kindOf, classId, style, x: at.x, y: 0, z: at.z, rotY, footprint: { w: size[0], d: size[1] }, floors: 1, parts: uniqueNames(parts) })
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length], length = Math.hypot(b.x - a.x, b.z - a.z)
    const point = (s: number): Vec2 => ({ x: a.x + (b.x - a.x) * s / length, z: a.z + (b.z - a.z) * s / length })
    const rotY = edgeYaw(a, b, centre), gaps = edgeGaps(a, b, streets, gateWidth)
    edges.push({ a, b, length, rotY, normal: { x: Math.sin(rotY * Math.PI / 180), z: Math.cos(rotY * Math.PI / 180) } })
    for (const [s0, s1] of solidRuns(length, gaps, kind === 'wall' ? 2.2 : 0)) {
      const pieces = Math.ceil((s1 - s0) / (kind === 'wall' ? 12 : 8))
      for (let k = 0; k < pieces; k++) {
        const t0 = s0 + (s1 - s0) * k / pieces, t1 = s0 + (s1 - s0) * (k + 1) / pieces
        add(`enclosure${items.length + 1}`, 'enclosure', `enclosure-${kind}`, point((t0 + t1) / 2), rotY, [t1 - t0, kind === 'wall' ? 2.6 : 0.6], fenceParts(kind, t1 - t0, p))
      }
    }
    gaps.forEach(gap => add(`gate${items.length + 1}`, 'gate', `gate-${kind}`, point(gap.at), rotY, [gap.width, kind === 'wall' ? 6 : 1.6], gateParts(kind, gap.width, style, p)))
    if (kind === 'wall') add(`corner${i + 1}`, 'enclosure', 'enclosure-corner', a, rotY, [4.4, 4.4], [
      box('Bastion', 0, 3, 0, 4.4, 6, 4.4, shade(p.wall, -0.38), { solid: true }),
      ...buildRoof(small(p), style === 'wuxia' ? 'cuanjian' : 'flat', 3, 3, 6, 'Bastion').parts,
    ])
  })
  return o.kind === 'moat' ? [...items, ...moatItems(edges, streets, style, p)] : items
}
