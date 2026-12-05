import type { Part, RoofKind } from './buildingTypes'
import { curvedEave, straightEaves } from './buildingEaves'

type Extra = Omit<Partial<Part>, 'name' | 'x' | 'y' | 'z' | 'w' | 'h' | 'd' | 'color'>
type Point = readonly [number, number, number]

export const STONE = '#9b968b'
export const DARK = '#2b2420'
export const GLASS = '#e9c97f'
export const PAPER = '#f0deb0'
export const LANTERN = '#d6452f'

export function box(name: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string, extra: Extra = {}): Part {
  return { name, x, y, z, w, h, d, color, ...extra }
}

/** Box whose local z runs from a to b; `width` is horizontal across, `thickness` is the remaining axis. */
export function beam(name: string, a: Point, b: Point, width: number, thickness: number, color: string, extra: Extra = {}): Part {
  const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2]
  const length = Math.hypot(vx, vy, vz)
  return {
    name, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2,
    w: width, h: thickness, d: length, color,
    ry: Math.atan2(vx, vz), rx: -Math.atan2(vy, Math.hypot(vx, vz)), ...extra,
  }
}

export function column(name: string, x: number, z: number, y0: number, height: number, diameter: number, color: string, extra: Extra = {}): Part {
  return { name, shape: 'cylinder', x, y: y0 + height / 2, z, w: diameter, h: height, d: diameter, color, segments: 8, ...extra }
}

/** Rotates parts about the vertical axis (valid because Godot's YXZ order applies yaw last). */
export function rotatePartsY(parts: readonly Part[], radians: number): Part[] {
  const c = Math.cos(radians), s = Math.sin(radians)
  return parts.map(p => ({ ...p, x: c * p.x + s * p.z, z: -s * p.x + c * p.z, ry: (p.ry ?? 0) + radians }))
}

export function translateParts(parts: readonly Part[], dx: number, dy: number, dz: number, prefix = ''): Part[] {
  return parts.map(p => ({ ...p, name: prefix + p.name, x: p.x + dx, y: p.y + dy, z: p.z + dz }))
}

/** Posts and two rails from a to b at ground height y. */
export function railing(name: string, a: [number, number], b: [number, number], y: number, height: number, color: string, spacing = 1.2): Part[] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const posts = Math.max(1, Math.round(length / spacing))
  const parts: Part[] = []
  for (let i = 0; i <= posts; i++) {
    const t = i / posts
    parts.push(box(`${name}Post${i}`, a[0] + (b[0] - a[0]) * t, y + height / 2, a[1] + (b[1] - a[1]) * t, 0.12, height, 0.12, color))
  }
  for (const [k, level] of [[0, height - 0.05], [1, height * 0.45]] as const) {
    parts.push(beam(`${name}Rail${k}`, [a[0], y + level, a[1]], [b[0], y + level, b[1]], 0.08, 0.08, color))
  }
  return parts
}

export function lantern(name: string, x: number, y: number, z: number, color = LANTERN): Part[] {
  return [
    box(name + 'Cord', x, y + 0.45, z, 0.04, 0.3, 0.04, DARK),
    { name, shape: 'cylinder', x, y, z, w: 0.42, h: 0.55, d: 0.42, color, segments: 8, role: 'glow' },
  ]
}

export type RoofSpec = {
  kind: RoofKind; w: number; d: number; y: number
  pitch: number; overhang: number; curve: number
  tile: string; ridge: string; gable: string; accent: string
  sides?: number; prefix?: string
}

export type RoofResult = { parts: Part[]; top: number }

const rise = (s: RoofSpec, span: number) => Math.max(0.4, s.pitch * span / 2)

/** Ornament scale for a roof of the given span: small roofs get smaller eave tips and ridge ends. */
export const ornamentScale = (span: number) => Math.max(0.35, Math.min(1, span / 6))

/** Upturned corner pieces (翼角) at the given outer eave corners. */
export function flyingCorners(prefix: string, corners: [number, number][], y: number, curve: number, color: string, scale = 1): Part[] {
  if (curve <= 0) return []
  const length = (0.35 + curve * 0.45) * scale, inner = 0.55 * scale, thick = Math.sqrt(scale)
  return corners.map(([x, z], i) => {
    const r = Math.hypot(x, z) || 1
    const ux = x / r, uz = z / r
    return beam(`${prefix}FlyingEave${i}`, [x - ux * inner, y - 0.05, z - uz * inner], [x + ux * length, y + (length + inner) * (0.22 + curve * 0.38), z + uz * length], 0.3 * thick, 0.14 * thick, color)
  })
}

/** Shallow eave skirt (flared lower course) around a w × d rectangle at height y. */
export function eaveSkirt(prefix: string, w: number, d: number, y: number, flare: number, color: string, sides: 'all' | 'frontBack' = 'all'): Part[] {
  const drop = flare * 0.32
  const across = sides === 'all' ? 2 * flare : 0
  const parts = [
    beam(prefix + 'EaveFront', [0, y, d / 2 - 0.05], [0, y - drop, d / 2 + flare], w + across, 0.12, color),
    beam(prefix + 'EaveBack', [0, y, -d / 2 + 0.05], [0, y - drop, -d / 2 - flare], w + across, 0.12, color),
  ]
  if (sides === 'all') parts.push(
    beam(prefix + 'EaveRight', [w / 2 - 0.05, y, 0], [w / 2 + flare, y - drop, 0], d + across, 0.12, color),
    beam(prefix + 'EaveLeft', [-w / 2 + 0.05, y, 0], [-w / 2 - flare, y - drop, 0], d + across, 0.12, color),
  )
  return parts
}

export const rectangle = (w: number, d: number): [number, number][] => [[w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2], [w / 2, -d / 2]]

/** Eave matching an eaveSkirt at height y with this flare, and flyingCorners with this curve and scale. */
export type EaveShape = { y: number; flare: number; curve: number; scale: number; color: string; upturn: boolean }

/**
 * Curved eave with the same reach, sag and corner rise as the primitive skirt and flying corners it stands in for.
 * `upturn` gives the corners the flying-eave rise and reach; without it the ends only lift a little (gable strips).
 */
export function upturnedEave(name: string, corners: [number, number][], closed: boolean, e: EaveShape): Part {
  const length = (0.35 + e.curve * 0.45) * e.scale, inner = 0.55 * e.scale
  const lift = e.upturn ? (length + inner) * (0.22 + e.curve * 0.38) - 0.05 : e.flare * e.curve * 0.3
  return curvedEave({ name, color: e.color, corners, closed, y: e.y, flare: e.flare, drop: e.flare * 0.32, lift, reach: e.upturn ? length : 0, thickness: 0.12 })
}

const roofEave = (s: RoofSpec, flare: number, scale: number, upturn: boolean): EaveShape => ({ y: s.y + 0.02, flare, curve: s.curve, scale, color: s.tile, upturn })

/** Hip roof volume: a ridge prism plus pyramid ends (exact for straight slopes). Assumes w ≥ d. */
function hipVolume(prefix: string, w: number, d: number, y: number, height: number, color: string): Part[] {
  const ridge = w - d
  const parts: Part[] = []
  if (ridge > 0.05) parts.push({ name: prefix + 'Roof', shape: 'prism', x: 0, y: y + height / 2, z: 0, w: d, h: height, d: ridge, ry: Math.PI / 2, color })
  const ends = ridge > 0.05 ? [-ridge / 2, ridge / 2] : [0]
  ends.forEach((x, i) => parts.push({ name: `${prefix}RoofHip${i}`, shape: 'cylinder', segments: 4, top: 0, x, y: y + height / 2, z: 0, w: d, h: height, d, color }))
  return parts
}

function ridgeCap(prefix: string, length: number, y: number, s: RoofSpec): Part[] {
  const k = ornamentScale(Math.min(s.w, s.d)), size = 0.22 + 0.08 * k
  const parts = [box(prefix + 'Ridge', 0, y + 0.08, 0, length + 0.3 * k, size, size + 0.08, s.ridge)]
  if (s.curve > 0) for (const side of [-1, 1]) {
    const tall = (0.6 + s.curve * 0.3) * k
    parts.push(box(`${prefix}RidgeEnd${side > 0 ? 'R' : 'L'}`, side * (length / 2 + 0.15 * k), y + 0.05 + tall / 2, 0, 0.26 * k, tall, 0.3 * k, s.ridge, { rz: -side * 0.35 }))
  }
  return parts
}

function hipRoof(s: RoofSpec, gableTop: boolean): RoofResult {
  const p = s.prefix ?? ''
  const w = s.w + 2 * s.overhang, d = s.d + 2 * s.overhang, h = rise(s, d)
  const parts = hipVolume(p, w, d, s.y, h, s.tile)
  let ridgeLength = Math.max(0.2, w - d)
  if (gableTop) {
    const gw = Math.min(w - 0.6, Math.max(ridgeLength + d * 0.3, w * 0.55)), gd = d * 0.5, gh = h * 0.5
    ridgeLength = gw
    parts.push({ name: p + 'RoofGable', shape: 'prism', x: 0, y: s.y + h - gh / 2, z: 0, w: gd, h: gh, d: gw, ry: Math.PI / 2, color: s.tile })
    for (const side of [-1, 1]) parts.push({
      name: `${p}GablePanel${side > 0 ? 'R' : 'L'}`, shape: 'prism', x: side * (gw / 2 + 0.03), y: s.y + h - gh + gh * 0.42, z: 0,
      w: gd * 0.84, h: gh * 0.84, d: 0.06, ry: Math.PI / 2, color: s.accent,
    })
  }
  parts.push(...ridgeCap(p, ridgeLength, s.y + h, s))
  if (s.curve > 0) {
    const k = ornamentScale(Math.min(s.w, s.d)), flare = (0.3 + s.curve * 0.6) * Math.max(0.5, k)
    const cx = w / 2 + flare, cz = d / 2 + flare
    parts.push(...straightEaves([
      ...eaveSkirt(p, w, d, s.y + 0.02, flare, s.tile),
      ...flyingCorners(p, [[cx, cz], [-cx, cz], [cx, -cz], [-cx, -cz]], s.y - flare * 0.32, s.curve, s.tile, k),
    ]), upturnedEave(p + 'EaveCurve', rectangle(w, d), true, roofEave(s, flare, k, true)))
  }
  return { parts, top: s.y + h + 0.3 }
}

function pyramidRoof(s: RoofSpec): RoofResult {
  const p = s.prefix ?? '', sides = s.sides ?? 4
  const w = s.w + 2 * s.overhang, d = s.d + 2 * s.overhang, h = rise(s, Math.min(w, d)) * 1.15
  const parts: Part[] = [{ name: p + 'Roof', shape: 'cylinder', segments: sides, top: 0, x: 0, y: s.y + h / 2, z: 0, w, h, d, color: s.tile }]
  const k = ornamentScale(Math.min(s.w, s.d)), flare = s.curve > 0 ? (0.3 + s.curve * 0.55) * Math.max(0.5, k) : 0
  if (flare) {
    const ratio = w / (w + 2 * flare)
    const ring: Part = { name: p + 'EaveRing', shape: 'cylinder', segments: sides, top: ratio, x: 0, y: s.y - flare * 0.16, z: 0, w: w + 2 * flare, h: flare * 0.32, d: d + 2 * flare, color: s.tile }
    const corners: [number, number][] = sides === 4
      ? [[w / 2 + flare, d / 2 + flare], [-w / 2 - flare, d / 2 + flare], [w / 2 + flare, -d / 2 - flare], [-w / 2 - flare, -d / 2 - flare]]
      : Array.from({ length: sides }, (_, i) => [Math.sin(i / sides * Math.PI * 2) * (w / 2 + flare), Math.cos(i / sides * Math.PI * 2) * (d / 2 + flare)])
    const base: [number, number][] = sides === 4 ? rectangle(w, d)
      : Array.from({ length: sides }, (_, i) => [Math.sin(i / sides * Math.PI * 2) * w / 2, Math.cos(i / sides * Math.PI * 2) * d / 2])
    parts.push(...straightEaves([ring, ...flyingCorners(p, corners, s.y - flare * 0.32, s.curve, s.tile, k)]), upturnedEave(p + 'EaveCurve', base, true, roofEave(s, flare, k, true)))
  }
  parts.push(
    { name: p + 'Finial', shape: 'cylinder', segments: 8, x: 0, y: s.y + h + 0.3, z: 0, w: 0.16, h: 0.8, d: 0.16, color: s.accent },
    { name: p + 'FinialPearl', shape: 'dome', segments: 8, x: 0, y: s.y + h + 0.55, z: 0, w: 0.42, h: 0.3, d: 0.42, color: s.accent },
  )
  return { parts, top: s.y + h + 0.8 }
}

function gableRoof(s: RoofSpec, flush: boolean): RoofResult {
  const p = s.prefix ?? ''
  const d = s.d + 2 * s.overhang, w = flush ? s.w + 0.1 : s.w + 2 * s.overhang, h = rise(s, d)
  const parts: Part[] = [
    beam(p + 'RoofFront', [0, s.y, d / 2], [0, s.y + h, 0], w, 0.2, s.tile),
    beam(p + 'RoofBack', [0, s.y, -d / 2], [0, s.y + h, 0], w, 0.2, s.tile),
  ]
  if (flush) {
    for (const side of [-1, 1]) parts.push({
      name: `${p}GableWall${side > 0 ? 'R' : 'L'}`, shape: 'prism', x: side * (w / 2 - 0.15), y: s.y + (h + 0.2) / 2, z: 0,
      w: d + 0.1, h: h + 0.2, d: 0.3, ry: Math.PI / 2, color: s.gable,
    })
  } else {
    parts.push({ name: p + 'GableFill', shape: 'prism', x: 0, y: s.y + h * s.d / d / 2, z: 0, w: s.d, h: h * s.d / d, d: s.w, ry: Math.PI / 2, color: s.gable })
  }
  parts.push(...ridgeCap(p, w - 0.3, s.y + h, s))
  if (s.curve > 0) {
    const flare = 0.3 + s.curve * 0.5
    parts.push(...straightEaves(eaveSkirt(p, w, d, s.y + 0.02, flare, s.tile, 'frontBack')),
      upturnedEave(p + 'EaveCurveFront', [[w / 2, d / 2], [-w / 2, d / 2]], false, roofEave(s, flare, 1, false)),
      upturnedEave(p + 'EaveCurveBack', [[-w / 2, -d / 2], [w / 2, -d / 2]], false, roofEave(s, flare, 1, false)))
  }
  return { parts, top: s.y + h + 0.3 }
}

function flatRoof(s: RoofSpec): RoofResult {
  const p = s.prefix ?? '', w = s.w + 0.3, d = s.d + 0.3
  return {
    parts: [
      box(p + 'RoofSlab', 0, s.y + 0.12, 0, w, 0.24, d, s.tile),
      box(p + 'ParapetFront', 0, s.y + 0.5, d / 2 - 0.1, w, 0.55, 0.2, s.gable),
      box(p + 'ParapetBack', 0, s.y + 0.5, -d / 2 + 0.1, w, 0.55, 0.2, s.gable),
      box(p + 'ParapetLeft', -w / 2 + 0.1, s.y + 0.5, 0, 0.2, 0.55, d - 0.4, s.gable),
      box(p + 'ParapetRight', w / 2 - 0.1, s.y + 0.5, 0, 0.2, 0.55, d - 0.4, s.gable),
    ],
    top: s.y + 0.8,
  }
}

function shedRoof(s: RoofSpec): RoofResult {
  const p = s.prefix ?? '', d = s.d + 2 * s.overhang, w = s.w + 2 * s.overhang, h = rise(s, d) * 0.6
  const parts: Part[] = [
    beam(p + 'RoofShed', [0, s.y, d / 2], [0, s.y + h, -d / 2], w, 0.14, s.tile),
    { name: p + 'ShedFill', shape: 'prism', x: 0, y: s.y + h * s.d / d / 2, z: 0, w: s.d, h: h * s.d / d, d: s.w, ry: Math.PI / 2, apex: 1, color: s.gable },
  ]
  const ribs = Math.max(2, Math.round(w / 0.9))
  for (let i = 0; i <= ribs; i++) {
    const x = -w / 2 + 0.1 + i * (w - 0.2) / ribs
    parts.push(beam(`${p}Rib${i}`, [x, s.y + 0.09, d / 2], [x, s.y + h + 0.09, -d / 2], 0.07, 0.05, s.ridge))
  }
  return { parts, top: s.y + h + 0.2 }
}

function domeRoof(s: RoofSpec): RoofResult {
  const p = s.prefix ?? '', flat = flatRoof(s), size = Math.min(s.w, s.d) * 0.72
  const domeHeight = size / 2 * (0.75 + s.pitch * 0.45)
  return {
    parts: [
      ...flat.parts,
      { name: p + 'Drum', shape: 'cylinder', segments: 12, x: 0, y: s.y + 0.55, z: 0, w: size * 0.92, h: 0.7, d: size * 0.92, color: s.gable },
      { name: p + 'Dome', shape: 'dome', segments: 12, x: 0, y: s.y + 0.9 + domeHeight / 2, z: 0, w: size, h: domeHeight, d: size, color: s.tile },
      { name: p + 'DomeFinial', shape: 'cylinder', segments: 6, top: 0, x: 0, y: s.y + 0.9 + domeHeight + 0.35, z: 0, w: 0.2, h: 0.7, d: 0.2, color: s.accent },
    ],
    top: s.y + 0.9 + domeHeight + 0.7,
  }
}

function vaultRoof(s: RoofSpec): RoofResult {
  const p = s.prefix ?? '', d = s.d + 2 * s.overhang, h = Math.min(rise(s, d), d / 2)
  return {
    parts: [{ name: p + 'Vault', shape: 'cylinder', segments: 14, x: 0, y: s.y, z: 0, w: 2 * h, h: s.w + 2 * s.overhang, d, rz: Math.PI / 2, color: s.tile }],
    top: s.y + h,
  }
}

const ROTATABLE: readonly RoofKind[] = ['wudian', 'xieshan', 'yingshan', 'gable', 'vault']

/** Builds any roof kind; when the footprint is deeper than wide, ridge roofs are built rotated by 90°. */
export function roof(spec: RoofSpec): RoofResult {
  const rotated = spec.d > spec.w && ROTATABLE.includes(spec.kind)
  const s = rotated ? { ...spec, w: spec.d, d: spec.w } : spec
  const result = (() => {
    switch (s.kind) {
      case 'wudian': return hipRoof(s, false)
      case 'xieshan': return hipRoof(s, true)
      case 'cuanjian': return pyramidRoof(s)
      case 'yingshan': return gableRoof(s, true)
      case 'gable': return gableRoof(s, false)
      case 'flat': return flatRoof(s)
      case 'shed': return shedRoof(s)
      case 'dome': return domeRoof(s)
      case 'vault': return vaultRoof(s)
    }
  })()
  return rotated ? { parts: rotatePartsY(result.parts, Math.PI / 2), top: result.top } : result
}

/** Makes part names unique within one building (Godot requires unique sibling names). */
export function uniqueNames(parts: readonly Part[]): Part[] {
  const seen = new Map<string, number>()
  return parts.map(p => {
    const base = p.name.replace(/[^A-Za-z0-9_]/g, '_') || 'Part'
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return count === 1 ? { ...p, name: base } : { ...p, name: `${base}_${count}` }
  })
}
