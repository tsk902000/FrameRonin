import type { BuildContext, BuildingClass, BuildingStyle, Part } from './buildingTypes'
import { beam, box, column, DARK, STONE, translateParts } from './buildingParts'
import { buildRoof, door, shade, westernHouse, type HouseOptions } from './buildingBodies'
import { crenellations } from './wuxiaBuildings'
import { atLeast, clamp, deckRails, withParams } from './wuxiaBuildingsCourt'
import { prop } from './wuxiaBuildingProps'

/**
 * Third wave of original forest, city and desert classes (primitive meshes only): treehouse, sawmill, hunting lodge,
 * bank, fire station, hotel, kasbah, nomad tent and windcatcher house. Mirrored in building_styles_third.gd.
 */

const house = (ctx: BuildContext, o: HouseOptions = {}): Part[] => westernHouse(ctx, o).parts
const sideName = (s: number): string => (s > 0 ? 'R' : 'L')
const BARK = '#5b4632'
const ROPE = '#8a7550'

function treehouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, deck = clamp(p.floorHeight * 1.6, 3.5, 7), trunk = clamp(Math.min(w, d) * 0.3, 0.8, 2.4), crown = deck + p.floorHeight + 1.5
  const hut = withParams(ctx, { width: atLeast(w * 0.6, 1.5), depth: atLeast(d * 0.6, 1.5), floors: 1, plinth: 0.15, balcony: false })
  const parts: Part[] = [
    { name: 'Trunk', shape: 'cylinder', segments: 10, top: 0.8, x: 0, y: (crown + 0.1) / 2, z: -d * 0.2, w: trunk, h: crown + 0.1, d: trunk, color: BARK, solid: true },
    box('Deck', 0, deck, 0, w + 1, 0.2, d + 1, shade(p.trim, 0.15), { solid: true }),
    ...deckRails('Rail', w + 1, d + 1, deck + 0.1, p.trim),
    ...translateParts(house(hut, { timber: true }), 0, deck + 0.1, 0),
    beam('Ladder', [w / 2 + 2, 0, d / 2], [w / 2 + 0.4, deck, d / 2], 0.6, 0.1, p.trim),
  ]
  for (const [i, dx, dz, s] of [[0, 0, -0.2, 1], [1, -0.3, 0, 0.7], [2, 0.3, 0.2, 0.75]] as const) {
    parts.push({ name: `Crown${i}`, shape: 'dome', segments: 10, x: dx * w, y: crown, z: dz * d, w: w * 1.3 * s, h: 2.6 * s, d: d * 1.3 * s, color: shade('#4f7a3f', i * 0.08) })
  }
  return parts
}

const LOGS: readonly (readonly [number, number])[] = [[0.3, 0], [0.3, 0.6], [0.3, 1.2], [0.82, 0.3], [0.82, 0.9]]

function sawmill(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, bench = w / 2 - 1.6
  const parts = house(ctx, { timber: true, awning: true })
  LOGS.forEach(([y, dz], i) => parts.push({ name: `Log${i}`, shape: 'cylinder', segments: 8, x: -w / 2 + 1.5, y, z: d / 2 + 1.2 + dz, w: 0.6, h: 3, d: 0.6, rz: Math.PI / 2, color: shade(BARK, (i % 2) * 0.12) }))
  parts.push(box('SawBench', bench, 0.45, d / 2 + 1.6, 2.4, 0.9, 0.8, shade(p.trim, -0.1), { solid: true }))
  parts.push({ name: 'Blade', shape: 'cylinder', segments: 16, x: bench, y: 1, z: d / 2 + 1.6, w: 0.9, h: 0.04, d: 0.9, rx: Math.PI / 2, color: '#a9adb2' })
  return parts
}

function huntingLodge(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), porch = clamp(p.floorHeight, 2.4, 3.2)
  const parts = house(ctx, { timber: true })
  parts.push(box('Porch', 0, base, d / 2 + 1.1, atLeast(w - 0.4), 0.15, 2, shade(p.trim, 0.1), { solid: true }))
  for (const s of [-1, 1]) parts.push(column(`PorchPost${sideName(s)}`, s * atLeast(w / 2 - 0.4), d / 2 + 2, base, porch, 0.22, p.trim))
  parts.push(beam('PorchRoof', [0, base + porch + 0.35, d / 2], [0, base + porch, d / 2 + 2.3], atLeast(w - 0.2), 0.12, p.tile))
  const x = -w / 2 - 1.2
  parts.push(box('RackPostB', x, 0.9, -0.8, 0.1, 1.8, 0.1, p.trim), box('RackPostF', x, 0.9, 0.8, 0.1, 1.8, 0.1, p.trim), box('RackBar', x, 1.75, 0, 0.1, 0.1, 1.8, p.trim))
  parts.push(box('PeltA', x, 1.2, -0.4, 0.04, 1, 0.6, '#8a6440'), box('PeltB', x, 1.25, 0.4, 0.04, 0.9, 0.55, '#6e5034'))
  parts.push(...prop('woodpile', 'Wood', w / 2 + 1.2, 0, p))
  return parts
}

function bank(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), n = clamp(Math.round(w / 2.5), 2, 8), colH = Math.min(p.floors, 2) * p.floorHeight
  const span = atLeast(w - 1), z = d / 2 + 1.1, marble = shade(p.wall, 0.15)
  const parts = house(ctx, { cornice: true })
  parts.push(box('Stylobate', 0, base / 2, z, span + 0.6, base, 2.2, STONE, { solid: true }), box('Steps', 0, base / 4, z + 1.4, span, base / 2, 0.8, STONE))
  for (let i = 0; i <= n; i++) parts.push(column(`Column${i}`, -span / 2 + i * span / n, z, base, colH, 0.5, marble, { solid: true }))
  parts.push(box('Entablature', 0, base + colH + 0.25, z, span + 0.6, 0.5, 1.6, shade(p.wall, 0.1)))
  parts.push({ name: 'Pediment', shape: 'prism', x: 0, y: base + colH + 1.1, z, w: span + 0.6, h: 1.2, d: 1.6, color: marble })
  return parts
}

function fireStation(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), t = clamp(Math.min(w, d) * 0.3, 1.6, 3)
  const towerH = p.floors * p.floorHeight + clamp(p.floorHeight * 1.5, 3, 6), x = w / 2 + t / 2, z = -d / 4
  const parts = house(ctx, { cornice: true })
  parts.push(box('HoseTower', x, base + towerH / 2, z, t, towerH, t, p.wall, { solid: true, role: 'wall' }))
  for (let k = 0; k < 3; k++) parts.push(box(`TowerSlit${k}`, x, base + towerH * (0.35 + k * 0.2), z + t / 2 + 0.03, 0.3, towerH * 0.12, 0.05, DARK))
  parts.push(...translateParts(buildRoof(p, 'cuanjian', t + 0.4, t + 0.4, base + towerH, 'Tower').parts, x, 0, z))
  parts.push({ name: 'AlarmBell', shape: 'cylinder', segments: 10, top: 0.6, x, y: base + towerH - 0.6, z: z + t / 2 + 0.3, w: 0.5, h: 0.5, d: 0.5, color: '#c9a13b' })
  parts.push(box('Stripe', 0, base + p.floorHeight - 0.2, d / 2 + 0.05, w, 0.25, 0.05, p.accent))
  return parts
}

function hotel(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), top = base + p.floors * p.floorHeight, sign = clamp(w * 0.6, 1.5, 8)
  const parts = house(ctx, { cornice: true })
  parts.push(box('RoofSign', 0, top + 1.1, 0, sign, 1.4, 0.15, p.accent, { role: 'glow' }))
  for (const s of [-1, 1]) parts.push(box(`SignLeg${sideName(s)}`, s * sign * 0.4, top + 0.25, 0, 0.12, 0.5, 0.12, DARK))
  parts.push(box('Canopy', 0, base + 2.8, d / 2 + 1.6, 3, 0.15, 3.2, p.accent))
  for (const s of [-1, 1]) parts.push(column(`CanopyPost${sideName(s)}`, s * 1.4, d / 2 + 3.1, base, 2.8, 0.12, DARK))
  return parts
}

const CORNERS: readonly (readonly [number, number, number])[] = [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]]

function kasbah(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), h = p.floors * p.floorHeight, tower = clamp(Math.min(w, d) * 0.25, 1.4, 3.5)
  const th = h + clamp(p.floorHeight, 2.4, 4), slits = clamp(p.windows, 0, 6), top = tower * 0.85 / 2 - 0.2
  const parts: Part[] = [
    box('Base', 0, base / 2, 0, w + 0.4, base, d + 0.4, shade(p.wall, -0.1), { solid: true }),
    box('Keep', 0, base + h / 2, 0, w, h, d, p.wall, { solid: true, role: 'wall' }),
    ...crenellations('Front', w, base + h, d / 2 - 0.2, p.wall), ...crenellations('Back', w, base + h, -d / 2 + 0.2, p.wall),
    ...door('', p.door, 0, d / 2 + 0.07, base, Math.min(1, p.floorHeight / 2.7), shade(p.trim, -0.15)),
  ]
  for (const [i, sx, sz] of CORNERS) {
    const tx = sx * w / 2, tz = sz * d / 2
    parts.push({ name: `Tower${i}`, shape: 'cylinder', segments: 4, top: 0.85, x: tx, y: base + th / 2, z: tz, w: tower * Math.SQRT2, h: th, d: tower * Math.SQRT2, ry: Math.PI / 4, color: shade(p.wall, -0.05), solid: true, role: 'wall' })
    for (const [k, mx, mz] of CORNERS) parts.push(box(`Tower${i}Merlon${k}`, tx + mx * top, base + th + 0.3, tz + mz * top, 0.35, 0.6, 0.35, shade(p.wall, -0.05)))
  }
  for (let k = 0; k < slits; k++) parts.push(box(`Slit${k}`, -w / 2 + (k + 0.5) * w / slits, base + h * 0.65, d / 2 + 0.03, 0.3, 0.8, 0.05, DARK))
  return parts
}

function tent(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight * 0.8, 1.8, 3.2)
  const parts: Part[] = [
    box('Rug', 0, 0.02, 0, w + 1, 0.04, d + 1, p.accent, { solid: true }),
    { name: 'Canopy', shape: 'prism', x: 0, y: h / 2 + 0.04, z: 0, w, h, d, color: shade(p.wall, -0.1) },
    column('PoleFront', 0, d / 2, 0, h + 0.3, 0.1, DARK), column('PoleBack', 0, -d / 2, 0, h + 0.3, 0.1, DARK),
    beam('Flap', [0, h * 0.85, d / 2], [0, h * 0.6, d / 2 + 1.4], w * 0.5, 0.04, p.wall),
  ]
  for (const [end, z] of [['F', d / 2], ['B', -d / 2]] as const) for (const s of [-1, 1]) {
    parts.push(beam(`Guy${end}${sideName(s)}`, [0, h, z], [s * w * 0.6, 0, z + (z > 0 ? 1.2 : -1.2)], 0.03, 0.03, ROPE))
  }
  parts.push(box('CushionL', -w * 0.25, 0.15, d / 2 + 0.8, 0.8, 0.25, 0.5, shade(p.accent, 0.25)), box('CushionR', w * 0.25, 0.15, d / 2 + 0.8, 0.8, 0.25, 0.5, shade(p.accent, -0.2)))
  return parts
}

const VENTS: readonly (readonly [number, number])[] = [[0, 0], [1, Math.PI / 2], [2, Math.PI], [3, -Math.PI / 2]]

function windcatcherHouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, base = Math.max(0.15, p.plinth), top = base + p.floors * p.floorHeight
  const s = clamp(Math.min(w, d) * 0.25, 1, 2.4), th = clamp(p.floorHeight * 1.2, 2.5, 5), x = w / 4, z = -d / 4, offset = s / 2 + 0.03
  const parts = house(ctx)
  parts.push(box('Windcatcher', x, top + th / 2, z, s, th, s, p.wall, { solid: true, role: 'wall' }))
  for (const [k, ry] of VENTS) parts.push(box(`Vent${k}`, x + Math.sin(ry) * offset, top + th * 0.75, z + Math.cos(ry) * offset, s * 0.6, th * 0.35, 0.05, DARK, { ry }))
  parts.push(box('WindcatcherCap', x, top + th + 0.1, z, s + 0.3, 0.2, s + 0.3, shade(p.wall, -0.1)))
  parts.push(...prop('tree', 'Palm', -w / 2 - 1, d / 2, p, '#5f7f3a'))
  return parts
}

type Def = Omit<BuildingClass, 'style'>
const styled = (style: BuildingStyle) => (c: Def): BuildingClass => ({ ...c, style })
const forest = styled('forest'), city = styled('city'), desert = styled('desert')

export const STYLE_THIRD_CLASSES: readonly BuildingClass[] = [
  forest({ id: 'fo-treehouse', category: 'dwelling', names: { zh: '树屋', en: 'Treehouse', ja: 'ツリーハウス' }, plot: true, roofs: ['gable', 'shed'], footprint: { w: [5, 8], d: [5, 8] }, floors: [1, 1], defaults: { chimney: false }, tags: 'tree hut platform ladder', build: treehouse }),
  forest({ id: 'fo-sawmill', category: 'workshop', names: { zh: '锯木厂', en: 'Sawmill', ja: '製材所' }, plot: true, roofs: ['gable', 'shed'], footprint: { w: [8, 11], d: [6, 8] }, floors: [1, 1], defaults: { door: 'double', chimney: false }, tags: 'logs saw timber lumber', build: sawmill }),
  forest({ id: 'fo-hunting-lodge', category: 'inn', names: { zh: '猎人小屋', en: 'Hunting lodge', ja: '狩猟小屋' }, plot: true, roofs: ['gable'], footprint: { w: [8, 11], d: [7, 9] }, floors: [1, 2], defaults: { chimney: true, sign: true, lanterns: true }, tags: 'lodge hunters porch pelts', build: huntingLodge }),
  city({ id: 'ci-bank', category: 'civic', names: { zh: '银行', en: 'Bank', ja: '銀行' }, plot: true, roofs: ['flat', 'gable'], footprint: { w: [10, 14], d: [9, 12] }, floors: [2, 3], defaults: { door: 'double', sign: true }, tags: 'bank portico columns pediment', build: bank }),
  city({ id: 'ci-fire-station', category: 'civic', names: { zh: '消防站', en: 'Fire station', ja: '消防署' }, plot: true, roofs: ['flat'], footprint: { w: [9, 12], d: [9, 12] }, floors: [2, 3], defaults: { door: 'garage', accent: '#b8322a' }, tags: 'fire brigade hose tower garage', build: fireStation }),
  city({ id: 'ci-hotel', category: 'inn', names: { zh: '旅馆大楼', en: 'Hotel', ja: 'ホテル' }, plot: true, roofs: ['flat'], footprint: { w: [10, 14], d: [10, 13] }, floors: [4, 6], defaults: { balcony: true, sign: true, lanterns: true, windows: 4 }, tags: 'hotel sign canopy rooms', build: hotel }),
  desert({ id: 'de-kasbah', category: 'dwelling', names: { zh: '堡垒宅', en: 'Kasbah', ja: 'カスバ' }, plot: true, roofs: ['flat'], footprint: { w: [9, 13], d: [9, 13] }, floors: [2, 3], defaults: { windows: 2, door: 'arched' }, tags: 'fortified towers mud crenellations', build: kasbah }),
  desert({ id: 'de-tent', category: 'dwelling', names: { zh: '游牧帐篷', en: 'Nomad tent', ja: '遊牧民のテント' }, plot: true, roofs: ['gable'], footprint: { w: [5, 8], d: [4, 6] }, floors: [1, 1], defaults: { wall: '#5b4636', accent: '#a8452f' }, tags: 'nomad bedouin tent rug', build: tent }),
  desert({ id: 'de-windcatcher', category: 'dwelling', names: { zh: '风塔民居', en: 'Windcatcher house', ja: '風の塔の家' }, plot: true, roofs: ['flat'], footprint: { w: [8, 11], d: [8, 11] }, floors: [1, 2], defaults: {}, tags: 'badgir wind tower cooling', build: windcatcherHouse }),
]
