import type { BuildContext, Part } from './buildingTypes'
import { beam, box, column, DARK, flyingCorners, ornamentScale, PAPER, railing, rotatePartsY, STONE, translateParts } from './buildingParts'
import { straightEaves } from './buildingEaves'
import { buildRoof, door, GOLD, shade, wuxiaHall } from './buildingBodies'
import { pailou, polygonCorners, tierEave } from './wuxiaBuildings'
import { atLeast, clamp, masonry, PAVING, timber, WATER, withParams } from './wuxiaBuildingsCourt'
import { prop, type PropKind, type PropSpec } from './wuxiaBuildingProps'

/**
 * Third wave of original wuxia classes, part one: earth and cave dwellings, Huizhou and bamboo houses, market
 * stalls, the dragon kiln, Buddhist and Confucian halls, dense-eave and timber pagodas and memorial gates.
 * Every builder is original primitive geometry and stays valid across the whole parameter range.
 */

const LOESS = '#b08a5a'
const SEGMENTS = 16

/** 土楼: a round rammed-earth ring of rooms around a court, gate at the front and a small hall in the middle. */
export function tulou(ctx: BuildContext): Part[] {
  const { p } = ctx, r = atLeast(Math.min(p.width, p.depth) / 2, 1.5), t = clamp(r * 0.18, 0.6, 2.4), h = p.floors * p.floorHeight
  const chord = 2 * r * Math.sin(Math.PI / SEGMENTS), mid = r - t / 2, gate = Math.min(2.6, h - 0.4), rise = clamp(t * p.roofPitch * 0.6, 0.3, 2)
  const parts: Part[] = [{ name: 'Court', shape: 'cylinder', segments: SEGMENTS, x: 0, y: 0.05, z: 0, w: 2 * (r - t), h: 0.1, d: 2 * (r - t), color: PAVING }]
  for (let k = 0; k < SEGMENTS; k++) {
    const a = k * Math.PI * 2 / SEGMENTS, s = Math.sin(a), c = Math.cos(a)
    if (k === 0) parts.push(box('GateLintel', 0, gate + (h - gate) / 2, mid, chord + 0.1, atLeast(h - gate), t, p.wall, { solid: true, role: 'wall' }))
    else parts.push(box(`Ring${k}`, s * mid, h / 2, c * mid, chord + 0.1, h, t, p.wall, { ry: a, solid: true, role: 'wall' }))
    for (let f = 1; f < p.floors; f++) if (k % 2 === 0 && k > 0) parts.push(box(`Window${k}_${f}`, s * (r + 0.02), (f + 0.55) * p.floorHeight, c * (r + 0.02), 0.5, 0.7, 0.06, DARK, { ry: a }))
    parts.push(beam(`Eave${k}`, [s * (r - t - 0.4), h + rise, c * (r - t - 0.4)], [s * (r + 0.8), h - 0.1, c * (r + 0.8)], chord * 1.25, 0.2, p.tile))
  }
  parts.push(...door('Gate', 'double', 0, r - 0.05, 0, 1, shade(p.trim, -0.2)))
  if (r - t > 3) {
    const hall = wuxiaHall(withParams(ctx, { width: (r - t) * 0.9, depth: (r - t) * 0.6, floors: 1, plinth: 0.3, balcony: false, sign: false }), { prefix: 'Hall', porch: false })
    parts.push(...hall.parts)
  }
  return parts
}

/** 窑洞: arched cave rooms dug into a loess bank, with lattice fanlights and a low yard wall. */
export function caveDwelling(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight * 1.3, 3, 6), bankD = atLeast(d * 0.6, 1), front = -d / 2 + bankD
  const count = clamp(Math.round(w / 3.5), 1, 5), spacing = w / count, archW = clamp(spacing * 0.7, 0.6, 3), archH = h * 0.6
  const parts: Part[] = [
    box('Bank', 0, (h + 1) / 2, -d / 2 + bankD / 2, w, h + 1, bankD, LOESS, { solid: true, role: 'wall' }),
    box('Parapet', 0, h + 1.25, front - 0.2, w, 0.5, 0.4, shade(LOESS, -0.1)),
  ]
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + (i + 0.5) * spacing
    parts.push(box(`Facade${i}`, x, archH / 2, front + 0.06, archW, archH, 0.12, p.wall, { role: 'wall' }))
    parts.push({ name: `Arch${i}`, shape: 'cylinder', segments: 12, x, y: archH, z: front + 0.06, w: archW, h: 0.12, d: archW, rx: Math.PI / 2, color: p.wall })
    parts.push(...door(`Door${i}`, 'plain', x, front + 0.13, 0, 0.9, shade(p.trim, -0.2)))
    parts.push(box(`Fanlight${i}`, x, archH * 1.05, front + 0.14, archW * 0.6, archH * 0.25, 0.04, PAPER, { role: 'glow' }))
  }
  const piece = atLeast(w / 2 - 1)
  for (const s of [-1, 1]) parts.push(box(`YardWall${s > 0 ? 'R' : 'L'}`, s * (1 + piece / 2), 0.9, d / 2 - 0.2, piece, 1.8, 0.4, shade(LOESS, 0.1), { solid: true }))
  return parts
}

/** 徽派民居: white walls, dark tiles and stepped horse-head gable walls rising above the roof at both ends. */
export function huizhouHouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, top = p.plinth + p.floors * p.floorHeight
  const parts = wuxiaHall(withParams(ctx, { columns: false, balcony: false }), { porch: false }).parts
  for (const side of [-1, 1]) for (let s = 0; s < 3; s++) {
    const name = `HorseHead${side > 0 ? 'R' : 'L'}${s}`, length = d * (1 - s * 0.3) + 0.6, y = top - 0.4 + s * 0.9 + 0.45
    parts.push(box(name, side * (w / 2 + 0.1), y, 0, 0.3, 0.9, length, p.wall, { solid: s === 0, role: 'wall' }))
    parts.push(box(name + 'Cap', side * (w / 2 + 0.1), y + 0.5, 0, 0.5, 0.12, length + 0.2, p.tile))
  }
  parts.push(box('DoorHood', 0, p.plinth + 2.9, d / 2 + 0.35, 2.2, 0.15, 0.7, p.tile))
  return parts
}

/** 竹楼: a bamboo house on stilts with a front veranda, railing and ladder. */
export function bambooHouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, lift = clamp(p.floorHeight * 0.5, 1, 2.2), bamboo = shade(p.trim, 0.25)
  const parts = translateParts(wuxiaHall(withParams(ctx, { plinth: 0.1, columns: false, balcony: false }), { porch: false }).parts, 0, lift, 0)
  const cols = clamp(Math.round(w / 2), 1, 8), span = w + 0.4
  for (let i = 0; i <= cols; i++) for (const [j, z] of [[0, -d / 2 - 0.2], [1, d / 2 + 1.4]] as const) {
    parts.push(column(`Post${i}_${j}`, -span / 2 + i * span / cols, z, 0, lift, 0.16, bamboo, { solid: true }))
  }
  parts.push(box('Deck', 0, lift - 0.06, 0.6, w + 0.6, 0.12, d + 1.8, shade(bamboo, -0.2), { solid: true }))
  parts.push(...railing('Veranda', [-(w / 2 + 0.3), d / 2 + 1.45], [w / 2 + 0.3, d / 2 + 1.45], lift, 0.9, bamboo, 0.8))
  parts.push(beam('Ladder', [w / 2 + 1.6, 0, d / 2 + 1], [w / 2 + 0.25, lift, d / 2 + 1], 0.6, 0.1, bamboo))
  return parts
}

export type StallOptions = { count: number; goods: readonly PropKind[]; extras: readonly PropSpec[] }

/** Open market stalls side by side: posts, a sloping cloth awning, a counter and goods; count 0 fits the width. */
export function stalls(ctx: BuildContext, o: StallOptions): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, count = o.count || clamp(Math.round(w / 3), 1, 6), sw = w / count
  const ph = clamp(p.floorHeight * 0.8, 2.2, 3.2), wood = timber(p), parts: Part[] = []
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + (i + 0.5) * sw
    for (const [k, z, h] of [[0, -d / 2, ph + 0.5], [1, d / 2, ph]] as const) for (const s of [-1, 1]) {
      parts.push(column(`Post${i}${k}${s > 0 ? 'R' : 'L'}`, x + s * atLeast(sw / 2 - 0.1), z, 0, h, 0.12, wood))
    }
    parts.push(beam(`Awning${i}`, [x, ph + 0.55, -d / 2 - 0.1], [x, ph + 0.05, d / 2 + 0.4], atLeast(sw - 0.1), 0.06, i % 2 ? p.accent : shade(p.accent, 0.3)))
    parts.push(box(`Counter${i}`, x, 0.45, d / 2 - 0.4, atLeast(sw - 0.4), 0.9, 0.5, shade(p.trim, -0.1), { solid: true }))
    parts.push(...prop(o.goods[i % o.goods.length], `Goods${i}`, x, -d / 4, p))
  }
  o.extras.forEach(([kind, u, dz, color], i) => parts.push(...prop(kind, `E${i}${kind}`, u * w / 2, d / 2 + dz, p, color ?? '')))
  return parts
}

/** 龙窑: a dragon kiln, a chain of brick vaults climbing a slope, with firing ports, a flue and a woodpile. */
export function kiln(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, n = clamp(Math.round(w / 2.5), 2, 10), seg = w / n
  const rise = clamp(p.floorHeight * 0.12, 0.2, 0.6), kd = clamp(d * 0.7, 1, 3.5), brick = shade(p.wall, -0.25), parts: Part[] = []
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * seg, y0 = i * rise
    parts.push(box(`Mound${i}`, x, (y0 + 0.2) / 2, 0, seg + 0.02, y0 + 0.2, kd + 0.6, shade(p.wall, -0.4), { solid: true }))
    parts.push({ name: `Vault${i}`, shape: 'cylinder', segments: 12, x, y: y0 + 0.2, z: 0, w: kd, h: seg + 0.05, d: kd, rz: Math.PI / 2, color: brick, solid: true })
    parts.push(box(`Port${i}`, x, y0 + 0.35, kd / 2 + 0.02, 0.3, 0.3, 0.05, '#e2672c', { role: 'glow' }))
  }
  parts.push(column('Flue', w / 2 + 0.4, 0, n * rise, clamp(p.floorHeight * 1.2, 2.5, 6), 0.8, masonry(p), { solid: true }))
  parts.push(box('Mouth', -w / 2 - 0.1, 0.4, 0, 0.2, 0.7, 0.8, DARK))
  parts.push(...prop('woodpile', 'Wood', -w / 2 - 1.2, d / 2 + 0.6, p))
  return parts
}

/** 大雄宝殿: a great Buddha hall on a balustraded stone terrace with a front stair, censer and stone lanterns. */
export function buddhaHall(ctx: BuildContext): Part[] {
  const { p } = ctx, h = clamp(p.plinth * 1.5 + 0.6, 0.8, 3), tw = p.width + 4, td = p.depth + 4, stairEnd = td / 2 + h * 1.6, rail = '#d9d4c7'
  const parts: Part[] = [box('Terrace', 0, h / 2, 0, tw, h, td, STONE, { solid: true })]
  parts.push(...railing('BalusL', [-tw / 2, -td / 2], [-tw / 2, td / 2], h, 0.7, rail, 1), ...railing('BalusR', [tw / 2, -td / 2], [tw / 2, td / 2], h, 0.7, rail, 1))
  parts.push(...railing('BalusB', [-tw / 2, -td / 2], [tw / 2, -td / 2], h, 0.7, rail, 1))
  for (const s of [-1, 1]) parts.push(...railing(`BalusF${s > 0 ? 'R' : 'L'}`, [s * tw / 2, td / 2], [s * 1.8, td / 2], h, 0.7, rail, 1))
  parts.push(beam('Stair', [0, 0, stairEnd], [0, h, td / 2], 3, 0.2, STONE, { solid: true }))
  parts.push(...translateParts(wuxiaHall(withParams(ctx, { balcony: false }), { bays: 7 }).parts, 0, h, 0))
  parts.push(...prop('censer', 'Censer', 0, stairEnd + 1.6, p), ...prop('lantern', 'LanternL', -2.4, stairEnd + 1, p), ...prop('lantern', 'LanternR', 2.4, stairEnd + 1, p))
  return parts
}

/** 棂星门: stone posts with cloud caps, lintels and lattice gates, the ceremonial gate of a Confucian temple. */
export function lingxingGate(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, n = clamp(Math.round(w / 3), 1, 6), bay = w / n, postH = clamp(p.floorHeight * 1.4, 3, 7), parts: Part[] = []
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + i * bay
    parts.push(box(`Post${i}`, x, postH / 2, 0, 0.45, postH, 0.45, STONE, { solid: true }))
    parts.push({ name: `Cloud${i}`, shape: 'cylinder', segments: 8, top: 0.7, x, y: postH + 0.3, z: 0, w: 0.8, h: 0.6, d: 0.8, color: shade(STONE, 0.1) })
  }
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * bay
    parts.push(box(`Lintel${i}`, x, postH * 0.8, 0, atLeast(bay - 0.45), 0.3, 0.3, p.accent))
    parts.push(box(`Gate${i}`, x, postH * 0.38, 0, atLeast(bay - 0.6), postH * 0.62, 0.08, p.trim))
    parts.push(box(`GateBar${i}`, x, postH * 0.5, 0.05, atLeast(bay - 0.6), 0.08, 0.04, DARK))
  }
  return parts
}

/** 文庙: a Confucian temple with its hall at the back, a paved court, a half-moon pond with a bridge and a lattice gate. */
export function confucianTemple(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, hallD = clamp(d * 0.35, 2, 7), hallW = clamp(w * 0.7, 2, w), pondZ = d / 2 - 3, pondW = clamp(w * 0.5, 1, 8)
  const hall = wuxiaHall(withParams(ctx, { depth: hallD, width: hallW, balcony: false }), { bays: 5 }).parts
  return [
    box('Court', 0, 0.05, d * 0.1, atLeast(w - 0.8), 0.1, atLeast(d * 0.5), PAVING),
    ...translateParts(hall, 0, 0, -d / 2 + hallD / 2 + p.plinth),
    { name: 'PondRim', shape: 'cylinder', segments: 16, x: 0, y: 0.1, z: pondZ, w: pondW + 0.4, h: 0.2, d: 2.8, color: STONE },
    { name: 'PondWater', shape: 'cylinder', segments: 16, x: 0, y: 0.21, z: pondZ, w: pondW, h: 0.04, d: 2.4, color: WATER },
    beam('PondBridgeA', [0, 0.2, pondZ - 1.6], [0, 0.7, pondZ], 1.4, 0.2, STONE), beam('PondBridgeB', [0, 0.7, pondZ], [0, 0.2, pondZ + 1.6], 1.4, 0.2, STONE),
    ...translateParts(lingxingGate(withParams(ctx, { width: clamp(w * 0.6, 2, 14) })), 0, 0, d / 2 - 0.4, 'Lingxing'),
  ]
}

/** 经幢: an octagonal stone dharani pillar of stacked shafts and canopies on a lotus base. */
export function dharaniPillar(ctx: BuildContext): Part[] {
  const { p } = ctx, s = clamp(p.width * 0.3, 0.5, 2), n = clamp(p.floors + 2, 3, 8), sh = clamp(p.floorHeight * 0.45, 1, 2.2), stone = shade(STONE, 0.05)
  const parts: Part[] = [
    { name: 'Base', shape: 'cylinder', segments: 8, x: 0, y: 0.4, z: 0, w: s * 2.2, h: 0.8, d: s * 2.2, color: STONE, solid: true },
    { name: 'Lotus', shape: 'cylinder', segments: 8, top: 1.2, x: 0, y: 1, z: 0, w: s * 1.6, h: 0.4, d: s * 1.6, color: stone },
  ]
  let y = 1.2
  for (let i = 0; i < n; i++) {
    const k = 1 - i * 0.06
    parts.push({ name: `Shaft${i}`, shape: 'cylinder', segments: 8, x: 0, y: y + sh / 2, z: 0, w: s * k, h: sh, d: s * k, color: stone, solid: i === 0 })
    parts.push({ name: `Canopy${i}`, shape: 'cylinder', segments: 8, top: 0.6, x: 0, y: y + sh + 0.12, z: 0, w: s * 1.6 * k, h: 0.25, d: s * 1.6 * k, color: shade(STONE, -0.1) })
    y += sh + 0.25
  }
  parts.push({ name: 'Pearl', shape: 'dome', segments: 8, x: 0, y, z: 0, w: s * 0.6 + 0.2, h: s * 0.6 + 0.2, d: s * 0.6 + 0.2, color: GOLD })
  return parts
}

/** 密檐塔: a square dense-eave pagoda, one tall storey and many closely stacked eaves. */
export function densePagoda(ctx: BuildContext): Part[] {
  const { p } = ctx, base = Math.max(0.8, p.plinth * 1.5), h1 = p.floorHeight * 1.6, n = clamp(p.floors + 6, 7, 15)
  let size = p.width, y = base + h1
  const parts: Part[] = [
    { name: 'Plinth', shape: 'cylinder', segments: 4, x: 0, y: base / 2, z: 0, w: (size + 2) * Math.SQRT2, h: base, d: (size + 2) * Math.SQRT2, ry: Math.PI / 4, color: STONE, solid: true },
    { name: 'Tier0', shape: 'cylinder', segments: 4, top: 0.96, x: 0, y: base + h1 / 2, z: 0, w: size * Math.SQRT2, h: h1, d: size * Math.SQRT2, ry: Math.PI / 4, color: p.wall, role: 'wall', solid: true },
    box('Doorway', 0, base + h1 * 0.3, size * 0.49, size * 0.25, h1 * 0.55, 0.08, DARK),
  ]
  for (let i = 0; i < n; i++) {
    const ring = size + 1.2
    parts.push(...straightEaves([{ name: `Eave${i}`, shape: 'cylinder', segments: 4, top: size / ring, x: 0, y: y + 0.15, z: 0, w: ring * Math.SQRT2, h: 0.3, d: ring * Math.SQRT2, ry: Math.PI / 4, color: p.tile }]))
    // The ring is a square turned 45° (corners on the axes, `size` from the centre); its sides lie 0.6 × √2 inside the rim.
    parts.push(tierEave(`Eave${i}Curve`, polygonCorners(4, size, size, 0), y + 0.3, 0.6 * Math.SQRT2, p, ornamentScale(size) * 0.6, false))
    size *= 0.95
    parts.push({ name: `Band${i}`, shape: 'cylinder', segments: 4, x: 0, y: y + 0.525, z: 0, w: size * 0.92 * Math.SQRT2, h: 0.45, d: size * 0.92 * Math.SQRT2, ry: Math.PI / 4, color: p.wall })
    y += 0.75
  }
  const top = buildRoof(p, 'cuanjian', size, size, y, 'Top', 4)
  parts.push(...top.parts)
  for (let i = 0; i < 3; i++) parts.push({ name: `SpireRing${i}`, shape: 'cylinder', segments: 8, x: 0, y: top.top + 0.2 + i * 0.35, z: 0, w: 0.6 - i * 0.12, h: 0.12, d: 0.6 - i * 0.12, color: GOLD })
  return parts
}

/** 木塔: an octagonal timber pagoda; every tier has a balcony deck, rail, corner columns and an upturned eave. */
export function woodPagoda(ctx: BuildContext): Part[] {
  const { p } = ctx, tiers = clamp(p.floors, 3, 6), base = Math.max(0.6, p.plinth), spin = Math.PI / 8, th = p.floorHeight * 0.9
  const parts: Part[] = [{ name: 'Plinth', shape: 'cylinder', segments: 8, x: 0, y: base / 2, z: 0, w: p.width + 2, h: base, d: p.width + 2, ry: spin, color: STONE, solid: true }]
  let size = p.width, y = base
  for (let i = 0; i < tiers; i++) {
    const deck = size + 1.2
    parts.push({ name: `Deck${i}`, shape: 'cylinder', segments: 8, x: 0, y: y + 0.08, z: 0, w: deck, h: 0.15, d: deck, ry: spin, color: shade(p.trim, -0.2), solid: i === 0 })
    parts.push({ name: `Tier${i}`, shape: 'cylinder', segments: 8, top: 0.97, x: 0, y: y + th / 2, z: 0, w: size, h: th, d: size, ry: spin, color: p.wall, role: 'wall', solid: i === 0 })
    parts.push({ name: `Rail${i}`, shape: 'cylinder', segments: 8, x: 0, y: y + 0.95, z: 0, w: deck - 0.1, h: 0.08, d: deck - 0.1, ry: spin, color: p.trim })
    polygonCorners(8, deck / 2 - 0.15, deck / 2 - 0.15, spin).forEach(([x, z], k) => parts.push(column(`Column${i}_${k}`, x, z, y + 0.15, th - 0.15, 0.18, p.trim)))
    const flare = 0.9 + p.eaveCurve * 0.5, ring = size + 2 * flare, scale = ornamentScale(size) * 0.8
    parts.push(...straightEaves([
      { name: `Eave${i}`, shape: 'cylinder', segments: 8, top: size / ring, x: 0, y: y + th + 0.18, z: 0, w: ring, h: 0.36, d: ring, ry: spin, color: p.tile },
      ...flyingCorners(`Eave${i}`, polygonCorners(8, ring / 2, ring / 2, spin), y + th, p.eaveCurve, p.tile, scale),
    ]), tierEave(`Eave${i}Curve`, polygonCorners(8, size / 2, size / 2, spin), y + th + 0.36, flare, p, scale))
    size *= 0.9
    y += th + 0.36
  }
  parts.push(...rotatePartsY(buildRoof(p, 'cuanjian', size, size, y, 'Top', 8).parts, spin))
  return parts
}

/** Drum-shaped stones (抱鼓石) braced against both faces of each post at the given x positions. */
function drumStones(xs: readonly number[]): Part[] {
  return xs.flatMap((x, i) => [-1, 1].map(s => ({
    name: `DrumStone${i}${s > 0 ? 'F' : 'B'}`, shape: 'cylinder' as const, segments: 10, x, y: 0.75, z: s * 0.95, w: 0.9, h: 0.3, d: 0.9, rz: Math.PI / 2, color: shade(STONE, 0.08),
  })))
}

const GRAND_RAISE = [0, 0.25, 0.5, 0.25, 0] as const

/** 五间六柱牌楼: a grand five-bay archway with stepped roofs, a plaque and drum stones. */
export function grandPailou(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, bays = GRAND_RAISE.length, bay = w / bays, height = p.floorHeight * 1.6, post = p.columns ? p.trim : STONE
  const parts: Part[] = []
  for (let i = 0; i <= bays; i++) parts.push(box(`Post${i}`, -w / 2 + i * bay, height / 2, 0, 0.55, height, 0.55, post, { solid: true }))
  parts.push(box('BeamLower', 0, height * 0.66, 0, w + 0.4, 0.35, 0.4, p.accent), box('BeamUpper', 0, height * 0.86, 0, w + 0.4, 0.4, 0.42, p.accent))
  if (p.sign) parts.push(box('PlaqueFrame', 0, height * 0.76, 0.22, Math.min(2.4, bay * 0.8), 0.7, 0.06, GOLD), box('Plaque', 0, height * 0.76, 0.26, Math.min(2.1, bay * 0.7), 0.5, 0.06, DARK))
  const bayParams = withParams(ctx, { overhang: 0.35 }).p, kind = p.roof === 'cuanjian' ? 'wudian' : p.roof
  GRAND_RAISE.forEach((raise, i) => {
    const r = buildRoof(bayParams, kind, bay - 0.2 + raise, 0.9, height + raise, `Bay${i}`)
    parts.push(...translateParts(r.parts, -w / 2 + (i + 0.5) * bay, 0, 0))
  })
  parts.push(...drumStones(Array.from({ length: bays + 1 }, (_, i) => -w / 2 + i * bay)))
  return parts
}

/** 石牌坊: an all-stone memorial archway (the pailou in stone colours) with drum stones at every post. */
export function stonePailou(ctx: BuildContext): Part[] {
  const w = ctx.p.width, bays = w >= 8 ? 3 : 1
  return [...pailou(ctx), ...drumStones(Array.from({ length: bays + 1 }, (_, i) => -w / 2 + i * w / bays))]
}

/** 照壁: a freestanding spirit screen wall on a stone base, with framed panels, a medallion and a tiled cap. */
export function screenWall(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, t = clamp(p.depth * 0.4, 0.5, 1.2), h = clamp(p.floorHeight * 1.1, 2.6, 5.5), mid = 0.8 + h * 0.5
  const medallion = Math.min(h * 0.45, w * 0.4)
  return [
    box('Base', 0, 0.4, 0, w + 0.4, 0.8, t + 0.3, STONE, { solid: true }),
    box('Wall', 0, 0.8 + h / 2, 0, w, h, t, p.wall, { solid: true, role: 'wall' }),
    box('PanelF', 0, mid, t / 2 + 0.02, atLeast(w * 0.6), h * 0.6, 0.04, p.accent), box('PanelB', 0, mid, -t / 2 - 0.02, atLeast(w * 0.6), h * 0.6, 0.04, p.accent),
    { name: 'Medallion', shape: 'cylinder', segments: 12, x: 0, y: mid, z: t / 2 + 0.05, w: medallion, h: 0.04, d: medallion, rx: Math.PI / 2, color: GOLD },
    ...buildRoof(p, p.roof, w + 0.2, t + 0.6, 0.8 + h).parts,
  ]
}
