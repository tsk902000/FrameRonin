import { expect, test, type Locator, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  applyOverrides, applyPreset, BUILDING_CLASSES, BUILDING_PRESETS, buildTown, buildingStyles, CATALOGUE_WAVE, classWave, defaultBuildingRecipe, facing,
  generateTown, getClass, layoutDocument, LEGACY_CATALOGUE_WAVE, PARAMS, placedInTown, readBuildingLayout, readBuildingRecipe, recipeForClass,
  rectPointDistance, renderTownScene, searchPresets, withCurrentCatalogue,
  type BuildingRecipe, type Part, type Town, type TownItem,
} from '../../src/lib/buildingGenerator'
import { ARRAY_MESH_FORMAT } from '../../src/lib/buildingArrayMesh'
import { partsFor } from '../../src/lib/buildingEaves'
import { doorLampPoint } from '../../src/lib/buildingLights'
import { distanceToSegment, footprintCorners, footprintsOverlap } from '../../src/lib/buildingMath'
import { localExtents, rectSegmentDistance } from '../../src/lib/townLayout'
import { TOWN_LIGHTS_GD } from '../../src/lib/townLightsScript'

const single = (classId: string): BuildingRecipe => ({ ...recipeForClass(defaultBuildingRecipe, classId), layout: 'single' })
const town = (patch: Partial<BuildingRecipe>): BuildingRecipe => ({ ...defaultBuildingRecipe, layout: 'lane', count: 14, seed: 7, mixClasses: true, ...patch })

function streetDistance(t: Town, x: number, z: number): { x: number; z: number; dist: number; width: number } {
  let best = { x: 0, z: 0, dist: Infinity, width: 0 }
  for (const s of t.streets) for (let i = 1; i < s.points.length; i++) {
    const a = s.points[i - 1], b = s.points[i], dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz || 1
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len))
    const p = { x: a.x + dx * k, z: a.z + dz * k }
    const dist = Math.hypot(p.x - x, p.z - z)
    if (dist < best.dist) best = { ...p, dist, width: s.width }
  }
  return best
}

/** Walks from the building centre along its facing direction and reports whether a street is reached. */
function facesStreet(t: Town, b: TownItem): boolean {
  const [fx, fz] = facing(b.rotY)
  for (let d = 0; d <= b.footprint.d / 2 + 6; d += 0.25) {
    const s = streetDistance(t, b.x + fx * d, b.z + fz * d)
    if (s.dist <= s.width / 2) return true
  }
  return false
}

function transformOf(scene: string, node: string): number[] {
  const at = scene.indexOf(`[node name="${node}"`)
  expect(at, node).toBeGreaterThan(-1)
  const match = /transform = Transform3D\(([^)]*)\)/.exec(scene.slice(at))
  return match![1].split(',').map(Number)
}

test('wuxia classes build finite, uniquely named Chinese geometry with curved roofs and no chimneys', () => {
  const wuxia = BUILDING_CLASSES.filter(c => c.style === 'wuxia')
  expect(wuxia.length).toBeGreaterThanOrEqual(18)
  for (const cls of wuxia) {
    const b = buildTown(single(cls.id)).buildings[0]
    const names = b.parts.map(p => p.name)
    expect(new Set(names).size, cls.id).toBe(names.length)
    expect(names.some(n => /Chimney/.test(n)), cls.id).toBe(false)
    for (const p of b.parts) for (const v of [p.x, p.y, p.z, p.w, p.h, p.d, p.rx ?? 0, p.ry ?? 0, p.rz ?? 0]) expect(Number.isFinite(v), `${cls.id}/${p.name}`).toBe(true)
    expect(b.footprint.w).toBeGreaterThan(1)
  }
  const parts = (id: string, patch: Partial<BuildingRecipe> = {}) => buildTown({ ...single(id), ...patch }).buildings[0].parts.map(p => p.name)
  expect(parts('wx-inn')).toEqual(expect.arrayContaining(['Balcony', 'Signboard', 'Banner', 'LanternL', 'RoofGable', 'GablePanelR']))
  expect(parts('wx-inn').filter(n => n.startsWith('FlyingEave'))).toHaveLength(4)
  expect(parts('wx-temple')).toEqual(expect.arrayContaining(['LowerEaveFront', 'Clerestory', 'Plinth', 'Step0', 'Censer']))
  expect(parts('wx-residence', { roof: 'yingshan' })).toEqual(expect.arrayContaining(['GableWallL', 'GableWallR', 'RidgeEndL']))
  expect(parts('wx-shop', { roof: 'wudian' })).toEqual(expect.arrayContaining(['Roof', 'RoofHip0', 'RoofHip1']))
  expect(parts('wx-pagoda').filter(n => /^Tier\d$/.test(n)).length).toBeGreaterThanOrEqual(5)
  expect(parts('wx-pavilion-hex').filter(n => n.startsWith('Column'))).toHaveLength(6)
  expect(parts('wx-courtyard')).toEqual(expect.arrayContaining(['MainWalls0', 'WingLWalls0', 'WingRWalls0', 'GateDoorLeft', 'BackWall']))
  const flying = buildTown(single('wx-teahouse')).buildings[0].parts.find(p => p.name === 'FlyingEave0')!
  expect(flying.rx!).toBeLessThan(0)
})

test('every class builds positive part sizes across the parameter extremes', () => {
  const def = (key: string) => PARAMS.find(d => d.key === key)!
  const range = (key: string): number[] => { const d = def(key); return d.kind === 'int' || d.kind === 'number' ? [d.min, d.max] : [] }
  const options = (key: string): readonly string[] => { const d = def(key); return d.kind === 'enum' ? d.options : [] }
  const smallest = { width: range('width')[0], depth: range('depth')[0], floors: range('floors')[1] }
  const patches: Partial<BuildingRecipe>[] = []
  for (const width of range('width')) for (const depth of range('depth')) for (const floors of range('floors'))
    for (const doubleEave of [false, true]) for (const balcony of [false, true]) for (const columns of [false, true]) patches.push({ width, depth, floors, doubleEave, balcony, columns })
  for (const d of PARAMS) if ((d.kind === 'int' || d.kind === 'number') && ['body', 'roof', 'openings'].includes(d.group)) for (const value of [d.min, d.max]) patches.push({ ...smallest, doubleEave: true, [d.key]: value })
  for (const roof of options('roof')) for (const door of options('door')) patches.push({ ...smallest, roof: roof as BuildingRecipe['roof'], door: door as BuildingRecipe['door'] })
  const bad: string[] = []
  for (const cls of BUILDING_CLASSES) {
    const base: BuildingRecipe = { ...recipeForClass({ ...defaultBuildingRecipe, style: 'mixed' }, cls.id), layout: 'single' }
    for (const patch of patches) for (const p of buildTown({ ...base, ...patch }).buildings[0].parts) {
      if (!(p.w > 0 && p.h > 0 && p.d > 0)) bad.push(`${cls.id} ${JSON.stringify(patch)} ${p.name} ${p.w}x${p.h}x${p.d}`)
    }
  }
  expect(bad.length, bad.slice(0, 10).join('\n')).toBe(0)
})

test('version 1 recipes migrate to version 2 and invalid files are rejected', () => {
  const v1 = { version: 1, layout: 'grid', roof: 'pavilion', seed: 9, count: 6, width: 6, depth: 6, floors: 1, wall: '#E1D0A8', tile: '#424f63' }
  const migrated = readBuildingRecipe(v1)
  expect(migrated).toMatchObject({ version: 2, style: 'wuxia', classId: 'wx-pavilion', roof: 'cuanjian', layout: 'grid', seed: 9, count: 6, wall: '#e1d0a8' })
  expect(readBuildingRecipe(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated)
  expect(readBuildingRecipe({ ...v1, roof: 'terrace' })).toMatchObject({ style: 'city', classId: 'ci-townhouse', roof: 'flat' })
  for (const bad of [{ ...v1, width: 30 }, { ...migrated, classId: 'fo-cottage' }, { ...migrated, center: 'castle' }, { ...migrated, count: 41 }, { ...migrated, wall: 'red' }, { ...migrated, version: 3 }, null, []]) {
    expect(() => readBuildingRecipe(bad)).toThrow()
  }
  const layout = readBuildingLayout(layoutDocument({ recipe: migrated, overrides: { b2: { x: 3, rotY: 90, y: 1.5, floors: 2, classId: 'wx-shop' } } }))
  expect(layout.overrides).toEqual({ b2: { x: 3, rotY: 90, y: 1.5, floors: 2, classId: 'wx-shop' } })
  expect(() => readBuildingLayout({ format: 'frameronin-building-layout', version: 2, recipe: migrated, overrides: { hack: {} } })).toThrow()
  expect(() => readBuildingLayout({ format: 'frameronin-building-layout', version: 2, recipe: migrated, overrides: { b1: { rotY: 'x' } } })).toThrow()
})

test('every town layout lays real streets with street-facing, non-overlapping mixed plots around a clear plaza', () => {
  for (const layout of ['lane', 'grid', 'cluster', 'curve'] as const) {
    const recipe = town({ layout, center: 'well', count: 16 })
    const t = buildTown(recipe)
    expect(JSON.stringify(buildTown(recipe))).toBe(JSON.stringify(t))
    expect(t.streets.length, layout).toBeGreaterThanOrEqual(1)
    expect(t.buildings.length, layout).toBeGreaterThanOrEqual(13)
    expect(new Set(t.buildings.map(b => b.classId)).size, layout).toBeGreaterThanOrEqual(3)
    t.buildings.forEach((b, i) => {
      const corners = footprintCorners(b)
      for (const other of t.buildings.slice(i + 1)) expect(footprintsOverlap(corners, footprintCorners(other)), `${layout} ${b.id}/${other.id}`).toBe(false)
      for (const s of t.streets) for (let k = 1; k < s.points.length; k++) expect(rectSegmentDistance(corners, s.points[k - 1], s.points[k])).toBeGreaterThanOrEqual(s.width / 2)
      expect(facesStreet(t, b), `${layout} ${b.id} faces a street`).toBe(true)
      expect(Math.min(...corners.map(([x, z]) => Math.hypot(x, z)))).toBeGreaterThan(4)
    })
    expect(t.props.find(p => p.kind === 'landmark')?.classId).toBe('landmark-well')
  }
  const pagodaTown = buildTown({ ...single('wx-pagoda'), layout: 'lane', count: 8, seed: 4 })
  const centre = pagodaTown.props.find(p => p.kind === 'landmark')!
  expect(centre).toMatchObject({ classId: 'wx-pagoda', x: 0, z: 0 })
  expect(pagodaTown.buildings).toHaveLength(8)
  for (const b of pagodaTown.buildings) expect(footprintsOverlap(footprintCorners(b), footprintCorners(centre))).toBe(false)
})

test('towers stand at the town centre; unmixed towns of non-plot classes use one plot class of that style', () => {
  for (const id of ['wx-watchtower', 'wl-lookout']) {
    const t = buildTown({ ...single(id), layout: 'lane', count: 8, mixClasses: false })
    expect(t.props.find(p => p.kind === 'landmark'), id).toMatchObject({ classId: id, x: 0, z: 0 })
    expect(t.buildings, id).toHaveLength(8)
    expect(new Set(t.buildings.map(b => b.classId)).size, id).toBe(1)
    expect(t.buildings[0].style, id).toBe(getClass(id)!.style)
  }
  expect(new Set(buildTown({ ...single('wx-pagoda'), layout: 'grid', count: 6, mixClasses: false }).buildings.map(b => b.classId))).toEqual(new Set(['wx-residence']))
  for (const id of ['wx-gatetower', 'wx-wall', 'wx-stonebridge', 'wx-woodbridge', 'mx-bridge']) {
    expect(placedInTown(getClass(id)!), id).toBe(false)
    const t = buildTown({ ...single(id), layout: 'grid', count: 6, mixClasses: false })
    expect(new Set(t.buildings.map(b => b.classId)).size, id).toBe(1)
    expect(t.buildings[0].style, id).toBe(getClass(id)!.style)
  }
  expect(BUILDING_CLASSES.filter(c => c.plot || ['sacred', 'civic'].includes(c.category)).every(placedInTown)).toBe(true)
})

test('enclosed cluster and curve towns keep streets clear of buildings, and cluster streets clear of the plaza', () => {
  for (const layout of ['cluster', 'curve'] as const) for (const enclosure of ['fence', 'palisade', 'wall'] as const) for (const seed of [1, 3, 7, 12, 20]) {
    const t = buildTown(town({ layout, enclosure, seed, count: 16, center: 'well' }))
    const label = `${layout}/${enclosure}/${seed}`, plaza = t.plaza!
    for (const b of t.buildings) {
      const corners = footprintCorners(b)
      for (const s of t.streets) for (let k = 1; k < s.points.length; k++) {
        expect(rectSegmentDistance(corners, s.points[k - 1], s.points[k]), `${label} ${s.id} through ${b.id}`).toBeGreaterThanOrEqual(s.width / 2)
      }
      expect(rectPointDistance(b, plaza.x, plaza.z), `${label} ${b.id} in the plaza`).toBeGreaterThanOrEqual(plaza.radius)
    }
    if (layout !== 'cluster') continue
    for (const s of t.streets) for (let k = 1; k < s.points.length; k++) {
      expect(distanceToSegment(plaza.x, plaza.z, s.points[k - 1], s.points[k]), `${label} ${s.id} crosses the plaza`).toBeGreaterThanOrEqual(plaza.radius)
    }
    expect(t.props.filter(p => p.kind === 'gate'), `${label} one gate per main spoke`).toHaveLength(2)
  }
})

test('enclosures follow the town edge with gates where the main street leaves town', () => {
  const walled = buildTown(town({ enclosure: 'wall', center: 'stage' }))
  const gates = walled.props.filter(p => p.kind === 'gate')
  expect(gates.length).toBeGreaterThanOrEqual(2)
  expect(gates.every(g => g.classId === 'gate-wall' && g.parts.some(p => p.name.startsWith('Bastion')))).toBe(true)
  for (const g of gates) expect(streetDistance(walled, g.x, g.z).dist).toBeLessThan(0.5)
  const walls = walled.props.filter(p => p.kind === 'enclosure')
  expect(walls.length).toBeGreaterThan(6)
  for (const b of walled.buildings) for (const w of walls) expect(footprintsOverlap(footprintCorners(b), footprintCorners(w))).toBe(false)
  const forest = recipeForClass({ ...defaultBuildingRecipe, style: 'forest' }, 'fo-cottage')
  const fenced = buildTown({ ...forest, layout: 'cluster', enclosure: 'palisade', mixClasses: true, count: 12 })
  expect(fenced.props.filter(p => p.classId === 'gate-palisade').length).toBeGreaterThanOrEqual(2)
  expect(fenced.buildings.every(b => b.style === 'forest')).toBe(true)
  for (const [layout, seed] of [['curve', 3], ['curve', 11], ['cluster', 5], ['grid', 8]] as const) {
    const t = buildTown({ ...defaultBuildingRecipe, style: 'mixed', layout, seed, count: 24, enclosure: 'palisade', center: 'well' })
    const fence = t.props.filter(p => p.kind === 'enclosure' || p.kind === 'gate')
    expect(fence.every(p => Number.isFinite(p.rotY) && Number.isFinite(p.x))).toBe(true)
    for (const b of t.buildings) for (const w of fence) expect(footprintsOverlap(footprintCorners(b), footprintCorners(w)), `${layout}/${seed} ${b.id} vs ${w.id}`).toBe(false)
  }
})

test('scene writer places the town at any origin on a height callback with rotation, metadata and night lights', () => {
  const recipe = town({ count: 6, night: true, center: 'plaza' })
  const t = applyOverrides(generateTown(recipe), recipe, { b2: { rotY: 90, y: 1.5 } })
  const origin = { x: 100, y: 5, z: -50 }
  const scene = renderTownScene(t, { origin, heightAt: () => 7 })
  expect(transformOf(scene, 'Settlement').slice(9)).toEqual([100, 5, -50])
  t.buildings.forEach((b, i) => {
    const m = transformOf(scene, `B${i + 1}_${b.classId.replace(/-/g, '_')}`)
    expect(m[10]).toBeCloseTo(2 + b.y, 3)
    // Godot Transform3D text: basis rows, then origin. A yaw of θ has row 0 = (cos θ, 0, sin θ).
    const radians = b.rotY * Math.PI / 180
    expect(m[0]).toBeCloseTo(Math.cos(radians), 3)
    expect(m[2]).toBeCloseTo(Math.sin(radians), 3)
    expect(m[6]).toBeCloseTo(-Math.sin(radians), 3)
    expect(m[9]).toBeCloseTo(b.x, 3)
  })
  expect(t.buildings[1]).toMatchObject({ rotY: 90, y: 1.5, overridden: true })
  expect(scene).toContain(`metadata/frameronin_class = "${t.buildings[0].classId}"`)
  expect(scene).toContain('emission_enabled = true')
  expect(scene).toMatch(/type="OmniLight3D"/)
  const sloped = renderTownScene(t, { heightAt: x => x * 0.2 })
  const b = t.buildings[0], m = transformOf(sloped, `B1_${b.classId.replace(/-/g, '_')}`)
  expect(m[10]).toBeGreaterThanOrEqual(b.x * 0.2 - 0.01)
  expect(sloped).toContain('[node name="Footing" type="MeshInstance3D"')
  expect(() => renderTownScene(t, { heightAt: () => Number.NaN })).toThrow()
})

test('preset catalogue covers six styles with searchable categories, features and favourites', () => {
  expect(BUILDING_PRESETS.length).toBeGreaterThanOrEqual(120)
  for (const style of buildingStyles) expect(BUILDING_PRESETS.some(p => p.style === style), style).toBe(true)
  const balcony = searchPresets(BUILDING_PRESETS, { query: 'balcony' })
  expect(balcony.length).toBeGreaterThan(3)
  expect(balcony.every(p => p.params.balcony)).toBe(true)
  expect(searchPresets(BUILDING_PRESETS, { query: '客栈' }).every(p => p.classId === 'wx-inn')).toBe(true)
  expect(searchPresets(BUILDING_PRESETS, { query: '歇山', style: 'wuxia', category: 'inn' }).length).toBeGreaterThan(0)
  const favourites = new Set(['wx-pagoda:1', 'fo-tavern:0'])
  expect(searchPresets(BUILDING_PRESETS, { favourites }).map(p => p.id).sort()).toEqual([...favourites].sort())
  for (const preset of BUILDING_PRESETS) expect(readBuildingRecipe(JSON.parse(JSON.stringify(applyPreset(defaultBuildingRecipe, preset)))).classId).toBe(preset.classId)
})

async function openGenerator(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Building generator', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Building generator', exact: true })).toBeVisible()
}

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByTitle(option, { exact: true }).click()
}

/** The preview's Day / Night toggle (it also sets the exported town's starting time). */
async function setTimeOfDay(page: Page, time: 'Day' | 'Night') {
  await page.getByRole('radiogroup', { name: 'Time of day' }).getByText(time, { exact: true }).click()
  await expect(page.getByRole('radio', { name: time, exact: true })).toBeChecked()
}

async function downloaded(page: Page, button: string): Promise<string> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  return readFile((await (await pending).path())!, 'utf8')
}

/** Decodes the preview canvas: drawn pixels, selection-outline pixels, glow pixels and mean brightness. */
function canvasStats(canvas: Locator) {
  return canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let filled = 0, outline = 0, bright = 0, sum = 0
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2]
      if (Math.abs(r - 0x20) + Math.abs(g - 0x2a) + Math.abs(b - 0x31) > 18 && Math.abs(r - 0x0f) + Math.abs(g - 0x14) + Math.abs(b - 0x24) > 18) filled++
      if (r > 240 && g > 190 && g < 225 && b < 110) outline++
      if (r + g + b > 560) bright++
      sum += r + g + b
    }
    return { filled, outline, bright, mean: sum / (d.length / 4) / 3 }
  })
}

test('builds a walled wuxia town from presets and grouped parameters, exports it and keeps favourites', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  const canvas = page.getByLabel('Building preview')
  const search = page.getByLabel('Search presets (name, roof, floors, balcony…)')
  await search.fill('pagoda')
  await page.getByRole('button', { name: 'Add to favourites: Octagonal pagoda · Grand', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove from favourites: Octagonal pagoda · Grand', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Use preset: Octagonal pagoda · Grand', exact: true }).click()
  expect(JSON.parse(await downloaded(page, 'Save layout JSON')).recipe).toMatchObject({ style: 'wuxia', classId: 'wx-pagoda', floors: 9 })
  await page.getByLabel('Search parameters').fill('upturn')
  await expect(page.getByLabel('Eave upturn')).toBeVisible()
  await expect(page.getByLabel('Width (m)')).toHaveCount(0)
  await page.getByLabel('Search parameters').fill('')
  await search.fill('客栈')
  await page.getByRole('button', { name: 'Use preset: Inn with balcony · Standard', exact: true }).click()
  await choose(page, 'Town layout', 'Main street')
  await choose(page, 'Town centre', 'Well')
  await choose(page, 'Enclosure', 'City wall with gates')
  await expect(page.getByRole('status').filter({ hasText: 'buildings' })).toContainText('10 buildings')
  const saved = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(saved).toMatchObject({ format: 'frameronin-building-layout', version: 3, recipe: { classId: 'wx-inn', layout: 'lane', center: 'well', enclosure: 'wall', mixClasses: true }, overrides: {} })
  const day = await canvasStats(canvas)
  expect(day.filled).toBeGreaterThan(30_000)
  const scene = await downloaded(page, 'Export Godot scene')
  expect(scene.match(/type="StaticBody3D" parent="Buildings"/g)).toHaveLength(10)
  expect(scene).toContain('metadata/frameronin_class = "gate-wall"')
  expect(scene).toContain('metadata/frameronin_class = "landmark-well"')
  expect(scene).toContain('[node name="Street1_0" type="MeshInstance3D" parent="Streets"]')
  // A day export still carries the lamps and glow, switched off until the TownLights node sees night.
  expect(scene).toContain('[node name="TownLights" type="Node" parent="."]\nscript = SubResource("TownLightsScript")\nnight = false')
  expect(scene).toContain('emission_energy_multiplier = 0\n')
  expect(scene).not.toContain('emission_energy_multiplier = 2.5')
  expect(scene).toMatch(/type="OmniLight3D" parent="Lights"\]\ntransform = [^\n]+\nvisible = false/)
  await setTimeOfDay(page, 'Night')
  const night = await canvasStats(canvas)
  expect(night.mean).toBeLessThan(day.mean)
  expect(night.bright).toBeGreaterThan(50)
  const nightScene = await downloaded(page, 'Export Godot scene')
  expect(nightScene).toContain('emission_energy_multiplier = 2.5')
  expect(nightScene).toContain('night = true')
  expect(nightScene).toMatch(/type="OmniLight3D" parent="Lights"/)
  expect(nightScene).not.toContain('visible = false')
  await page.reload()
  await openGenerator(page)
  await page.getByRole('checkbox', { name: 'Favourites only' }).check()
  await expect(page.getByRole('button', { name: /^Use preset: / })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Use preset: Octagonal pagoda · Grand', exact: true })).toBeVisible()
})

test('the preset library filters by look, counts every original preset and applies a seasonal preset of a new class', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  const library = page.getByRole('region', { name: 'Preset library' })
  await choose(page, 'Preset style', 'All styles')
  await expect(library.getByText(`${BUILDING_PRESETS.length} presets`, { exact: true })).toBeVisible()
  await choose(page, 'Preset look', 'Winter')
  await expect(library.getByText(`${BUILDING_CLASSES.length * 5} presets`, { exact: true })).toBeVisible()
  await page.getByLabel('Search presets (name, roof, floors, balcony…)').fill('railway station')
  await expect(library.getByRole('button', { name: /^Use preset: Railway station · .+ · Winter$/ })).toHaveCount(5)
  await library.getByRole('button', { name: 'Use preset: Railway station · Standard · Winter', exact: true }).click()
  expect(JSON.parse(await downloaded(page, 'Save layout JSON')).recipe).toMatchObject({ style: 'city', classId: 'ci-station', chimney: true })
})

test('selects, drags, rotates and raises a building with undo and redo, then round-trips the layout JSON', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  const canvas = page.getByLabel('Building preview')
  await page.getByRole('button', { name: 'Top', exact: true }).click()
  const box = (await canvas.boundingBox())!
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 90, cy, { steps: 6 })
  await page.mouse.up()
  expect((await canvasStats(canvas)).outline).toBeGreaterThan(40)
  await expect(page.getByLabel('Rotation (°)')).toHaveValue('0')
  await page.getByRole('heading', { name: 'Building generator', exact: true }).click()
  await page.keyboard.press('r')
  await expect(page.getByLabel('Rotation (°)')).toHaveValue('90')
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('Rotation (°)')).toHaveValue('0')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('Rotation (°)')).toHaveValue('90')
  await page.getByLabel('Height offset (m)').fill('1.5')
  await page.getByLabel('Height offset (m)').press('Tab')
  const layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  const moved = layout.overrides.b1
  expect(moved).toMatchObject({ z: 0, rotY: 90, y: 1.5 })
  expect(moved.x).toBeGreaterThan(1)
  expect(moved.x % 0.5).toBe(0)
  const scene = await downloaded(page, 'Export Godot scene')
  const m = transformOf(scene, 'B1_wx_inn')
  expect(m[0]).toBeCloseTo(0, 4)
  expect(m[2]).toBeCloseTo(1, 4)
  expect(m[6]).toBeCloseTo(-1, 4)
  expect(m.slice(9)).toEqual([moved.x, 1.5, 0])
  const edited = { ...layout, overrides: { b1: { ...moved, rotY: 45 } } }
  const loader = page.getByLabel('Load layout JSON')
  await loader.setInputFiles({ name: 'layout.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(edited)) })
  expect(JSON.parse(await downloaded(page, 'Save layout JSON'))).toEqual(edited)
  const v1 = { version: 1, layout: 'grid', roof: 'pavilion', seed: 9, count: 6, width: 6, depth: 6, floors: 1, wall: '#e1d0a8', tile: '#424f63' }
  await loader.setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1)) })
  expect(JSON.parse(await downloaded(page, 'Save layout JSON')).recipe).toMatchObject({
    version: 2, style: 'wuxia', classId: 'wx-pavilion', layout: 'grid', count: 6, catalogue: LEGACY_CATALOGUE_WAVE,
  })
  await loader.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"frameronin-building-layout","version":2}') })
  await expect(page.getByRole('alert')).toContainText('Choose a valid building layout or recipe (.json).')
  await testInfo.attach('settlement.tscn', { body: scene, contentType: 'text/plain' })
})

test('colour and lighting changes keep building edits, geometry changes drop them in one undoable step', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  const canvas = page.getByLabel('Building preview'), heading = page.getByRole('heading', { name: 'Building generator', exact: true })
  await page.getByRole('button', { name: 'Top', exact: true }).click()
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await heading.click()
  await page.keyboard.press('r')
  await expect(page.getByLabel('Rotation (°)')).toHaveValue('90')
  const search = page.getByLabel('Search parameters')
  await search.fill('wall colour')
  await page.getByLabel('Wall colour').fill('#336699')
  await setTimeOfDay(page, 'Night')
  let layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout.recipe).toMatchObject({ wall: '#336699', night: true })
  expect(layout.overrides.b1).toMatchObject({ rotY: 90 })
  await search.fill('overhang')
  await page.getByLabel('Eave overhang (m)').fill('1.5')
  await heading.click()
  layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout.recipe.overhang).toBe(1.5)
  expect(layout.overrides).toEqual({})
  await page.keyboard.press('Control+z')
  layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout.recipe).toMatchObject({ overhang: 0.7, catalogue: CATALOGUE_WAVE })
  expect(layout.overrides.b1).toMatchObject({ rotY: 90 })
  // A layout pinned to an older catalogue wave keeps it, and its edits, through colour changes; a geometry change re-rolls
  // the town, so it drops the edits and mixes from the whole catalogue.
  const pinned = { ...layout, recipe: { ...layout.recipe, catalogue: LEGACY_CATALOGUE_WAVE } }
  await page.getByLabel('Load layout JSON').setInputFiles({ name: 'pinned.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pinned)) })
  await search.fill('wall colour')
  await page.getByLabel('Wall colour').fill('#663399')
  await heading.click()
  layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout.recipe).toMatchObject({ wall: '#663399', catalogue: LEGACY_CATALOGUE_WAVE })
  expect(layout.overrides.b1).toMatchObject({ rotY: 90 })
  await search.fill('overhang')
  await page.getByLabel('Eave overhang (m)').fill('1.5')
  await heading.click()
  layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout.recipe).toMatchObject({ overhang: 1.5, catalogue: CATALOGUE_WAVE })
  expect(layout.overrides).toEqual({})
  await expect(page.getByRole('note')).toHaveCount(0)
  await page.getByLabel('Building type', { exact: true }).click()
  await page.keyboard.type('City wall')
  await page.locator('.ant-select-dropdown:visible').getByTitle('City wall segment', { exact: true }).click()
  await search.fill('')
  await choose(page, 'Town layout', 'Main street')
  await expect(page.getByRole('note')).toContainText('not placed in towns')
})

// ---------- day/night lamps and curved eaves ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_PROBLEMS = /SCRIPT ERROR|ERROR:|WARNING:|Parse Error/

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: 180_000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

const lampCount = (scene: string) => (scene.match(/type="OmniLight3D" parent="Lights"/g) ?? []).length

test('day/night scenes carry a TownLights controller and a lamp at every door, hidden by day; static scenes keep their old lighting', () => {
  // Open-front shops and stalls have no door, so the sample town is large enough to hold at least six doors.
  const t = buildTown(town({ count: 12, lanterns: false, night: false }))
  const doors = t.buildings.filter(b => doorLampPoint(b.parts)).length
  expect(doors).toBeGreaterThanOrEqual(6)
  const day = renderTownScene(t, { dayNight: true })
  expect(lampCount(day)).toBeGreaterThanOrEqual(doors)
  expect((day.match(/\nvisible = false/g) ?? []).length).toBe(lampCount(day))
  expect(day).toContain('emission_energy_multiplier = 0\n')
  expect(day).toContain('[node name="TownLights" type="Node" parent="."]\nscript = SubResource("TownLightsScript")\nnight = false')
  // The controller script is embedded as an escaped Godot string that unescapes to the original source.
  const source = /\[sub_resource type="GDScript" id="TownLightsScript"\]\nscript\/source = "((?:[^"\\]|\\.)*)"/.exec(day)
  expect(source).not.toBeNull()
  expect(source![1].replace(/\\(["\\])/g, '$1')).toBe(TOWN_LIGHTS_GD)
  expect(TOWN_LIGHTS_GD).toContain('get_first_node_in_group(ENVIRONMENT_GROUP)')
  const night = renderTownScene(t, { dayNight: true, night: true })
  expect(lampCount(night)).toBe(lampCount(day))
  expect(night).not.toContain('visible = false')
  expect(night).toContain('emission_energy_multiplier = 2.5')
  // Without dayNight the scene is static: lamps and glow only at night, and no controller.
  const plain = renderTownScene(t)
  for (const part of ['OmniLight3D', 'emission_enabled', 'TownLights', 'GDScript']) expect(plain, part).not.toContain(part)
  const lit = renderTownScene(t, { night: true })
  expect(lampCount(lit)).toBe(lampCount(day))
  expect(lit).not.toContain('TownLights')
})

/** Unit normals, indices in range and counter-clockwise outward winding that agrees with the stored normals. */
function checkMeshPart(part: Part): void {
  const m = part.mesh!, count = m.positions.length / 3
  expect(m.normals).toHaveLength(m.positions.length)
  for (let v = 0; v < count; v++) expect(Math.hypot(m.normals[v * 3], m.normals[v * 3 + 1], m.normals[v * 3 + 2])).toBeCloseTo(1, 4)
  let against = 0
  for (let t = 0; t < m.triangles.length; t += 3) {
    const [a, b, c] = [m.triangles[t], m.triangles[t + 1], m.triangles[t + 2]]
    for (const i of [a, b, c]) expect(i).toBeLessThan(count)
    const p = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]
    const [pa, pb, pc] = [p(a), p(b), p(c)], u = pb.map((x, k) => x - pa[k]), w = pc.map((x, k) => x - pa[k])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    if (n[0] * m.normals[a * 3] + n[1] * m.normals[a * 3 + 1] + n[2] * m.normals[a * 3 + 2] < 0) against++
  }
  expect(against, part.name).toBe(0)
}

test('curved eaves are optional triangle meshes that turn up at the corners and never change footprints', () => {
  const cases: [string, Partial<BuildingRecipe>][] = [['wx-inn', {}], ['wx-shop', { roof: 'wudian' }], ['wx-pavilion', {}], ['wx-pavilion-hex', {}],
    ['wx-residence', { roof: 'yingshan' }], ['wx-temple', { doubleEave: true }]]
  for (const [id, patch] of cases) {
    const b = buildTown({ ...single(id), ...patch }).buildings[0]
    const curved = b.parts.filter(p => p.eaves === 'curved'), straight = b.parts.filter(p => p.eaves === 'straight')
    expect(curved.length, id).toBeGreaterThan(0)
    expect(straight.length, id).toBeGreaterThan(0)
    expect(localExtents(b.parts)).toEqual(b.footprint)
    expect(partsFor(b.parts, true).some(p => p.eaves === 'straight')).toBe(false)
    expect(partsFor(b.parts, false).some(p => p.eaves === 'curved')).toBe(false)
    for (const part of curved) {
      expect(part.shape).toBe('mesh')
      checkMeshPart(part)
    }
  }
  // Hip-roof eave: the corner tips stand well above the middle of the front edge.
  const eave = buildTown(single('wx-inn')).buildings[0].parts.find(p => p.name === 'EaveCurve')!
  const pts = Array.from({ length: eave.mesh!.positions.length / 3 }, (_, i) => eave.mesh!.positions.slice(i * 3, i * 3 + 3))
  const reach = Math.max(...pts.map(([x, , z]) => Math.hypot(x, z)))
  const tips = pts.filter(([x, , z]) => Math.hypot(x, z) > reach - 0.05).map(p => p[1])
  const centre = pts.filter(([x, , z]) => Math.abs(x) < 0.4 && z > 0), edge = Math.max(...centre.map(p => p[2]))
  const middle = centre.filter(p => p[2] > edge - 0.05).map(p => p[1])
  expect(tips.length).toBeGreaterThanOrEqual(4)
  expect(middle.length).toBeGreaterThan(0)
  expect(Math.min(...tips)).toBeGreaterThan(Math.max(...middle) + 0.15)
})

test('the scene writer swaps primitive eaves for ArrayMesh surfaces in the layout Godot 4.2+ writes', () => {
  const inn = buildTown(single('wx-inn'))
  const plain = renderTownScene(inn), curved = renderTownScene(inn, { curvedEaves: true })
  expect(plain).not.toContain('ArrayMesh')
  expect(plain).toMatch(/\[node name="FlyingEave0" type="MeshInstance3D"/)
  expect(curved).not.toMatch(/\[node name="FlyingEave\d" /)
  expect(curved).toMatch(/\[node name="EaveCurve" type="MeshInstance3D" parent="Buildings\/B1_wx_inn"\]\ntransform = Transform3D\([^)]*\)\nmesh = SubResource\("ArrayMesh_\d+"\)/)
  const surface = /\[sub_resource type="ArrayMesh" id="ArrayMesh_\d+"\]\n_surfaces = \[\{\n"aabb": AABB\(([^)]*)\),\n"format": (\d+),\n"index_count": (\d+),\n"index_data": PackedByteArray\(([^)]*)\),\n"material": SubResource\("StandardMaterial3D_\d+"\),\n"primitive": 3,\n"uv_scale": Vector4\(0, 0, 0, 0\),\n"vertex_count": (\d+),\n"vertex_data": PackedByteArray\(([^)]*)\)\n\}\]/.exec(curved)
  expect(surface).not.toBeNull()
  const [, , format, indexCount, indexData, vertexCount, vertexData] = surface!
  expect(Number(format)).toBe(ARRAY_MESH_FORMAT)
  const indices = Buffer.from(indexData.split(',').map(Number)), vertices = Buffer.from(vertexData.split(',').map(Number))
  expect(indices.length).toBe(Number(indexCount) * 2)
  expect(vertices.length).toBe(Number(vertexCount) * 20)
  // Positions come first as float32 and match the part; triangles are written clockwise (b and c swapped).
  const part = inn.buildings[0].parts.find(p => p.name === 'EaveCurve')!.mesh!
  expect(Number(vertexCount)).toBe(part.positions.length / 3)
  for (let k = 0; k < 3; k++) expect(vertices.readFloatLE(k * 4)).toBeCloseTo(part.positions[k], 4)
  expect([indices.readUInt16LE(0), indices.readUInt16LE(2), indices.readUInt16LE(4)]).toEqual([part.triangles[0], part.triangles[2], part.triangles[1]])
  // The octahedral normal of vertex 0 decodes back to the stored normal.
  const ox = vertices.readUInt16LE(Number(vertexCount) * 12) / 65535 * 2 - 1, oy = vertices.readUInt16LE(Number(vertexCount) * 12 + 2) / 65535 * 2 - 1
  const nz = 1 - Math.abs(ox) - Math.abs(oy), fold = Math.max(-nz, 0)
  const n = [ox + (ox >= 0 ? -fold : fold), oy + (oy >= 0 ? -fold : fold), nz], length = Math.hypot(...n)
  n.forEach((v, k) => expect(v / length).toBeCloseTo(part.normals[k], 2))
})

test('the preview switches eaves and time of day, and Godot runs the exported town with lamps that follow time_of_day', async ({ page }, testInfo) => {
  test.setTimeout(6 * 60_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  const canvas = page.getByLabel('Building preview')
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 64 === 0)))
  await choose(page, 'Town layout', 'Main street')
  await expect(page.getByRole('switch', { name: 'Curved eaves' })).toBeChecked()
  const curved = await pixels()
  await page.getByRole('switch', { name: 'Curved eaves' }).click()
  await expect.poll(async () => (await pixels()).filter((v, i) => v !== curved[i]).length).toBeGreaterThan(200)
  const straight = await downloaded(page, 'Export Godot scene')
  expect(straight).not.toContain('ArrayMesh')
  await page.getByRole('switch', { name: 'Curved eaves' }).click()
  await setTimeOfDay(page, 'Night')
  const scene = await downloaded(page, 'Export Godot scene')
  expect(scene).toContain('[sub_resource type="ArrayMesh"')
  expect(scene).toContain('night = true')
  if (!GODOT || !existsSync(GODOT)) { testInfo.annotations.push({ type: 'godot', description: 'Set FRAMERONIN_GODOT to run the scene in Godot' }); return }
  const dir = testInfo.outputPath('godot-town')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'settlement.tscn'), scene)
  await writeFile(join(dir, 'project.godot'), 'config_version=5\n\n[application]\nconfig/name="FrameRonin town"\n')
  await copyFile('tests/fixtures/godot/town_lights_smoke.gd', join(dir, 'town_lights_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output).not.toMatch(GODOT_PROBLEMS)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://town_lights_smoke.gd'])
  expect(smoke.output).toContain('Town lights smoke: OK')
  expect(smoke.output).toMatch(/Town lights smoke: [1-9]\d* curved meshes/)
  expect(smoke.output).not.toMatch(GODOT_PROBLEMS)
  expect(smoke.code, smoke.output).toBe(0)
})

// ---------- per-building parameters, wider catalogue and moat bridges ----------
test('per-building parameter patches rebuild only that building and round-trip a version 3 layout', () => {
  const recipe = town({ count: 10, seed: 11 })
  const base = buildTown(recipe)
  const target = base.buildings.find(b => getClass(b.classId)!.roofs.length > 1)!
  const patch = { roof: 'wudian' as const, width: 13.5, balcony: true, wall: '#AA3322', eaveCurve: 0.2 }
  const edited = buildTown(recipe, { [target.id]: { params: patch } })
  const after = edited.buildings.find(b => b.id === target.id)!
  expect(after.params).toMatchObject({ ...patch, floors: target.floors })
  expect(after.footprint.w).not.toBe(target.footprint.w)
  expect(after.parts.map(p => p.name)).toEqual(expect.arrayContaining(['RoofHip0']))
  expect(after.overridden).toBe(true)
  for (const b of edited.buildings.filter(b => b.id !== target.id)) expect(b, b.id).toEqual(base.buildings.find(o => o.id === b.id))
  const single = buildTown(recipe, { [target.id]: { classId: 'wx-pagoda', params: { roof: 'xieshan' } } }).buildings.find(b => b.id === target.id)!
  expect(single.params!.roof).toBe('cuanjian')
  const doc = layoutDocument({ recipe, overrides: { [target.id]: { x: 2, floors: 2, params: patch } } })
  expect(doc).toMatchObject({ version: 3 })
  const read = readBuildingLayout(JSON.parse(JSON.stringify(doc)))
  expect(read.overrides[target.id]).toEqual({ x: 2, floors: 2, params: { ...patch, wall: '#aa3322' } })
  expect(readBuildingLayout({ ...doc, version: 2, overrides: { b1: { x: 1 } } }).overrides).toEqual({ b1: { x: 1 } })
  expect(readBuildingLayout({ ...doc, overrides: { b1: { params: {} } } }).overrides).toEqual({ b1: {} })
  for (const params of [{ floors: 3 }, { roof: 'auto' }, { roof: 'tower' }, { width: 99 }, { hack: 1 }, { wall: 'red' }, [], null]) {
    expect(() => readBuildingLayout({ ...doc, overrides: { b1: { params } } }), JSON.stringify(params)).toThrow()
  }
  const scene = renderTownScene(edited)
  expect(scene).toMatch(new RegExp(`\\[node name="RoofHip0" type="MeshInstance3D" parent="Buildings/${target.id.toUpperCase()}_`))
})

test('the original catalogue covers courtyard, Taoist, defence and water-works wuxia classes plus more wasteland and mixed classes', () => {
  const count = (style: string) => BUILDING_CLASSES.filter(c => c.style === style).length
  expect(count('wuxia')).toBeGreaterThanOrEqual(45)
  expect(count('wasteland')).toBeGreaterThanOrEqual(9)
  expect(count('mixed')).toBeGreaterThanOrEqual(9)
  const ids = new Set(BUILDING_CLASSES.map(c => c.id))
  expect(ids.size).toBe(BUILDING_CLASSES.length)
  for (const id of ['wx-ancestral-hall', 'wx-academy', 'wx-mansion', 'wx-taoist-temple', 'wx-mountain-gate', 'wx-white-stupa', 'wx-corner-tower', 'wx-arrow-tower',
    'wx-beacon-tower', 'wx-barracks', 'wx-dock', 'wx-sluice-gate', 'wx-noria', 'wx-waterside-pavilion', 'wl-bunker', 'wl-watertower', 'mx-lighthouse', 'mx-guildhall']) expect(ids.has(id), id).toBe(true)
  const parts = (id: string) => buildTown(single(id)).buildings[0].parts.map(p => p.name)
  expect(parts('wx-mansion')).toEqual(expect.arrayContaining(['MainWalls0', 'MiddleWalls0', 'WingLWalls0', 'GateDoorLeft', 'GateLionLBody']))
  expect(parts('wx-academy')).toEqual(expect.arrayContaining(['MainWalls0', 'ArchPost0', 'WingRWalls0']))
  expect(parts('wx-taoist-temple')).toEqual(expect.arrayContaining(['BaguaDisc', 'Altar', 'FlagLPole', 'Clerestory']))
  expect(parts('wx-drum-tower')).toEqual(expect.arrayContaining(['Passage', 'GreatDrum', 'TopWalls0']))
  expect(parts('wx-noria').filter(n => n.startsWith('Bucket'))).toHaveLength(10)
  expect(BUILDING_PRESETS.filter(p => p.look === 'classic').length).toBe(BUILDING_CLASSES.length * 5)
  expect(new Set(BUILDING_PRESETS.map(p => p.id)).size).toBe(BUILDING_PRESETS.length)
  expect(searchPresets(BUILDING_PRESETS, { query: 'weathered 道观', look: 'classic' }).map(p => p.id)).toEqual(['wx-taoist-temple:3'])
  expect(searchPresets(BUILDING_PRESETS, { query: 'festive', style: 'wasteland', look: 'classic' }).length).toBe(count('wasteland'))
  const placed = new Set<string>()
  for (const seed of [1, 2, 3, 4, 5, 6]) for (const b of buildTown(town({ seed, count: 30, layout: 'grid' })).buildings) placed.add(b.classId)
  const firstWave = ['wx-residence', 'wx-courtyard', 'wx-shop', 'wx-inn', 'wx-teahouse', 'wx-temple', 'wx-watermill', 'wx-smithy', 'wx-granary']
  expect([...placed].filter(id => getClass(id)!.style === 'wuxia' && !firstWave.includes(id)).length).toBeGreaterThanOrEqual(5)
})

test('the third wave brings 108 wuxia classes and 48 classes in the other styles, each with its own geometry', () => {
  // Counted up to the third catalogue wave; the fourth wave adds forest, city, desert and mixed classes (next tests).
  const upToThird = BUILDING_CLASSES.filter(c => classWave(c) <= 3)
  const count = (style: string) => upToThird.filter(c => c.style === style).length
  expect(count('wuxia')).toBe(108)
  expect(upToThird.length - count('wuxia')).toBe(48)
  const others = Object.fromEntries(['forest', 'city', 'desert', 'wasteland', 'mixed'].map(style => [style, count(style)]))
  expect(others).toEqual({ forest: 8, city: 8, desert: 8, wasteland: 13, mixed: 11 })
  const covered = new Set<string>(BUILDING_CLASSES.filter(c => c.style === 'wuxia').map(c => c.category))
  for (const category of ['dwelling', 'inn', 'shop', 'sacred', 'workshop', 'civic', 'defense', 'bridge', 'water']) expect(covered.has(category), category).toBe(true)
  const parts = (id: string, patch: Partial<BuildingRecipe> = {}) => buildTown({ ...single(id), ...patch }).buildings[0].parts.map(p => p.name)
  expect(parts('wx-tulou').filter(n => /^Ring\d+$/.test(n))).toHaveLength(15)
  expect(parts('wx-tulou')).toEqual(expect.arrayContaining(['Court', 'GateLintel', 'GateDoorLeft', 'HallWalls0']))
  expect(parts('wx-market-stalls', { width: 15 }).filter(n => n.startsWith('Awning'))).toHaveLength(5)
  expect(parts('wx-noodle-stall')).toEqual(expect.arrayContaining(['Goods0Pot', 'Goods0Fire', 'E0tableTop', 'E1tableStoolR']))
  expect(parts('wx-silk-shop')).toEqual(expect.arrayContaining(['P0clothStrip2', 'P1clothPole', 'Banner']))
  expect(parts('wx-buddha-hall')).toEqual(expect.arrayContaining(['Terrace', 'Stair', 'CenserBowl', 'LanternLLamp', 'BalusFLPost0']))
  expect(parts('wx-moon-gate').filter(n => n.startsWith('Rim'))).toHaveLength(16)
  expect(parts('wx-rope-bridge', { width: 16 }).filter(n => n.startsWith('Plank'))).toHaveLength(20)
  expect(parts('wx-pagoda-dense').filter(n => /^Eave\d+$/.test(n)).length).toBeGreaterThanOrEqual(8)
  expect(parts('wx-pailou-grand').filter(n => n.startsWith('DrumStone'))).toHaveLength(12)
  expect(parts('wx-barbican')).toEqual(expect.arrayContaining(['GateLintel', 'GateDoor', 'Arc0', 'Arc8', 'Loft']))
  expect(parts('de-kasbah').filter(n => /^Tower\dMerlon\d$/.test(n))).toHaveLength(16)
  expect(parts('ci-bank')).toEqual(expect.arrayContaining(['Pediment', 'Column0', 'Entablature', 'Cornice']))
  // New plot classes join mixed towns; new centrepiece classes can stand at the town centre.
  const placed = new Set<string>()
  for (const seed of [11, 12, 13, 14, 15, 16]) for (const b of buildTown(town({ seed, count: 30, layout: 'grid' })).buildings) placed.add(b.classId)
  const third = new Set(BUILDING_CLASSES.slice(50, 108).map(c => c.id))
  expect([...placed].filter(id => third.has(id)).length).toBeGreaterThanOrEqual(5)
  for (const id of ['wx-pagoda-dense', 'wx-dharani-pillar', 'wx-pailou-grand', 'wx-rockery']) expect(placedInTown(getClass(id)!), id).toBe(true)
  expect(searchPresets(BUILDING_PRESETS, { query: '土楼', look: 'classic' }).map(p => p.id)).toEqual(['wx-tulou:0', 'wx-tulou:1', 'wx-tulou:2', 'wx-tulou:3', 'wx-tulou:4'])
})

test('a mixed town saved before the third wave rebuilds unchanged, and a re-rolled town mixes the whole catalogue', () => {
  const current = town({ style: 'mixed' })
  expect(current.catalogue).toBe(CATALOGUE_WAVE)
  // Saved by the 89-class catalogue: the recipe records no wave, and b2 was turned in the editor.
  const saved = Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'catalogue'))
  const read = readBuildingLayout({ format: 'frameronin-building-layout', version: 3, recipe: saved, overrides: { b2: { rotY: 30 } } })
  expect(read.recipe).toEqual({ ...current, catalogue: LEGACY_CATALOGUE_WAVE })
  // The classes and positions the 89-class catalogue generated for this recipe (base commit 7601b04), so b2's edit lands on the same building.
  const legacy = buildTown(read.recipe, read.overrides)
  expect(legacy.buildings.map(b => b.classId)).toEqual([
    'fo-cottage', 'wl-greenhouse', 'fo-market', 'de-inn', 'mx-inn', 'wx-escort-agency', 'wl-saloon', 'ci-office', 'ci-apartment', 'wx-farmhouse',
    'wx-teahouse', 'de-inn', 'wx-inn', 'mx-manor',
  ])
  expect(legacy.buildings[0]).toMatchObject({ x: 0.524, z: 6.319, rotY: 180 })
  expect(legacy.buildings[1]).toMatchObject({ id: 'b2', classId: 'wl-greenhouse', rotY: 30, overridden: true })
  expect(legacy.buildings.every(b => classWave(getClass(b.classId)!) <= LEGACY_CATALOGUE_WAVE)).toBe(true)
  // Saving writes the wave, so the pinned town survives another round trip.
  const again = readBuildingLayout(JSON.parse(JSON.stringify(layoutDocument(read))))
  expect(again.recipe.catalogue).toBe(LEGACY_CATALOGUE_WAVE)
  expect(buildTown(again.recipe, again.overrides)).toEqual(legacy)
  // New towns, and towns re-rolled with their edits dropped, draw from every wave.
  expect(buildTown(current).buildings.some(b => classWave(getClass(b.classId)!) === CATALOGUE_WAVE)).toBe(true)
  expect(withCurrentCatalogue(read.recipe)).toEqual(current)
  expect(withCurrentCatalogue(current)).toBe(current)
  for (const catalogue of [0, CATALOGUE_WAVE + 1, 2.5, '3', null]) expect(() => readBuildingRecipe({ ...current, catalogue }), String(catalogue)).toThrow()
})

test('a moat town carries every gate street over the water on a gallery or pier bridge', () => {
  for (const [style, classId, bridge] of [['wuxia', 'wx-inn', 'wx-woodbridge'], ['city', 'ci-townhouse', 'mx-bridge']] as const) {
    const recipe: BuildingRecipe = { ...recipeForClass({ ...defaultBuildingRecipe, style }, classId), layout: 'lane', count: 12, seed: 5, enclosure: 'moat', center: 'well' }
    expect(readBuildingRecipe(JSON.parse(JSON.stringify(recipe))).enclosure).toBe('moat')
    const t = buildTown(recipe)
    const gates = t.props.filter(p => p.classId === 'gate-wall'), bridges = t.props.filter(p => p.classId === bridge)
    const water = t.props.filter(p => p.classId === 'enclosure-moat')
    expect(gates.length, style).toBeGreaterThanOrEqual(2)
    expect(bridges, style).toHaveLength(gates.length)
    expect(water.length, style).toBeGreaterThanOrEqual(4)
    for (const b of bridges) {
      const corners = footprintCorners(b)
      expect(t.streets.some(s => s.points.some((q, k) => k > 0 && rectSegmentDistance(corners, s.points[k - 1], q) === 0)), `${style} ${b.id} carries a street`).toBe(true)
      expect(Math.min(...gates.map(g => Math.hypot(g.x - b.x, g.z - b.z))), `${style} ${b.id} sits beyond its gate`).toBeCloseTo(7, 0)
      expect(b.parts.map(p => p.name)).toEqual(expect.arrayContaining(style === 'wuxia' ? ['Deck', 'GalleryPost0R'] : ['Deck', 'RampL', 'RampR']))
    }
    expect(renderTownScene(t)).toContain(`metadata/frameronin_class = "${bridge}"`)
  }
})

test('edits one building’s roof and width from the parameter panel and saves them in the layout JSON', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openGenerator(page)
  await choose(page, 'Town layout', 'Main street')
  await page.getByLabel('Building', { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByTitle(/^b3 · /).click()
  await page.getByLabel('Type', { exact: true }).click()
  await page.keyboard.type('Village house')
  await page.locator('.ant-select-dropdown:visible').getByTitle('Village house', { exact: true }).click()
  await expect(page.getByRole('radiogroup', { name: 'Parameters apply to' })).toBeVisible()
  await page.getByText('Selected building (b3)', { exact: true }).click()
  await expect(page.getByText('Changes apply to b3 only', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Town layout', { exact: true })).toHaveCount(0)
  await page.getByLabel('Width (m)').fill('12')
  await page.getByLabel('Width (m)').press('Tab')
  await choose(page, 'Roof type', 'Hip (wudian)')
  await expect(page.getByRole('status').filter({ hasText: 'own parameters' })).toHaveText('2 own parameters')
  const layout = JSON.parse(await downloaded(page, 'Save layout JSON'))
  expect(layout).toMatchObject({ version: 3, overrides: { b3: { classId: 'wx-residence', params: { width: 12, roof: 'wudian' } } } })
  const scene = await downloaded(page, 'Export Godot scene')
  expect(scene).toMatch(/\[node name="RoofHip0" type="MeshInstance3D" parent="Buildings\/B3_wx_residence"\]/)
  await page.getByRole('button', { name: 'Reset parameters' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'own parameters' })).toHaveText('0 own parameters')
  expect(JSON.parse(await downloaded(page, 'Save layout JSON')).overrides.b3).toEqual({ classId: 'wx-residence' })
  await page.getByText('Whole town', { exact: true }).click()
  await expect(page.getByLabel('Town layout', { exact: true })).toBeVisible()
})
