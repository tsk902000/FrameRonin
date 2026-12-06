import { expect, test } from '@playwright/test'
import {
  BUILDING_CLASSES, BUILDING_PRESETS, buildTown, CATALOGUE_WAVE, CATEGORY_LABELS, classWave, defaultBuildingRecipe, getClass, placedInTown,
  PRESET_THEMES, recipeForClass, renderTownScene, ROOF_LABELS, searchPresets, VARIANT_LABELS, type BuildingRecipe,
} from '../../src/lib/buildingGenerator'
import { LOOK_KEYWORDS, mixColor } from '../../src/lib/buildingPresetThemes'
import { partsFor } from '../../src/lib/buildingEaves'
import { localExtents } from '../../src/lib/townLayout'

// Catalogue wave 4 (forest, city, desert and mixed classes), the combinatorial preset looks and curved pagoda tier eaves.

const single = (classId: string): BuildingRecipe => ({ ...recipeForClass(defaultBuildingRecipe, classId), layout: 'single' })
const town = (patch: Partial<BuildingRecipe>): BuildingRecipe => ({ ...defaultBuildingRecipe, layout: 'lane', count: 14, seed: 7, mixClasses: true, ...patch })

test('the fourth wave brings forest, city, desert and mixed to 50 original classes (mixed 17), placed in towns', () => {
  const count = (style: string) => BUILDING_CLASSES.filter(c => c.style === style).length
  expect(CATALOGUE_WAVE).toBe(4)
  expect(Object.fromEntries(['forest', 'city', 'desert', 'wasteland', 'mixed'].map(style => [style, count(style)]))).toEqual({ forest: 11, city: 11, desert: 11, wasteland: 13, mixed: 17 })
  expect(count('forest') + count('city') + count('desert') + count('mixed')).toBeGreaterThanOrEqual(50)
  const fourth = BUILDING_CLASSES.filter(c => classWave(c) === 4)
  expect(fourth.map(c => c.id)).toEqual(BUILDING_CLASSES.slice(-15).map(c => c.id))
  expect(fourth.every(c => ['forest', 'city', 'desert', 'mixed'].includes(c.style) && c.names.zh && c.names.en && c.names.ja)).toBe(true)
  const parts = (id: string, patch: Partial<BuildingRecipe> = {}) => buildTown({ ...single(id), ...patch }).buildings[0].parts.map(p => p.name)
  expect(parts('fo-fire-lookout')).toEqual(expect.arrayContaining(['Leg0', 'Leg3', 'BraceF', 'Cabin', 'WindowR', 'Ladder', 'RailBackPost0']))
  expect(parts('ci-station', { width: 16 }).filter(n => n.startsWith('Sleeper'))).toHaveLength(17)
  expect(parts('ci-station')).toEqual(expect.arrayContaining(['Platform', 'Canopy', 'CanopyPost0', 'RailL', 'Clock', 'Cornice']))
  expect(parts('mx-bandstand').filter(n => /^Column\d$/.test(n))).toHaveLength(8)
  expect(parts('mx-bandstand').some(n => n.startsWith('Rail7'))).toBe(false)
  expect(parts('mx-keep')).toEqual(expect.arrayContaining(['Turret0', 'Turret3Cap', 'FrontMerlon0', 'FlagPole', 'Flag']))
  expect(parts('mx-covered-bridge', { width: 15 }).filter(n => /^WindowF\d$/.test(n))).toHaveLength(5)
  expect(parts('de-cistern')).toEqual(expect.arrayContaining(['Drum', 'Dome', 'TowerLVentF', 'TowerRCap']))
  expect(parts('de-pottery')).toEqual(expect.arrayContaining(['Kiln', 'Jar0', 'Jar2Lid', 'Wheel']))
  expect(parts('mx-tower-house').filter(n => n.startsWith('TurretWindow'))).toHaveLength(2)
  // Every new class can appear in a town (on a plot or as the centrepiece) except the covered bridge, like other bridges.
  expect(fourth.filter(c => !placedInTown(c)).map(c => c.id)).toEqual(['mx-covered-bridge'])
  for (const id of ['fo-fire-lookout', 'mx-keep', 'mx-bandstand']) {
    expect(buildTown({ ...single(id), layout: 'lane', count: 8 }).props.find(p => p.kind === 'landmark'), id).toMatchObject({ classId: id, x: 0, z: 0 })
  }
  const placed = new Set<string>(), legacy = new Set<string>()
  for (const seed of [21, 22, 23, 24, 25, 26]) for (const style of ['mixed', 'city', 'desert', 'forest'] as const) {
    const recipe = town({ style, seed, count: 30, layout: 'grid', classId: BUILDING_CLASSES.find(c => c.style === style && c.plot)!.id })
    for (const b of buildTown(recipe).buildings) placed.add(b.classId)
    for (const b of buildTown({ ...recipe, catalogue: 3 }).buildings) legacy.add(b.classId)
  }
  expect([...placed].filter(id => classWave(getClass(id)!) === 4).length).toBeGreaterThanOrEqual(6)
  expect([...legacy].filter(id => classWave(getClass(id)!) === 4)).toEqual([])
})

test('the preset library has 25 original presets per class: five variants in a classic look and four seasonal looks', () => {
  expect(BUILDING_PRESETS.length).toBe(BUILDING_CLASSES.length * 25)
  expect(BUILDING_PRESETS.length).toBeGreaterThan(2849)
  const classic = BUILDING_CLASSES.length * 5
  expect(BUILDING_PRESETS.slice(0, classic).every(p => p.look === 'classic' && /^[a-z0-9-]+:[0-4]$/.test(p.id))).toBe(true)
  for (const look of PRESET_THEMES) expect(searchPresets(BUILDING_PRESETS, { look }).length, look).toBe(classic)
  const base = BUILDING_PRESETS.find(p => p.id === 'wx-inn:0')!, winter = BUILDING_PRESETS.find(p => p.id === 'wx-inn:0:winter')!
  expect(winter.names).toEqual({ zh: `${base.names.zh}·雪冬`, en: `${base.names.en} · Winter`, ja: `${base.names.ja}・雪の冬` })
  expect(winter.params).toMatchObject({ chimney: true, width: base.params.width, depth: base.params.depth, floors: base.params.floors, roof: base.params.roof })
  expect(winter.params.tile).not.toBe(base.params.tile)
  expect(BUILDING_PRESETS.find(p => p.id === 'wx-inn:2:dusk')!.params.lanterns).toBe(true)
  expect(searchPresets(BUILDING_PRESETS, { query: '雪 客栈' }).map(p => p.id)).toEqual([0, 1, 2, 3, 4].map(v => `wx-inn:${v}:winter`))
  expect(searchPresets(BUILDING_PRESETS, { query: 'autumn', style: 'desert', category: 'water' }).map(p => p.classId)).toEqual(Array(5).fill('de-cistern'))
  // Look keywords never repeat a variant, roof, category or feature word, so "standard" still finds only the Standard
  // variant (0), in all five looks.
  for (const query of ['standard', '标准', '標準']) {
    const standard = searchPresets(BUILDING_PRESETS, { query })
    expect(standard.length, query).toBe(BUILDING_CLASSES.length * 5)
    expect(standard.every(p => p.variant === 0), query).toBe(true)
  }
  const reserved = [...VARIANT_LABELS, ...Object.values(ROOF_LABELS), ...Object.values(CATEGORY_LABELS)].flatMap(t => [t.zh, t.en, t.ja])
    .concat(['lantern', 'balcony', 'sign', 'chimney', 'columns', 'eave']).join(' ').toLowerCase()
  for (const words of Object.values(LOOK_KEYWORDS)) for (const word of words.split(' ')) expect(reserved.includes(word), word).toBe(false)
  expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080')
  expect(mixColor('#123456', '#abcdef', 0)).toBe('#123456')
})

test('pagoda tiers carry curved ArrayMesh eaves; the primitive rings and corners stay the straight set', () => {
  for (const id of ['wx-pagoda', 'wx-pagoda-square', 'wx-pagoda-hex', 'wx-pagoda-dense', 'wx-pagoda-wood']) {
    const parts = buildTown(single(id)).buildings[0].parts
    const rings = parts.filter(p => /^Eave\d+$/.test(p.name)), curves = parts.filter(p => /^Eave\d+Curve$/.test(p.name))
    expect(rings.length, id).toBeGreaterThanOrEqual(3)
    expect(curves.map(p => p.name), id).toEqual(rings.map(p => `${p.name}Curve`))
    expect(rings.every(p => p.eaves === 'straight') && parts.filter(p => p.name.includes('FlyingEave')).every(p => p.eaves === 'straight'), id).toBe(true)
    expect(curves.every(p => p.shape === 'mesh' && p.eaves === 'curved' && p.mesh!.triangles.length > 0), id).toBe(true)
    expect(partsFor(parts, true).some(p => /^Eave\d+$/.test(p.name)), id).toBe(false)
    expect(partsFor(parts, false).some(p => p.name.endsWith('Curve')), id).toBe(false)
    expect(localExtents(parts), id).toEqual(localExtents(partsFor(parts, false)))
    // The curved eave reaches about as far as the primitive ring it stands in for.
    expect(curves[0].w, id).toBeGreaterThanOrEqual(localExtents([rings[0]]).w * 0.95)
  }
  const sect = buildTown({ ...town({ style: 'wuxia', classId: 'wx-temple', center: 'pagoda' }) })
  const landmark = sect.props.find(p => p.kind === 'landmark')!
  expect(landmark.parts.map(p => p.name)).toEqual(expect.arrayContaining(['Eave0', 'Eave0Curve']))
  const curved = renderTownScene(buildTown(single('wx-pagoda')), { curvedEaves: true }), straight = renderTownScene(buildTown(single('wx-pagoda')))
  expect(curved).toMatch(/\[node name="Eave0Curve" type="MeshInstance3D"/)
  expect(curved).not.toMatch(/\[node name="Eave0" type="MeshInstance3D"/)
  expect(straight).toMatch(/\[node name="Eave0" type="MeshInstance3D"/)
  expect(straight).not.toContain('Eave0Curve')
})
