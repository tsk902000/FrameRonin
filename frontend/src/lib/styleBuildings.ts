import type { BuildContext, BuildingClass, BuildingStyle, BuildParams, Part } from './buildingTypes'
import { beam, box, DARK, GLASS, railing, STONE, translateParts } from './buildingParts'
import { buildRoof, shade, westernHouse, type HouseOptions } from './buildingBodies'

/** Original forest, city, desert, wasteland and mixed-style classes built from primitive meshes. */

const house = (o: HouseOptions = {}) => (ctx: BuildContext) => westernHouse(ctx, o).parts

function chapel(ctx: BuildContext): Part[] {
  const { p } = ctx, tower = Math.min(3.2, p.width * 0.4), towerH = p.floors * p.floorHeight + 4
  const body = westernHouse(ctx, { timber: false }).parts
  const z = p.depth / 2 + tower / 2 - 0.2
  return [
    ...body,
    box('BellTower', 0, towerH / 2, z, tower, towerH, tower, p.wall, { solid: true, role: 'wall' }),
    box('Belfry', 0, towerH - 1, z + tower / 2 + 0.03, tower * 0.45, 1.2, 0.08, DARK),
    { name: 'Spire', shape: 'cylinder', segments: 4, top: 0, x: 0, y: towerH + 1.8, z, w: tower + 0.4, h: 3.6, d: tower + 0.4, color: p.tile },
    box('SpireCross', 0, towerH + 3.9, z, 0.12, 0.8, 0.12, p.accent),
  ]
}

function minaret(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, height = p.floors * p.floorHeight
  return [
    box('Base', 0, 0.8, 0, size + 1, 1.6, size + 1, p.wall, { solid: true }),
    { name: 'Shaft', shape: 'cylinder', segments: 10, top: 0.85, x: 0, y: 1.6 + height / 2, z: 0, w: size, h: height, d: size, color: p.wall, solid: true, role: 'wall' },
    { name: 'Gallery', shape: 'cylinder', segments: 10, x: 0, y: 1.6 + height + 0.2, z: 0, w: size * 1.25, h: 0.4, d: size * 1.25, color: p.trim },
    { name: 'Lantern', shape: 'cylinder', segments: 10, x: 0, y: 1.6 + height + 1.2, z: 0, w: size * 0.7, h: 1.6, d: size * 0.7, color: GLASS, role: 'glow' },
    { name: 'Dome', shape: 'dome', segments: 10, x: 0, y: 1.6 + height + 2.4, z: 0, w: size * 0.85, h: size * 0.6, d: size * 0.85, color: p.tile },
    { name: 'Finial', shape: 'cylinder', segments: 6, top: 0, x: 0, y: 1.6 + height + 2.4 + size * 0.3 + 0.5, z: 0, w: 0.2, h: 1, d: 0.2, color: p.accent },
  ]
}

function lookout(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, deck = p.floorHeight * 2
  const parts: Part[] = []
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(`Leg${sx}${sz}`, sx * (w / 2 - 0.2), deck / 2, sz * (d / 2 - 0.2), 0.3, deck, 0.3, p.trim, { solid: true }))
  parts.push(box('Deck', 0, deck, 0, w + 0.4, 0.25, d + 0.4, shade(p.trim, 0.15), { solid: true }))
  parts.push(...railing('RailFront', [-w / 2, d / 2], [w / 2, d / 2], deck + 0.12, 1, p.trim), ...railing('RailBack', [-w / 2, -d / 2], [w / 2, -d / 2], deck + 0.12, 1, p.trim))
  parts.push(beam('Ladder', [0, 0, d / 2 + 1.8], [0, deck, d / 2], 0.6, 0.1, p.trim))
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(`Post${sx}${sz}`, sx * (w / 2 - 0.1), deck + 1.2, sz * (d / 2 - 0.1), 0.15, 2.2, 0.15, p.trim))
  parts.push(...buildRoof(p, p.roof, w, d, deck + 2.3).parts)
  return parts
}

function manor(ctx: BuildContext): Part[] {
  const { p } = ctx
  const core = westernHouse(ctx, { cornice: true }).parts
  const wingW = p.width * 0.35, wingCtx = { ...ctx, p: { ...p, width: wingW, depth: p.depth * 0.8, floors: Math.max(1, p.floors - 1), balcony: false, sign: false } }
  const parts = [...core]
  for (const side of [-1, 1]) parts.push(...translateParts(westernHouse(wingCtx).parts, side * (p.width / 2 + wingW / 2 - 0.1), 0, -p.depth * 0.08, side < 0 ? 'WingL' : 'WingR'))
  return parts
}

function clockTower(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, height = p.floors * p.floorHeight
  const parts: Part[] = [
    box('Plinth', 0, 0.4, 0, size + 1, 0.8, size + 1, STONE, { solid: true }),
    box('Tower', 0, 0.8 + height / 2, 0, size, height, size, p.wall, { solid: true, role: 'wall' }),
    box('Door', 0, 1.9, size / 2 + 0.05, 1.3, 2.2, 0.12, shade(p.trim, -0.2)),
  ]
  const faces = [[0, size / 2 + 0.06, 0], [0, -size / 2 - 0.06, Math.PI], [size / 2 + 0.06, 0, Math.PI / 2], [-size / 2 - 0.06, 0, -Math.PI / 2]] as const
  faces.forEach(([x, z, ry], i) => parts.push({ name: `Clock${i}`, shape: 'cylinder', segments: 16, x, y: 0.8 + height - 1.4, z, w: size * 0.6, h: 0.1, d: size * 0.6, rx: Math.PI / 2, ry, color: '#f2ead2', role: 'glow' }))
  parts.push(...buildRoof(p, 'cuanjian', size, size, 0.8 + height).parts)
  return parts
}

function windmill(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, height = p.floors * p.floorHeight + 2, hub = height - 0.4
  const parts: Part[] = [
    { name: 'Tower', shape: 'cylinder', segments: 10, top: 0.7, x: 0, y: height / 2, z: 0, w: size, h: height, d: size, color: p.wall, solid: true, role: 'wall' },
    { name: 'Cap', shape: 'cylinder', segments: 10, top: 0, x: 0, y: height + 1, z: 0, w: size * 0.8, h: 2, d: size * 0.8, color: p.tile },
    box('Door', 0, 1.1, size / 2 - 0.05, 1.1, 2.1, 0.12, shade(p.trim, -0.2)),
    { name: 'Hub', shape: 'cylinder', segments: 8, x: 0, y: hub, z: size * 0.42 + 0.3, w: 0.5, h: 0.7, d: 0.5, rx: Math.PI / 2, color: DARK },
  ]
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4, length = size * 1.3
    parts.push(beam(`Sail${k}`, [Math.cos(a) * 0.3, hub + Math.sin(a) * 0.3, size * 0.42 + 0.6], [Math.cos(a) * length, hub + Math.sin(a) * length, size * 0.42 + 0.6], 0.1, 0.9, '#efe6d2'))
  }
  return parts
}

function flatBridge(ctx: BuildContext): Part[] {
  const { p } = ctx, span = p.width, width = p.depth, deck = 1.6, arches = Math.max(2, Math.round(span / 5))
  const parts: Part[] = [box('Deck', 0, deck, 0, span, 0.5, width, shade(STONE, 0.05), { solid: true })]
  for (let i = 0; i <= arches; i++) parts.push(box(`Pier${i}`, -span / 2 + i * span / arches, deck / 2, 0, 0.9, deck, width, STONE, { solid: true }))
  for (const s of [-1, 1]) parts.push(box(`Parapet${s > 0 ? 'R' : 'L'}`, 0, deck + 0.55, s * (width / 2 - 0.15), span, 0.6, 0.25, STONE))
  // Approach ramps, so a street can run onto the deck when the bridge carries a gate street over a moat.
  for (const s of [-1, 1]) parts.push(beam(`Ramp${s > 0 ? 'R' : 'L'}`, [s * (span / 2 + 2.5), 0.05, 0], [s * span / 2, deck + 0.25, 0], width * 0.8, 0.3, STONE, { solid: true }))
  return parts
}

type Def = Omit<BuildingClass, 'style'>
const styled = (style: BuildingStyle) => (c: Def): BuildingClass => ({ ...c, style })
const forest = styled('forest'), city = styled('city'), desert = styled('desert'), wasteland = styled('wasteland'), mixed = styled('mixed')

export const STYLE_CLASSES: readonly BuildingClass[] = [
  forest({ id: 'fo-cottage', category: 'dwelling', names: { zh: '林间民居', en: 'Timber cottage', ja: '森の小屋' }, plot: true, roofs: ['gable', 'shed'], footprint: { w: [6, 8], d: [5, 7] }, floors: [1, 2], defaults: { chimney: true }, tags: 'house home', build: house({ timber: true }) }),
  forest({ id: 'fo-tavern', category: 'inn', names: { zh: '森林酒馆', en: 'Forest tavern', ja: '森の酒場' }, plot: true, roofs: ['gable'], footprint: { w: [9, 12], d: [7, 9] }, floors: [2, 3], defaults: { balcony: true, sign: true, lanterns: true, chimney: true }, tags: 'inn pub', build: house({ timber: true }) }),
  forest({ id: 'fo-chapel', category: 'sacred', names: { zh: '林间教堂', en: 'Chapel', ja: '礼拝堂' }, plot: true, roofs: ['gable'], footprint: { w: [7, 9], d: [10, 13] }, floors: [1, 1], defaults: { roofPitch: 1.2, door: 'arched', floorHeight: 4 }, tags: 'church sanctuary bell', build: chapel }),
  forest({ id: 'fo-workshop', category: 'workshop', names: { zh: '木工坊', en: 'Workshop', ja: '工房' }, plot: true, roofs: ['shed', 'gable'], footprint: { w: [7, 10], d: [6, 8] }, floors: [1, 1], defaults: { chimney: true, door: 'double' }, tags: 'craft mill', build: house({ timber: true, awning: true }) }),
  forest({ id: 'fo-market', category: 'shop', names: { zh: '林地商铺', en: 'Village shop', ja: '村の店' }, plot: true, roofs: ['gable'], footprint: { w: [6, 9], d: [6, 8] }, floors: [1, 2], defaults: { sign: true }, tags: 'store market', build: house({ timber: true, storefront: true, awning: true }) }),
  city({ id: 'ci-townhouse', category: 'dwelling', names: { zh: '联排住宅', en: 'Townhouse', ja: '町家' }, plot: true, roofs: ['flat', 'gable'], footprint: { w: [6, 8], d: [8, 10] }, floors: [3, 4], defaults: {}, tags: 'house terrace', build: house({ cornice: true }) }),
  city({ id: 'ci-apartment', category: 'dwelling', names: { zh: '公寓楼', en: 'Apartment block', ja: '集合住宅' }, plot: true, roofs: ['flat'], footprint: { w: [10, 14], d: [9, 12] }, floors: [4, 6], defaults: { balcony: true, windows: 4 }, tags: 'flats residential', build: house({ cornice: true }) }),
  city({ id: 'ci-shop', category: 'shop', names: { zh: '街角商店', en: 'Corner shop', ja: '街角の店' }, plot: true, roofs: ['flat'], footprint: { w: [7, 10], d: [7, 9] }, floors: [2, 3], defaults: { sign: true }, tags: 'store commercial', build: house({ storefront: true, awning: true, cornice: true }) }),
  city({ id: 'ci-office', category: 'civic', names: { zh: '办公楼', en: 'Office tower', ja: 'オフィスビル' }, plot: true, roofs: ['flat'], footprint: { w: [10, 14], d: [10, 14] }, floors: [5, 8], defaults: { windows: 6, windowSize: 1.4 }, tags: 'office business glass', build: house({ cornice: true }) }),
  city({ id: 'ci-hall', category: 'civic', names: { zh: '市政厅', en: 'Civic hall', ja: '市庁舎' }, plot: true, roofs: ['dome', 'gable'], footprint: { w: [12, 16], d: [10, 13] }, floors: [2, 3], defaults: { roofPitch: 0.5, door: 'double', sign: true }, tags: 'public government portico', build: house({ arcade: true, cornice: true }) }),
  desert({ id: 'de-house', category: 'dwelling', names: { zh: '土坯屋', en: 'Adobe house', ja: '日干し煉瓦の家' }, plot: true, roofs: ['flat'], footprint: { w: [6, 8], d: [6, 8] }, floors: [1, 2], defaults: { door: 'arched', windows: 2, windowSize: 0.7 }, tags: 'mud house', build: house() }),
  desert({ id: 'de-domehouse', category: 'dwelling', names: { zh: '穹顶屋', en: 'Domed house', ja: 'ドームの家' }, plot: true, roofs: ['dome'], footprint: { w: [7, 9], d: [7, 9] }, floors: [1, 2], defaults: { door: 'arched', windows: 2 }, tags: 'dome', build: house() }),
  desert({ id: 'de-inn', category: 'inn', names: { zh: '沙漠驿站', en: 'Caravan inn', ja: '隊商宿' }, plot: true, roofs: ['flat', 'dome'], footprint: { w: [10, 13], d: [8, 10] }, floors: [2, 2], defaults: { sign: true, lanterns: true, door: 'arched' }, tags: 'caravanserai hotel arcade', build: house({ arcade: true }) }),
  desert({ id: 'de-bazaar', category: 'shop', names: { zh: '拱廊集市', en: 'Arcade bazaar', ja: 'アーケード市場' }, plot: true, roofs: ['flat'], footprint: { w: [9, 12], d: [7, 9] }, floors: [1, 2], defaults: { sign: true }, tags: 'market souk arcade', build: house({ arcade: true, awning: true }) }),
  desert({ id: 'de-minaret', category: 'sacred', names: { zh: '尖塔', en: 'Minaret tower', ja: '尖塔' }, plot: false, roofs: ['dome'], footprint: { w: [3, 4.5], d: [3, 4.5] }, floors: [4, 7], defaults: {}, tags: 'tower dome', build: minaret }),
  wasteland({ id: 'wl-shack', category: 'dwelling', names: { zh: '铁皮棚屋', en: 'Scrap shack', ja: 'トタン小屋' }, plot: true, roofs: ['shed'], footprint: { w: [5, 7], d: [5, 6] }, floors: [1, 1], defaults: { windows: 1 }, tags: 'hut scrap', build: house({ patches: true }) }),
  wasteland({ id: 'wl-garage', category: 'workshop', names: { zh: '车库', en: 'Garage', ja: 'ガレージ' }, plot: true, roofs: ['flat', 'shed'], footprint: { w: [7, 10], d: [7, 9] }, floors: [1, 1], defaults: { door: 'garage', windows: 1 }, tags: 'vehicle repair', build: house({ patches: true }) }),
  wasteland({ id: 'wl-hangar', category: 'workshop', names: { zh: '机库', en: 'Hangar', ja: '格納庫' }, plot: true, roofs: ['vault'], footprint: { w: [10, 14], d: [9, 12] }, floors: [1, 2], defaults: { door: 'garage', windows: 0, overhang: 0.2 }, tags: 'vault aircraft', build: house({ patches: true }) }),
  wasteland({ id: 'wl-shop', category: 'shop', names: { zh: '战车商店', en: 'Armour shop', ja: '戦車ショップ' }, plot: true, roofs: ['flat', 'shed'], footprint: { w: [7, 10], d: [6, 8] }, floors: [1, 2], defaults: { sign: true, door: 'garage' }, tags: 'tank store', build: house({ storefront: true, patches: true }) }),
  wasteland({ id: 'wl-lookout', category: 'defense', names: { zh: '瞭望塔', en: 'Lookout tower', ja: '見張り塔' }, plot: false, roofs: ['shed', 'flat'], footprint: { w: [3, 4.5], d: [3, 4.5] }, floors: [1, 1], defaults: { floorHeight: 3 }, tags: 'watchtower', build: lookout }),
  mixed({ id: 'mx-manor', category: 'dwelling', names: { zh: '宅邸', en: 'Manor', ja: '屋敷' }, plot: true, roofs: ['wudian', 'gable'], footprint: { w: [10, 14], d: [8, 10] }, floors: [2, 3], defaults: { chimney: true, roofPitch: 0.6 }, tags: 'mansion estate', build: manor }),
  mixed({ id: 'mx-clocktower', category: 'civic', names: { zh: '钟楼', en: 'Clock tower', ja: '時計塔' }, plot: false, roofs: ['cuanjian'], footprint: { w: [4, 6], d: [4, 6] }, floors: [3, 5], defaults: { floorHeight: 3.4 }, tags: 'tower clock', build: clockTower }),
  mixed({ id: 'mx-bridge', category: 'bridge', names: { zh: '石墩桥', en: 'Pier bridge', ja: '石橋' }, plot: false, roofs: ['flat'], footprint: { w: [10, 20], d: [3, 5] }, floors: [1, 1], defaults: {}, tags: 'river', build: flatBridge }),
  mixed({ id: 'mx-windmill', category: 'workshop', names: { zh: '风车磨坊', en: 'Windmill', ja: '風車小屋' }, plot: true, roofs: ['cuanjian'], footprint: { w: [5, 6], d: [5, 6] }, floors: [2, 3], defaults: {}, tags: 'mill sails', build: windmill }),
]

export const STYLE_DEFAULTS: Record<Exclude<BuildingStyle, 'wuxia'>, Partial<BuildParams>> = {
  forest: { plinth: 0.3, roofPitch: 0.95, overhang: 0.5, eaveCurve: 0, columns: false, windows: 2, door: 'plain', chimney: true, floorHeight: 2.7, wall: '#dbb888', tile: '#476c62', trim: '#644c40', accent: '#9c4f32' },
  city: { plinth: 0.2, roofPitch: 0.6, overhang: 0.3, eaveCurve: 0, columns: false, windows: 3, door: 'plain', chimney: false, floorHeight: 3, wall: '#c9c2b6', tile: '#59606a', trim: '#3e4652', accent: '#b2473a' },
  desert: { plinth: 0.25, roofPitch: 0.7, overhang: 0.2, eaveCurve: 0, columns: false, windows: 2, door: 'arched', chimney: false, floorHeight: 3, wall: '#e2c79a', tile: '#d4b384', trim: '#8a5a3c', accent: '#3f7f8c' },
  wasteland: { plinth: 0.15, roofPitch: 0.5, overhang: 0.4, eaveCurve: 0, columns: false, windows: 1, door: 'garage', chimney: false, floorHeight: 3, wall: '#857d70', tile: '#8b4a2c', trim: '#3f3a35', accent: '#c7a23b' },
  mixed: { plinth: 0.3, roofPitch: 0.8, overhang: 0.45, eaveCurve: 0, columns: false, windows: 3, door: 'double', chimney: true, floorHeight: 3, wall: '#d7cbb5', tile: '#6b4f45', trim: '#4c4a57', accent: '#7c9a5d' },
}
