import type { BuildContext, BuildParams, Part } from './buildingTypes'
import { beam, box, column, DARK, railing, STONE } from './buildingParts'
import { shade, wuxiaHall, type HallOptions } from './buildingBodies'
import { BRONZE, cart, drumStand, flagpole, jar, lionPair, timber, trainingDummy, WATER, weaponRack } from './wuxiaBuildingsCourt'

/**
 * Yard props for the third wave of original wuxia classes, and the hall-with-props builder that its shops, workshops
 * and shrines use: a wuxiaHall plus a list of props placed in front of the facade. Every prop is a few Godot
 * primitives; the Building add-on ports each one in building_props.gd.
 */

export type PropKind =
  | 'jars' | 'sacks' | 'crates' | 'shelf' | 'cloth' | 'vat' | 'millstone' | 'table' | 'stove' | 'woodpile' | 'lantern' | 'tripod'
  | 'tree' | 'rocks' | 'flag' | 'lions' | 'drum' | 'rack' | 'dummy' | 'cart' | 'censer' | 'stele' | 'well' | 'trough' | 'hay'
  | 'loom' | 'press' | 'fence' | 'pool'

/** [kind, u, dz, colour]: x is u × half the hall width, z is dz metres in front of the facade (plinth included). */
export type PropSpec = readonly [PropKind, number, number, string?]

type PropBuilder = (name: string, x: number, z: number, p: BuildParams, color: string) => Part[]

const cylinder = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string, extra: Partial<Part> = {}): Part =>
  ({ name, shape: 'cylinder', segments: 10, x, y, z, w, h, d, color, ...extra })
const dome = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Part =>
  ({ name, shape: 'dome', segments: 10, x, y, z, w, h, d, color })

function shelf(n: string, x: number, z: number, p: BuildParams, c: string): Part[] {
  const wood = timber(p)
  const parts = [box(n + 'SideL', x - 0.75, 0.9, z, 0.08, 1.8, 0.4, wood), box(n + 'SideR', x + 0.75, 0.9, z, 0.08, 1.8, 0.4, wood)]
  for (let i = 0; i < 3; i++) parts.push(box(`${n}Board${i}`, x, 0.3 + i * 0.6, z, 1.5, 0.06, 0.4, wood), box(`${n}Goods${i}`, x, 0.5 + i * 0.6, z, 1.3, 0.3, 0.3, shade(c || p.accent, i * 0.15)))
  return parts
}

function cloth(n: string, x: number, z: number, p: BuildParams, c: string): Part[] {
  const wood = timber(p)
  return [
    box(n + 'PostL', x - 1.2, 1.4, z, 0.12, 2.8, 0.12, wood), box(n + 'PostR', x + 1.2, 1.4, z, 0.12, 2.8, 0.12, wood), box(n + 'Pole', x, 2.75, z, 2.6, 0.1, 0.1, wood),
    ...[-0.75, 0, 0.75].map((dx, i) => box(`${n}Strip${i}`, x + dx, 1.85, z, 0.6, 1.7, 0.03, shade(c || '#3f5f8f', i * 0.18))),
  ]
}

function tripod(n: string, x: number, z: number): Part[] {
  const legs = [0, 1, 2].map(k => {
    const a = k * Math.PI * 2 / 3
    return column(`${n}Leg${k}`, x + Math.sin(a) * 0.45, z + Math.cos(a) * 0.45, 0, 0.7, 0.12, BRONZE)
  })
  return [...legs, cylinder(n + 'Bowl', x, 0.95, z, 1.1, 0.6, 1.1, BRONZE, { top: 1.3 }), cylinder(n + 'Fire', x, 1.3, z, 0.7, 0.2, 0.7, '#e2672c', { role: 'glow' })]
}

function well(n: string, x: number, z: number, p: BuildParams): Part[] {
  const wood = timber(p)
  return [
    cylinder(n + 'Ring', x, 0.4, z, 1.3, 0.8, 1.3, STONE, { solid: true, segments: 12 }), cylinder(n + 'Water', x, 0.79, z, 0.95, 0.04, 0.95, WATER, { segments: 12 }),
    box(n + 'PostL', x - 0.6, 1, z, 0.1, 2, 0.1, wood), box(n + 'PostR', x + 0.6, 1, z, 0.1, 2, 0.1, wood), box(n + 'Beam', x, 1.95, z, 1.4, 0.1, 0.1, wood),
  ]
}

function loom(n: string, x: number, z: number, p: BuildParams, c: string): Part[] {
  const wood = timber(p)
  return [
    box(n + 'Base', x, 0.25, z, 1.4, 0.1, 1.2, wood), box(n + 'FrameL', x - 0.65, 0.8, z - 0.4, 0.1, 1.6, 0.1, wood), box(n + 'FrameR', x + 0.65, 0.8, z - 0.4, 0.1, 1.6, 0.1, wood),
    box(n + 'Top', x, 1.6, z - 0.4, 1.4, 0.1, 0.1, wood), box(n + 'Warp', x, 1, z - 0.1, 1.1, 0.02, 0.7, c || '#d9c9a6', { rx: -0.5 }), box(n + 'Bench', x, 0.45, z + 0.6, 1, 0.1, 0.35, wood),
  ]
}

function oilPress(n: string, x: number, z: number, p: BuildParams): Part[] {
  const wood = timber(p)
  return [
    box(n + 'Base', x, 0.2, z, 2.6, 0.4, 0.9, STONE, { solid: true }), box(n + 'PostL', x - 1, 0.9, z, 0.25, 1.4, 0.25, wood), box(n + 'PostR', x + 1, 0.9, z, 0.25, 1.4, 0.25, wood),
    cylinder(n + 'Beam', x, 1.35, z, 0.35, 2.8, 0.35, '#5b4632', { rz: Math.PI / 2, segments: 8 }), cylinder(n + 'Wedge', x + 0.5, 0.8, z, 0.3, 0.6, 0.3, DARK, { segments: 6 }),
  ]
}

function pool(n: string, x: number, z: number): Part[] {
  return [
    box(n + 'Water', x, 0.03, z, 3, 0.06, 2, WATER), box(n + 'RimF', x, 0.15, z + 1.05, 3.2, 0.3, 0.1, STONE), box(n + 'RimB', x, 0.15, z - 1.05, 3.2, 0.3, 0.1, STONE),
    box(n + 'RimL', x - 1.55, 0.15, z, 0.1, 0.3, 2, STONE), box(n + 'RimR', x + 1.55, 0.15, z, 0.1, 0.3, 2, STONE),
  ]
}

const PROPS: Readonly<Record<PropKind, PropBuilder>> = {
  jars: (n, x, z, _p, c) => [-0.9, 0, 0.9].flatMap((dx, i) => jar(`${n}Jar${i}`, x + dx, z, i === 1 ? 1.1 : 0.85, c || '#6c4a35')),
  sacks: (n, x, z) => [[-0.45, 0.35], [0.45, 0.35], [0, 0.95]].map(([dx, y], i) => cylinder(`${n}Sack${i}`, x + dx, y, z, 0.8, 0.7, 0.8, '#cdb38a', { top: 0.75 })),
  crates: (n, x, z, p) => [box(n + 'CrateA', x, 0.4, z, 0.8, 0.8, 0.8, shade(p.trim, -0.1), { solid: true }), box(n + 'CrateB', x + 0.15, 1.1, z, 0.6, 0.6, 0.6, shade(p.trim, 0.05))],
  shelf,
  cloth,
  vat: (n, x, z, _p, c) => [cylinder(n + 'Tub', x, 0.45, z, 1.3, 0.9, 1.3, '#6d5740', { solid: true }), cylinder(n + 'Liquid', x, 0.86, z, 1.15, 0.04, 1.15, c || '#2f4f7f')],
  millstone: (n, x, z) => [
    cylinder(n + 'Bed', x, 0.3, z, 1.6, 0.6, 1.6, STONE, { solid: true, segments: 12 }), cylinder(n + 'Stone', x, 0.75, z, 1.1, 0.3, 1.1, shade(STONE, -0.15), { segments: 12 }),
    beam(n + 'Handle', [x, 0.8, z], [x + 1.3, 0.95, z], 0.08, 0.08, DARK),
  ],
  table: (n, x, z, p) => [
    box(n + 'Top', x, 0.78, z, 1.2, 0.08, 0.8, shade(p.trim, -0.1)), box(n + 'Leg', x, 0.38, z, 0.12, 0.76, 0.12, timber(p)),
    cylinder(n + 'StoolL', x - 0.9, 0.22, z, 0.4, 0.44, 0.4, timber(p)), cylinder(n + 'StoolR', x + 0.9, 0.22, z, 0.4, 0.44, 0.4, timber(p)),
  ],
  stove: (n, x, z, p) => [
    box(n + 'Body', x, 0.45, z, 1.4, 0.9, 0.9, shade(p.wall, -0.3), { solid: true }), cylinder(n + 'Pot', x, 1.05, z, 0.8, 0.3, 0.8, DARK, { top: 1.25 }),
    box(n + 'Fire', x, 0.3, z + 0.46, 0.5, 0.3, 0.02, '#e2672c', { role: 'glow' }),
  ],
  woodpile: (n, x, z, p) => [[-0.25, 0.2], [0.25, 0.2], [0, 0.55]].map(([dx, y], i) => cylinder(`${n}Log${i}`, x + dx, y, z, 0.4, 1.6, 0.4, timber(p), { rx: Math.PI / 2, segments: 8 })),
  lantern: (n, x, z) => [
    box(n + 'Base', x, 0.15, z, 0.6, 0.3, 0.6, STONE, { solid: true }), column(n + 'Post', x, z, 0.3, 0.9, 0.22, STONE),
    box(n + 'Lamp', x, 1.4, z, 0.45, 0.4, 0.45, '#f0deb0', { role: 'glow' }), cylinder(n + 'Cap', x, 1.75, z, 0.8, 0.3, 0.8, shade(STONE, -0.1), { top: 0, segments: 4, ry: Math.PI / 4 }),
  ],
  tripod: (n, x, z) => tripod(n, x, z),
  tree: (n, x, z, _p, c) => [column(n + 'Trunk', x, z, 0, 2.6, 0.4, '#5b4632'), dome(n + 'Crown', x, 2.2, z, 2.6, 1.8, 2.6, c || '#4f7a3f')],
  rocks: (n, x, z) => [[0, 0, 1.2], [0.8, 0.3, 0.8], [-0.7, -0.2, 0.7]].map(([dx, dz, s], i) => dome(`${n}Rock${i}`, x + dx, 0, z + dz, s * 1.2, s, s, shade(STONE, -0.05 * i))),
  flag: (n, x, z, _p, c) => flagpole(n, x, z, 5, c || '#c8402f'),
  lions: (n, x, z) => lionPair(n, Math.max(2, Math.abs(x) * 2), z, 0.8),
  drum: (n, x, z, p) => drumStand(n, x, z, 1.2, p),
  rack: (n, x, z, p) => weaponRack(n, x, z, p),
  dummy: (n, x, z, p) => trainingDummy(n, x, z, p),
  cart: (n, x, z, p) => cart(n, x, z, p),
  censer: (n, x, z) => [
    box(n + 'Stand', x, 0.35, z, 0.9, 0.7, 0.9, STONE, { solid: true }), cylinder(n + 'Bowl', x, 0.95, z, 1, 0.5, 1, BRONZE, { top: 1.3 }),
    cylinder(n + 'Lid', x, 1.4, z, 0.7, 0.4, 0.7, BRONZE, { top: 0 }),
  ],
  stele: (n, x, z) => [dome(n + 'Tortoise', x, 0, z, 1.2, 0.6, 1.6, shade(STONE, -0.1)), box(n + 'Tablet', x, 1.3, z, 0.9, 1.7, 0.25, shade(STONE, -0.2), { solid: true })],
  well: (n, x, z, p) => well(n, x, z, p),
  trough: (n, x, z, p) => [box(n + 'Body', x, 0.3, z, 1.8, 0.6, 0.6, timber(p), { solid: true }), box(n + 'Water', x, 0.58, z, 1.6, 0.04, 0.45, WATER)],
  hay: (n, x, z) => [cylinder(n + 'Stack', x, 0.7, z, 1.6, 1.4, 1.6, '#c9a45c', { top: 0.6 }), cylinder(n + 'Cap', x, 1.7, z, 1, 0.6, 1, '#b18d48', { top: 0 })],
  loom,
  press: (n, x, z, p) => oilPress(n, x, z, p),
  fence: (n, x, z, p) => railing(n, [x - 1.5, z], [x + 1.5, z], 0, 1, timber(p)),
  pool: (n, x, z) => pool(n, x, z),
}

/** Parts of one prop; `name` prefixes every part. */
export function prop(kind: PropKind, name: string, x: number, z: number, p: BuildParams, color = ''): Part[] {
  return PROPS[kind](name, x, z, p, color)
}

export type HallPropsOptions = { hall?: HallOptions; props: readonly PropSpec[] }

/** A wuxia hall with props in front of it; prop parts are named P<index><kind>… so every name stays unique. */
export function hallProps(ctx: BuildContext, o: HallPropsOptions): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth
  const parts = wuxiaHall(ctx, o.hall ?? {}).parts
  o.props.forEach(([kind, u, dz, color], i) => parts.push(...prop(kind, `P${i}${kind}`, u * p.width / 2, front + dz, p, color ?? '')))
  return parts
}
