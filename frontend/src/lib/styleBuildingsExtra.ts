import type { BuildContext, BuildingClass, BuildingStyle, Part } from './buildingTypes'
import { beam, box, column, DARK, GLASS, STONE, translateParts } from './buildingParts'
import { buildRoof, shade, westernHouse, type HouseOptions } from './buildingBodies'
import { atLeast, clamp, WATER, withParams } from './wuxiaBuildingsCourt'

/** More original wasteland and mixed-style classes (primitive meshes only). */

const RUST = '#8b4a2c'
const house = (ctx: BuildContext, o: HouseOptions = {}): Part[] => westernHouse(ctx, o).parts

function bunker(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight * 0.9, 2, 3.5), concrete = shade(p.wall, -0.15)
  const parts: Part[] = [
    box('Shell', 0, h / 2, 0, w, h, d, concrete, { solid: true, role: 'wall' }),
    box('Berm', 0, h * 0.3, 0, w + 1.6, h * 0.6, d + 1.6, '#7d6f58', { solid: true }),
    box('Slit', 0, h * 0.72, d / 2 + 0.03, atLeast(w * 0.6), 0.25, 0.06, DARK),
    box('Hatch', 0, h * 0.4, d / 2 + 0.85, 1.2, h * 0.8, 0.12, p.trim),
  ]
  for (let i = 0; i < 6; i++) parts.push(box(`Sandbag${i}`, -w / 2 + (i + 0.5) * w / 6, h + 0.15, d / 2 - 0.2, atLeast(w / 6 - 0.05), 0.3, 0.5, '#a89470'))
  return parts
}

function waterTower(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, legs = clamp(p.floorHeight * 2.4, 5, 11), tank = clamp(size * 0.9, 1.6, 7)
  const parts: Part[] = []
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    parts.push(beam(`Leg${sx}${sz}`, [sx * size / 2, 0, sz * size / 2], [sx * size * 0.32, legs, sz * size * 0.32], 0.22, 0.22, p.trim, { solid: true }))
  }
  parts.push(box('Platform', 0, legs, 0, size * 0.9, 0.15, size * 0.9, shade(p.trim, 0.1)))
  parts.push({ name: 'Tank', shape: 'cylinder', segments: 14, x: 0, y: legs + tank * 0.5 + 0.1, z: 0, w: tank, h: tank, d: tank, color: p.wall, solid: true, role: 'wall' })
  parts.push({ name: 'TankCap', shape: 'cylinder', segments: 14, top: 0, x: 0, y: legs + tank + 0.45, z: 0, w: tank * 1.05, h: 0.7, d: tank * 1.05, color: p.tile })
  parts.push(beam('Ladder', [size * 0.45, 0, size * 0.5], [size * 0.35, legs, size * 0.35], 0.5, 0.06, DARK))
  return parts
}

function container(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, fh = clamp(p.floorHeight * 0.85, 2.4, 3)
  const parts: Part[] = []
  for (let f = 0; f < p.floors; f++) {
    const shift = f % 2 ? Math.min(1.2, w * 0.1) : 0, color = f % 2 ? p.accent : p.wall
    parts.push(box(`Box${f}`, shift, fh * (f + 0.5), 0, w, fh, d, color, { solid: true, role: 'wall' }))
    for (let r = 0; r < 6; r++) parts.push(box(`Rib${f}_${r}`, shift - w / 2 + (r + 0.5) * w / 6, fh * (f + 0.5), d / 2 + 0.03, 0.08, fh * 0.9, 0.06, shade(color, -0.2)))
    parts.push(box(`Window${f}`, shift + w * 0.2, fh * (f + 0.55), d / 2 + 0.07, Math.min(1.4, w * 0.3), fh * 0.35, 0.06, GLASS, { role: 'glow' }))
  }
  parts.push(box('Door', -w * 0.25, 1, d / 2 + 0.07, 0.9, 1.9, 0.08, p.trim))
  parts.push(beam('Stair', [w / 2 + 1.6, 0, -d / 4], [w / 2 + 0.1, fh, -d / 4], 0.7, 0.08, DARK))
  return parts
}

function fuelStation(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, kioskD = clamp(d * 0.4, 1.5, 4)
  const kiosk = withParams(ctx, { depth: kioskD, floors: 1, balcony: false })
  const parts = translateParts(house(kiosk, { storefront: true, patches: true }), 0, 0, -d / 2 + kioskD / 2)
  const front = d / 4, canopyY = clamp(p.floorHeight * 1.3, 3.4, 5)
  for (const s of [-1, 1]) parts.push(column(`CanopyPost${s > 0 ? 'R' : 'L'}`, s * w * 0.3, front, 0, canopyY, 0.3, p.trim))
  parts.push(box('Canopy', 0, canopyY + 0.15, front, w, 0.3, clamp(d * 0.5, 1.5, 6), p.accent))
  for (const s of [-1, 1]) {
    const tag = s > 0 ? 'R' : 'L'
    parts.push(box(`Pump${tag}`, s * w * 0.15, 0.7, front, 0.5, 1.4, 0.4, RUST), box(`PumpLight${tag}`, s * w * 0.15, 1.3, front + 0.21, 0.3, 0.2, 0.02, GLASS, { role: 'glow' }))
  }
  return parts
}

function greenhouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight, 2.4, 4)
  const parts: Part[] = [box('Base', 0, 0.2, 0, w, 0.4, d, STONE, { solid: true })]
  parts.push({ name: 'Glasshouse', shape: 'cylinder', segments: 12, x: 0, y: 0.4, z: 0, w, h: d, d: h * 2, rx: Math.PI / 2, color: '#9fc7c2' })
  for (let i = 0; i <= 4; i++) parts.push({ name: `Hoop${i}`, shape: 'cylinder', segments: 12, x: 0, y: 0.4, z: -d / 2 + i * d / 4, w: w + 0.06, h: 0.08, d: h * 2 + 0.06, rx: Math.PI / 2, color: DARK })
  for (let i = 0; i < 3; i++) parts.push(box(`Bed${i}`, -w / 3 + i * w / 3, 0.6, 0, atLeast(w / 4), 0.4, atLeast(d - 1), '#5b6b38'))
  return parts
}

function barricade(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = clamp(p.floorHeight * 0.8, 2, 3.4), face = atLeast(d * 0.2, 0.2)
  const parts: Part[] = [box('Wall', 0, h / 2, 0, w, h, face * 2, shade(p.wall, -0.1), { solid: true, role: 'wall' })]
  const plates = clamp(Math.round(w / 1.4), 1, 16)
  for (let i = 0; i < plates; i++) parts.push(box(`Plate${i}`, -w / 2 + (i + 0.5) * w / plates, h * (0.4 + (i % 3) * 0.15), face + 0.03, atLeast(w / plates - 0.1), h * 0.5, 0.05, i % 2 ? RUST : p.accent))
  for (let i = 0; i < Math.max(2, Math.floor(w / 3)); i++) {
    const x = -w / 2 + 1 + i * 3
    parts.push(beam(`Spike${i}A`, [x - 0.6, 0, d / 2 + 0.8], [x + 0.6, 1.4, d / 2 - 0.2], 0.12, 0.12, DARK), beam(`Spike${i}B`, [x + 0.6, 0, d / 2 + 0.8], [x - 0.6, 1.4, d / 2 - 0.2], 0.12, 0.12, DARK))
  }
  return parts
}

function lighthouse(ctx: BuildContext): Part[] {
  const { p } = ctx, size = p.width, height = p.floors * p.floorHeight
  return [
    box('Base', 0, 0.6, 0, size + 1.4, 1.2, size + 1.4, STONE, { solid: true }),
    { name: 'Shaft', shape: 'cylinder', segments: 12, top: 0.7, x: 0, y: 1.2 + height / 2, z: 0, w: size, h: height, d: size, color: p.wall, solid: true, role: 'wall' },
    ...[0.3, 0.6].map((t, i) => ({ name: `Stripe${i}`, shape: 'cylinder' as const, segments: 12, top: 0.95, x: 0, y: 1.2 + height * t, z: 0, w: size * (1 - t * 0.3) + 0.04, h: height * 0.1, d: size * (1 - t * 0.3) + 0.04, color: p.accent })),
    { name: 'Gallery', shape: 'cylinder', segments: 12, x: 0, y: 1.3 + height, z: 0, w: size * 0.95, h: 0.2, d: size * 0.95, color: DARK },
    { name: 'Lamp', shape: 'cylinder', segments: 12, x: 0, y: 1.4 + height + 0.8, z: 0, w: size * 0.5, h: 1.6, d: size * 0.5, color: GLASS, role: 'glow' },
    { name: 'Cupola', shape: 'dome', segments: 12, x: 0, y: 1.4 + height + 1.6, z: 0, w: size * 0.6, h: size * 0.35, d: size * 0.6, color: p.tile },
  ]
}

function warehouse(ctx: BuildContext): Part[] {
  const { p } = ctx
  const parts = house(withParams(ctx, { windows: Math.min(p.windows, 2) }))
  parts.push(box('LoadingDock', 0, 0.5, p.depth / 2 + 0.9, atLeast(Math.min(p.width - 0.4, 5)), 1, 1.6, STONE, { solid: true }))
  parts.push(box('HoistBeam', 0, p.floors * p.floorHeight - 0.3, p.depth / 2 + 0.8, 0.2, 0.2, 1.6, DARK))
  return parts
}

function gatehouse(ctx: BuildContext): Part[] {
  const { p } = ctx, w = p.width, d = p.depth, h = p.floors * p.floorHeight, arch = clamp(w * 0.35, 1, 4), side = atLeast((w - arch) / 2)
  const parts: Part[] = [
    ...[-1, 1].map(s => box(`Tower${s > 0 ? 'R' : 'L'}`, s * (arch / 2 + side / 2), h / 2, 0, side, h, d, p.wall, { solid: true, role: 'wall' })),
    box('Lintel', 0, h * 0.8, 0, arch, h * 0.4, d, p.wall, { solid: true }),
    box('Portcullis', 0, h * 0.3, d / 2 - 0.1, arch, h * 0.6, 0.1, DARK),
  ]
  for (const s of [-1, 1]) parts.push(...translateParts(buildRoof(p, 'cuanjian', side, d, h, `Turret${s > 0 ? 'R' : 'L'}`).parts, s * (arch / 2 + side / 2), 0, 0))
  return parts
}

function mill(ctx: BuildContext): Part[] {
  const { p } = ctx, radius = clamp(p.floorHeight * 0.8, 1.6, 2.8), x = p.width / 2 + 0.3
  return [
    ...house(ctx, { timber: true }),
    { name: 'Wheel', shape: 'cylinder', segments: 16, x, y: radius + 0.1, z: 0, w: radius * 2, h: 0.3, d: radius * 2, rz: Math.PI / 2, color: shade(p.trim, -0.3) },
    box('Race', x, 0.03, 0, 1.6, 0.06, p.depth + 4, WATER),
  ]
}

type Def = Omit<BuildingClass, 'style'>
const styled = (style: BuildingStyle) => (c: Def): BuildingClass => ({ ...c, style })
const wasteland = styled('wasteland'), mixed = styled('mixed')

export const STYLE_EXTRA_CLASSES: readonly BuildingClass[] = [
  wasteland({ id: 'wl-bunker', category: 'defense', names: { zh: '碉堡', en: 'Bunker', ja: 'バンカー' }, plot: true, roofs: ['flat'], footprint: { w: [6, 9], d: [5, 7] }, floors: [1, 1], defaults: { windows: 0 }, tags: 'pillbox sandbags concrete', build: bunker }),
  wasteland({ id: 'wl-watertower', category: 'water', names: { zh: '水塔', en: 'Water tower', ja: '給水塔' }, plot: true, roofs: ['flat'], footprint: { w: [3, 5], d: [3, 5] }, floors: [1, 1], defaults: {}, tags: 'tank stilts reservoir', build: waterTower }),
  wasteland({ id: 'wl-container', category: 'dwelling', names: { zh: '集装箱屋', en: 'Container home', ja: 'コンテナハウス' }, plot: true, roofs: ['flat'], footprint: { w: [6, 8], d: [2.5, 3] }, floors: [1, 2], defaults: { accent: '#b35a2a' }, tags: 'shipping container stack', build: container }),
  wasteland({ id: 'wl-saloon', category: 'inn', names: { zh: '废土酒吧', en: 'Scrap saloon', ja: '廃墟の酒場' }, plot: true, roofs: ['shed', 'flat'], footprint: { w: [8, 11], d: [7, 9] }, floors: [1, 2], defaults: { sign: true, lanterns: true, balcony: true }, tags: 'bar tavern pub', build: ctx => house(ctx, { patches: true, awning: true }) }),
  wasteland({ id: 'wl-fuel', category: 'shop', names: { zh: '加油站', en: 'Fuel stop', ja: '給油所' }, plot: true, roofs: ['flat', 'shed'], footprint: { w: [9, 12], d: [8, 10] }, floors: [1, 1], defaults: { sign: true }, tags: 'gas station pumps canopy', build: fuelStation }),
  wasteland({ id: 'wl-greenhouse', category: 'workshop', names: { zh: '温室农场', en: 'Hydroponic greenhouse', ja: '温室農場' }, plot: true, roofs: ['vault'], footprint: { w: [5, 7], d: [8, 12] }, floors: [1, 1], defaults: {}, tags: 'farm crops glass', build: greenhouse }),
  wasteland({ id: 'wl-barricade', category: 'defense', names: { zh: '铁皮路障墙', en: 'Scrap barricade', ja: 'スクラップの防壁' }, plot: false, roofs: ['flat'], footprint: { w: [8, 16], d: [2, 3] }, floors: [1, 1], defaults: {}, tags: 'wall spikes fortification', build: barricade }),
  wasteland({ id: 'wl-clinic', category: 'civic', names: { zh: '野战诊所', en: 'Field clinic', ja: '野戦診療所' }, plot: true, roofs: ['flat', 'shed'], footprint: { w: [7, 10], d: [6, 8] }, floors: [1, 1], defaults: { sign: true, accent: '#c43c35' }, tags: 'medic hospital doctor', build: ctx => house(ctx, { patches: true, awning: true }) }),
  mixed({ id: 'mx-lighthouse', category: 'civic', names: { zh: '灯塔', en: 'Lighthouse', ja: '灯台' }, plot: false, roofs: ['dome'], footprint: { w: [3, 4.5], d: [3, 4.5] }, floors: [4, 7], defaults: { accent: '#b8392f' }, tags: 'tower coast beacon', build: lighthouse }),
  mixed({ id: 'mx-guildhall', category: 'civic', names: { zh: '行会大厅', en: 'Guild hall', ja: 'ギルドホール' }, plot: true, roofs: ['wudian', 'gable'], footprint: { w: [11, 15], d: [9, 12] }, floors: [2, 3], defaults: { sign: true, door: 'double' }, tags: 'guild hall adventurers', build: ctx => house(ctx, { arcade: true, cornice: true }) }),
  mixed({ id: 'mx-warehouse', category: 'workshop', names: { zh: '仓库', en: 'Warehouse', ja: '倉庫' }, plot: true, roofs: ['gable', 'vault'], footprint: { w: [10, 14], d: [9, 12] }, floors: [1, 2], defaults: { door: 'garage' }, tags: 'storage depot loading dock', build: warehouse }),
  mixed({ id: 'mx-market-hall', category: 'shop', names: { zh: '市场大厅', en: 'Market hall', ja: '市場ホール' }, plot: true, roofs: ['gable', 'wudian'], footprint: { w: [10, 14], d: [8, 11] }, floors: [1, 2], defaults: { sign: true }, tags: 'market arcade stalls', build: ctx => house(ctx, { arcade: true, awning: true }) }),
  mixed({ id: 'mx-inn', category: 'inn', names: { zh: '旅店', en: 'Coaching inn', ja: '宿屋' }, plot: true, roofs: ['gable', 'wudian'], footprint: { w: [9, 12], d: [8, 10] }, floors: [2, 3], defaults: { sign: true, lanterns: true, balcony: true, chimney: true }, tags: 'tavern lodge hotel', build: ctx => house(ctx, { timber: true }) }),
  mixed({ id: 'mx-gatehouse', category: 'defense', names: { zh: '城门塔楼', en: 'Gatehouse', ja: '門塔' }, plot: false, roofs: ['cuanjian'], footprint: { w: [8, 12], d: [5, 7] }, floors: [2, 3], defaults: {}, tags: 'castle gate portcullis towers', build: gatehouse }),
  mixed({ id: 'mx-watermill', category: 'water', names: { zh: '水车磨坊', en: 'Watermill', ja: '水車小屋' }, plot: true, roofs: ['gable'], footprint: { w: [7, 10], d: [6, 8] }, floors: [1, 2], defaults: { chimney: false }, tags: 'mill wheel river', build: mill }),
]
