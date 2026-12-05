import { expect, test, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import JSZip from 'jszip'
import { ruleLayout } from '../../src/lib/autotiles'
import type { BorderRelation } from '../../src/lib/tileBorders'
import { paintTerrain, placeRelation, retileTerrain } from '../../src/lib/tileTerrain'
import {
  migrateLegacyRelation, parseRelations, parseTerrainProxies, parseVariationWeights,
} from '../../src/lib/tileTerrainFile'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const masks = ruleLayout('terrain47').masks
const settings = (kind: 'blob' | 'wang', base: string, border: string): BorderRelation =>
  ({ kind, base, border, fill: 0, full: 0, edge: 25, style: 'rounded', outline: false })
const grass = placeRelation(settings('blob', 'Grass', 'Dirt'), 0, 'rel-grass')
const water = placeRelation(settings('wang', 'Dirt', 'Water'), 48, 'rel-water')

test('two relation sets autotile on one layer: a Wang set paints next to blob tiles that sit on its base terrain', () => {
  const context = { relations: [grass, water] }
  let cells = Array<number>(18).fill(grass.fill)
  cells = paintTerrain(cells, [9, 10, 11], { kind: 'base', relation: water }, 6, context)
  expect(cells.slice(9, 12)).toEqual([63, 63, 63])
  cells = paintTerrain(cells, [10], { kind: 'border', relation: water }, 6, context)
  // Water in the middle takes the shared corners away from its Wang neighbours only.
  expect(cells.slice(9, 12)).toEqual([48 + 12, 48, 48 + 3])
  cells = paintTerrain(cells, [7, 8], { kind: 'base', relation: grass }, 6, context)
  // Grass connects to grass; a Wang dirt tile is not grass, so the grass edge faces it.
  expect(cells.slice(6, 12)).toEqual([47, masks.indexOf(2), masks.indexOf(8), 60, 48, 51])
  expect(retileTerrain(cells, 6, context)).toEqual(cells)
  expect(cells.filter((cell, index) => cell !== 47 && (index < 6 || index >= 12))).toEqual([])
})

test('a proxy keeps its own tile while it still fits and counts as its target for neighbours', () => {
  const context = { relations: [grass], proxies: { 100: grass.full } }
  const patch = retileTerrain(Array<number>(25).fill(grass.full), 5, context)
  const withProxy = paintTerrain(patch, [12], { kind: 'tile', tile: 100 }, 5, context)
  expect(withProxy[12]).toBe(100)
  expect(withProxy.filter((_, index) => index !== 12)).toEqual(patch.filter((_, index) => index !== 12))
  // Once the proxy no longer fits (its south neighbour becomes dirt), the target set's tile for that mask replaces it.
  const opened = paintTerrain(withProxy, [17], { kind: 'border', relation: grass }, 5, context)
  expect(opened[12]).toBe(masks.indexOf(1 | 2 | 8 | 16 | 128))
})

test('version 3 relations, proxies and weights are validated and a version 2 relation migrates to the first set', () => {
  expect(parseRelations([{ ...water }, { ...grass }], 64)).toEqual([
    expect.objectContaining({ kind: 'wang', offset: 48, fill: 48, full: 63 }), expect.objectContaining({ kind: 'blob', offset: 0, fill: 47, full: 46 }),
  ])
  expect(() => parseRelations([{ ...grass }, { ...grass, id: 'other' }], 64)).toThrow()
  expect(() => parseRelations([{ ...water, fill: 50 }], 64)).toThrow()
  expect(() => parseRelations([{ ...water }], 60)).toThrow()
  expect(migrateLegacyRelation({ ...settings('blob', 'Grass', 'Dirt'), fill: 47, full: 46 }, 'terrain47'))
    .toMatchObject({ kind: 'blob', offset: 0, fill: 47, full: 46 })
  expect(() => migrateLegacyRelation({ ...settings('blob', 'Grass', 'Dirt'), fill: 47, full: 46 }, 'wang16')).toThrow()
  expect(parseTerrainProxies({ 70: 46 }, 80, [grass])).toEqual({ 70: 46 })
  expect(() => parseTerrainProxies({ '070': 46 }, 80, [grass])).toThrow()
  expect(() => parseTerrainProxies({ 70: 75 }, 80, [grass])).toThrow()
  expect(() => parseTerrainProxies({ 40: 46 }, 80, [grass])).toThrow()
  expect(parseVariationWeights({ 46: { 46: 3, 70: 0 } }, { 46: [70] }, 80)).toEqual({ 46: { 46: 3, 70: 0 } })
  expect(() => parseVariationWeights({ 46: { 46: 0, 70: 0 } }, { 46: [70] }, 80)).toThrow()
  expect(() => parseVariationWeights({ 46: { 71: 2 } }, { 46: [70] }, 80)).toThrow()
})

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

async function solid(page: Page, color: string) {
  const data = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, 32, 32)
    return canvas.toDataURL().split(',')[1]
  }, color)
  return Buffer.from(data, 'base64')
}

interface BorderSpec {
  kind: 'Blob' | 'Wang'
  base: [string, string]
  border: [string, string]
}

async function buildBorders(page: Page, spec: BorderSpec) {
  const details = page.locator('details').filter({ hasText: 'Two-terrain borders' })
  if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) await page.getByText('Two-terrain borders').click()
  await page.locator('.ant-segmented').getByText(spec.kind === 'Blob' ? 'Blob 47' : 'Wang 16 (corners)').click()
  await page.getByLabel('Base terrain name').fill(spec.base[0])
  await page.getByLabel('Border terrain name').fill(spec.border[0])
  await page.getByLabel('Upload: Base tile').setInputFiles({ name: 'base.png', mimeType: 'image/png', buffer: await solid(page, spec.base[1]) })
  await page.getByLabel('Upload: Border tile').setInputFiles({ name: 'border.png', mimeType: 'image/png', buffer: await solid(page, spec.border[1]) })
  await expect(page.getByRole('img', { name: 'Border tile' })).toBeVisible()
  const outline = page.getByLabel('Dark outline')
  if (await outline.isChecked()) await outline.uncheck()
  await page.getByRole('button', { name: `Build Borders (${spec.kind})` }).click()
  await expect(page.getByText(`Relation: ${spec.base[0]} over ${spec.border[0]} (${spec.kind === 'Blob' ? 'Blob 47' : 'Wang 16'})`)).toBeVisible()
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}

const save = async (page: Page) => JSON.parse((await download(page, 'Save project')).toString())
const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])
const paletteCount = (page: Page) => page.getByRole('group', { name: 'Tile palette' }).getByRole('button').count()

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function paintBothSets(page: Page) {
  const canvas = page.getByLabel('Tile map canvas')
  const relations = page.getByRole('group', { name: 'Terrain sets' })
  await page.getByRole('button', { name: 'Rectangle' }).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Space', 'ArrowRight', 'ArrowRight', 'Space']) await canvas.press(key)
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await relations.getByRole('button', { name: 'Paint Water' }).click()
  for (const key of ['ArrowLeft', 'Space']) await canvas.press(key)
  await relations.getByRole('button', { name: 'Paint Grass' }).click()
  for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space', 'ArrowRight', 'Space']) await canvas.press(key)
}

async function runSmoke(godot: JSZip, dir: string) {
  for (const file of Object.values(godot.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/tile_terrain_sets_smoke.gd', join(dir, 'tile_terrain_sets_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://tile_terrain_sets_smoke.gd'])
  expect(smoke.output).toContain('TILE TERRAIN SETS SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
}

test('keeps several border sets in one project, paints both, undoes Build Borders and exports two Godot terrain sets', async ({ page }, testInfo) => {
  test.setTimeout(240_000)
  await openEditor(page)
  await page.getByLabel('Map columns').fill('6')
  await page.getByLabel('Map rows').fill('3')
  await buildBorders(page, { kind: 'Blob', base: ['Grass', '#00ff00'], border: ['Dirt', '#804000'] })
  await expect.poll(() => paletteCount(page)).toBe(48)
  await buildBorders(page, { kind: 'Wang', base: ['Dirt', '#804000'], border: ['Water', '#0000ff'] })
  // The second set is written next to the first one instead of replacing the atlas.
  await expect.poll(() => paletteCount(page)).toBe(64)
  await expect(page.getByText('Relation: Grass over Dirt (Blob 47)')).toBeVisible()

  await page.keyboard.press('Control+z')
  await expect.poll(() => paletteCount(page)).toBe(48)
  await expect(page.getByText('Relation: Dirt over Water (Wang 16)')).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect.poll(() => paletteCount(page)).toBe(64)

  await paintBothSets(page)
  await expect.poll(() => pixel(page, 72, 24)).toEqual([0, 0, 255, 255])
  expect(await pixel(page, 24, 24)).toEqual([0, 255, 0, 255])
  const project = await save(page)
  expect(project.version).toBe(3)
  expect(project.relations.map((relation: { kind: string; offset: number }) => [relation.kind, relation.offset])).toEqual([['blob', 0], ['wang', 48]])
  expect(project.cells.slice(6, 12)).toEqual([47, masks.indexOf(2), masks.indexOf(8), 60, 48, 51])
  expect(project.tileSet.sources).toHaveLength(2)

  await page.getByRole('button', { name: 'New orthographic project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'sets.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect.poll(() => pixel(page, 72, 24)).toEqual([0, 0, 255, 255])
  expect((await save(page)).cells).toEqual(project.cells)

  const tiled = await JSZip.loadAsync(await download(page, 'Tiled JSON'))
  const tileset = JSON.parse(await tiled.file('tileset.tsj')!.async('string'))
  expect(tileset.wangsets.map((set: { name: string; type: string }) => [set.name, set.type])).toEqual([['Grass / Dirt', 'mixed'], ['Dirt / Water', 'corner']])

  const godot = await JSZip.loadAsync(await download(page, 'Godot 4 ZIP'))
  const tres = await godot.file('tiles/tileset.tres')!.async('string')
  expect(tres).toContain('terrain_set_1/terrain_1/name = "Water"')
  expect(tres).toMatch(/^0:6\/0\/terrain_set = 1$/m)
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  await runSmoke(godot, testInfo.outputPath('godot-terrain-sets'))
})

test('a terrain proxy keeps its own tile on the map while its neighbours stay connected', async ({ page }) => {
  await openEditor(page)
  await page.getByLabel('Map columns').fill('5')
  await page.getByLabel('Map rows').fill('5')
  await buildBorders(page, { kind: 'Blob', base: ['Grass', '#00ff00'], border: ['Dirt', '#804000'] })
  const relations = page.getByRole('group', { name: 'Terrain sets' })
  await relations.getByRole('button', { name: 'Paint Grass' }).click()
  await page.getByRole('button', { name: 'collapsed Tile definition', exact: true }).click()
  const definition = page.getByRole('region', { name: 'Tile definition' })
  await definition.getByRole('button', { name: 'Duplicate as new tile' }).click()
  await expect.poll(() => paletteCount(page)).toBe(56)
  await definition.getByRole('button', { name: 'Set Proxy' }).click()
  await page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: 'Tile 47', exact: true }).click()

  const canvas = page.getByLabel('Tile map canvas')
  await relations.getByRole('button', { name: 'Paint Grass' }).click()
  await page.getByLabel('Brush size').fill('3')
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'Space']) await canvas.press(key)
  await page.getByLabel('Brush size').fill('1')
  await page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: 'Tile 49', exact: true }).click()
  await expect(definition.getByText('Proxy of tile 47', { exact: false })).toBeVisible()
  await canvas.press('Space')
  const project = await save(page)
  expect(project.terrainProxies).toEqual({ 48: 46 })
  expect(project.variations[46]).toEqual([48])
  const expected = retileTerrain(project.cells.map((cell: number) => cell === 48 ? 46 : cell), 5, { relations: [grass] })
  expect(project.cells[12]).toBe(48)
  expect(project.cells.filter((_: number, index: number) => index !== 12)).toEqual(expected.filter((_, index) => index !== 12))
})

test('pasting a tile over a terrain set drops the proxies that stood for it, so the saved project opens again', async ({ page }) => {
  await openEditor(page)
  await page.getByLabel('Map columns').fill('5')
  await page.getByLabel('Map rows').fill('5')
  await buildBorders(page, { kind: 'Blob', base: ['Grass', '#00ff00'], border: ['Dirt', '#804000'] })
  const relations = page.getByRole('group', { name: 'Terrain sets' })
  await relations.getByRole('button', { name: 'Paint Grass' }).click()
  await page.getByRole('button', { name: 'collapsed Tile definition', exact: true }).click()
  const definition = page.getByRole('region', { name: 'Tile definition' })
  await definition.getByRole('button', { name: 'Duplicate as new tile' }).click()
  await expect.poll(() => paletteCount(page)).toBe(56)
  await definition.getByRole('button', { name: 'Set Proxy' }).click()
  const tile = (n: number) => page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: `Tile ${n}`, exact: true })
  await tile(47).click()
  expect((await save(page)).terrainProxies).toEqual({ 48: 46 })

  // Copy the proxy tile and paste it over the set's first tile: the set is gone, and so is the proxy of its tile 47.
  await tile(49).click()
  await page.keyboard.press('Control+c')
  await expect(page.getByText('Copied.')).toBeVisible()
  await tile(1).click()
  await page.keyboard.press('Control+v')
  await expect(page.getByText('No terrain sets yet. Build Borders adds one to the tile set.')).toBeVisible()
  const project = await save(page)
  expect(project.relations ?? []).toEqual([])
  expect(project.terrainProxies ?? {}).toEqual({})

  await page.getByRole('button', { name: 'New orthographic project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await expect.poll(() => paletteCount(page)).toBe(0)
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'pasted.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect.poll(() => paletteCount(page)).toBe(56)
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toHaveCount(0)
  expect((await save(page)).cells).toEqual(project.cells)
})
