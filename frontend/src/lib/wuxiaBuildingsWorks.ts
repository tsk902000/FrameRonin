import type { BuildContext, Part } from './buildingTypes'
import { beam, box, column, DARK, railing, rotatePartsY, STONE, translateParts } from './buildingParts'
import { buildRoof, shade, wuxiaHall } from './buildingBodies'
import { crenellations, pavilion } from './wuxiaBuildings'
import { atLeast, clamp, deckRails, drumStand, flagpole, masonry, openFrame, timber, WATER, withParams } from './wuxiaBuildingsCourt'
import { prop } from './wuxiaBuildingProps'

/**
 * Third wave of original wuxia classes, part two: city-wall defences, a stockade gate, a reviewing stand and a
 * stable, five more bridges, garden structures and waterside buildings. Original primitive geometry only.
 */

const BALUSTRADE = '#d9d4c7'
const ARC_SEGMENTS = 9
const RIM_SEGMENTS = 16

const sideName = (s: number): string => (s > 0 ? 'R' : 'L')

/** 瓮城: a half-round barbican wall in front of a city gate, with an arched outer gate and a small loft above it. */
export function barbican(ctx: BuildContext): Part[] {
  const { p } = ctx, h = p.floorHeight * 1.7, stone = masonry(p), r = atLeast(Math.min(p.width / 2, p.depth), 2), t = clamp(r * 0.15, 1, 3)
  const mid = r - t / 2, chord = 2 * r * Math.sin(Math.PI / (2 * ARC_SEGMENTS)), gate = Math.min(4.2, h - 1.2), cz = -p.depth / 2, parts: Part[] = []
  for (let k = 0; k < ARC_SEGMENTS; k++) {
    const a = -Math.PI / 2 + (k + 0.5) * Math.PI / ARC_SEGMENTS, s = Math.sin(a), c = Math.cos(a)
    if (k === (ARC_SEGMENTS - 1) / 2) {
      parts.push(box('GateLintel', s * mid, gate + (h - gate) / 2, cz + c * mid, chord + 0.1, atLeast(h - gate), t, stone, { ry: a, solid: true }))
      parts.push(box('GateDoor', s * (r - t), gate / 2, cz + c * (r - t), chord * 0.8, gate, 0.15, shade(p.trim, -0.3), { ry: a }))
    } else parts.push(box(`Arc${k}`, s * mid, h / 2, cz + c * mid, chord + 0.1, h, t, stone, { ry: a, solid: true, role: 'wall' }))
    parts.push(box(`Merlon${k}`, s * (r - 0.2), h + 0.4, cz + c * (r - 0.2), 0.75, 0.8, 0.4, stone, { ry: a }))
  }
  const loft = clamp(chord * 1.4, 2, 6), z = cz + mid
  parts.push(box('Loft', 0, h + 1.3, z, loft, 2.6, t, p.wall, { role: 'wall' }), ...translateParts(buildRoof(p, p.roof, loft + 0.4, t + 0.8, h + 2.6, 'Loft').parts, 0, 0, z))
  return parts
}

/** 城墙转角: an L-shaped corner of a city wall with crenellations, inner parapets and a corner turret. */
export function wallCorner(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = p.floorHeight * 1.7, stone = masonry(p), t = clamp(Math.min(w, d) * 0.25, 1.5, 4), armZ = atLeast(d - t)
  const parts: Part[] = [
    box('ArmX', 0, h / 2, -d / 2 + t / 2, w, h, t, stone, { solid: true, role: 'wall' }),
    box('ArmZ', -w / 2 + t / 2, h / 2, t / 2, t, h, armZ, stone, { solid: true, role: 'wall' }),
    ...crenellations('OuterX', w, h, -d / 2 + 0.2, stone),
    ...translateParts(rotatePartsY(crenellations('OuterZ', armZ, h, 0, stone), Math.PI / 2), -w / 2 + 0.2, 0, t / 2),
    box('ParapetX', 0, h + 0.3, -d / 2 + t - 0.15, w, 0.6, 0.3, stone), box('ParapetZ', -w / 2 + t - 0.15, h + 0.3, t / 2, 0.3, 0.6, armZ, stone),
    box('Turret', -w / 2 + t / 2, h + 1.2, -d / 2 + t / 2, t * 0.8, 2.4, t * 0.8, p.wall, { role: 'wall' }),
  ]
  parts.push(...translateParts(buildRoof(p, p.roof, t + 0.6, t + 0.6, h + 2.4, 'Turret').parts, -w / 2 + t / 2, 0, -d / 2 + t / 2))
  return parts
}

/** 马面: a city wall segment with a projecting bastion, arrow slits and a guard hut on the bastion. */
export function bastion(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = p.floorHeight * 1.7, stone = masonry(p), t = clamp(d * 0.35, 1.5, 4)
  const bw = clamp(w * 0.4, 1.5, 8), bd = atLeast(d - t, 0.5), bz = -d / 2 + t + bd / 2, hutW = clamp(bw * 0.5, 1, 3), hutD = clamp(bd * 0.5, 1, 3)
  const parts: Part[] = [
    box('Wall', 0, h / 2, -d / 2 + t / 2, w, h, t, stone, { solid: true, role: 'wall' }),
    box('Bastion', 0, h / 2, bz, bw, h, bd, stone, { solid: true, role: 'wall' }),
    ...crenellations('Wall', w, h, -d / 2 + t - 0.2, stone), ...crenellations('Bastion', bw, h, d / 2 - 0.2, stone),
  ]
  for (let k = 0; k < 3; k++) parts.push(box(`Slit${k}`, -bw / 2 + (k + 0.5) * bw / 3, h * 0.6, d / 2 + 0.03, 0.2, 0.7, 0.06, DARK))
  parts.push(box('Hut', 0, h + 1, bz, hutW, 2, hutD, p.wall, { role: 'wall' }), ...translateParts(buildRoof(p, p.roof, hutW + 0.4, hutD + 0.4, h + 2, 'Hut').parts, 0, 0, bz))
  return parts
}

/** 寨门: a log palisade with a gate, a roofed watch platform over the gate and two banners. */
export function stockadeGate(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, h = clamp(p.floorHeight * 1.2, 2.6, 5), wood = timber(p), count = clamp(Math.floor((w / 2 - 1.5) / 0.36), 1, 30)
  const parts: Part[] = []
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const x = s * (1.68 + i * 0.36), name = `Log${sideName(s)}${i}`
    parts.push(column(name, x, 0, 0, h, 0.35, wood, { solid: true }), { name: name + 'Tip', shape: 'cylinder', segments: 6, top: 0, x, y: h + 0.2, z: 0, w: 0.35, h: 0.4, d: 0.35, color: wood })
  }
  for (const s of [-1, 1]) {
    parts.push(column(`GatePost${sideName(s)}`, s * 1.4, 0, 0, h + 2.4, 0.45, shade(wood, -0.1), { solid: true }))
    parts.push(box(`Door${sideName(s)}`, s * 0.68, h * 0.4, 0, 1.3, h * 0.8, 0.15, shade(wood, 0.1)))
    parts.push(...flagpole(`Banner${sideName(s)}`, s * 2.4, 0.8, h + 1.5, p.accent))
  }
  parts.push(box('Platform', 0, h + 0.4, 0, 4, 0.2, 2, shade(wood, 0.15), { solid: true }), ...railing('PlatformRail', [-2, 1], [2, 1], h + 0.5, 0.9, wood, 0.8))
  parts.push(...buildRoof(p, p.roof, 4.4, 2.6, h + 2.4).parts)
  return parts
}

/** 点将台: a raised stone reviewing stand with a stair, balustrade, roofed pavilion, banners and a war drum. */
export function reviewingStand(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.plinth * 2 + 1.5, 1.5, 4)
  return [
    box('Platform', 0, h / 2, 0, w, h, d, masonry(p), { solid: true, role: 'wall' }),
    beam('Steps', [0, 0, d / 2 + h * 1.6], [0, h, d / 2], 2.4, 0.2, STONE, { solid: true }),
    ...deckRails('Rail', w, d, h, p.trim),
    ...openFrame(ctx, clamp(w * 0.5, 2, 6), clamp(d * 0.5, 2, 6), h, p.floorHeight, 'Pavilion'),
    ...translateParts([...flagpole('FlagL', -w / 2 + 0.6, d / 2 - 0.6, 5, p.accent), ...flagpole('FlagR', w / 2 - 0.6, d / 2 - 0.6, 5, p.accent)], 0, h, 0),
    ...translateParts(drumStand('War', w / 2 - 1.2, -d / 4, 1.4, p), 0, h, 0),
  ]
}

/** 马厩: a long open stable with stalls, dividers, feed troughs and hay. */
export function stable(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, n = clamp(Math.round(w / 2.4), 1, 10), h = clamp(p.floorHeight, 2.4, 4), wood = timber(p), bay = w / n
  const parts: Part[] = [box('BackWall', 0, h / 2, -d / 2 + 0.15, w, h, 0.3, p.wall, { solid: true, role: 'wall' })]
  for (let i = 0; i <= n; i++) parts.push(column(`Post${i}`, -w / 2 + i * bay, d / 2 - 0.15, 0, h, 0.22, p.trim, { solid: true }))
  for (let i = 1; i < n; i++) parts.push(box(`Divider${i}`, -w / 2 + i * bay, 0.7, 0, 0.1, 1.4, atLeast(d - 0.6), wood))
  for (let i = 0; i < n; i++) parts.push(box(`Trough${i}`, -w / 2 + (i + 0.5) * bay, 0.4, -d / 2 + 0.6, atLeast(bay - 0.6), 0.5, 0.5, wood))
  parts.push(...prop('hay', 'Hay', w / 2 + 1.2, 0, p), ...buildRoof(p, p.roof, w + 0.4, d + 0.6, h).parts)
  return parts
}

/** 石平桥: a flat stone slab bridge on stone piers, with curbs, abutments and ramps. */
export function slabBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, n = clamp(Math.round(span / 3), 1, 8)
  const parts: Part[] = [box('Water', 0, 0.02, 0, atLeast(span - 0.4), 0.04, width + 4, WATER), box('Deck', 0, 0.9, 0, span, 0.3, width, shade(STONE, 0.05), { solid: true })]
  for (let i = 1; i < n; i++) parts.push(box(`Pier${i}`, -span / 2 + i * span / n, 0.4, 0, 0.6, 0.8, width + 0.2, STONE, { solid: true }))
  for (const s of [-1, 1]) {
    parts.push(box(`Abutment${sideName(s)}`, s * (span / 2 + 0.5), 0.45, 0, 1, 0.9, width + 0.4, STONE, { solid: true }))
    parts.push(box(`Curb${sideName(s)}`, 0, 1.2, s * (width / 2 - 0.1), span, 0.3, 0.2, STONE))
    parts.push(beam(`Ramp${sideName(s)}`, [s * (span / 2 + 2.5), 0.05, 0], [s * (span / 2 + 1), 1.05, 0], width * 0.8, 0.2, STONE, { solid: true }))
  }
  return parts
}

/** 九曲桥: a zigzag stone bridge across a pond, on piers, with low balustrades on both sides. */
export function zigzagBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, n = clamp(Math.round(w / 2.5), 3, 9), amp = clamp(d / 2 - 1, 0.3, 4), deck = shade(STONE, 0.1)
  const point = (k: number): [number, number] => [-w / 2 + k * w / n, k === 0 || k === n ? 0 : (k % 2 ? amp : -amp)]
  const parts: Part[] = [box('Water', 0, 0.02, 0, w + 2, 0.04, atLeast(d + 2), WATER)]
  for (let k = 0; k < n; k++) {
    const [x0, z0] = point(k), [x1, z1] = point(k + 1), len = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / len * 0.65, nz = (x1 - x0) / len * 0.65
    parts.push(column(`Pier${k}`, x0, z0, 0, 0.6, 0.6, STONE, { solid: true }))
    parts.push(beam(`Deck${k}`, [x0, 0.6, z0], [x1, 0.6, z1], 1.4, 0.2, deck, { solid: true }))
    for (const s of [-1, 1]) parts.push(beam(`Rail${k}${sideName(s)}`, [x0 + s * nx, 1, z0 + s * nz], [x1 + s * nx, 1, z1 + s * nz], 0.12, 0.12, BALUSTRADE))
  }
  const [xe, ze] = point(n)
  parts.push(column(`Pier${n}`, xe, ze, 0, 0.6, 0.6, STONE, { solid: true }))
  return parts
}

/** 索桥: a rope suspension bridge with sagging planks, hand ropes, timber towers and ramps. */
export function ropeBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = clamp(p.depth, 1, 3), sag = clamp(span * 0.08, 0.3, 2), y0 = 2.2, wood = timber(p)
  const n = clamp(Math.round(span / 0.8), 4, 30), ropes = 8, rope = '#8a7550'
  const at = (t: number): [number, number] => [-span / 2 + t * span, y0 - sag * (1 - (2 * t - 1) ** 2)]
  const parts: Part[] = []
  for (let i = 0; i < n; i++) {
    const [x, y] = at((i + 0.5) / n)
    parts.push(box(`Plank${i}`, x, y, 0, span / n * 0.85, 0.08, width, shade(wood, 0.15), { solid: true }))
  }
  for (const s of [-1, 1]) for (let j = 0; j < ropes; j++) {
    const [xa, ya] = at(j / ropes), [xb, yb] = at((j + 1) / ropes)
    parts.push(beam(`Rope${sideName(s)}${j}`, [xa, ya + 1, s * width / 2], [xb, yb + 1, s * width / 2], 0.05, 0.05, rope))
  }
  for (const s of [-1, 1]) {
    const x = s * (span / 2 + 0.3), tag = sideName(s)
    for (const z of [-1, 1]) parts.push(column(`Tower${tag}${z > 0 ? 'F' : 'B'}`, x, z * (width / 2 + 0.2), 0, y0 + 1.4, 0.3, wood, { solid: true }))
    parts.push(box(`TowerBar${tag}`, x, y0 + 1.3, 0, 0.2, 0.2, width + 0.6, wood))
    parts.push(beam(`Ramp${tag}`, [s * (span / 2 + 2.6), 0.05, 0], [s * span / 2, y0, 0], width, 0.15, wood, { solid: true }))
  }
  return parts
}

/** 亭桥: a humped stone bridge carrying a square pavilion at its crown. */
export function pavilionBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, rise = clamp(span * 0.12, 0.8, 2.5), segments = 8
  const at = (t: number): [number, number] => [-span / 2 + t * span, 0.35 + rise * (1 - (2 * t - 1) ** 2)]
  const parts: Part[] = [box('Water', 0, 0.02, 0, span + 2, 0.04, width + 4, WATER)]
  for (let i = 0; i < segments; i++) {
    const [x0, y0] = at(i / segments), [x1, y1] = at((i + 1) / segments)
    parts.push(beam(`Deck${i}`, [x0, y0, 0], [x1, y1, 0], width, 0.5, shade(STONE, 0.1), { solid: true }))
    for (const s of [-1, 1]) parts.push(beam(`Parapet${sideName(s)}${i}`, [x0, y0 + 0.5, s * (width / 2 - 0.12)], [x1, y1 + 0.5, s * (width / 2 - 0.12)], 0.2, 0.5, BALUSTRADE))
  }
  const size = clamp(width + 0.4, 2.4, 6)
  parts.push(...translateParts(pavilion(withParams(ctx, { width: size, plinth: 0.2 }), 4), 0, 0.35 + rise + 0.25, 0, 'Kiosk'))
  return parts
}

/** 多孔石拱桥: a long stone bridge on several arches with a gentle hump, parapets and ramps. */
export function multiArchBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, n = clamp(Math.round(span / 4), 3, 9), top = clamp(span * 0.04 + 1.6, 1.6, 3), bay = span / n
  const deckAt = (x: number): number => 1 + (top - 1) * (1 - Math.abs(x) / (span / 2))
  const parts: Part[] = [box('Water', 0, 0.02, 0, span + 2, 0.04, width + 6, WATER)]
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + (i + 0.5) * bay, body = atLeast(deckAt(x) - 0.25), arch = atLeast(bay - 0.9)
    parts.push(box(`Body${i}`, x, body / 2, 0, bay, body, width, STONE, { solid: true }))
    for (const s of [-1, 1]) parts.push({ name: `Arch${i}${s > 0 ? 'F' : 'B'}`, shape: 'cylinder', segments: 12, x, y: 0.2, z: s * (width / 2 + 0.02), w: arch, h: 0.04, d: arch, rx: Math.PI / 2, color: DARK })
  }
  for (const s of [-1, 1]) {
    const z = s * (width / 2 - 0.12)
    parts.push(beam(`Deck${sideName(s)}`, [s * span / 2, 1, 0], [0, top, 0], width, 0.5, shade(STONE, 0.08), { solid: true }))
    parts.push(beam(`ParapetL${s > 0 ? 'F' : 'B'}`, [-span / 2, 1.45, z], [0, top + 0.45, z], 0.2, 0.6, BALUSTRADE))
    parts.push(beam(`ParapetR${s > 0 ? 'F' : 'B'}`, [0, top + 0.45, z], [span / 2, 1.45, z], 0.2, 0.6, BALUSTRADE))
    parts.push(beam(`Ramp${sideName(s)}`, [s * (span / 2 + 2.5), 0.05, 0], [s * span / 2, 1, 0], width * 0.9, 0.3, STONE, { solid: true }))
  }
  return parts
}

/** 假山: a garden rockery of stacked rock layers with a pond at its foot, a stepping path and a kiosk on top. */
export function rockery(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, layers = clamp(p.floors + 1, 2, 4), lh = clamp(p.floorHeight * 0.5, 1, 2.2), summit = layers * lh * 0.9
  const parts: Part[] = [box('Pond', w * 0.3, 0.03, d * 0.35, w * 0.5, 0.06, d * 0.35, WATER)]
  for (let j = 0; j < layers; j++) {
    const count = Math.max(1, 5 - j * 2), scale = 1 - j * 0.28
    for (let k = 0; k < count; k++) {
      const a = k * Math.PI * 2 / count + j * 0.7, r = w / 2 * 0.45 * scale
      parts.push({ name: `Rock${j}_${k}`, shape: 'dome', segments: 7, x: Math.sin(a) * r, y: j * lh, z: Math.cos(a) * r * d / w, w: w * 0.42 * scale, h: lh * 1.5, d: d * 0.42 * scale, color: shade(STONE, j % 2 ? 0.08 : -0.08) })
    }
  }
  parts.push(beam('Path', [w / 2 + 0.5, 0, d / 2], [0, summit, 0], 0.8, 0.15, shade(STONE, 0.15)))
  if (p.columns) parts.push(...translateParts(pavilion(withParams(ctx, { width: clamp(w * 0.25, 1.8, 3.2), plinth: 0.2 }), 6), 0, summit, 0, 'Kiosk'))
  return parts
}

/** 月洞门: a garden wall with a round moon gate, a stone rim, lattice windows and a tiled cap. */
export function moonGate(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, t = clamp(p.depth * 0.4, 0.4, 0.8), h = clamp(p.floorHeight, 2.6, 4.5), r = clamp(Math.min(w * 0.3, (h - 0.5) / 2), 0.5, 1.8), cy = r + 0.2
  const bands = 8, band = 2 * r / bands
  const parts: Part[] = [box('Foot', 0, 0.1, 0, w, 0.2, t, p.wall, { solid: true, role: 'wall' }), box('Upper', 0, (cy + r + h) / 2, 0, w, atLeast(h - cy - r), t, p.wall, { solid: true, role: 'wall' })]
  for (let j = 0; j < bands; j++) {
    const ym = cy - r + (j + 0.5) * band, half = Math.sqrt(Math.max(0, r * r - (ym - cy) ** 2)), piece = atLeast(w / 2 - half)
    for (const s of [-1, 1]) parts.push(box(`Band${sideName(s)}${j}`, s * (w / 2 + half) / 2, ym, 0, piece, band + 0.01, t, p.wall, { solid: true, role: 'wall' }))
  }
  for (let k = 0; k < RIM_SEGMENTS; k++) {
    const a = k * Math.PI * 2 / RIM_SEGMENTS
    parts.push(box(`Rim${k}`, Math.sin(a) * r, cy + Math.cos(a) * r, 0, 2 * r * Math.sin(Math.PI / RIM_SEGMENTS) + 0.05, 0.12, t + 0.06, STONE, { rz: -a }))
  }
  if (w / 2 - r > 1) for (const s of [-1, 1]) parts.push(box(`Window${sideName(s)}`, s * (r + (w / 2 - r) / 2), cy, t / 2 + 0.02, clamp((w / 2 - r) * 0.4, 0.2, 1), 0.8, 0.03, p.accent))
  parts.push(...buildRoof(p, p.roof, w + 0.3, t + 0.6, h).parts)
  return parts
}

/** 石舫: a marble boat moored in a pond: a stone hull with a pointed bow, a cabin hall and a bow kiosk. */
export function stoneBoat(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, hull = atLeast(w - 1.2), bowSide = d / Math.SQRT2, kiosk = clamp(d * 0.6, 1.2, 3)
  const cabin = withParams(ctx, { width: atLeast(w * 0.5, 1.5), depth: atLeast(d * 0.7, 1.2), plinth: 0.1, balcony: false, floors: clamp(p.floors, 1, 2) })
  return [
    box('Water', 0, 0.02, 0, w + 4, 0.04, d + 4, WATER),
    box('Hull', 0, 0.5, 0, hull, 1, d, STONE, { solid: true }),
    box('Bow', hull / 2, 0.5, 0, bowSide, 1, bowSide, STONE, { ry: Math.PI / 4, solid: true }),
    ...translateParts(wuxiaHall(cabin, { prefix: 'Cabin', porch: false }).parts, -w * 0.12, 1, 0),
    ...translateParts(openFrame(withParams(ctx, { roof: 'xieshan' }), kiosk, kiosk, 1, clamp(p.floorHeight * 0.8, 2.2, 3), 'Bow'), w * 0.25, 0, 0),
    beam('Gangplank', [0, 0.05, d / 2 + 2], [0, 1, d / 2], 1, 0.1, timber(p)),
  ]
}

/** 花架: a wisteria pergola: post pairs, long beams, rafters, flowering vines and benches. */
export function pergola(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight * 0.85, 2.2, 3.2), n = clamp(Math.round(w / 2.5), 1, 10), rafters = clamp(Math.round(w / 0.6), 2, 40)
  const edge = atLeast(d / 2 - 0.15), parts: Part[] = []
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) parts.push(column(`Post${i}${sideName(s)}`, -w / 2 + i * w / n, s * edge, 0, h, 0.2, p.trim, { solid: true }))
  for (const s of [-1, 1]) {
    parts.push(box(`Beam${sideName(s)}`, 0, h + 0.1, s * edge, w + 0.4, 0.18, 0.15, p.trim))
    parts.push(box(`Bench${sideName(s)}`, 0, 0.45, s * atLeast(d / 2 - 0.5), atLeast(w - 1), 0.1, 0.4, timber(p)))
  }
  for (let k = 0; k < rafters; k++) parts.push(box(`Rafter${k}`, -w / 2 + (k + 0.5) * w / rafters, h + 0.27, 0, 0.1, 0.14, d + 0.6, shade(p.trim, 0.1)))
  for (let k = 0; k < 3; k++) parts.push(box(`Vine${k}`, -w / 3 + k * w / 3, h + 0.45, 0, atLeast(w / 3 - 0.2), 0.25, d + 0.4, k % 2 ? '#6d8f4e' : '#8a6fb0'))
  return parts
}

/** 渡口: a ferry landing: a waiting shed on the shore, a timber jetty, a moored boat with an awning and a signpost. */
export function ferry(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, sw = clamp(w * 0.4, 2, 5), sd = clamp(d * 0.35, 2, 4), wood = timber(p), jetty = d / 4, boatZ = d / 4 + 0.5
  const parts: Part[] = [
    box('Shore', 0, 0.1, -d / 4, w, 0.2, d / 2, '#9d8f72', { solid: true }),
    box('Water', 0, 0.02, d / 4, w + 2, 0.04, d / 2 + 2, WATER),
    ...translateParts(openFrame(ctx, sw, sd, 0.2, clamp(p.floorHeight * 0.9, 2.4, 3.4), 'Shed'), 0, 0, -d / 2 + sd / 2 + 0.3),
    box('Jetty', 0, 0.45, jetty, 1.6, 0.12, d / 2, shade(wood, 0.15), { solid: true }),
  ]
  for (let i = 0; i < 4; i++) parts.push(column(`Pile${i}`, i % 2 ? 0.7 : -0.7, jetty - d / 4 + (Math.floor(i / 2) + 0.5) * d / 4, 0, 0.5, 0.18, wood))
  parts.push(box('Boat', 1.6, 0.25, boatZ, 1.2, 0.4, 3.2, shade(p.trim, -0.4)))
  parts.push({ name: 'BoatAwning', shape: 'cylinder', segments: 10, x: 1.6, y: 0.45, z: boatZ, w: 1.1, h: 1.4, d: 1.1, rx: Math.PI / 2, color: '#8a7550' })
  parts.push(column('Signpost', -w / 2 + 0.6, 0.2, 0.2, 2.2, 0.1, DARK), box('SignBoard', -w / 2 + 0.6, 2, 0.26, 0.9, 0.4, 0.05, shade(wood, 0.25)))
  return parts
}

/** 渔家: a fisher's hut on piles over the water, with a deck, drying nets, a walkway and a boat. */
export function fishingHut(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, lift = 0.9, wood = timber(p)
  const hut = withParams(ctx, { width: atLeast(w * 0.55, 1.5), depth: atLeast(d * 0.55, 1.2), plinth: 0.1, floors: 1, balcony: false, columns: false })
  const parts: Part[] = [box('Water', 0, 0.02, 0, w + 2, 0.04, d + 2, WATER), box('Deck', 0, lift, 0, w, 0.12, d, shade(wood, 0.15), { solid: true })]
  for (const [i, sx, sz] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]] as const) parts.push(column(`Pile${i}`, sx * atLeast(w / 2 - 0.2), sz * atLeast(d / 2 - 0.2), 0, lift, 0.2, wood))
  parts.push(...translateParts(wuxiaHall(hut, { porch: false }).parts, -w * 0.15, lift, -d * 0.15))
  parts.push(box('NetPostL', w / 2 - 1.8, lift + 1, d / 2 - 0.3, 0.1, 2, 0.1, wood), box('NetPostR', w / 2 - 0.2, lift + 1, d / 2 - 0.3, 0.1, 2, 0.1, wood))
  parts.push(box('Net', w / 2 - 1, lift + 1.2, d / 2 - 0.3, 1.5, 1.2, 0.03, '#4c5b45'))
  parts.push(beam('Walkway', [0, 0.05, d / 2 + 2.5], [0, lift, d / 2], 0.9, 0.1, wood), box('Boat', -w / 2 - 0.9, 0.25, 0, 1, 0.4, 2.8, shade(p.trim, -0.4)))
  return parts
}
