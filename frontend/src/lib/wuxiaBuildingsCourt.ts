import type { BuildContext, BuildParams, Part } from './buildingTypes'
import { beam, box, column, DARK, lantern, railing, rotatePartsY, STONE, translateParts } from './buildingParts'
import { buildRoof, door, shade, wuxiaHall } from './buildingBodies'
import { enclosureWall, pailou } from './wuxiaBuildings'

/**
 * Shared pieces for the second wave of original wuxia classes: walled compounds (ancestral hall, academy, mansion,
 * martial hall), stone lions, flagpoles, drums and small yard props. Every part is a Godot primitive.
 */

export const PAVING = '#b9b1a1'
export const WATER = '#4f7f8f'
export const BRONZE = '#6f6247'
export const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v))
/** Smallest size any generated part may have, so extreme parameters never produce empty meshes. */
export const MIN_PART = 0.1
export const atLeast = (v: number, low = MIN_PART): number => Math.max(low, v)
export const withParams = (ctx: BuildContext, patch: Partial<BuildParams>): BuildContext => ({ ...ctx, p: { ...ctx.p, ...patch } })
export const masonry = (p: BuildParams): string => shade(p.wall, -0.38)
export const timber = (p: BuildParams): string => shade(p.trim, -0.3)

/** A crouching stone guardian: plinth, body and head. */
export function stoneLion(name: string, x: number, z: number, scale = 1): Part[] {
  const s = scale
  return [
    box(name + 'Base', x, 0.25 * s, z, 0.9 * s, 0.5 * s, 1.1 * s, STONE, { solid: true }),
    { name: name + 'Body', shape: 'dome', segments: 8, x, y: 0.5 * s, z, w: 0.75 * s, h: 0.8 * s, d: 0.95 * s, color: shade(STONE, 0.1) },
    { name: name + 'Head', shape: 'dome', segments: 8, x, y: 1.1 * s, z: z + 0.15 * s, w: 0.6 * s, h: 0.55 * s, d: 0.55 * s, color: shade(STONE, 0.15) },
  ]
}

/** A pair of lions either side of x = 0. */
export const lionPair = (prefix: string, gap: number, z: number, scale = 1): Part[] =>
  [-1, 1].flatMap(side => stoneLion(`${prefix}Lion${side > 0 ? 'R' : 'L'}`, side * gap / 2, z, scale))

/** A flagpole with a hanging banner. */
export function flagpole(name: string, x: number, z: number, height: number, cloth: string): Part[] {
  return [
    box(name + 'Foot', x, 0.2, z, 0.6, 0.4, 0.6, STONE, { solid: true }),
    column(name + 'Pole', x, z, 0.4, height, 0.16, DARK),
    box(name + 'Flag', x + 0.55, 0.4 + height * 0.82, z, 1, Math.min(1.6, height * 0.25), 0.04, cloth),
  ]
}

/** A drum lying on its side on a small timber stand, facing +z. */
export function drumStand(name: string, x: number, z: number, size: number, p: BuildParams): Part[] {
  return [
    box(name + 'StandL', x - size * 0.45, size * 0.45, z, 0.12, size * 0.9, 0.12, timber(p)),
    box(name + 'StandR', x + size * 0.45, size * 0.45, z, 0.12, size * 0.9, 0.12, timber(p)),
    { name: name + 'Drum', shape: 'cylinder', segments: 12, x, y: size * 0.75, z, w: size * 0.8, h: size * 0.55, d: size * 0.8, rx: Math.PI / 2, color: '#9c3b2c' },
    { name: name + 'Skin', shape: 'cylinder', segments: 12, x, y: size * 0.75, z: z + size * 0.28, w: size * 0.7, h: 0.03, d: size * 0.7, rx: Math.PI / 2, color: '#e3d2a8' },
  ]
}

/** A big glazed jar with a lid. */
export function jar(name: string, x: number, z: number, height: number, color: string): Part[] {
  return [
    { name, shape: 'cylinder', segments: 10, top: 0.7, x, y: height / 2, z, w: height * 0.75, h: height, d: height * 0.75, color, solid: true },
    { name: name + 'Lid', shape: 'cylinder', segments: 10, x, y: height + 0.05, z, w: height * 0.5, h: 0.1, d: height * 0.5, color: shade(color, -0.3) },
  ]
}

/** A wooden weapon rack with a few staves. */
export function weaponRack(name: string, x: number, z: number, p: BuildParams): Part[] {
  const wood = timber(p)
  return [
    box(name + 'PostL', x - 0.8, 0.8, z, 0.1, 1.6, 0.1, wood), box(name + 'PostR', x + 0.8, 0.8, z, 0.1, 1.6, 0.1, wood),
    box(name + 'Bar', x, 1.45, z, 1.8, 0.1, 0.1, wood), box(name + 'Shelf', x, 0.35, z, 1.8, 0.08, 0.3, wood),
    ...[-0.5, 0, 0.5].map((dx, i) => box(`${name}Staff${i}`, x + dx, 0.95, z + 0.05, 0.05, 1.7, 0.05, '#8a8f96')),
  ]
}

/** A wooden training dummy: post with two arm pegs. */
export function trainingDummy(name: string, x: number, z: number, p: BuildParams): Part[] {
  return [
    column(name + 'Post', x, z, 0, 1.8, 0.32, timber(p)),
    box(name + 'ArmL', x - 0.2, 1.25, z + 0.18, 0.08, 0.08, 0.45, shade(p.trim, -0.1), { ry: -0.4 }),
    box(name + 'ArmR', x + 0.2, 1.25, z + 0.18, 0.08, 0.08, 0.45, shade(p.trim, -0.1), { ry: 0.4 }),
  ]
}

/** A hand cart: bed and two wheels. */
export function cart(name: string, x: number, z: number, p: BuildParams): Part[] {
  return [
    box(name + 'Bed', x, 0.7, z, 1.2, 0.25, 2, shade(p.trim, -0.15), { solid: true }),
    box(name + 'Shaft', x, 0.6, z + 1.5, 0.8, 0.08, 1.2, timber(p)),
    ...[-1, 1].map(side => ({ name: `${name}Wheel${side > 0 ? 'R' : 'L'}`, shape: 'cylinder' as const, segments: 10, x: x + side * 0.68, y: 0.45, z, w: 0.9, h: 0.1, d: 0.9, rz: Math.PI / 2, color: DARK })),
  ]
}

export type CompoundOptions = {
  /** Side wings facing the courtyard. */
  wings?: boolean
  /** 'roofed': a small gate roof over double doors; 'arch': a pailou archway in front of the gate. */
  gate: 'roofed' | 'arch'
  lions?: boolean
  /** A second hall halfway down the court (a two-courtyard compound). */
  middleHall?: boolean
  signboard?: boolean
}

const WALL_T = 0.4
const GATE_W = 2.6

function compoundWalls(p: BuildParams, w: number, d: number): Part[] {
  const t = WALL_T, side = atLeast(d - 2 * t), piece = atLeast((w - GATE_W) / 2, 0.3)
  return [
    ...enclosureWall('BackWall', 0, -d / 2 + t / 2, w, t, p), ...enclosureWall('LeftWall', -w / 2 + t / 2, 0, t, side, p),
    ...enclosureWall('RightWall', w / 2 - t / 2, 0, t, side, p),
    ...[-1, 1].flatMap(s => enclosureWall(`FrontWall${s > 0 ? 'R' : 'L'}`, s * (GATE_W / 2 + piece / 2), d / 2 - t / 2, piece, t, p)),
  ]
}

function compoundGate(ctx: BuildContext, o: CompoundOptions, d: number): Part[] {
  const { p } = ctx, z = d / 2 - WALL_T / 2
  const parts: Part[] = [...door('Gate', 'double', 0, z, 0, 1, shade(p.trim, -0.2))]
  if (o.gate === 'arch') {
    const arch = pailou(withParams(ctx, { width: GATE_W + 3.4, floorHeight: 2.6, sign: true, columns: true }))
    parts.push(...translateParts(arch, 0, 0, d / 2 + 1.6, 'Arch'))
  } else {
    parts.push(...translateParts(buildRoof({ ...p, overhang: 0.35 }, 'yingshan', GATE_W + 0.6, WALL_T + 0.8, 3.1, 'Gate').parts, 0, 0, z))
    for (const side of [-1, 1]) parts.push(column(`GatePost${side > 0 ? 'R' : 'L'}`, side * (GATE_W / 2 + 0.05), z, 0, 3.1, 0.3, p.trim))
  }
  if (o.lions) parts.push(...lionPair('Gate', GATE_W + 1.6, d / 2 + 0.9))
  if (p.lanterns) for (const side of [-1, 1]) parts.push(...lantern(`GateLantern${side > 0 ? 'R' : 'L'}`, side * 1.1, 2.6, d / 2 + 0.3))
  return parts
}

function compoundWings(ctx: BuildContext, w: number, d: number): Part[] {
  const wingD = clamp(w * 0.2, 2, 4.6), wingW = clamp(d * 0.32, 2, 7)
  const wing = withParams(ctx, { width: wingW, depth: wingD, floors: 1, plinth: 0.3, roof: 'yingshan', balcony: false, sign: false, lanterns: false, doubleEave: false })
  return [-1, 1].flatMap(side => {
    const body = wuxiaHall(wing, { prefix: side < 0 ? 'WingL' : 'WingR', porch: false }).parts
    return translateParts(rotatePartsY(body, -side * Math.PI / 2), side * (w / 2 - WALL_T - wingD / 2 - 0.6), 0, d * 0.08)
  })
}

/** Walled compound: court paving, enclosure walls, main hall at the back and the chosen gate, wings and extras. */
export function compound(ctx: BuildContext, o: CompoundOptions): Part[] {
  const { p } = ctx, w = p.width, d = p.depth
  const parts: Part[] = [box('Court', 0, 0.05, 0, atLeast(w - 0.8), 0.1, atLeast(d - 0.8), PAVING), ...compoundWalls(p, w, d)]
  const hallD = clamp(d * (o.middleHall ? 0.24 : 0.32), 2, 6.5), hallW = clamp(w * 0.68, 2, Math.max(2, w - 2))
  const main = wuxiaHall(withParams(ctx, { width: hallW, depth: hallD, plinth: Math.max(0.45, p.plinth), balcony: false, sign: o.signboard ?? p.sign, lanterns: false }), { prefix: 'Main' })
  parts.push(...translateParts(main.parts, 0, 0, -d / 2 + WALL_T + hallD / 2 + 0.8))
  if (o.middleHall) {
    const middle = wuxiaHall(withParams(ctx, { width: hallW * 0.85, depth: hallD * 0.8, floors: 1, plinth: 0.3, balcony: false, sign: false, lanterns: p.lanterns }), { prefix: 'Middle', porch: false })
    parts.push(...translateParts(middle.parts, 0, 0, -d * 0.02))
  }
  if (o.wings) parts.push(...compoundWings(ctx, w, d))
  parts.push(...compoundGate(ctx, o, d))
  return parts
}

/** Open timber frame with a roof: columns at the corners of w × d from height `base`, used by kiosks, stages and sheds. */
export function openFrame(ctx: BuildContext, w: number, d: number, base: number, height: number, prefix = ''): Part[] {
  const { p } = ctx, hw = atLeast(w / 2 - 0.2), hd = atLeast(d / 2 - 0.2)
  const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
  const parts: Part[] = corners.map(([x, z], k) => column(`${prefix}Column${k}`, x, z, base, height, 0.28, p.trim, { solid: true }))
  corners.forEach(([x, z], k) => {
    const [nx, nz] = corners[(k + 1) % 4]
    parts.push(beam(`${prefix}Lintel${k}`, [x, base + height - 0.2, z], [nx, base + height - 0.2, nz], 0.2, 0.28, p.accent))
  })
  parts.push(...buildRoof(p, p.roof, w + 0.2, d + 0.2, base + height, prefix).parts)
  return parts
}

/** Railings along the back and both sides of a raised deck (the front stays open). */
export function deckRails(prefix: string, w: number, d: number, y: number, color: string): Part[] {
  const hw = atLeast(w / 2), hd = atLeast(d / 2)
  return [
    ...railing(prefix + 'Back', [-hw, -hd], [hw, -hd], y, 0.8, color),
    ...railing(prefix + 'Left', [-hw, -hd], [-hw, hd], y, 0.8, color),
    ...railing(prefix + 'Right', [hw, -hd], [hw, hd], y, 0.8, color),
  ]
}
