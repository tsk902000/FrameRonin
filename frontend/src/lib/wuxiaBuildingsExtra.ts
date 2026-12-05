import type { BuildContext, BuildingClass, Part } from './buildingTypes'
import { beam, box, column, DARK, lantern, railing, rotatePartsY, STONE, translateParts } from './buildingParts'
import { buildRoof, door, GOLD, shade, wuxiaHall } from './buildingBodies'
import { crenellations, enclosureWall } from './wuxiaBuildings'
import {
  atLeast, BRONZE, cart, clamp, compound, deckRails, drumStand, flagpole, jar, lionPair, masonry, openFrame, PAVING,
  timber, trainingDummy, WATER, weaponRack, withParams,
} from './wuxiaBuildingsCourt'

/**
 * Second wave of original wuxia classes: courtyard compounds, temples and Taoist halls, defences and water works.
 * Each builder is original primitive geometry and stays valid across the whole parameter range.
 */

const hall = (ctx: BuildContext, o: Parameters<typeof wuxiaHall>[1] = {}): Part[] => wuxiaHall(ctx, o).parts

function stiltHouse(ctx: BuildContext): Part[] {
  const { p } = ctx, lift = clamp(p.floorHeight * 0.6, 1.2, 2.6), wood = timber(p)
  const parts = translateParts(hall(withParams(ctx, { plinth: 0.15 }), { porch: false }), 0, lift, 0)
  const xs = [-1, 0, 1].map(k => k * atLeast(p.width / 2 - 0.3)), zs = [-1, 1].map(k => k * atLeast(p.depth / 2 - 0.3))
  xs.forEach((x, i) => zs.forEach((z, j) => parts.push(column(`Stilt${i}${j}`, x, z, 0, lift, 0.26, wood, { solid: true }))))
  parts.push(box('Deck', 0, lift - 0.06, 0, p.width + 0.6, 0.12, p.depth + 0.6, shade(p.trim, -0.15), { solid: true }))
  parts.push(beam('Stair', [p.width / 2 + 1.8, 0.05, p.depth / 2 - 0.6], [p.width / 2 + 0.2, lift, p.depth / 2 - 0.6], 0.9, 0.12, wood))
  return parts
}

function farmhouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, houseD = clamp(d * 0.45, 1.2, 6)
  const house = hall(withParams(ctx, { depth: houseD, columns: false, balcony: false, doubleEave: false }), { porch: false })
  const parts = translateParts(house, 0, 0, -d / 2 + houseD / 2 + 0.3)
  const yard = d / 2 - 0.1, back = -d / 2 + houseD + 0.3, gate = Math.min(1, w / 4)
  parts.push(...railing('FenceL', [-w / 2, back], [-w / 2, yard + 0.5], 0, 1, timber(p)), ...railing('FenceR', [w / 2, back], [w / 2, yard + 0.5], 0, 1, timber(p)))
  parts.push(...railing('FenceFrontL', [-w / 2, yard], [-gate, yard], 0, 1, timber(p)), ...railing('FenceFrontR', [gate, yard], [w / 2, yard], 0, 1, timber(p)))
  parts.push({ name: 'Haystack', shape: 'cylinder', segments: 10, top: 0.5, x: w / 2 - 1.2, y: 0.8, z: d / 4, w: 1.6, h: 1.6, d: 1.6, color: '#c9a45c' })
  parts.push({ name: 'HaystackCap', shape: 'cylinder', segments: 10, top: 0, x: w / 2 - 1.2, y: 1.9, z: d / 4, w: 1, h: 0.6, d: 1, color: '#b18d48' })
  return parts
}

function taoistTemple(ctx: BuildContext): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth + 2.4, pole = clamp(p.floorHeight * 2.2, 4, 10)
  return [
    ...hall(ctx),
    { name: 'Altar', shape: 'cylinder', segments: 8, x: 0, y: 0.3, z: front, w: 2.6, h: 0.6, d: 2.6, color: STONE, solid: true },
    { name: 'Censer', shape: 'cylinder', segments: 8, top: 0.8, x: 0, y: 1, z: front, w: 0.9, h: 0.8, d: 0.9, color: BRONZE },
    { name: 'BaguaDisc', shape: 'cylinder', segments: 8, x: 0, y: p.plinth + p.floorHeight * 0.62, z: p.depth / 2 + 0.14, w: 1.1, h: 0.06, d: 1.1, rx: Math.PI / 2, color: '#2f2b2a' },
    ...flagpole('FlagL', -p.width / 2 - 1, front, pole, '#e8d7a8'),
    ...flagpole('FlagR', p.width / 2 + 1, front, pole, '#e8d7a8'),
  ]
}

function mountainGate(ctx: BuildContext): Part[] {
  const { p } = ctx, wingW = clamp(p.width * 0.35, 1, 5)
  const parts = hall(withParams(ctx, { floors: 1, balcony: false, sign: true }), { porch: false })
  for (const side of [-1, 1]) {
    parts.push(...enclosureWall(`Flank${side > 0 ? 'R' : 'L'}`, side * (p.width / 2 + wingW / 2), 0, wingW, 0.5, p, 2.4))
    parts.push(...door(`Side${side > 0 ? 'R' : 'L'}`, 'arched', side * p.width * 0.32, p.depth / 2 + 0.05, p.plinth, 0.8, shade(p.trim, -0.25)))
  }
  parts.push(...lionPair('Gate', Math.max(3, p.width * 0.45), p.depth / 2 + p.plinth + 1.6))
  return parts
}

/** Masonry base with a vaulted passage and a timber hall on top that holds a drum or a bell. */
function instrumentTower(ctx: BuildContext, instrument: 'drum' | 'bell'): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, baseH = clamp(p.floorHeight * 1.6, 3, 7), stone = masonry(p)
  const passage = clamp(w * 0.3, 0.6, 3.2), side = atLeast(w / 2 - passage / 2)
  const parts: Part[] = [
    ...[-1, 1].map(s => box(`Base${s > 0 ? 'R' : 'L'}`, s * (passage / 2 + side / 2), baseH / 2, 0, side, baseH, d, stone, { solid: true, role: 'wall' })),
    box('Vault', 0, baseH * 0.82, 0, passage, baseH * 0.36, d, stone, { solid: true }),
    box('Passage', 0, baseH * 0.32, 0, passage, baseH * 0.64, atLeast(d - 0.1), DARK),
    ...crenellations('Front', w, baseH, d / 2 - 0.2, stone), ...crenellations('Back', w, baseH, -d / 2 + 0.2, stone),
  ]
  const top = withParams(ctx, { width: atLeast(w * 0.7, 2), depth: atLeast(d * 0.7, 2), floors: clamp(p.floors, 1, 2), plinth: 0.2, balcony: false })
  parts.push(...translateParts(hall(top, { prefix: 'Top', porch: false }), 0, baseH, 0))
  const y = baseH + 0.3
  if (instrument === 'drum') parts.push(...translateParts(drumStand('Great', 0, 0, 1.8, p), 0, y, 0))
  else parts.push({ name: 'Bell', shape: 'cylinder', segments: 12, top: 0.6, x: 0, y: y + 1.6, z: 0, w: 1.4, h: 1.6, d: 1.4, color: BRONZE })
  return parts
}

function earthShrine(ctx: BuildContext): Part[] {
  const { p } = ctx
  const body = hall(withParams(ctx, { floors: 1, floorHeight: Math.min(p.floorHeight, 2.6), plinth: 0.3, windows: 0, balcony: false, columns: false, doubleEave: false }), { porch: false })
  return [...body, { name: 'Censer', shape: 'cylinder', segments: 8, x: 0, y: 0.35, z: p.depth / 2 + 1, w: 0.6, h: 0.7, d: 0.6, color: BRONZE }]
}

function whiteStupa(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, base = Math.max(0.6, p.plinth * 1.5), bulb = clamp(size * 0.7, 1.2, 10)
  const parts: Part[] = [
    box('Terrace', 0, base / 2, 0, size + 1.6, base, size + 1.6, STONE, { solid: true }),
    box('Pedestal', 0, base + 0.5, 0, size, 1, size, p.wall, { solid: true, role: 'wall' }),
    { name: 'Bulb', shape: 'dome', segments: 16, x: 0, y: base + 1, z: 0, w: bulb, h: bulb * 0.75, d: bulb, color: p.wall },
    { name: 'Neck', shape: 'cylinder', segments: 12, x: 0, y: base + 1 + bulb * 0.75 + 0.3, z: 0, w: bulb * 0.42, h: 0.6, d: bulb * 0.42, color: p.wall },
  ]
  let y = base + 1.6 + bulb * 0.75
  for (let i = 0; i < 9; i++) {
    const r = bulb * 0.34 * (1 - i * 0.07)
    parts.push({ name: `Ring${i}`, shape: 'cylinder', segments: 12, x: 0, y: y + 0.14, z: 0, w: r, h: 0.24, d: r, color: GOLD })
    y += 0.28
  }
  parts.push({ name: 'Canopy', shape: 'cylinder', segments: 12, top: 0.4, x: 0, y: y + 0.2, z: 0, w: bulb * 0.4, h: 0.4, d: bulb * 0.4, color: GOLD })
  parts.push({ name: 'Finial', shape: 'cylinder', segments: 8, top: 0, x: 0, y: y + 0.9, z: 0, w: 0.25, h: 1, d: 0.25, color: GOLD })
  return parts
}

function stelePavilion(ctx: BuildContext): Part[] {
  const { p } = ctx, base = Math.max(0.3, p.plinth)
  return [
    box('Plinth', 0, base / 2, 0, p.width + 0.8, base, p.depth + 0.8, STONE, { solid: true }),
    ...openFrame(ctx, p.width, p.depth, base, p.floorHeight),
    { name: 'Tortoise', shape: 'dome', segments: 10, x: 0, y: base, z: 0, w: 1.4, h: 0.7, d: 1.9, color: shade(STONE, -0.1) },
    box('Stele', 0, base + 1.5, 0, 1, 1.9, 0.28, shade(STONE, -0.2), { solid: true }),
  ]
}

function operaStage(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, deck = clamp(p.plinth + 0.8, 0.8, 2)
  return [
    box('Stage', 0, deck / 2, 0, w, deck, d, shade(p.trim, -0.2), { solid: true }),
    box('Backdrop', 0, deck + p.floorHeight / 2, -d / 2 + 0.15, w, p.floorHeight, 0.3, p.wall, { role: 'wall' }),
    ...[-1, 1].flatMap(s => door(`Wing${s > 0 ? 'R' : 'L'}`, 'plain', s * w * 0.3, -d / 2 + 0.32, deck, 0.8, DARK)),
    ...openFrame(ctx, w, d, deck, p.floorHeight),
    box('Steps', w / 2 + 0.5, deck / 4, d / 4, 1, deck / 2, 1.6, STONE, { solid: true }),
    ...(p.lanterns ? [-1, 1].flatMap(s => lantern(`StageLantern${s > 0 ? 'R' : 'L'}`, s * (w / 2 - 0.4), deck + p.floorHeight - 0.7, d / 2 - 0.2)) : []),
  ]
}

function yamen(ctx: BuildContext): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth + 1.8
  return [
    ...hall(withParams(ctx, { sign: true }), { bays: 5 }),
    ...drumStand('Grievance', p.width / 2 - 0.6, front, 1.4, p),
    ...flagpole('FlagL', -p.width / 2 - 0.6, front, clamp(p.floorHeight * 2, 4, 9), p.accent),
    ...lionPair('Hall', Math.max(3, p.width * 0.4), front),
    box('Screen', 0, 1.2, front + 3, Math.max(2, p.width * 0.5), 2.4, 0.4, p.wall, { solid: true, role: 'wall' }),
  ]
}

function escortAgency(ctx: BuildContext): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth + 1.6
  return [
    ...hall(ctx, { banner: true }),
    ...cart('Cart', -p.width / 2 + 1.2, front, p),
    box('Crate0', p.width / 2 - 1.2, 0.4, front, 0.8, 0.8, 0.8, shade(p.trim, -0.1), { solid: true }),
    box('Crate1', p.width / 2 - 1.2, 1.1, front, 0.6, 0.6, 0.6, shade(p.trim, 0.05)),
    ...flagpole('Pennant', p.width / 2 + 0.6, front + 1.2, clamp(p.floorHeight * 2, 4, 9), '#c8402f'),
  ]
}

function martialHall(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, hallD = clamp(d * 0.45, 1.5, 7)
  const parts = translateParts(hall(withParams(ctx, { depth: hallD, sign: true })), 0, 0, -d / 2 + hallD / 2)
  const yard = -d / 2 + hallD + 1, yardD = atLeast(d / 2 - yard, 1)
  parts.push(box('Yard', 0, 0.04, yard + yardD / 2, atLeast(w - 0.4), 0.08, yardD, PAVING))
  parts.push(...weaponRack('Rack', -w / 2 + 1.4, yard + 0.6, p), ...trainingDummy('DummyA', w / 4, yard + yardD * 0.4, p), ...trainingDummy('DummyB', w / 4 + 1.4, yard + yardD * 0.7, p))
  return parts
}

function pharmacy(ctx: BuildContext): Part[] {
  const { p } = ctx, x = p.width / 2 + 0.9
  const parts = hall(ctx, { openFront: true, banner: true })
  for (let i = 0; i < 3; i++) parts.push({ name: `Tray${i}`, shape: 'cylinder', segments: 10, x, y: 0.6 + i * 0.55, z: p.depth / 4, w: 1.1, h: 0.06, d: 1.1, color: '#b49562' })
  parts.push(box('RackPostA', x, 0.9, p.depth / 4 - 0.6, 0.08, 1.8, 0.08, timber(p)), box('RackPostB', x, 0.9, p.depth / 4 + 0.6, 0.08, 1.8, 0.08, timber(p)))
  return parts
}

function pawnshop(ctx: BuildContext): Part[] {
  const { p } = ctx, wallH = clamp(p.floorHeight * 1.2, 2.4, 6)
  return [
    ...hall(withParams(ctx, { columns: false, balcony: false }), { porch: false }),
    box('SignWall', 0, p.plinth + wallH / 2, p.depth / 2 + 0.25, clamp(p.width * 0.4, 0.8, 3), wallH, 0.12, p.accent),
    box('SignMark', 0, p.plinth + wallH / 2, p.depth / 2 + 0.33, clamp(p.width * 0.28, 0.5, 2.1), wallH * 0.5, 0.06, '#f1e6c8'),
  ]
}

function winery(ctx: BuildContext): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth + 1.2
  const parts = hall(ctx, { banner: true })
  for (let i = 0; i < 4; i++) parts.push(...jar(`Jar${i}`, -p.width / 2 + 0.8 + i * 1.1, front, 1.1, '#6c4a35'))
  return parts
}

function cornerTower(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, baseH = clamp(p.floorHeight * 1.8, 3, 8), stone = masonry(p)
  const parts: Part[] = [
    box('Bastion', 0, baseH / 2, 0, w, baseH, d, stone, { solid: true, role: 'wall' }),
    ...crenellations('Front', w, baseH, d / 2 - 0.2, stone), ...crenellations('Back', w, baseH, -d / 2 + 0.2, stone),
  ]
  const arm = withParams(ctx, { width: atLeast(w * 0.72, 2), depth: atLeast(d * 0.36, 1.5), floors: clamp(p.floors, 1, 2), plinth: 0.2, balcony: false, sign: false })
  parts.push(...translateParts(hall(arm, { prefix: 'ArmA', porch: false }), 0, baseH, 0))
  parts.push(...translateParts(rotatePartsY(hall(arm, { prefix: 'ArmB', porch: false }), Math.PI / 2), 0, baseH, 0))
  return parts
}

function arrowTower(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, height = p.floors * p.floorHeight, stone = masonry(p)
  const parts: Part[] = [box('Body', 0, height / 2, 0, w, height, d, stone, { solid: true, role: 'wall' })]
  const cols = clamp(Math.round(w / 1.6), 1, 12)
  for (let f = 0; f < p.floors; f++) for (let k = 0; k < cols; k++) {
    parts.push(box(`Slit${f}_${k}`, -w / 2 + (k + 0.5) * w / cols, f * p.floorHeight + p.floorHeight * 0.55, d / 2 + 0.03, 0.22, 0.6, 0.06, DARK))
  }
  parts.push(...buildRoof(p, p.roof, w + 0.4, d + 0.4, height).parts)
  return parts
}

function beaconTower(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, height = clamp(p.floorHeight * 2.2, 4, 11), top = size * 0.72, stone = masonry(p)
  return [
    { name: 'Mound', shape: 'cylinder', segments: 4, top: 0.72, x: 0, y: height / 2, z: 0, w: size * Math.SQRT2, h: height, d: size * Math.SQRT2, ry: Math.PI / 4, color: stone, solid: true, role: 'wall' },
    ...crenellations('Front', top, height, top / 2 - 0.2, stone), ...crenellations('Back', top, height, -top / 2 + 0.2, stone),
    { name: 'Brazier', shape: 'cylinder', segments: 10, top: 1.3, x: 0, y: height + 0.4, z: 0, w: 1, h: 0.8, d: 1, color: BRONZE },
    { name: 'Fire', shape: 'cylinder', segments: 8, top: 0, x: 0, y: height + 1.1, z: 0, w: 0.9, h: 0.9, d: 0.9, color: '#e2672c', role: 'glow' },
    beam('Ramp', [size / 2 + 2.5, 0, 0], [top / 2, height, 0], 1.2, 0.3, shade(stone, 0.1), { solid: true }),
  ]
}

function barracks(ctx: BuildContext): Part[] {
  const { p } = ctx, front = p.depth / 2 + p.plinth + 1.2
  return [
    ...hall(withParams(ctx, { floors: 1, balcony: false }), { bays: 7, porch: false }),
    ...weaponRack('RackL', -p.width / 4, front, p), ...weaponRack('RackR', p.width / 4, front, p),
    ...flagpole('Standard', p.width / 2 + 0.8, front, clamp(p.floorHeight * 2.4, 4, 10), p.accent),
  ]
}

function dock(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, shedD = clamp(d * 0.35, 1.5, 5), wood = timber(p)
  const waterD = atLeast(d - shedD - 0.5, 1)
  const parts = translateParts(hall(withParams(ctx, { depth: shedD, floors: 1, balcony: false, columns: false }), { porch: false, openFront: true }), 0, 0, -d / 2 + shedD / 2)
  const wz = d / 2 - waterD / 2
  parts.push(box('Water', 0, 0.03, wz, w, 0.06, waterD, WATER))
  parts.push(box('Pier', 0, 0.55, wz, clamp(w * 0.25, 0.8, 3), 0.15, waterD, shade(p.trim, -0.15), { solid: true }))
  for (let i = 0; i < 4; i++) parts.push(column(`Pile${i}`, (i % 2 ? 1 : -1) * clamp(w * 0.125, 0.4, 1.5), wz - waterD / 2 + (Math.floor(i / 2) + 0.5) * waterD / 2, 0, 0.9, 0.2, wood))
  parts.push(box('Boat', w / 4 + 0.6, 0.25, wz, 1.2, 0.4, clamp(waterD * 0.6, 0.6, 4), shade(p.trim, -0.4)))
  return parts
}

function wellPavilion(ctx: BuildContext): Part[] {
  const { p } = ctx
  return [
    ...openFrame(ctx, p.width, p.depth, 0, p.floorHeight),
    { name: 'WellRing', shape: 'cylinder', segments: 12, x: 0, y: 0.4, z: 0, w: 1.4, h: 0.8, d: 1.4, color: STONE, solid: true },
    { name: 'WellWater', shape: 'cylinder', segments: 12, x: 0, y: 0.79, z: 0, w: 1, h: 0.04, d: 1, color: WATER },
    box('Windlass', 0, 1.5, 0, 1.6, 0.12, 0.12, DARK),
  ]
}

function watersidePavilion(ctx: BuildContext): Part[] {
  const { p } = ctx, deck = 0.9
  const parts: Part[] = [box('Pond', 0, 0.03, 0, p.width + 4, 0.06, p.depth + 4, WATER)]
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(column(`Pier${sx}${sz}`, sx * atLeast(p.width / 2 - 0.4), sz * atLeast(p.depth / 2 - 0.4), 0, deck, 0.4, STONE, { solid: true }))
  parts.push(box('Deck', 0, deck, 0, p.width, 0.16, p.depth, shade(p.trim, -0.15), { solid: true }))
  parts.push(...deckRails('Rail', p.width, p.depth, deck + 0.08, p.trim), ...openFrame(ctx, p.width, p.depth, deck + 0.08, p.floorHeight))
  parts.push(beam('Walkway', [0, 0.05, p.depth / 2 + 2.2], [0, deck, p.depth / 2], 1.4, 0.15, shade(p.trim, -0.15), { solid: true }))
  return parts
}

function sluiceGate(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, bays = clamp(Math.round(w / 3), 1, 6), height = clamp(p.floorHeight, 2.4, 5)
  const parts: Part[] = [box('Channel', 0, 0.03, 0, w, 0.06, d + 4, WATER)]
  for (let i = 0; i <= bays; i++) parts.push(box(`Pier${i}`, -w / 2 + i * w / bays, height / 2, 0, 0.7, height, d, STONE, { solid: true }))
  for (let i = 0; i < bays; i++) parts.push(box(`Gate${i}`, -w / 2 + (i + 0.5) * w / bays, height * 0.35, 0, atLeast(w / bays - 0.75), height * 0.6, 0.18, timber(p)))
  parts.push(box('Walkway', 0, height + 0.1, 0, w + 0.7, 0.2, d, shade(STONE, 0.05), { solid: true }))
  parts.push(...openFrame(withParams(ctx, { roof: 'yingshan' }), clamp(w * 0.3, 1.5, 4), atLeast(d * 0.8, 1), height + 0.2, 2.2, 'Winch'))
  return parts
}

function coveredCorridor(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, bays = clamp(Math.round(w / 2.6), 1, 12), height = clamp(p.floorHeight * 0.85, 2.2, 4)
  const edge = atLeast(d / 2 - 0.15), span = atLeast(w - 0.3)
  const parts: Part[] = [box('Floor', 0, 0.1, 0, w, 0.2, d, STONE, { solid: true })]
  for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) parts.push(column(`Post${i}${s > 0 ? 'R' : 'L'}`, -span / 2 + i * span / bays, s * edge, 0.2, height, 0.22, p.trim))
  for (const s of [-1, 1]) parts.push(...railing(`Bench${s > 0 ? 'R' : 'L'}`, [-w / 2, s * edge], [w / 2, s * edge], 0.2, 0.5, shade(p.trim, -0.2), 1.3))
  parts.push(...buildRoof(p, p.roof, w + 0.3, d + 0.3, height + 0.2).parts)
  return parts
}

function noria(ctx: BuildContext): Part[] {
  const { p } = ctx, radius = clamp(p.width * 0.42, 1, 4), cy = radius + 0.3, wood = timber(p)
  const parts: Part[] = [
    box('Stream', 0, 0.03, 0, radius * 2 + 2, 0.06, p.depth + 3, WATER),
    { name: 'Rim', shape: 'cylinder', segments: 18, x: 0, y: cy, z: 0, w: radius * 2, h: 0.16, d: radius * 2, rz: Math.PI / 2, color: wood },
    { name: 'Hub', shape: 'cylinder', segments: 8, x: 0, y: cy, z: 0, w: 0.4, h: atLeast(p.depth * 0.6, 0.5), d: 0.4, rz: Math.PI / 2, color: DARK },
  ]
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2, cz = Math.cos(a), sy = Math.sin(a)
    parts.push(beam(`Spoke${k}`, [0, cy, 0], [0, cy + sy * radius, cz * radius], 0.08, 0.08, shade(wood, 0.1)))
    parts.push({ name: `Bucket${k}`, shape: 'cylinder', segments: 6, x: 0.15, y: cy + sy * radius, z: cz * radius, w: 0.22, h: 0.4, d: 0.22, rz: Math.PI / 2, color: '#7d9a5a' })
  }
  for (const s of [-1, 1]) {
    const tag = s > 0 ? 'R' : 'L'
    parts.push(beam(`Frame${tag}`, [s * 0.5, 0, -radius * 0.6], [s * 0.5, cy, 0], 0.18, 0.18, wood), beam(`FrameBack${tag}`, [s * 0.5, 0, radius * 0.6], [s * 0.5, cy, 0], 0.18, 0.18, wood))
  }
  parts.push(beam('Trough', [0.4, cy + radius + 0.1, -0.3], [radius + 1.5, cy + radius - 0.2, -0.3], 0.4, 0.2, wood))
  return parts
}

function boathouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, height = clamp(p.floorHeight * 1.1, 2.6, 5.5)
  const parts: Part[] = [box('Slip', 0, 0.03, 0, atLeast(w - 1.6), 0.06, d, WATER)]
  for (const s of [-1, 1]) parts.push(box(`Quay${s > 0 ? 'R' : 'L'}`, s * (w / 2 - 0.4), 0.3, 0, 0.8, 0.6, d, STONE, { solid: true }))
  parts.push(box('BackWall', 0, height / 2, -d / 2 + 0.15, w, height, 0.3, p.wall, { solid: true, role: 'wall' }))
  parts.push(...openFrame(ctx, w, d, 0.6, height))
  parts.push(box('Boat', 0, 0.3, 0, clamp(w * 0.3, 0.6, 3), 0.45, atLeast(d * 0.6, 0.8), shade(p.trim, -0.4)))
  parts.push(box('Mast', 0, 1.6, 0, 0.12, 2.4, 0.12, DARK))
  return parts
}

type ClassDef = Omit<BuildingClass, 'style'>
const def = (c: ClassDef): BuildingClass => ({ ...c, style: 'wuxia' })

export const WUXIA_EXTRA_CLASSES: readonly BuildingClass[] = [
  def({ id: 'wx-ancestral-hall', category: 'sacred', names: { zh: '祠堂', en: 'Ancestral hall', ja: '祠堂' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [12, 16], d: [12, 16] }, floors: [1, 1], defaults: { plinth: 0.8, sign: true }, tags: 'clan shrine lineage courtyard lions 宗祠', build: ctx => compound(ctx, { gate: 'roofed', lions: true, signboard: true }) }),
  def({ id: 'wx-academy', category: 'civic', names: { zh: '书院', en: 'Academy', ja: '書院' }, plot: true, roofs: ['xieshan', 'yingshan'], footprint: { w: [14, 20], d: [14, 20] }, floors: [1, 2], defaults: { sign: true }, tags: 'school study scholars courtyard archway 学堂', build: ctx => compound(ctx, { gate: 'arch', wings: true, signboard: true }) }),
  def({ id: 'wx-mansion', category: 'dwelling', names: { zh: '府邸', en: 'Two-court mansion', ja: '屋敷' }, plot: true, roofs: ['xieshan', 'wudian'], footprint: { w: [16, 22], d: [18, 24] }, floors: [1, 2], defaults: { lanterns: true }, tags: 'manor estate courtyard lions 大宅 二进院', build: ctx => compound(ctx, { gate: 'roofed', wings: true, middleHall: true, lions: true }) }),
  def({ id: 'wx-stilt-house', category: 'dwelling', names: { zh: '吊脚楼', en: 'Stilt house', ja: '高床の家' }, plot: true, roofs: ['xieshan', 'yingshan'], footprint: { w: [6, 9], d: [5, 7] }, floors: [1, 2], defaults: { balcony: true, columns: false }, tags: 'stilts raised hillside', build: stiltHouse }),
  def({ id: 'wx-farmhouse', category: 'dwelling', names: { zh: '农家小院', en: 'Farmhouse with yard', ja: '農家' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [7, 10], d: [8, 11] }, floors: [1, 1], defaults: { windows: 2, sign: false }, tags: 'farm haystack fence village', build: farmhouse }),
  def({ id: 'wx-taoist-temple', category: 'sacred', names: { zh: '道观', en: 'Taoist temple', ja: '道観' }, plot: true, roofs: ['xieshan', 'wudian'], footprint: { w: [12, 16], d: [10, 13] }, floors: [1, 2], defaults: { plinth: 0.9, doubleEave: true, sign: true, floorHeight: 4 }, tags: 'tao bagua altar censer flags 道教', build: taoistTemple }),
  def({ id: 'wx-mountain-gate', category: 'sacred', names: { zh: '山门', en: 'Temple mountain gate', ja: '山門' }, plot: false, roofs: ['xieshan', 'wudian'], footprint: { w: [10, 14], d: [5, 7] }, floors: [1, 1], defaults: { plinth: 0.6, sign: true }, tags: 'temple gate entrance lions', build: mountainGate }),
  def({ id: 'wx-drum-tower', category: 'civic', names: { zh: '鼓楼', en: 'Drum tower', ja: '鼓楼' }, plot: false, roofs: ['xieshan', 'cuanjian'], footprint: { w: [8, 12], d: [8, 12] }, floors: [1, 2], defaults: { doubleEave: true }, tags: 'tower drum passage time', build: ctx => instrumentTower(ctx, 'drum') }),
  def({ id: 'wx-bell-tower', category: 'civic', names: { zh: '钟楼', en: 'Bell tower', ja: '鐘楼' }, plot: false, roofs: ['cuanjian', 'xieshan'], footprint: { w: [8, 11], d: [8, 11] }, floors: [1, 2], defaults: {}, tags: 'tower bell passage', build: ctx => instrumentTower(ctx, 'bell') }),
  def({ id: 'wx-earth-shrine', category: 'sacred', names: { zh: '土地庙', en: 'Earth-god shrine', ja: '土地神の祠' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [3, 4.5], d: [3, 4] }, floors: [1, 1], defaults: { plinth: 0.3, columns: false }, tags: 'shrine small roadside', build: earthShrine }),
  def({ id: 'wx-white-stupa', category: 'sacred', names: { zh: '白塔', en: 'White stupa', ja: '白塔' }, plot: false, roofs: ['cuanjian'], footprint: { w: [6, 9], d: [6, 9] }, floors: [1, 1], defaults: { wall: '#f1ede3' }, tags: 'dagoba stupa bulb rings 喇嘛塔', build: whiteStupa }),
  def({ id: 'wx-stele-pavilion', category: 'civic', names: { zh: '碑亭', en: 'Stele pavilion', ja: '碑亭' }, plot: false, roofs: ['xieshan', 'cuanjian'], footprint: { w: [4, 6], d: [4, 6] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'tablet tortoise monument kiosk', build: stelePavilion }),
  def({ id: 'wx-opera-stage', category: 'civic', names: { zh: '古戏台', en: 'Opera stage', ja: '芝居舞台' }, plot: true, roofs: ['xieshan', 'yingshan'], footprint: { w: [8, 11], d: [7, 9] }, floors: [1, 1], defaults: { lanterns: true, floorHeight: 3.4 }, tags: 'theatre stage performance', build: operaStage }),
  def({ id: 'wx-yamen', category: 'civic', names: { zh: '衙门', en: 'Magistrate’s yamen', ja: '役所' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [12, 16], d: [9, 12] }, floors: [1, 1], defaults: { sign: true, plinth: 0.6 }, tags: 'court government drum lions screen 县衙', build: yamen }),
  def({ id: 'wx-escort-agency', category: 'shop', names: { zh: '镖局', en: 'Escort agency', ja: '鏢局' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [10, 14], d: [8, 11] }, floors: [1, 2], defaults: { sign: true }, tags: 'convoy guards cart pennant', build: escortAgency }),
  def({ id: 'wx-martial-hall', category: 'civic', names: { zh: '武馆', en: 'Martial arts hall', ja: '武館' }, plot: true, roofs: ['xieshan', 'yingshan'], footprint: { w: [10, 14], d: [10, 13] }, floors: [1, 1], defaults: { sign: true }, tags: 'dojo kung fu training dummies weapons', build: martialHall }),
  def({ id: 'wx-pharmacy', category: 'shop', names: { zh: '药铺', en: 'Herbal pharmacy', ja: '薬屋' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [6, 9], d: [6, 8] }, floors: [1, 2], defaults: { sign: true, door: 'open' }, tags: 'medicine herbs doctor drying', build: pharmacy }),
  def({ id: 'wx-pawnshop', category: 'shop', names: { zh: '当铺', en: 'Pawnshop', ja: '質屋' }, plot: true, roofs: ['yingshan', 'wudian'], footprint: { w: [6, 9], d: [7, 9] }, floors: [2, 3], defaults: { sign: true }, tags: 'pawn money lender sign wall', build: pawnshop }),
  def({ id: 'wx-winery', category: 'workshop', names: { zh: '酒坊', en: 'Winery', ja: '酒蔵' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [8, 11], d: [6, 8] }, floors: [1, 1], defaults: { sign: true, columns: false }, tags: 'wine brewery jars 酿酒', build: winery }),
  def({ id: 'wx-corner-tower', category: 'defense', names: { zh: '角楼', en: 'Corner tower', ja: '角楼' }, plot: false, roofs: ['xieshan', 'wudian'], footprint: { w: [8, 12], d: [8, 12] }, floors: [1, 2], defaults: { doubleEave: true }, tags: 'city wall bastion cross roof', build: cornerTower }),
  def({ id: 'wx-arrow-tower', category: 'defense', names: { zh: '箭楼', en: 'Arrow tower', ja: '箭楼' }, plot: false, roofs: ['xieshan', 'wudian'], footprint: { w: [10, 16], d: [6, 8] }, floors: [2, 3], defaults: { floorHeight: 3 }, tags: 'arrow slits fortress wall', build: arrowTower }),
  def({ id: 'wx-beacon-tower', category: 'defense', names: { zh: '烽火台', en: 'Beacon tower', ja: '烽火台' }, plot: false, roofs: ['flat'], footprint: { w: [6, 9], d: [6, 9] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'signal fire frontier rammed earth', build: beaconTower }),
  def({ id: 'wx-barracks', category: 'defense', names: { zh: '营房', en: 'Barracks', ja: '兵舎' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [12, 18], d: [6, 8] }, floors: [1, 1], defaults: { columns: false, windows: 4 }, tags: 'soldiers garrison camp weapons', build: barracks }),
  def({ id: 'wx-dock', category: 'water', names: { zh: '码头', en: 'River dock', ja: '船着き場' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [8, 12], d: [8, 12] }, floors: [1, 1], defaults: { sign: false }, tags: 'pier boat harbour jetty', build: dock }),
  def({ id: 'wx-well-pavilion', category: 'water', names: { zh: '井亭', en: 'Well pavilion', ja: '井戸の亭' }, plot: true, roofs: ['xieshan', 'cuanjian'], footprint: { w: [3.5, 5], d: [3.5, 5] }, floors: [1, 1], defaults: { floorHeight: 2.8 }, tags: 'well water kiosk', build: wellPavilion }),
  def({ id: 'wx-waterside-pavilion', category: 'water', names: { zh: '水榭', en: 'Waterside pavilion', ja: '水亭' }, plot: true, roofs: ['xieshan', 'cuanjian'], footprint: { w: [6, 9], d: [6, 9] }, floors: [1, 1], defaults: { floorHeight: 3, eaveCurve: 0.8 }, tags: 'pond lotus garden terrace', build: watersidePavilion }),
  def({ id: 'wx-sluice-gate', category: 'water', names: { zh: '水闸', en: 'Sluice gate', ja: '水門' }, plot: false, roofs: ['yingshan'], footprint: { w: [8, 14], d: [3, 5] }, floors: [1, 1], defaults: {}, tags: 'dam canal lock weir', build: sluiceGate }),
  def({ id: 'wx-covered-corridor', category: 'civic', names: { zh: '游廊', en: 'Covered corridor', ja: '回廊' }, plot: false, roofs: ['yingshan', 'xieshan'], footprint: { w: [10, 20], d: [2.4, 3.5] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'gallery walkway garden', build: coveredCorridor }),
  def({ id: 'wx-noria', category: 'water', names: { zh: '筒车', en: 'Noria water wheel', ja: '揚水車' }, plot: false, roofs: ['flat'], footprint: { w: [5, 8], d: [3, 5] }, floors: [1, 1], defaults: {}, tags: 'wheel irrigation buckets stream', build: noria }),
  def({ id: 'wx-boathouse', category: 'water', names: { zh: '船坞', en: 'Boathouse', ja: '舟小屋' }, plot: true, roofs: ['yingshan', 'xieshan'], footprint: { w: [8, 12], d: [10, 14] }, floors: [1, 1], defaults: { columns: true }, tags: 'boat slip shed harbour', build: boathouse }),
]
