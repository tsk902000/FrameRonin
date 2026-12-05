import type { BuildContext, BuildParams, DoorStyle, Part, RoofKind } from './buildingTypes'
import { beam, box, column, DARK, eaveSkirt, flyingCorners, GLASS, lantern, ornamentScale, PAPER, railing, rectangle, roof, STONE, upturnedEave, type RoofResult } from './buildingParts'
import { straightEaves } from './buildingEaves'

export type Body = { parts: Part[]; top: number }
export const GOLD = '#c9a13b'
const STEP = '#b3ada1'

export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const channels = [n >> 16, (n >> 8) & 255, n & 255].map(c => Math.round(Math.max(0, Math.min(255, amount < 0 ? c * (1 + amount) : c + (255 - c) * amount))))
  return '#' + channels.map(c => c.toString(16).padStart(2, '0')).join('')
}

export function buildRoof(p: BuildParams, kind: RoofKind, w: number, d: number, y: number, prefix = '', sides?: number): RoofResult {
  return roof({ kind, w, d, y, pitch: p.roofPitch, overhang: p.overhang, curve: p.eaveCurve, tile: p.tile, ridge: shade(p.tile, -0.3), gable: p.wall, accent: p.accent, prefix, sides })
}

export function door(prefix: string, style: DoorStyle, x: number, z: number, y0: number, scale: number, color: string): Part[] {
  switch (style) {
    case 'double': return [
      box(prefix + 'DoorFrame', x, y0 + 1.15 * scale, z - 0.02, 1.9 * scale, 2.4 * scale, 0.12, shade(color, -0.35)),
      box(prefix + 'DoorLeft', x - 0.42 * scale, y0 + 1.1 * scale, z + 0.03, 0.8 * scale, 2.2 * scale, 0.12, color),
      box(prefix + 'DoorRight', x + 0.42 * scale, y0 + 1.1 * scale, z + 0.03, 0.8 * scale, 2.2 * scale, 0.12, color),
    ]
    case 'arched': return [
      box(prefix + 'Door', x, y0 + 0.85 * scale, z, 1.2 * scale, 1.7 * scale, 0.14, color),
      { name: prefix + 'DoorArch', shape: 'cylinder', segments: 12, x, y: y0 + 1.7 * scale, z, w: 1.2 * scale, h: 0.14, d: 1.2 * scale, rx: Math.PI / 2, color },
    ]
    case 'open': return [box(prefix + 'Opening', x, y0 + 1.1 * scale, z, 2.6 * scale, 2.2 * scale, 0.12, DARK)]
    case 'garage': return [
      box(prefix + 'GarageDoor', x, y0 + 1.3 * scale, z, 3 * scale, 2.6 * scale, 0.12, color),
      ...[0.5, 1, 1.5, 2].map((t, i) => box(`${prefix}GarageRib${i}`, x, y0 + t * scale, z + 0.07, 3 * scale, 0.06, 0.05, shade(color, -0.3))),
    ]
    default: return [box(prefix + 'Door', x, y0 + 1 * scale, z, 1.1 * scale, 2 * scale, 0.14, color)]
  }
}

type Side = 'front' | 'back' | 'left' | 'right'

/** Evenly spaced windows on one facade; `avoid` keeps a clear gap around the door. */
export function windowsOn(prefix: string, side: Side, w: number, d: number, y: number, count: number, size: [number, number], color: string, avoid = 0): Part[] {
  const along = side === 'front' || side === 'back' ? w : d
  const across = side === 'front' || side === 'back'
  const parts: Part[] = []
  const width = Math.min(size[0], along / Math.max(1, count) - 0.3)
  if (width < 0.2) return parts
  for (let i = 0; i < count; i++) {
    const t = -along / 2 + (i + 0.5) * along / count
    if (avoid && Math.abs(t) < avoid + width / 2) continue
    const [x, z] = side === 'front' ? [t, d / 2 + 0.05] : side === 'back' ? [t, -d / 2 - 0.05] : side === 'right' ? [w / 2 + 0.05, t] : [-w / 2 - 0.05, t]
    parts.push(box(`${prefix}Window${side}${i}`, x, y, z, across ? width : 0.1, size[1], across ? 0.1 : width, color, { role: 'glow' }))
  }
  return parts
}

function plinth(prefix: string, w: number, d: number, height: number): Part[] {
  if (height < 0.05) return []
  const parts = [box(prefix + 'Plinth', 0, height / 2, 0, w + 1.2, height, d + 1.2, STONE, { solid: true })]
  const steps = Math.ceil(height / 0.2)
  for (let i = 0; i < steps; i++) {
    const h = height * (steps - i) / steps
    parts.push(box(`${prefix}Step${i}`, 0, h / 2, d / 2 + 0.6 + 0.35 * (i + 0.5), 2.6, h, 0.35, STEP, { solid: true }))
  }
  return parts
}

function bayCount(width: number, preferred?: number): number {
  const n = preferred ?? Math.round(width / 3.2)
  const odd = n % 2 ? n : n + 1
  return Math.max(3, Math.min(9, odd))
}

type Storey = { prefix: string; w: number; d: number; y: number; fh: number; index: number; porch: number; bays: number }

function storey(p: BuildParams, s: Storey, ground: boolean, openFront: boolean): Part[] {
  const { prefix, w, d, y, fh, index: f, porch, bays } = s
  const parts: Part[] = [box(`${prefix}Walls${f}`, 0, y + fh / 2, -porch / 2, w, fh, d - porch, p.wall, { solid: true, role: 'wall' })]
  const face = d / 2 - porch, bw = (w - 0.3) / bays, line = d / 2 - 0.2
  if (p.columns) for (let k = 0; k <= bays; k++) parts.push(column(`${prefix}Column${f}_${k}`, -w / 2 + 0.15 + k * bw, line, y, fh, 0.34, p.trim))
  if (p.columns) parts.push(box(`${prefix}Beam${f}`, 0, y + fh - 0.16, line, w, 0.32, 0.26, p.accent))
  const centre = Math.floor(bays / 2)
  for (let k = 0; k < bays; k++) {
    const x = -w / 2 + 0.15 + (k + 0.5) * bw
    if (ground && k === centre) parts.push(...door(prefix, openFront ? 'open' : p.door === 'plain' ? 'double' : p.door, x, face + 0.06, y, Math.min(1, fh / 2.8), shade(p.trim, -0.25)))
    else if (p.windows > 0 && (!openFront || !ground)) parts.push(box(`${prefix}Lattice${f}_${k}`, x, y + fh * 0.58, face + 0.05, bw * 0.62, fh * 0.42 * p.windowSize, 0.1, PAPER, { role: 'glow' }))
    else if (openFront && ground) parts.push(box(`${prefix}Counter${k}`, x, y + 0.5, face + 0.3, bw * 0.9, 1, 0.5, shade(p.trim, -0.2), { solid: true }))
  }
  const side = Math.min(p.windows, Math.max(1, Math.round(d / 2.6)))
  const size: [number, number] = [0.8 * p.windowSize, fh * 0.38 * p.windowSize]
  parts.push(...windowsOn(`${prefix}F${f}`, 'left', w, d, y + fh * 0.58, side, size, PAPER), ...windowsOn(`${prefix}F${f}`, 'right', w, d, y + fh * 0.58, side, size, PAPER))
  return parts
}

function balcony(p: BuildParams, prefix: string, outer: { w: number; d: number }, inner: { d: number }, y: number): Part[] {
  const front = outer.d / 2 + 0.9, back = inner.d / 2 - 0.05
  const w = outer.w - 0.4
  const parts: Part[] = [box(prefix + 'Balcony', 0, y + 0.08, (front + back) / 2, w, 0.16, front - back, shade(p.trim, -0.2), { solid: true })]
  parts.push(...railing(prefix + 'BalconyFront', [-w / 2, front - 0.06], [w / 2, front - 0.06], y + 0.16, 0.95, p.trim))
  for (const x of [-w / 2 + 0.6, 0, w / 2 - 0.6]) parts.push(beam(`${prefix}BalconyBrace${x.toFixed(1)}`, [x, y - 0.9, outer.d / 2], [x, y - 0.02, front - 0.2], 0.14, 0.14, shade(p.trim, -0.3)))
  if (p.lanterns) for (const side of [-1, 1]) parts.push(...lantern(`${prefix}BalconyLantern${side > 0 ? 'R' : 'L'}`, side * (w / 2 - 0.3), y + 2.1, front - 0.1))
  return parts
}

/** Smallest storey width and depth (m) a wuxia hall shrinks to as it steps in floor by floor. */
const MIN_STOREY = 1.2

export type HallOptions = { prefix?: string; porch?: boolean; bays?: number; banner?: boolean; openFront?: boolean; sides?: number; roof?: RoofKind }

/** Chinese timber hall: raised plinth, red columns, lattice windows, waist eaves, optional balcony and upturned roof. */
export function wuxiaHall(ctx: BuildContext, o: HallOptions = {}): Body {
  const p = ctx.p, pre = o.prefix ?? '', fh = p.floorHeight
  const parts: Part[] = plinth(pre, p.width, p.depth, p.plinth)
  let w = p.width, d = p.depth, y = p.plinth
  const bays = bayCount(w, o.bays)
  for (let f = 0; f < p.floors; f++) {
    const porch = f === 0 && o.porch !== false && p.columns ? 0.8 : 0
    parts.push(...storey(p, { prefix: pre, w, d, y, fh, index: f, porch, bays }, f === 0, !!o.openFront))
    if (f === p.floors - 1) break
    const withBalcony = f === 0 && p.balcony
    const waist = eaveSkirt(`${pre}Waist${f}`, w, d, y + fh + 0.05, 0.85, p.tile)
    parts.push(...waist.filter(part => !(withBalcony && part.name.endsWith('EaveFront'))))
    parts.push(box(`${pre}FloorBand${f}`, 0, y + fh + 0.12, 0, w + 0.1, 0.24, d + 0.1, shade(p.trim, -0.2)))
    if (withBalcony) parts.push(...balcony(p, pre, { w, d }, { d: d - 0.6 }, y + fh))
    y += fh; w = Math.max(MIN_STOREY, w - 0.6); d = Math.max(MIN_STOREY, d - 0.6)
  }
  y += fh
  if (p.columns) for (let k = 0; k <= bays; k++) parts.push(box(`${pre}Bracket${k}`, -w / 2 + 0.15 + k * (w - 0.3) / bays, y + 0.13, d / 2 - 0.2, 0.34, 0.26, 0.5, GOLD))
  let roofW = w, roofD = d, roofY = y + (p.columns ? 0.26 : 0)
  if (p.doubleEave) {
    const lower = { y: roofY + 0.05, flare: 1.0, curve: p.eaveCurve * 0.7, scale: ornamentScale(Math.min(w, d)), color: p.tile, upturn: p.eaveCurve > 0 }
    parts.push(...straightEaves([
      ...eaveSkirt(pre + 'Lower', w, d, lower.y, lower.flare, p.tile),
      ...flyingCorners(pre + 'Lower', [[w / 2 + 1, d / 2 + 1], [-w / 2 - 1, d / 2 + 1], [w / 2 + 1, -d / 2 - 1], [-w / 2 - 1, -d / 2 - 1]], roofY - 0.27, lower.curve, p.tile, lower.scale),
    ]), upturnedEave(pre + 'LowerEaveCurve', rectangle(w, d), true, lower))
    roofW = Math.max(MIN_STOREY, w - 1); roofD = Math.max(MIN_STOREY, d - 1)
    parts.push(box(pre + 'Clerestory', 0, roofY + 0.6, 0, roofW, 1.2, roofD, p.wall, { role: 'wall' }))
    roofY += 1.2
  }
  const top = buildRoof(p, o.roof ?? p.roof, roofW + 0.3, roofD + 0.3, roofY, pre, o.sides)
  parts.push(...top.parts, ...hallDecor(p, pre, !!o.banner))
  return { parts, top: top.top }
}

function hallDecor(p: BuildParams, pre: string, banner: boolean): Part[] {
  const parts: Part[] = []
  const front = p.depth / 2, beamY = p.plinth + p.floorHeight
  if (p.sign) parts.push(
    box(pre + 'SignFrame', 0, beamY - 0.55, front + 0.02, 2.1, 0.75, 0.06, GOLD),
    box(pre + 'Signboard', 0, beamY - 0.55, front + 0.07, 1.8, 0.55, 0.06, DARK),
  )
  if (banner) parts.push(
    box(pre + 'BannerPole', p.width / 2 + 0.7, p.plinth + 2.2, front + 0.4, 0.1, 4.4, 0.1, DARK),
    box(pre + 'Banner', p.width / 2 + 0.7, p.plinth + 3.4, front + 0.85, 0.04, 1.5, 0.8, '#b8402f'),
  )
  if (p.lanterns) for (const side of [-1, 1]) parts.push(...lantern(`${pre}Lantern${side > 0 ? 'R' : 'L'}`, side * (p.width / 2 - 0.5), beamY - 0.8, front - 0.1))
  return parts
}

export type HouseOptions = { storefront?: boolean; awning?: boolean; arcade?: boolean; cornice?: boolean; timber?: boolean; patches?: boolean }

/** Western-style house used by the forest, city, desert and wasteland styles. */
export function westernHouse(ctx: BuildContext, o: HouseOptions = {}): Body {
  const { p } = ctx
  const w = p.width, d = p.depth, fh = p.floorHeight, base = Math.max(0.15, p.plinth), height = p.floors * fh
  const parts: Part[] = [
    box('Foundation', 0, base / 2, 0, w + 0.4, base, d + 0.4, STONE, { solid: true }),
    box('Walls', 0, base + height / 2, 0, w, height, d, p.wall, { solid: true, role: 'wall' }),
  ]
  const size: [number, number] = [0.85 * p.windowSize, 1.05 * p.windowSize]
  for (let f = 0; f < p.floors; f++) {
    const y = base + f * fh
    if (f > 0 || o.timber) parts.push(box(`FloorBand${f}`, 0, y + 0.1, 0, w + 0.12, 0.2, d + 0.12, p.trim))
    if (o.timber) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(`Post${f}_${sx}_${sz}`, sx * w / 2, y + fh / 2, sz * d / 2, 0.3, fh, 0.3, p.trim))
    const wy = y + fh * 0.56
    if (f === 0 && o.storefront) parts.push(box('Storefront', -w * 0.15, y + fh * 0.45, d / 2 + 0.05, w * 0.55, fh * 0.6, 0.1, GLASS, { role: 'glow' }))
    else parts.push(...windowsOn(`F${f}`, 'front', w, d, wy, p.windows, size, GLASS, f === 0 ? 0.9 : 0))
    parts.push(...windowsOn(`F${f}`, 'back', w, d, wy, p.windows, size, GLASS))
    const side = p.windows ? Math.max(1, Math.round(p.windows * d / w)) : 0
    parts.push(...windowsOn(`F${f}`, 'left', w, d, wy, side, size, GLASS), ...windowsOn(`F${f}`, 'right', w, d, wy, side, size, GLASS))
  }
  parts.push(...door('', p.door, o.storefront ? w * 0.3 : 0, d / 2 + 0.07, base, Math.min(1, fh / 2.7), shade(p.trim, -0.15)))
  parts.push(...houseExtras(ctx, o, base, height))
  const top = buildRoof(p, p.roof, w, d, base + height)
  parts.push(...top.parts)
  if (p.chimney && !['flat', 'dome'].includes(p.roof)) {
    const y0 = base + height, y1 = top.top + 0.5
    parts.push(box('Chimney', (ctx.rand() < 0.5 ? -1 : 1) * w * 0.28, (y0 + y1) / 2, -d * 0.18, 0.65, y1 - y0, 0.65, shade(p.wall, -0.35)))
  }
  return { parts, top: top.top }
}

function houseExtras(ctx: BuildContext, o: HouseOptions, base: number, height: number): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, fh = p.floorHeight
  const parts: Part[] = []
  if (p.balcony && p.floors >= 2) {
    const y = base + fh, bw = Math.min(w - 0.6, 4.5)
    parts.push(box('Balcony', 0, y + 0.07, d / 2 + 0.6, bw, 0.14, 1.2, shade(p.trim, -0.1), { solid: true }))
    parts.push(...railing('BalconyRail', [-bw / 2, d / 2 + 1.15], [bw / 2, d / 2 + 1.15], y + 0.14, 0.9, p.trim))
  }
  if (o.awning) parts.push(beam('Awning', [0, base + fh * 0.93, d / 2], [0, base + fh * 0.7, d / 2 + 1.5], Math.min(w - 0.3, 5), 0.08, p.accent))
  if (o.cornice) parts.push(box('Cornice', 0, base + height - 0.15, 0, w + 0.3, 0.3, d + 0.3, p.trim))
  if (o.arcade) {
    const n = Math.max(3, Math.round(w / 2)), span = w / n
    for (let i = 0; i <= n; i++) parts.push(column(`ArcadeColumn${i}`, -w / 2 + i * span, d / 2 + 1.4, base, fh * 0.75, 0.3, p.wall))
    for (let i = 0; i < n; i++) parts.push({ name: `Arch${i}`, shape: 'cylinder', segments: 12, x: -w / 2 + (i + 0.5) * span, y: base + fh * 0.75, z: d / 2 + 1.4, w: span - 0.3, h: 0.3, d: span - 0.3, rx: Math.PI / 2, color: shade(p.wall, -0.08) })
    parts.push(box('ArcadeRoof', 0, base + fh - 0.15, d / 2 + 0.75, w + 0.2, 0.3, 1.6, p.wall))
  }
  if (p.sign) parts.push(o.storefront
    ? box('SignBand', 0, base + fh - 0.35, d / 2 + 0.1, w * 0.85, 0.55, 0.1, p.accent)
    : box('Sign', 0, base + Math.min(fh, 2.9) * 0.93, d / 2 + 0.12, 1.6, 0.45, 0.08, p.accent))
  if (p.lanterns) for (const side of [-1, 1]) parts.push(box(`WallLamp${side > 0 ? 'R' : 'L'}`, side * 0.95, base + 2.1, d / 2 + 0.14, 0.22, 0.32, 0.22, GLASS, { role: 'glow' }))
  if (o.patches) for (let i = 0; i < 4; i++) {
    const r = ctx.rand
    parts.push(box(`Patch${i}`, (r() - 0.5) * (w - 1.2), base + 0.6 + r() * (height - 1.2), d / 2 + 0.04, 0.6 + r(), 0.5 + r() * 0.8, 0.06, shade(p.wall, r() < 0.5 ? -0.3 : -0.15)))
  }
  return parts
}
