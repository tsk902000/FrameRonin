import type { BuildContext, BuildingClass, BuildParams, Part } from './buildingTypes'
import { beam, box, column, DARK, flyingCorners, lantern, ornamentScale, railing, rectangle, rotatePartsY, STONE, translateParts, upturnedEave } from './buildingParts'
import { straightEaves } from './buildingEaves'
import { buildRoof, door, GOLD, shade, wuxiaHall } from './buildingBodies'

/** Original Chinese / wuxia building classes. Every class is assembled from Godot primitive meshes. */

const WATER = '#4f7f8f'
const PAVING = '#b9b1a1'
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const withParams = (ctx: BuildContext, patch: Partial<BuildParams>): BuildContext => ({ ...ctx, p: { ...ctx.p, ...patch } })
const masonry = (p: BuildParams) => shade(p.wall, -0.38)

export function enclosureWall(name: string, x: number, z: number, w: number, d: number, p: BuildParams, height = 2.6): Part[] {
  return [
    box(name, x, height / 2, z, w, height, d, p.wall, { solid: true, role: 'wall' }),
    box(name + 'Coping', x, height + 0.12, z, w + 0.2, 0.24, d + 0.3, p.tile),
  ]
}

function courtyard(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, t = 0.4, gate = 2.6
  const parts: Part[] = [box('Court', 0, 0.05, 0, w - 0.8, 0.1, d - 0.8, PAVING)]
  parts.push(...enclosureWall('BackWall', 0, -d / 2 + t / 2, w, t, p), ...enclosureWall('LeftWall', -w / 2 + t / 2, 0, t, d - 2 * t, p), ...enclosureWall('RightWall', w / 2 - t / 2, 0, t, d - 2 * t, p))
  const piece = Math.max(0.4, (w - gate) / 2)
  for (const side of [-1, 1]) parts.push(...enclosureWall(`FrontWall${side > 0 ? 'R' : 'L'}`, side * (gate / 2 + piece / 2), d / 2 - t / 2, piece, t, p))
  const hallD = clamp(d * 0.32, 4, 6.5), hallW = clamp(w * 0.68, 6, w - 2)
  const main = wuxiaHall(withParams(ctx, { width: hallW, depth: hallD, plinth: 0.45, balcony: false, sign: false, lanterns: false }), { prefix: 'Main' })
  parts.push(...translateParts(main.parts, 0, 0, -d / 2 + t + hallD / 2 + 0.8))
  const wingD = clamp(w * 0.2, 3.2, 4.6), wingW = clamp(d * 0.36, 4, 7)
  const wingCtx = withParams(ctx, { width: wingW, depth: wingD, floors: 1, plinth: 0.3, roof: 'yingshan', balcony: false, sign: false, lanterns: false, doubleEave: false })
  for (const side of [-1, 1]) {
    const wing = wuxiaHall(wingCtx, { prefix: side < 0 ? 'WingL' : 'WingR', porch: false })
    parts.push(...translateParts(rotatePartsY(wing.parts, -side * Math.PI / 2), side * (w / 2 - t - wingD / 2 - 0.7), 0, d * 0.06))
  }
  const gateRoof = buildRoof({ ...p, overhang: 0.35 }, 'yingshan', gate + 0.6, t + 0.8, 3.1, 'Gate')
  parts.push(...translateParts(gateRoof.parts, 0, 0, d / 2 - t / 2), ...door('Gate', 'double', 0, d / 2 - t / 2, 0, 1, shade(p.trim, -0.2)))
  for (const side of [-1, 1]) parts.push(column(`GatePost${side > 0 ? 'R' : 'L'}`, side * (gate / 2 + 0.05), d / 2 - t / 2, 0, 3.1, 0.3, p.trim))
  if (p.lanterns) for (const side of [-1, 1]) parts.push(...lantern(`GateLantern${side > 0 ? 'R' : 'L'}`, side * 1.1, 2.6, d / 2 + 0.3))
  return parts
}

export function polygonCorners(sides: number, rx: number, rz: number, offset: number): [number, number][] {
  return Array.from({ length: sides }, (_, k) => {
    const a = k / sides * Math.PI * 2 + offset
    return [Math.sin(a) * rx, Math.cos(a) * rz] as [number, number]
  })
}

/**
 * Curved ArrayMesh stand-in for a pagoda tier's primitive eave ring (and its flying corners): `corners` outline the tier
 * top at height y, the eave reaches `flare` beyond it; the corners turn up when `upturn` and the eaves curve.
 */
export function tierEave(name: string, corners: [number, number][], y: number, flare: number, p: BuildParams, scale: number, upturn = true): Part {
  return upturnedEave(name, corners, true, { y, flare, curve: p.eaveCurve, scale, color: p.tile, upturn: upturn && p.eaveCurve > 0 })
}

/** Top outline of a pagoda tier of this width: a 4-segment cylinder is an axis-aligned square, others a polygon. */
export const tierOutline = (sides: number, size: number, spin: number): [number, number][] =>
  sides === 4 ? rectangle(size, size) : polygonCorners(sides, size / 2, size / 2, spin)

export function pagoda(ctx: BuildContext, sides: number): Part[] {
  const { p } = ctx, tiers = clamp(p.floors, 3, 9), base = Math.max(0.6, p.plinth), spin = sides === 4 ? 0 : Math.PI / sides
  const parts: Part[] = [{ name: 'Plinth', shape: 'cylinder', segments: sides, x: 0, y: base / 2, z: 0, w: p.width + 1.6, h: base, d: p.width + 1.6, ry: spin, color: STONE, solid: true }]
  let size = p.width, y = base
  for (let i = 0; i < tiers; i++) {
    const th = p.floorHeight * (i === 0 ? 1.15 : 0.78)
    parts.push({ name: `Tier${i}`, shape: 'cylinder', segments: sides, top: 0.96, x: 0, y: y + th / 2, z: 0, w: size, h: th, d: size, ry: spin, color: p.wall, role: 'wall', solid: i === 0 })
    const apothem = size / 2 * Math.cos(Math.PI / sides)
    parts.push(box(`Opening${i}`, 0, y + th * (i === 0 ? 0.35 : 0.5), apothem + 0.02, size * 0.22, th * (i === 0 ? 0.7 : 0.45), 0.08, i === 0 ? DARK : '#f0deb0', i === 0 ? {} : { role: 'glow' }))
    const flare = 0.9 + p.eaveCurve * 0.5, ring = size + 2 * flare, scale = ornamentScale(size) * 0.8
    parts.push(...straightEaves([
      { name: `Eave${i}`, shape: 'cylinder', segments: sides, top: size / ring, x: 0, y: y + th + 0.18, z: 0, w: ring, h: 0.36, d: ring, ry: spin, color: p.tile },
      ...flyingCorners(`Eave${i}`, polygonCorners(sides, ring / 2, ring / 2, spin), y + th, p.eaveCurve, p.tile, scale),
    ]), tierEave(`Eave${i}Curve`, tierOutline(sides, size, spin), y + th + 0.36, flare, p, scale))
    size *= 0.86; y += th + 0.36
  }
  const top = buildRoof(p, 'cuanjian', size, size, y, 'Top', sides)
  parts.push(...rotatePartsY(top.parts, spin))
  for (let i = 0; i < 5; i++) parts.push({ name: `SpireRing${i}`, shape: 'cylinder', segments: 8, x: 0, y: top.top + 0.2 + i * 0.32, z: 0, w: 0.5 - i * 0.06, h: 0.1, d: 0.5 - i * 0.06, color: GOLD })
  return parts
}

export function pavilion(ctx: BuildContext, sides: number): Part[] {
  const { p } = ctx, size = p.width, base = Math.max(0.3, p.plinth), height = p.floorHeight, spin = sides === 4 ? 0 : Math.PI / sides
  const parts: Part[] = [{ name: 'Plinth', shape: 'cylinder', segments: sides, x: 0, y: base / 2, z: 0, w: size + 1, h: base, d: size + 1, ry: spin, color: STONE, solid: true }]
  parts.push(box('Step', 0, base / 4, (size + 1) / 2 + 0.25, 1.6, base / 2, 0.5, STONE))
  const corners = sides === 4 ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => [sx * (size / 2 - 0.2), sz * (size / 2 - 0.2)] as [number, number])
    : polygonCorners(sides, size / 2 - 0.2, size / 2 - 0.2, spin)
  corners.forEach(([x, z], k) => parts.push(column(`Column${k}`, x, z, base, height, 0.3, p.trim, { solid: true })))
  corners.forEach(([x, z], k) => {
    const [nx, nz] = corners[(k + 1) % corners.length]
    parts.push(beam(`Lintel${k}`, [x, base + height - 0.2, z], [nx, base + height - 0.2, nz], 0.22, 0.3, p.accent))
    const frontEdge = (z + nz) / 2 > size * 0.3
    if (!frontEdge) parts.push(...railing(`Bench${k}`, [x, z], [nx, nz], base, 0.55, shade(p.trim, -0.2), 0.7))
  })
  let y = base + height
  if (p.doubleEave) {
    const lower = buildRoof(withParams(ctx, { roofPitch: p.roofPitch * 0.5 }).p, 'cuanjian', size, size, y, 'Lower', sides)
    parts.push(...rotatePartsY(lower.parts.filter(part => !part.name.includes('Finial')), spin))
    y += 1.1
    parts.push({ name: 'Drum', shape: 'cylinder', segments: sides, x: 0, y: y - 0.3, z: 0, w: size * 0.62, h: 1.1, d: size * 0.62, ry: spin, color: p.wall })
  }
  const top = buildRoof(p, 'cuanjian', p.doubleEave ? size * 0.7 : size, p.doubleEave ? size * 0.7 : size, y, '', sides)
  return [...parts, ...rotatePartsY(top.parts, spin)]
}

export function pailou(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, height = p.floorHeight * 1.6, bays = w >= 8 ? 3 : 1, bay = w / bays
  const post = p.columns ? p.trim : STONE
  const parts: Part[] = []
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + i * bay
    parts.push(box(`Post${i}`, x, height / 2, 0, 0.5, height, 0.5, post, { solid: true }), box(`PostBase${i}`, x, 0.45, 0, 0.7, 0.9, 1.5, STONE, { solid: true }))
  }
  parts.push(box('BeamLower', 0, height * 0.66, 0, w + 0.4, 0.35, 0.4, p.accent), box('BeamUpper', 0, height * 0.86, 0, w + 0.4, 0.4, 0.42, p.accent))
  if (p.sign) parts.push(box('PlaqueFrame', 0, height * 0.76, 0.22, Math.min(2.4, bay * 0.7), 0.7, 0.06, GOLD), box('Plaque', 0, height * 0.76, 0.26, Math.min(2.1, bay * 0.6), 0.5, 0.06, DARK))
  for (let i = 0; i < bays; i++) {
    const centre = i === Math.floor(bays / 2)
    const r = buildRoof(withParams(ctx, { overhang: 0.35 }).p, p.roof === 'cuanjian' ? 'wudian' : p.roof, bay - 0.2 + (centre ? 0.6 : 0), 0.9, height + (centre ? 0.5 : 0), `Bay${i}`)
    parts.push(...translateParts(r.parts, -w / 2 + (i + 0.5) * bay, 0, 0))
    if (centre && bays > 1) parts.push(box(`BayRaise${i}`, -w / 2 + (i + 0.5) * bay, height + 0.25, 0, bay - 0.4, 0.5, 0.4, p.accent))
  }
  return parts
}

export function crenellations(prefix: string, length: number, y: number, z: number, color: string): Part[] {
  const count = Math.max(2, Math.floor(length / 1.4))
  return Array.from({ length: count }, (_, i) => box(`${prefix}Merlon${i}`, -length / 2 + (i + 0.5) * length / count, y + 0.4, z, 0.75, 0.8, 0.4, color))
}

function gateTower(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, wallH = p.floorHeight * 1.9, gateW = 3.6, gateH = Math.min(4.2, wallH - 1.2)
  const stone = masonry(p), side = Math.max(0.8, (w - gateW) / 2)
  const parts: Part[] = []
  for (const s of [-1, 1]) parts.push(box(`Bastion${s > 0 ? 'R' : 'L'}`, s * (gateW / 2 + side / 2), wallH / 2, 0, side, wallH, d, stone, { solid: true, role: 'wall' }))
  parts.push(box('Lintel', 0, gateH + (wallH - gateH) / 2, 0, gateW, wallH - gateH, d, stone, { solid: true }))
  parts.push({ name: 'GateArch', shape: 'cylinder', segments: 12, x: 0, y: gateH, z: 0, w: gateW, h: d + 0.04, d: gateW * 0.55, rx: Math.PI / 2, color: shade(stone, -0.25) })
  parts.push(...crenellations('Front', w, wallH, d / 2 - 0.2, stone), ...crenellations('Back', w, wallH, -d / 2 + 0.2, stone))
  const hall = wuxiaHall(withParams(ctx, { width: w * 0.62, depth: d * 0.55, floors: clamp(p.floors, 1, 2), plinth: 0.2, balcony: false, sign: p.sign, lanterns: p.lanterns }), { prefix: 'Tower' })
  parts.push(...translateParts(hall.parts, 0, wallH, 0))
  return parts
}

function wallSegment(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, height = p.floorHeight * 1.7, stone = masonry(p)
  return [
    box('Wall', 0, height / 2, 0, w, height, d, stone, { solid: true, role: 'wall' }),
    box('WalkCoping', 0, height + 0.06, 0, w + 0.1, 0.12, d + 0.2, p.tile),
    ...crenellations('Front', w, height, d / 2 - 0.2, stone),
    box('BackParapet', 0, height + 0.3, -d / 2 + 0.15, w, 0.6, 0.3, stone),
  ]
}

function watchtower(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, deck = p.floorHeight * 2, timber = shade(p.trim, -0.3)
  const parts: Part[] = []
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  corners.forEach(([sx, sz], i) => parts.push(box(`Leg${i}`, sx * (w / 2 - 0.2), deck / 2, sz * (d / 2 - 0.2), 0.35, deck, 0.35, timber, { solid: true })))
  corners.forEach(([sx, sz], i) => {
    const [nx, nz] = corners[(i + 1) % 4]
    parts.push(beam(`Brace${i}`, [sx * (w / 2 - 0.2), 0.3, sz * (d / 2 - 0.2)], [nx * (w / 2 - 0.2), deck - 0.4, nz * (d / 2 - 0.2)], 0.12, 0.12, timber))
  })
  parts.push(beam('Ladder', [0.6, 0, d / 2 + 1.6], [0.6, deck, d / 2 - 0.1], 0.6, 0.1, timber))
  parts.push(box('Deck', 0, deck + 0.1, 0, w + 0.6, 0.2, d + 0.6, shade(p.trim, -0.15), { solid: true }))
  const hw = w / 2 + 0.25, hd = d / 2 + 0.25
  parts.push(...railing('RailBack', [-hw, -hd], [hw, -hd], deck + 0.2, 1, p.trim), ...railing('RailLeft', [-hw, -hd], [-hw, hd], deck + 0.2, 1, p.trim), ...railing('RailRight', [hw, -hd], [hw, hd], deck + 0.2, 1, p.trim))
  corners.forEach(([sx, sz], i) => parts.push(column(`CabinPost${i}`, sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), deck + 0.2, 2.3, 0.2, p.trim)))
  parts.push(...buildRoof(p, p.roof === 'yingshan' ? 'xieshan' : p.roof, w, d, deck + 2.5).parts)
  if (p.lanterns) parts.push(...lantern('Lantern', 0, deck + 1.9, d / 2 + 0.2))
  return parts
}

function stoneBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, rise = clamp(span * 0.18, 1.2, 3.5), stone = shade(STONE, 0.1)
  const segments = 10, at = (t: number) => [-span / 2 + t * span, 0.35 + rise * (1 - (2 * t - 1) ** 2)] as const
  const parts: Part[] = []
  for (let i = 0; i < segments; i++) {
    const [x0, y0] = at(i / segments), [x1, y1] = at((i + 1) / segments)
    parts.push(beam(`Deck${i}`, [x0, y0, 0], [x1, y1, 0], width, 0.6, stone, { solid: true }))
    for (const s of [-1, 1]) parts.push(beam(`Parapet${s > 0 ? 'R' : 'L'}${i}`, [x0, y0 + 0.6, s * (width / 2 - 0.15)], [x1, y1 + 0.6, s * (width / 2 - 0.15)], 0.22, 0.6, STONE))
  }
  for (let i = 0; i <= segments; i += 2) {
    const [x, y] = at(i / segments)
    for (const s of [-1, 1]) parts.push(box(`Baluster${s > 0 ? 'R' : 'L'}${i}`, x, y + 0.75, s * (width / 2 - 0.15), 0.3, 0.9, 0.3, STONE))
  }
  for (const s of [-1, 1]) parts.push(box(`Abutment${s > 0 ? 'R' : 'L'}`, s * (span / 2 + 0.6), 0.3, 0, 1.6, 0.6, width + 0.4, STONE, { solid: true }))
  return parts
}

export function woodBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, deck = 1.2, timber = shade(p.trim, -0.35)
  const parts: Part[] = [box('Deck', 0, deck, 0, span, 0.25, width, shade(p.trim, -0.15), { solid: true })]
  const piers = Math.max(2, Math.round(span / 2.5))
  for (let i = 0; i <= piers; i++) for (const s of [-1, 1]) {
    parts.push(box(`Pile${i}${s > 0 ? 'R' : 'L'}`, -span / 2 + 0.3 + i * (span - 0.6) / piers, deck / 2, s * (width / 2 - 0.2), 0.3, deck, 0.3, timber))
  }
  for (const s of [-1, 1]) {
    parts.push(...railing(`Rail${s > 0 ? 'R' : 'L'}`, [-span / 2, s * (width / 2 - 0.1)], [span / 2, s * (width / 2 - 0.1)], deck + 0.12, 0.95, p.trim))
    parts.push(beam(`Ramp${s > 0 ? 'R' : 'L'}`, [s * (span / 2 + 2), 0.05, 0], [s * span / 2, deck, 0], width * 0.8, 0.2, timber, { solid: true }))
  }
  if (p.columns) {
    for (let i = 0; i <= piers; i++) for (const s of [-1, 1]) parts.push(column(`GalleryPost${i}${s > 0 ? 'R' : 'L'}`, -span / 2 + 0.3 + i * (span - 0.6) / piers, s * (width / 2 - 0.1), deck + 0.12, 2.5, 0.22, p.trim))
    parts.push(...buildRoof(p, p.roof === 'cuanjian' ? 'yingshan' : p.roof, span, width, deck + 2.62).parts)
  }
  return parts
}

function waterMill(ctx: BuildContext): Part[] {
  const { p } = ctx, hallW = Math.max(4, p.width - 2.4), radius = clamp(p.floorHeight * 0.9, 1.8, 2.8), wheelX = p.width / 2 - 0.9
  const hall = wuxiaHall(withParams(ctx, { width: hallW, balcony: false, floors: clamp(p.floors, 1, 2) }), { porch: false })
  const parts: Part[] = translateParts(hall.parts, -1.2, 0, 0)
  const cy = radius + 0.1, timber = shade(p.trim, -0.35)
  parts.push({ name: 'WheelRim', shape: 'cylinder', segments: 16, top: 1, x: wheelX, y: cy, z: 0, w: 2 * radius, h: 0.18, d: 2 * radius, rz: Math.PI / 2, color: timber })
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2
    parts.push(beam(`Paddle${k}`, [wheelX, cy + Math.sin(a) * radius * 0.35, Math.cos(a) * radius * 0.35], [wheelX, cy + Math.sin(a) * (radius + 0.25), Math.cos(a) * (radius + 0.25)], 0.9, 0.1, shade(timber, 0.15)))
  }
  parts.push({ name: 'Axle', shape: 'cylinder', segments: 8, x: wheelX - 0.6, y: cy, z: 0, w: 0.3, h: 1.4, d: 0.3, rz: Math.PI / 2, color: DARK })
  parts.push(beam('Flume', [wheelX, cy + radius + 0.45, -p.depth / 2 - 2], [wheelX, cy + radius + 0.3, -0.2], 0.8, 0.3, timber))
  parts.push(box('Channel', wheelX, 0.04, 0, 1.8, 0.08, p.depth + 4, WATER))
  return parts
}

function smithy(ctx: BuildContext): Part[] {
  const { p } = ctx
  const hall = wuxiaHall(withParams(ctx, { floors: 1, balcony: false }), { openFront: true, porch: false })
  const front = p.depth / 2 + 1.2, brick = masonry(p)
  return [
    ...hall.parts,
    box('Forge', -p.width / 2 + 1.4, p.plinth + 0.6, front, 1.6, 1.2, 1.4, brick, { solid: true }),
    box('ForgeFire', -p.width / 2 + 1.4, p.plinth + 1.24, front, 0.9, 0.08, 0.7, '#e2672c', { role: 'glow' }),
    box('Anvil', 0.6, p.plinth + 0.45, front, 0.8, 0.5, 0.4, '#3b3f44', { solid: true }),
    box('Trough', p.width / 2 - 1.2, p.plinth + 0.35, front, 1.4, 0.7, 0.7, shade(p.trim, -0.35)),
  ]
}

function granary(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, base = Math.max(0.5, p.plinth), height = p.floorHeight * 1.3
  const parts: Part[] = []
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2
    parts.push(column(`Stilt${k}`, Math.sin(a) * size * 0.35, Math.cos(a) * size * 0.35, 0, base, 0.3, STONE))
  }
  parts.push({ name: 'Bin', shape: 'cylinder', segments: 12, x: 0, y: base + height / 2, z: 0, w: size, h: height, d: size, color: p.wall, solid: true, role: 'wall' })
  parts.push(box('Hatch', 0, base + height * 0.55, size / 2 + 0.02, 0.9, 1.1, 0.1, shade(p.trim, -0.25)))
  parts.push(...buildRoof(p, 'cuanjian', size, size, base + height, '', 12).parts)
  return parts
}

const shopBody = (ctx: BuildContext) => wuxiaHall(ctx, { openFront: true, banner: true }).parts
const hall = (ctx: BuildContext) => wuxiaHall(ctx).parts
const innBody = (ctx: BuildContext) => wuxiaHall(ctx, { banner: true }).parts
const temple = (ctx: BuildContext): Part[] => [
  ...wuxiaHall(ctx).parts,
  { name: 'Censer', shape: 'cylinder', segments: 8, x: 0, y: 0.55, z: ctx.p.depth / 2 + 2.6 + ctx.p.plinth, w: 1, h: 1.1, d: 1, color: '#5d5a4f', solid: true },
  { name: 'CenserLid', shape: 'cylinder', segments: 8, top: 0, x: 0, y: 1.35, z: ctx.p.depth / 2 + 2.6 + ctx.p.plinth, w: 1.1, h: 0.5, d: 1.1, color: '#5d5a4f' },
]

type ClassDef = Omit<BuildingClass, 'style'>
const def = (c: ClassDef): BuildingClass => ({ ...c, style: 'wuxia' })

export const WUXIA_CLASSES: readonly BuildingClass[] = [
  def({ id: 'wx-residence', category: 'dwelling', names: { zh: '民居', en: 'Village house', ja: '民家' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [6, 9], d: [5, 7] }, floors: [1, 2], defaults: { columns: false, windows: 2, plinth: 0.3 }, tags: 'home house', build: hall }),
  def({ id: 'wx-courtyard', category: 'dwelling', names: { zh: '四合院', en: 'Courtyard compound', ja: '四合院' }, plot: true, roofs: ['xieshan', 'yingshan'], footprint: { w: [14, 20], d: [14, 20] }, floors: [1, 2], defaults: { windows: 3 }, tags: 'siheyuan compound gate', build: courtyard }),
  def({ id: 'wx-shop', category: 'shop', names: { zh: '商铺', en: 'Shop with signboard', ja: '商店' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [6, 9], d: [6, 8] }, floors: [1, 2], defaults: { sign: true, door: 'open' }, tags: 'store market signboard banner', build: shopBody }),
  def({ id: 'wx-inn', category: 'inn', names: { zh: '客栈', en: 'Inn with balcony', ja: '旅籠' }, plot: true, roofs: ['xieshan', 'wudian'], footprint: { w: [9, 13], d: [8, 10] }, floors: [2, 3], defaults: { balcony: true, sign: true, lanterns: true }, tags: 'tavern hotel lodge lantern', build: innBody }),
  def({ id: 'wx-teahouse', category: 'inn', names: { zh: '茶楼', en: 'Teahouse', ja: '茶楼' }, plot: true, roofs: ['xieshan', 'cuanjian'], footprint: { w: [8, 11], d: [7, 9] }, floors: [2, 3], defaults: { balcony: true, lanterns: true, sign: true, eaveCurve: 0.8 }, tags: 'tea restaurant', build: innBody }),
  def({ id: 'wx-temple', category: 'sacred', names: { zh: '殿堂', en: 'Temple hall', ja: '殿堂' }, plot: true, roofs: ['xieshan', 'wudian'], footprint: { w: [12, 18], d: [9, 12] }, floors: [1, 1], defaults: { plinth: 1, doubleEave: true, floorHeight: 4.2, sign: true }, tags: 'shrine monastery palace censer', build: temple }),
  def({ id: 'wx-pagoda', category: 'sacred', names: { zh: '八角塔', en: 'Octagonal pagoda', ja: '八角塔' }, plot: false, roofs: ['cuanjian'], footprint: { w: [5, 8], d: [5, 8] }, floors: [5, 9], defaults: { floorHeight: 3 }, tags: 'tower stupa', build: ctx => pagoda(ctx, 8) }),
  def({ id: 'wx-pagoda-square', category: 'sacred', names: { zh: '方塔', en: 'Square pagoda', ja: '方塔' }, plot: false, roofs: ['cuanjian'], footprint: { w: [5, 7], d: [5, 7] }, floors: [3, 7], defaults: { floorHeight: 3 }, tags: 'tower', build: ctx => pagoda(ctx, 4) }),
  def({ id: 'wx-pavilion', category: 'civic', names: { zh: '四角亭', en: 'Square pavilion', ja: '四角亭' }, plot: false, roofs: ['cuanjian'], footprint: { w: [3.5, 5], d: [3.5, 5] }, floors: [1, 1], defaults: { floorHeight: 3, eaveCurve: 0.8 }, tags: 'kiosk gazebo', build: ctx => pavilion(ctx, 4) }),
  def({ id: 'wx-pavilion-hex', category: 'civic', names: { zh: '六角亭', en: 'Hexagonal pavilion', ja: '六角亭' }, plot: false, roofs: ['cuanjian'], footprint: { w: [4, 5.5], d: [4, 5.5] }, floors: [1, 1], defaults: { floorHeight: 3, eaveCurve: 0.9 }, tags: 'kiosk gazebo', build: ctx => pavilion(ctx, 6) }),
  def({ id: 'wx-pavilion-oct', category: 'civic', names: { zh: '八角重檐亭', en: 'Octagonal double-eave pavilion', ja: '八角重檐亭' }, plot: false, roofs: ['cuanjian'], footprint: { w: [5, 7], d: [5, 7] }, floors: [1, 1], defaults: { floorHeight: 3.2, doubleEave: true, eaveCurve: 0.9 }, tags: 'kiosk gazebo', build: ctx => pavilion(ctx, 8) }),
  def({ id: 'wx-pailou', category: 'civic', names: { zh: '牌坊', en: 'Pailou archway', ja: '牌楼' }, plot: false, roofs: ['wudian', 'xieshan', 'yingshan'], footprint: { w: [6, 12], d: [1.5, 2] }, floors: [1, 1], defaults: { sign: true, floorHeight: 3.4 }, tags: 'arch gateway paifang', build: pailou }),
  def({ id: 'wx-gatetower', category: 'defense', names: { zh: '城门楼', en: 'City gate tower', ja: '城門楼' }, plot: false, roofs: ['xieshan', 'wudian'], footprint: { w: [14, 20], d: [8, 10] }, floors: [1, 2], defaults: { doubleEave: true, sign: true, floorHeight: 3.2 }, tags: 'city wall fortress', build: gateTower }),
  def({ id: 'wx-wall', category: 'defense', names: { zh: '城墙段', en: 'City wall segment', ja: '城壁' }, plot: false, roofs: ['flat'], footprint: { w: [8, 20], d: [2.4, 4] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'rampart battlement', build: wallSegment }),
  def({ id: 'wx-watchtower', category: 'defense', names: { zh: '望楼', en: 'Watchtower', ja: '望楼' }, plot: false, roofs: ['xieshan', 'cuanjian'], footprint: { w: [3.5, 5], d: [3.5, 5] }, floors: [1, 1], defaults: { floorHeight: 3, lanterns: true }, tags: 'lookout tower', build: watchtower }),
  def({ id: 'wx-stonebridge', category: 'bridge', names: { zh: '石拱桥', en: 'Stone arch bridge', ja: '石の太鼓橋' }, plot: false, roofs: ['flat'], footprint: { w: [10, 18], d: [3, 5] }, floors: [1, 1], defaults: {}, tags: 'arch river', build: stoneBridge }),
  def({ id: 'wx-woodbridge', category: 'bridge', names: { zh: '木廊桥', en: 'Wooden gallery bridge', ja: '木の廊橋' }, plot: false, roofs: ['yingshan', 'xieshan'], footprint: { w: [8, 16], d: [2.6, 4] }, floors: [1, 1], defaults: { columns: true }, tags: 'covered river', build: woodBridge }),
  def({ id: 'wx-watermill', category: 'water', names: { zh: '水磨坊', en: 'Water mill', ja: '水車小屋' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [8, 11], d: [5, 7] }, floors: [1, 2], defaults: { columns: false, windows: 2 }, tags: 'wheel mill river', build: waterMill }),
  def({ id: 'wx-smithy', category: 'workshop', names: { zh: '铁匠铺', en: 'Smithy', ja: '鍛冶屋' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [6, 9], d: [5, 7] }, floors: [1, 1], defaults: { sign: true, columns: false }, tags: 'forge blacksmith anvil workshop', build: smithy }),
  def({ id: 'wx-granary', category: 'workshop', names: { zh: '圆粮仓', en: 'Round granary', ja: '円形穀物倉' }, plot: true, roofs: ['cuanjian'], footprint: { w: [4, 6], d: [4, 6] }, floors: [1, 1], defaults: { floorHeight: 2.6 }, tags: 'storage barn', build: granary }),
]

export const WUXIA_STYLE_DEFAULTS: Partial<BuildParams> = {
  plinth: 0.45, roofPitch: 0.75, overhang: 0.7, eaveCurve: 0.6, columns: true, windows: 3, windowSize: 1, door: 'double',
  chimney: false, floorHeight: 3.2, wall: '#e8dcc3', tile: '#4b5560', trim: '#8f2e24', accent: '#3d6c6a',
}
