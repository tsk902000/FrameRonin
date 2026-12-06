import type { BuildContext, BuildingClass, BuildingStyle, Part } from './buildingTypes'
import { beam, box, column, DARK, GLASS, lantern, railing, rotatePartsY, STONE } from './buildingParts'
import { buildRoof, door, shade, westernHouse } from './buildingBodies'
import { crenellations, polygonCorners } from './wuxiaBuildings'
import { atLeast, clamp, deckRails, jar } from './wuxiaBuildingsCourt'
import { prop } from './wuxiaBuildingProps'

/**
 * Fourth wave of original forest, city, desert and mixed classes (primitive meshes only): longhouse, herbalist's hut,
 * fire lookout, railway station, public library, street café, potter's yard, domed bathhouse, domed cistern, covered
 * bridge, castle keep, bandstand, observatory, tower house and schoolhouse. Mirrored in building_styles_fourth.gd.
 */

const sideName = (s: number): string => (s > 0 ? 'R' : 'L')
const faceName = (s: number): string => (s > 0 ? 'F' : 'B')
const SIDES = [-1, 1] as const
const CORNERS: readonly (readonly [number, number, number])[] = [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]]
const HERB = '#6f8f45'
const SOIL = '#6b4f35'
const CLAY = '#b5764a'
const STEEL = '#4a4f57'
const SLEEPER = '#5b4632'

function longhouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, post = clamp(p.floorHeight * 1.1, 2.6, 4.5), vents = clamp(Math.round(w / 5), 1, 4)
  const body = westernHouse(ctx, { timber: true })
  const parts = [...body.parts]
  for (let i = 0; i < vents; i++) parts.push(box(`SmokeHole${i}`, -w / 2 + (i + 0.5) * w / vents, body.top, 0, 0.7, 0.4, 0.7, shade(p.trim, -0.3)))
  for (const s of SIDES) {
    parts.push(column(`GatePost${sideName(s)}`, s * 1.2, d / 2 + 0.6, 0, post, 0.35, shade(p.trim, -0.2), { solid: true }))
    parts.push({ name: `PostHead${sideName(s)}`, shape: 'dome', segments: 8, x: s * 1.2, y: post + 0.15, z: d / 2 + 0.6, w: 0.5, h: 0.4, d: 0.5, color: p.accent })
  }
  parts.push(...prop('woodpile', 'Wood', -w / 2 - 1, 0, p))
  return parts
}

function herbalist(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, x = w / 2 + 1.1
  const parts = westernHouse(ctx, { timber: true, awning: true }).parts
  parts.push(box('RackPostF', x, 1, 0.9, 0.1, 2, 0.1, p.trim), box('RackPostB', x, 1, -0.9, 0.1, 2, 0.1, p.trim))
  for (const [k, y] of [[0, 1.85], [1, 1.3]] as const) {
    parts.push(box(`RackBar${k}`, x, y, 0, 0.08, 0.08, 1.9, p.trim))
    for (let j = 0; j < 3; j++) parts.push(box(`Bundle${k}_${j}`, x, y - 0.25, -0.6 + j * 0.6, 0.18, 0.4, 0.18, shade(HERB, j * 0.1 - k * 0.15)))
  }
  for (let i = 0; i < 2; i++) {
    const z = d / 2 + 1.2 + i * 1.1, bx = -w / 2 + 0.9
    parts.push(box(`Bed${i}`, bx, 0.15, z, 1.4, 0.3, 0.8, SOIL, { solid: true }), box(`Sprouts${i}`, bx, 0.4, z, 1.2, 0.2, 0.6, shade(HERB, 0.1 * i)))
  }
  return parts
}

/** Glazed windows on all four sides of a w × d cabin, centred at height y. */
function cabinWindows(w: number, d: number, y: number, h: number): Part[] {
  const glow = { role: 'glow' } as const
  return [
    box('WindowF', 0, y, d / 2 + 0.05, w * 0.6, h, 0.06, GLASS, glow), box('WindowB', 0, y, -d / 2 - 0.05, w * 0.6, h, 0.06, GLASS, glow),
    box('WindowL', -w / 2 - 0.05, y, 0, 0.06, h, d * 0.6, GLASS, glow), box('WindowR', w / 2 + 0.05, y, 0, 0.06, h, d * 0.6, GLASS, glow),
  ]
}

function fireLookout(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, top = atLeast(p.floors * p.floorHeight - 2.5, 3), ch = clamp(p.floorHeight * 0.8, 2.2, 3.2)
  const cw = w * 0.7, cd = d * 0.7, floor = top + 0.1, half = (y: number, size: number) => size / 2 * (1 - 0.3 * y / top)
  const parts: Part[] = []
  for (const [i, sx, sz] of CORNERS) parts.push(beam(`Leg${i}`, [sx * w / 2, 0, sz * d / 2], [sx * w * 0.35, top, sz * d * 0.35], 0.25, 0.25, p.trim, { solid: true }))
  const y0 = top * 0.15, y1 = top * 0.85
  for (const s of SIDES) parts.push(beam(`Brace${faceName(s)}`, [-half(y0, w), y0, s * half(y0, d)], [half(y1, w), y1, s * half(y1, d)], 0.12, 0.12, p.trim))
  parts.push(box('Platform', 0, top, 0, cw + 0.8, 0.2, cd + 0.8, shade(p.trim, 0.1), { solid: true }))
  parts.push(box('Cabin', 0, floor + ch / 2, 0, cw, ch, cd, p.wall, { solid: true, role: 'wall' }))
  parts.push(...cabinWindows(cw, cd, floor + ch * 0.6, ch * 0.35), ...deckRails('Rail', cw + 0.8, cd + 0.8, floor, p.trim))
  parts.push(...buildRoof(p, p.roof, cw, cd, floor + ch, 'Cabin').parts)
  parts.push(beam('Ladder', [w / 2 + 1.5, 0, 0], [cw / 2 + 0.4, top, 0], 0.6, 0.08, p.trim))
  return parts
}

function station(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, top = Math.max(0.15, p.plinth) + p.floors * p.floorHeight
  const cy = clamp(p.floorHeight * 1.1, 3, 4.5), back = -d / 2, posts = clamp(Math.round(w / 4), 2, 6), track = w + 4
  const sleepers = clamp(Math.round(track / 1.2), 4, 24)
  const parts = westernHouse(ctx, { cornice: true }).parts
  parts.push(box('Platform', 0, 0.45, back - 1.2, w + 2, 0.9, 2.2, STONE, { solid: true }), box('Canopy', 0, cy, back - 1.2, w + 1, 0.15, 2.6, p.tile))
  for (let i = 0; i <= posts; i++) parts.push(column(`CanopyPost${i}`, -w / 2 + i * w / posts, back - 2, 0.9, cy - 0.9, 0.18, DARK))
  for (const s of SIDES) parts.push(box(`Rail${sideName(s)}`, 0, 0.15, back - 3.3 + s * 0.7, track, 0.15, 0.12, STEEL))
  for (let i = 0; i < sleepers; i++) parts.push(box(`Sleeper${i}`, -track / 2 + (i + 0.5) * track / sleepers, 0.05, back - 3.3, 0.25, 0.1, 2, SLEEPER))
  parts.push(
    { name: 'ClockRim', shape: 'cylinder', segments: 16, x: 0, y: top - 0.7, z: d / 2 + 0.05, w: 1.3, h: 0.06, d: 1.3, rx: Math.PI / 2, color: DARK },
    { name: 'Clock', shape: 'cylinder', segments: 16, x: 0, y: top - 0.7, z: d / 2 + 0.09, w: 1.1, h: 0.06, d: 1.1, rx: Math.PI / 2, color: '#f2ead8' },
  )
  return parts
}

function library(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), top = base + p.floors * p.floorHeight
  const parts = westernHouse(ctx, { cornice: true }).parts
  for (let i = 0; i < 3; i++) parts.push(box(`Step${i}`, 0, (i + 0.5) * 0.18, d / 2 + 1.6 - i * 0.45, atLeast(w * 0.5 - i * 0.4, 1), 0.18, 0.45, STONE, { solid: true }))
  for (const s of SIDES) {
    const x = s * (w * 0.25 + 0.6)
    parts.push(column(`LampPost${sideName(s)}`, x, d / 2 + 1.8, 0, 2.6, 0.12, DARK), box(`Lamp${sideName(s)}`, x, 2.75, d / 2 + 1.8, 0.35, 0.45, 0.35, GLASS, { role: 'glow' }))
  }
  parts.push(box('Frieze', 0, top - 0.55, d / 2 + 0.08, w * 0.8, 0.5, 0.08, shade(p.wall, 0.12)))
  parts.push(box('Plaque', 0, base + p.floorHeight * 0.95, d / 2 + 0.12, 2.2, 0.4, 0.06, p.accent))
  return parts
}

function cafe(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, z = d / 2 + 1.9
  const parts = westernHouse(ctx, { storefront: true, awning: true }).parts
  for (let k = 0; k < 2; k++) {
    const x = -w / 2 + 0.8 + k * 1.6, t = `Table${k}`
    parts.push(
      { name: t + 'Top', shape: 'cylinder', segments: 10, x, y: 0.75, z, w: 0.8, h: 0.06, d: 0.8, color: '#e8e2d4' },
      column(t + 'Leg', x, z, 0, 0.72, 0.08, DARK), column(t + 'Pole', x, z, 0.78, 1.2, 0.05, DARK),
      { name: t + 'Umbrella', shape: 'cylinder', segments: 8, top: 0, x, y: 2.15, z, w: 1.8, h: 0.4, d: 1.8, color: k % 2 ? p.accent : '#f0e6d2' },
    )
    for (const s of SIDES) parts.push(box(`${t}Chair${sideName(s)}`, x + s * 0.6, 0.25, z, 0.4, 0.5, 0.4, shade(p.accent, -0.15)))
  }
  parts.push(box('MenuBoard', w * 0.3 + 1.1, 0.5, d / 2 + 0.8, 0.6, 1, 0.08, DARK))
  return parts
}

function pottery(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, kr = clamp(d * 0.45, 1.6, 3.2), kx = w / 2 + kr / 2 + 0.3
  const parts = westernHouse(ctx, { awning: true }).parts
  parts.push(
    { name: 'Kiln', shape: 'dome', segments: 12, x: kx, y: kr * 0.45, z: 0, w: kr, h: kr * 0.9, d: kr, color: shade(p.wall, -0.25) },
    box('KilnMouth', kx, 0.4, kr / 2 - 0.05, 0.6, 0.6, 0.1, DARK),
    { name: 'KilnFlue', shape: 'cylinder', segments: 8, x: kx, y: kr * 0.9 + 0.3, z: 0, w: 0.35, h: 0.8, d: 0.35, color: shade(p.wall, -0.4) },
  )
  for (let i = 0; i < 3; i++) parts.push(...jar(`Jar${i}`, -w / 2 + 0.6 + i * 0.9, d / 2 + 1, 0.8 + (i % 2) * 0.3, i % 2 ? p.accent : CLAY))
  parts.push(
    box('WheelBase', w * 0.25, 0.2, d / 2 + 1.3, 0.3, 0.4, 0.3, DARK),
    { name: 'Wheel', shape: 'cylinder', segments: 12, x: w * 0.25, y: 0.45, z: d / 2 + 1.3, w: 0.7, h: 0.1, d: 0.7, color: SOIL },
  )
  return parts
}

function bathhouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), h = p.floors * p.floorHeight, top = base + h
  const sd = clamp(Math.min(w, d) * 0.22, 0.8, 3), iw = clamp(w * 0.35, 1.6, 5), ih = h + 0.8, portal = shade(p.wall, -0.08)
  const parts = westernHouse(ctx).parts
  for (const s of SIDES) {
    const tag = sideName(s)
    parts.push(
      { name: `SideDome${tag}`, shape: 'dome', segments: 10, x: s * (w / 2 - sd / 2 - 0.3), y: top + 0.24 + sd * 0.3, z: -(d / 2 - sd / 2 - 0.3), w: sd, h: sd * 0.6, d: sd, color: p.tile },
      { name: `SteamVent${tag}`, shape: 'cylinder', segments: 8, x: s * w * 0.15, y: top + 0.6, z: d * 0.3, w: 0.3, h: 0.6, d: 0.3, color: shade(p.wall, -0.2) },
      box(`Iwan${tag}`, s * iw / 2, base + ih / 2, d / 2 + 0.25, 0.5, ih, 0.5, portal, { solid: true }),
    )
  }
  parts.push(box('IwanTop', 0, base + ih - 0.3, d / 2 + 0.25, iw + 0.5, 0.6, 0.5, portal))
  return parts
}

function cistern(ctx: BuildContext): Part[] {
  const { p } = ctx, r = Math.min(p.width, p.depth), h = clamp(p.floorHeight * 0.9, 2, 4), th = h + r * 0.6 + 1.5
  const parts: Part[] = [
    { name: 'Drum', shape: 'cylinder', segments: 16, x: 0, y: h / 2, z: 0, w: r, h, d: r, color: p.wall, solid: true, role: 'wall' },
    { name: 'Dome', shape: 'dome', segments: 16, x: 0, y: h + r * 0.3, z: 0, w: r * 0.98, h: r * 0.6, d: r * 0.98, color: p.tile },
    box('Entrance', 0, h * 0.35, r / 2 + 0.5, 1.6, h * 0.7, 1.2, shade(p.wall, -0.1), { solid: true }),
    box('Doorway', 0, h * 0.3, r / 2 + 1.12, 1, h * 0.5, 0.05, DARK),
  ]
  for (const s of SIDES) {
    const x = s * (r / 2 + 0.6), n = `Tower${sideName(s)}`
    parts.push(box(n, x, th / 2, 0, 1.2, th, 1.2, p.wall, { solid: true, role: 'wall' }))
    for (const f of SIDES) parts.push(box(`${n}Vent${faceName(f)}`, x, th * 0.85, f * 0.63, 0.7, th * 0.15, 0.05, DARK))
    parts.push(box(`${n}Cap`, x, th + 0.1, 0, 1.5, 0.2, 1.5, shade(p.wall, -0.1)))
  }
  return parts
}

function coveredBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, dh = clamp(p.floorHeight * 0.6, 1.2, 2.5), sh = clamp(p.floorHeight * 0.8, 2, 3.2)
  const floor = dh + 0.125, windows = clamp(Math.round(w / 3), 2, 8), opening = atLeast(Math.min(0.9, w / windows - 0.3))
  const parts: Part[] = [
    box('Deck', 0, dh, 0, w, 0.25, d, shade(p.trim, 0.1), { solid: true }),
    box('Pier', 0, dh / 2, 0, 0.8, dh, d * 0.8, STONE, { solid: true }),
  ]
  for (const s of SIDES) {
    const face = faceName(s), z = s * (d / 2 - 0.08)
    parts.push(box(`Abutment${sideName(s)}`, s * (w / 2 - 0.6), dh / 2, 0, 1.2, dh, d + 0.6, STONE, { solid: true }))
    parts.push(box(`Side${face}`, 0, floor + sh / 2, z, w, sh, 0.15, p.wall, { role: 'wall' }))
    for (let i = 0; i < windows; i++) parts.push(box(`Window${face}${i}`, -w / 2 + (i + 0.5) * w / windows, floor + sh * 0.6, z, opening, 0.6, 0.18, DARK))
    parts.push(box(`Lintel${sideName(s)}`, s * (w / 2 - 0.1), floor + sh * 0.85, 0, 0.25, sh * 0.3, d, shade(p.wall, -0.1)))
  }
  parts.push(...buildRoof(p, p.roof, w, d, floor + sh).parts)
  return parts
}

function keep(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.3, p.plinth), fh = p.floorHeight, h = p.floors * fh
  const r = clamp(Math.min(w, d) * 0.22, 1.2, 3), th = h + 1.5, cap = r * 1.1, slits = clamp(p.windows, 0, 4), stone = shade(p.wall, -0.05)
  const parts: Part[] = [
    box('Plinth', 0, base / 2, 0, w + 0.8, base, d + 0.8, STONE, { solid: true }),
    box('Keep', 0, base + h / 2, 0, w, h, d, p.wall, { solid: true, role: 'wall' }),
    ...crenellations('Front', w, base + h, d / 2 - 0.2, p.wall), ...crenellations('Back', w, base + h, -d / 2 + 0.2, p.wall),
    ...door('', p.door, 0, d / 2 + 0.07, base, Math.min(1, fh / 2.7), shade(p.trim, -0.15)),
  ]
  for (const [i, sx, sz] of CORNERS) {
    const x = sx * w / 2, z = sz * d / 2
    parts.push({ name: `Turret${i}`, shape: 'cylinder', segments: 10, x, y: base + th / 2, z, w: r, h: th, d: r, color: stone, solid: true, role: 'wall' })
    parts.push({ name: `Turret${i}Cap`, shape: 'cylinder', segments: 10, top: 0, x, y: base + th + cap / 2, z, w: r * 1.15, h: cap, d: r * 1.15, color: p.tile })
  }
  for (let f = 1; f < p.floors; f++) for (let k = 0; k < slits; k++) {
    parts.push(box(`Slit${f}_${k}`, -w / 2 + (k + 0.5) * w / slits, base + (f + 0.6) * fh, d / 2 + 0.03, 0.22, 0.9, 0.05, DARK))
  }
  const roof = buildRoof(p, p.roof, atLeast(w - 0.6, 0.5), atLeast(d - 0.6, 0.5), base + h)
  parts.push(...roof.parts, column('FlagPole', 0, 0, roof.top, 2.5, 0.1, DARK), box('Flag', 0.55, roof.top + 2.1, 0, 1, 0.6, 0.04, p.accent))
  return parts
}

function bandstand(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, base = Math.max(0.5, p.plinth), height = p.floorHeight, spin = Math.PI / 8, radius = size / 2 - 0.2
  const corners = polygonCorners(8, radius, radius, spin)
  const parts: Part[] = [
    { name: 'Plinth', shape: 'cylinder', segments: 8, x: 0, y: base / 2, z: 0, w: size + 1, h: base, d: size + 1, ry: spin, color: STONE, solid: true },
    box('Step', 0, base / 4, (size + 1) / 2 + 0.3, 1.6, base / 2, 0.6, STONE),
  ]
  corners.forEach(([x, z], k) => {
    const [nx, nz] = corners[(k + 1) % corners.length]
    parts.push(column(`Column${k}`, x, z, base, height, 0.2, p.trim, { solid: true }))
    // Every side but the front one (towards +z) gets a railing.
    if ((z + nz) / 2 < radius * 0.8) parts.push(...railing(`Rail${k}`, [x, z], [nx, nz], base, 0.9, p.trim, 0.8))
  })
  parts.push(...rotatePartsY(buildRoof(p, p.roof, size, size, base + height, '', 8).parts, spin))
  parts.push(...lantern('Lamp', 0, base + height - 0.6, 0, GLASS))
  return parts
}

function observatory(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, y0 = Math.max(0.15, p.plinth) + p.floors * p.floorHeight + 0.24
  const ds = clamp(Math.min(w, d) * 0.6, 1.5, 7), sx = -w / 2 + 0.8, sz = d / 2 + 1.2
  const parts = westernHouse(ctx, { cornice: true }).parts
  parts.push(
    { name: 'DomeDrum', shape: 'cylinder', segments: 16, x: 0, y: y0 + 0.5, z: 0, w: ds, h: 1, d: ds, color: shade(p.wall, 0.1), role: 'wall' },
    { name: 'Dome', shape: 'dome', segments: 16, x: 0, y: y0 + 1 + ds * 0.25, z: 0, w: ds, h: ds * 0.5, d: ds, color: '#c8ccd0' },
    box('Shutter', 0, y0 + 1 + ds * 0.36, ds * 0.36, ds * 0.2, ds * 0.32, 0.06, DARK, { rx: -Math.PI / 4 }),
    beam('Telescope', [0, y0 + 1 + ds * 0.2, 0], [0, y0 + 1 + ds * 0.55, ds * 0.45], ds * 0.12, ds * 0.12, STEEL),
    { name: 'Sundial', shape: 'cylinder', segments: 12, x: sx, y: 0.45, z: sz, w: 1, h: 0.9, d: 1, color: STONE, solid: true },
    box('Gnomon', sx, 1.05, sz, 0.05, 0.3, 0.4, DARK, { rx: -0.6 }),
  )
  return parts
}

function towerHouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), fh = p.floorHeight
  const r = clamp(Math.min(w, d) * 0.32, 1.4, 3.2), x = -w / 2, z = d / 2, th = p.floors * fh + clamp(fh * 0.8, 2, 4), rh = clamp(r * 1.3, 1.5, 4)
  const parts = westernHouse(ctx).parts
  parts.push(
    { name: 'Turret', shape: 'cylinder', segments: 12, x, y: base + th / 2, z, w: r, h: th, d: r, color: p.wall, solid: true, role: 'wall' },
    { name: 'TurretRoof', shape: 'cylinder', segments: 12, top: 0, x, y: base + th + rh / 2, z, w: r * 1.2, h: rh, d: r * 1.2, color: p.tile },
    { name: 'TurretFinial', shape: 'cylinder', segments: 6, top: 0, x, y: base + th + rh + 0.3, z, w: 0.12, h: 0.6, d: 0.12, color: p.accent },
  )
  for (let f = 0; f < p.floors; f++) {
    const a = Math.PI / 4 + f * 0.9, out = r / 2 + 0.02
    parts.push(box(`TurretWindow${f}`, x + Math.sin(a) * out, base + (f + 0.6) * fh, z + Math.cos(a) * out, 0.3, 0.8, 0.06, GLASS, { ry: a, role: 'glow' }))
  }
  return parts
}

function schoolhouse(ctx: BuildContext): Part[] {
  const { p } = ctx, d = p.depth, body = westernHouse(ctx), top = body.top, fx = p.width / 2 + 1
  return [
    ...body.parts,
    box('Cupola', 0, top + 0.2, 0, 1, 1.2, 1, shade(p.wall, 0.1), { role: 'wall' }),
    box('CupolaOpeningF', 0, top + 0.3, 0.52, 0.6, 0.6, 0.04, DARK), box('CupolaOpeningB', 0, top + 0.3, -0.52, 0.6, 0.6, 0.04, DARK),
    { name: 'CupolaRoof', shape: 'cylinder', segments: 4, top: 0, x: 0, y: top + 1.2, z: 0, w: 1.4 * Math.SQRT2, h: 0.8, d: 1.4 * Math.SQRT2, ry: Math.PI / 4, color: p.tile },
    column('FlagPole', fx, d / 2 + 0.5, 0, 5, 0.1, DARK),
    box('Flag', fx + 0.5, 4.5, d / 2 + 0.5, 0.9, 0.55, 0.04, p.accent),
  ]
}

type Def = Omit<BuildingClass, 'style'>
const styled = (style: BuildingStyle) => (c: Def): BuildingClass => ({ ...c, style })
const forest = styled('forest'), city = styled('city'), desert = styled('desert'), mixed = styled('mixed')

/** Non-plot towers of this wave that may stand at a town centre (see CENTREPIECE_TOWERS in townLayout.ts). */
export const FOURTH_CENTREPIECE_TOWERS: readonly string[] = ['fo-fire-lookout', 'mx-keep']

export const STYLE_FOURTH_CLASSES: readonly BuildingClass[] = [
  forest({ id: 'fo-longhouse', category: 'dwelling', names: { zh: '长屋', en: 'Longhouse', ja: 'ロングハウス' }, plot: true, roofs: ['gable'], footprint: { w: [10, 16], d: [5, 7] }, floors: [1, 1], defaults: { chimney: false, windows: 1 }, tags: 'long hall timber carved posts smoke holes', build: longhouse }),
  forest({ id: 'fo-herbalist', category: 'shop', names: { zh: '草药铺', en: 'Herbalist’s hut', ja: '薬草屋' }, plot: true, roofs: ['gable', 'shed'], footprint: { w: [6, 9], d: [5, 7] }, floors: [1, 2], defaults: { sign: true, chimney: true }, tags: 'herbs drying rack garden apothecary', build: herbalist }),
  forest({ id: 'fo-fire-lookout', category: 'defense', names: { zh: '护林瞭望台', en: 'Fire lookout', ja: '森の火の見櫓' }, plot: false, roofs: ['cuanjian', 'gable'], footprint: { w: [4, 6], d: [4, 6] }, floors: [3, 5], defaults: { floorHeight: 3 }, tags: 'lookout ranger watch tower cabin ladder', build: fireLookout }),
  city({ id: 'ci-station', category: 'civic', names: { zh: '火车站', en: 'Railway station', ja: '駅舎' }, plot: true, roofs: ['gable', 'flat'], footprint: { w: [12, 18], d: [8, 11] }, floors: [1, 2], defaults: { door: 'double', sign: true, lanterns: true }, tags: 'train rail platform clock canopy', build: station }),
  city({ id: 'ci-library', category: 'civic', names: { zh: '图书馆', en: 'Public library', ja: '図書館' }, plot: true, roofs: ['flat', 'dome'], footprint: { w: [11, 15], d: [9, 12] }, floors: [2, 2], defaults: { door: 'double', windows: 3 }, tags: 'books reading hall steps lamps', build: library }),
  city({ id: 'ci-cafe', category: 'shop', names: { zh: '街边咖啡馆', en: 'Street café', ja: '街角のカフェ' }, plot: true, roofs: ['flat', 'gable'], footprint: { w: [6, 9], d: [6, 8] }, floors: [1, 3], defaults: { sign: true, lanterns: true }, tags: 'coffee cafe terrace tables umbrellas', build: cafe }),
  desert({ id: 'de-pottery', category: 'workshop', names: { zh: '陶器作坊', en: 'Potter’s yard', ja: '陶工房' }, plot: true, roofs: ['flat'], footprint: { w: [7, 10], d: [6, 8] }, floors: [1, 1], defaults: { door: 'arched' }, tags: 'potter kiln jars clay wheel', build: pottery }),
  desert({ id: 'de-bathhouse', category: 'civic', names: { zh: '圆顶浴场', en: 'Domed bathhouse', ja: 'ドームの浴場' }, plot: true, roofs: ['dome', 'flat'], footprint: { w: [9, 13], d: [8, 11] }, floors: [1, 1], defaults: { windows: 0, door: 'arched' }, tags: 'bath hammam domes steam portal', build: bathhouse }),
  desert({ id: 'de-cistern', category: 'water', names: { zh: '圆顶蓄水池', en: 'Domed cistern', ja: 'ドームの貯水槽' }, plot: true, roofs: ['dome'], footprint: { w: [7, 10], d: [7, 10] }, floors: [1, 1], defaults: { windows: 0 }, tags: 'reservoir water dome wind towers', build: cistern }),
  mixed({ id: 'mx-covered-bridge', category: 'bridge', names: { zh: '有顶木桥', en: 'Covered bridge', ja: '屋根付き橋' }, plot: false, roofs: ['gable'], footprint: { w: [10, 18], d: [3.5, 5] }, floors: [1, 1], defaults: {}, tags: 'covered timber bridge river roof', build: coveredBridge }),
  mixed({ id: 'mx-keep', category: 'defense', names: { zh: '城堡主楼', en: 'Castle keep', ja: '城の主塔' }, plot: false, roofs: ['flat', 'cuanjian'], footprint: { w: [8, 11], d: [8, 11] }, floors: [3, 4], defaults: { windows: 2, door: 'arched', floorHeight: 3.4 }, tags: 'castle keep turrets battlements flag', build: keep }),
  mixed({ id: 'mx-bandstand', category: 'civic', names: { zh: '音乐亭', en: 'Bandstand', ja: '野外音楽堂' }, plot: false, roofs: ['cuanjian', 'dome'], footprint: { w: [5, 8], d: [5, 8] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'music pavilion octagonal band park', build: bandstand }),
  mixed({ id: 'mx-observatory', category: 'civic', names: { zh: '天文台', en: 'Observatory', ja: '天文台' }, plot: true, roofs: ['flat'], footprint: { w: [8, 11], d: [8, 11] }, floors: [1, 2], defaults: { door: 'double' }, tags: 'astronomy telescope dome stars sundial', build: observatory }),
  mixed({ id: 'mx-tower-house', category: 'dwelling', names: { zh: '塔楼宅', en: 'Tower house', ja: '塔のある家' }, plot: true, roofs: ['gable', 'wudian'], footprint: { w: [8, 11], d: [7, 9] }, floors: [2, 3], defaults: { chimney: true }, tags: 'turret round tower stair residence', build: towerHouse }),
  mixed({ id: 'mx-schoolhouse', category: 'civic', names: { zh: '学堂', en: 'Schoolhouse', ja: '校舎' }, plot: true, roofs: ['gable', 'wudian'], footprint: { w: [9, 13], d: [7, 9] }, floors: [1, 2], defaults: { windows: 4 }, tags: 'school bell cupola flag classroom', build: schoolhouse }),
]
