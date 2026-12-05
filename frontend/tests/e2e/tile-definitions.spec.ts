import { expect, test, type Locator, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const WHITE = '255,255,255,255'
const RED = '255,0,0,255'
const GREEN = '0,255,0,255'
const CLEAR = '0,0,0,0'

interface Fill {
  x: number
  y: number
  w: number
  h: number
  color: string
}

async function enter(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

/** A PNG drawn from solid rectangles, as a buffer for setInputFiles. */
async function png(page: Page, width: number, height: number, fills: Fill[]): Promise<Buffer> {
  const data = await page.evaluate(({ width, height, fills }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    for (const fill of fills) { ctx.fillStyle = fill.color; ctx.fillRect(fill.x, fill.y, fill.w, fill.h) }
    return canvas.toDataURL().split(',')[1]
  }, { width, height, fills })
  return Buffer.from(data, 'base64')
}

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data).join(','), [x, y])

/** RGBA of PNG pixels, decoded by the browser. */
async function pngPixels(page: Page, bytes: Buffer, points: [number, number][]): Promise<string[]> {
  return page.evaluate(async ({ b64, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data).join(','))
  }, { b64: bytes.toString('base64'), points })
}

async function download(page: Page, button: Locator): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await button.click()
  return readFile(await (await pending).path())
}

async function saveProject(page: Page) {
  return JSON.parse((await download(page, page.getByRole('button', { name: 'Save project' }))).toString())
}

// antd names a closed Collapse header after its "collapsed" icon followed by the label.
const openSection = (page: Page, name: string) => page.getByRole('button', { name: `collapsed ${name}`, exact: true }).click()
const paletteTile = (page: Page, n: number) => page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: `Tile ${n}`, exact: true })
const confirmNew = (page: Page, name: string) => page.getByRole('button', { name }).click()
  .then(() => page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click())

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function buildComposite(page: Page) {
  await enter(page)
  const atlas = await png(page, 32, 16, [
    { x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }, { x: 0, y: 0, w: 4, h: 4, color: '#ffffff' }, { x: 16, y: 0, w: 16, h: 16, color: '#00ff00' },
  ])
  await page.locator('input[accept=".png,image/png"]').first().setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: atlas })
  await page.getByLabel('Map columns').fill('3')
  await page.getByLabel('Map rows').fill('1')
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await openSection(page, 'Tile definition')
  const definition = page.getByRole('region', { name: 'Tile definition' })
  await definition.getByRole('radiogroup', { name: 'Rotation' }).getByText('90°', { exact: true }).click()
  await expect.poll(() => Promise.all([pixel(page, 14, 1), pixel(page, 1, 1)])).toEqual([WHITE, RED])
  await definition.getByRole('checkbox', { name: 'Flip X' }).check()
  await expect.poll(() => pixel(page, 14, 14)).toBe(WHITE)
  await definition.getByRole('checkbox', { name: 'Flip X' }).uncheck()
  await definition.getByRole('radiogroup', { name: 'Rotation' }).getByText('0°', { exact: true }).click()
  await definition.getByLabel('Up Cutoff').fill('2')
  await expect.poll(() => Promise.all([pixel(page, 8, 0), pixel(page, 1, 3)])).toEqual([CLEAR, WHITE])
  await definition.getByRole('button', { name: 'Add layer' }).click()
  const top = definition.getByRole('group', { name: 'Layer 2' })
  await top.getByLabel('Source cell').fill('2')
  await top.getByLabel('Down Cutoff').fill('8')
  await expect.poll(() => Promise.all([pixel(page, 8, 1), pixel(page, 8, 12)])).toEqual([GREEN, RED])
  return { canvas, definition, atlas }
}

test('edits tile sources live, composites, copies, proxies and saves a version 2 project that reloads and exports baked tiles', async ({ page }, testInfo) => {
  test.setTimeout(300_000)
  const { canvas, definition, atlas } = await buildComposite(page)
  await definition.getByRole('button', { name: 'Duplicate as new tile' }).click()
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(4)
  await canvas.press('ArrowRight')
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  await expect.poll(() => Promise.all([pixel(page, 40, 1), pixel(page, 40, 12)])).toEqual([GREEN, RED])
  await definition.getByRole('button', { name: 'Copy Source' }).click()
  await paletteTile(page, 4).click()
  await definition.getByRole('button', { name: 'Paste Source' }).click()
  await paletteTile(page, 2).click()
  // "Link pixels" is the former pixel-mirroring proxy; "Set Proxy" now makes an autotile proxy (tile-terrain spec).
  await definition.getByRole('button', { name: 'Link pixels' }).click()
  await paletteTile(page, 1).click()
  await expect(definition.getByText('Linked to tile 1', { exact: false })).toBeVisible()
  await canvas.press('ArrowLeft')
  await canvas.press('Space')
  await expect.poll(() => Promise.all([pixel(page, 24, 1), pixel(page, 24, 12)])).toEqual([GREEN, RED])

  const saved = await saveProject(page)
  expect(saved.version).toBe(2)
  expect(saved.layers[0].cells).toEqual([0, 1, 2])
  expect(saved.tileSet).toMatchObject({ columns: 2, proxies: { 1: 0 } })
  expect(saved.tileSet.sources).toEqual([expect.objectContaining({ name: 'tiles.png', png: atlas.toString('base64') })])
  expect(saved.tileSet.tiles[0].layers).toEqual([
    expect.objectContaining({ cell: 0, rotation: 0, flipX: false, cutoff: { up: 2, right: 0, down: 0, left: 0 } }),
    expect.objectContaining({ cell: 1, cutoff: { up: 0, right: 0, down: 8, left: 0 } }),
  ])
  expect(saved.tileSet.tiles[2]).toEqual(saved.tileSet.tiles[0])
  expect(saved.tileSet.tiles[3]).toEqual(saved.tileSet.tiles[0])
  const storedAtlas = Buffer.from(saved.atlas.png, 'base64')
  expect(await pngPixels(page, storedAtlas, [[24, 1], [8, 17]])).toEqual([GREEN, GREEN])

  await confirmNew(page, 'New orthographic project')
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'v2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect.poll(() => Promise.all([pixel(page, 8, 1), pixel(page, 24, 12), pixel(page, 40, 1)])).toEqual([GREEN, RED, GREEN])

  const godot = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Godot 4 ZIP' })))
  const godotAtlas = await godot.file('tiles/atlas.png')!.async('nodebuffer')
  expect(await pngPixels(page, godotAtlas, [[8, 1], [24, 1], [24, 12], [8, 17], [8, 28]])).toEqual([GREEN, GREEN, RED, GREEN, RED])
  const tiled = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Tiled JSON' })))
  expect((await tiled.file('atlas.png')!.async('nodebuffer')).equals(godotAtlas)).toBe(true)
  const defold = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Defold' })))
  expect((await defold.file('tiles/atlas.png')!.async('nodebuffer')).equals(godotAtlas)).toBe(true)

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = testInfo.outputPath('godot-tile-definitions')
  for (const file of Object.values(godot.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/tile_definitions_smoke.gd', join(dir, 'tile_definitions_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://tile_definitions_smoke.gd'])
  expect(smoke.output).toContain('TILE DEFINITIONS SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})

/** Members of a gzipped .unitypackage tar by path. */
function untar(buffer: Buffer) {
  const data = gunzipSync(buffer)
  const files = new Map<string, Buffer>()
  for (let offset = 0; offset + 512 <= data.length;) {
    const name = data.subarray(offset, offset + 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(data.subarray(offset + 124, offset + 136).toString('utf8').replace(/\0.*$/s, '').trim(), 8)
    files.set(name, data.subarray(offset + 512, offset + 512 + size))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

test('migrates a version 1 project: it saves unchanged as version 1 until a tile definition is edited', async ({ page }) => {
  await enter(page)
  const atlas = await png(page, 32, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }, { x: 0, y: 0, w: 4, h: 4, color: '#ffffff' }])
  const v1 = {
    version: 1, tileWidth: 16, tileHeight: 16, columns: 2, rows: 1, cells: [0, 1],
    layers: [{ id: 'layer-a', name: 'Ground', visible: true, cells: [0, 1] }], atlas: { name: 'old.png', png: atlas.toString('base64') },
  }
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1)) })
  await expect.poll(() => pixel(page, 1, 1)).toBe(WHITE)
  expect(await saveProject(page)).toMatchObject({ version: 1, atlas: { png: atlas.toString('base64') } })

  await openSection(page, 'Tile definition')
  await page.getByRole('region', { name: 'Tile definition' }).getByRole('checkbox', { name: 'Flip Y' }).check()
  await expect.poll(() => Promise.all([pixel(page, 1, 1), pixel(page, 1, 14)])).toEqual([RED, WHITE])
  const migrated = await saveProject(page)
  expect(migrated.version).toBe(2)
  expect(migrated.layers).toEqual([{ id: 'layer-a', name: 'Ground', visible: true, cells: [0, 1] }])
  expect(migrated.tileSet.sources).toEqual([expect.objectContaining({ name: 'old.png', png: atlas.toString('base64') })])
  expect(migrated.tileSet.tiles[0].layers[0]).toMatchObject({ cell: 0, flipY: true })
  expect(await pngPixels(page, Buffer.from(migrated.atlas.png, 'base64'), [[1, 1], [1, 14]])).toEqual([RED, WHITE])
})

test('a project whose baked atlas outgrows the 8 MB upload limit still opens, saves and reopens', async ({ page }) => {
  test.setTimeout(180_000)
  await enter(page)
  // Two noisy 2048 × 1024 sheets stay under the upload limit; the atlas baked from all their cells does not.
  const sheets = await page.evaluate(() => Array.from({ length: 2 }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 1024
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(2048, 1024)
    for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256)
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  }))
  expect(sheets.every(sheet => Buffer.from(sheet, 'base64').length < 8 * 1024 * 1024)).toBe(true)
  const tiny = await png(page, 16, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }])
  const layer = (source: string, cell: number) => ({ source, cell, rotation: 0, flipX: false, flipY: false, cutoff: { up: 0, right: 0, down: 0, left: 0 } })
  const project = {
    version: 2, tileWidth: 128, tileHeight: 128, columns: 2, rows: 1, cells: [0, 255],
    layers: [{ id: 'layer-a', name: 'Ground', visible: true, cells: [0, 255] }],
    atlas: { name: 'atlas.png', png: tiny.toString('base64') },
    tileSet: {
      columns: 16, proxies: {},
      sources: sheets.map((sheet, index) => ({ id: `src-${index}`, name: `noise-${index}.png`, png: sheet })),
      tiles: Array.from({ length: 256 }, (_, tile) => ({ layers: [layer(`src-${Math.floor(tile / 128)}`, tile % 128)] })),
    },
    syncRegions: [],
  }
  const load = (value: unknown) => page.getByLabel('Load project', { exact: true })
    .setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
  await load(project)
  await expect(page.getByLabel('Map columns')).toHaveValue('2')
  const saved = await saveProject(page)
  expect(Buffer.from(saved.atlas.png, 'base64').length).toBeGreaterThan(8 * 1024 * 1024)
  await confirmNew(page, 'New orthographic project')
  await expect(page.getByLabel('Map columns')).toHaveValue('16')
  await load(saved)
  await expect(page.getByLabel('Map columns')).toHaveValue('2')
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toHaveCount(0)
})

test('isometric projects bake flipped definitions into the canvas, Unity sprites and the Godot atlas', async ({ page }) => {
  await enter(page)
  await confirmNew(page, 'New isometric project')
  const atlas = await png(page, 64, 16, [
    { x: 0, y: 0, w: 32, h: 16, color: '#ff0000' }, { x: 0, y: 6, w: 4, h: 4, color: '#ffffff' }, { x: 32, y: 0, w: 32, h: 16, color: '#00ff00' },
  ])
  await page.locator('input[accept=".png,image/png"]').first().setInputFiles({ name: 'iso.png', mimeType: 'image/png', buffer: atlas })
  await page.getByLabel('Tile map canvas').press('Space')
  // Cell (0, 0) of the default 12 × 12 diamond map starts at x = 11 × 16.
  await expect.poll(() => Promise.all([pixel(page, 177, 8), pixel(page, 205, 8)])).toEqual([WHITE, RED])
  await openSection(page, 'Tile definition')
  const definition = page.getByRole('region', { name: 'Tile definition' })
  await expect(definition.getByText('Quarter turns need square tiles.')).toBeVisible()
  await expect(definition.getByRole('radiogroup', { name: 'Rotation' }).getByRole('radio', { name: '90°' })).toBeDisabled()
  await definition.getByRole('checkbox', { name: 'Flip X' }).check()
  await expect.poll(() => Promise.all([pixel(page, 177, 8), pixel(page, 205, 8)])).toEqual([RED, WHITE])

  const members = untar(await download(page, page.getByRole('button', { name: 'Unity package' })))
  const paths = new Map([...members].filter(([name]) => name.endsWith('/pathname')).map(([name, value]) => [value.toString(), name.slice(0, -'/pathname'.length)]))
  const spritePath = [...paths.keys()].find(path => path.endsWith('Sprites/tile_0000.png'))!
  const sprite = members.get(paths.get(spritePath)! + '/asset')!
  expect(await pngPixels(page, sprite, [[1, 8], [29, 8]])).toEqual([RED, WHITE])
  const godot = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Godot 4 ZIP' })))
  expect(await godot.file('tiles/tileset.tres')!.async('string')).toContain('tile_shape = 1')
  expect(await pngPixels(page, await godot.file('tiles/atlas.png')!.async('nodebuffer'), [[1, 8], [29, 8], [40, 8]])).toEqual([RED, WHITE, GREEN])
})

test('imports an image into the map as deduplicated tiles and re-syncs its region when the image is replaced', async ({ page }) => {
  await enter(page)
  const atlas = await png(page, 32, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }, { x: 16, y: 0, w: 16, h: 16, color: '#00ff00' }])
  await page.locator('input[accept=".png,image/png"]').first().setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: atlas })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('2')
  await openSection(page, 'Import image into map')
  const panel = page.getByRole('region', { name: 'Import image into map' })
  await panel.getByLabel('Map column').fill('2')
  await panel.getByLabel('Map row').fill('1')
  await panel.getByRole('checkbox', { name: 'Keep as sync region' }).check()
  const first = await png(page, 48, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#00ff00' }, { x: 16, y: 0, w: 16, h: 16, color: '#0000ff' }])
  await panel.getByLabel('Choose image').setInputFiles({ name: 'house.png', mimeType: 'image/png', buffer: first })
  await expect(page.getByText('Placed 2 cells with 1 new tiles.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(4)
  await expect(panel.getByText('3 × 1 at column 2, row 1')).toBeVisible()
  await expect.poll(() => Promise.all([pixel(page, 24, 8), pixel(page, 40, 8), pixel(page, 56, 8)])).toEqual([GREEN, '0,0,255,255', CLEAR])
  let saved = await saveProject(page)
  expect(saved.layers[0].cells.slice(0, 4)).toEqual([-1, 1, 2, -1])
  expect(saved.syncRegions).toEqual([expect.objectContaining({ name: 'house.png', x: 1, y: 0, columns: 3, rows: 1 })])

  const second = await png(page, 48, 16, [
    { x: 0, y: 0, w: 16, h: 16, color: '#ffff00' }, { x: 16, y: 0, w: 16, h: 16, color: '#0000ff' }, { x: 32, y: 0, w: 16, h: 16, color: '#ff0000' },
  ])
  await panel.getByLabel('Replace image and sync house.png').setInputFiles({ name: 'house.png', mimeType: 'image/png', buffer: second })
  await expect.poll(() => Promise.all([pixel(page, 24, 8), pixel(page, 40, 8), pixel(page, 56, 8)])).toEqual(['255,255,0,255', '0,0,255,255', RED])
  saved = await saveProject(page)
  expect(saved.layers[0].cells.slice(0, 4)).toEqual([-1, 3, 2, 0])
  expect(saved.tileSet.sources).toHaveLength(2)
  await page.keyboard.press('Control+z')
  await expect.poll(() => pixel(page, 56, 8)).toBe(CLEAR)

  // A sync region the shrunk map no longer reaches is dropped, so the project saves and opens again.
  await page.getByLabel('Map columns').fill('1')
  await expect(panel.getByText('3 × 1 at column 2, row 1')).toHaveCount(0)
  const shrunk = await saveProject(page)
  expect(shrunk).toMatchObject({ version: 2, columns: 1, syncRegions: [] })
  await confirmNew(page, 'New orthographic project')
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'shrunk.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(shrunk)) })
  await expect(page.getByLabel('Map columns')).toHaveValue('1')
  // Older files can still hold such a region: it is dropped on load instead of rejecting the whole project.
  const stale = { ...saved, syncRegions: [{ ...saved.syncRegions[0], x: 4 }] }
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'stale.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(stale)) })
  await expect(page.getByLabel('Map columns')).toHaveValue('4')
  await expect.poll(() => pixel(page, 24, 8)).toBe('255,255,0,255')
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toHaveCount(0)
  await expect(panel.getByText('at column 5, row 1')).toHaveCount(0)

  await confirmNew(page, 'New isometric project')
  await expect(panel.getByText('Importing images into the map editor is disabled for isometric.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Choose image' })).toBeDisabled()
})

test('replacing a source sheet swaps its image without appending its transformed tiles again', async ({ page }) => {
  await enter(page)
  const atlas = await png(page, 32, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }, { x: 16, y: 0, w: 16, h: 16, color: '#00ff00' }])
  await page.locator('input[accept=".png,image/png"]').first().setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: atlas })
  await page.getByLabel('Map columns').fill('2')
  await page.getByLabel('Map rows').fill('1')
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await paletteTile(page, 2).click()
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  await expect.poll(() => Promise.all([pixel(page, 8, 8), pixel(page, 24, 8)])).toEqual([RED, GREEN])
  await paletteTile(page, 1).click()
  await openSection(page, 'Tile definition')
  await page.getByRole('region', { name: 'Tile definition' }).getByLabel('Up Cutoff').fill('2')
  await expect.poll(() => pixel(page, 8, 0)).toBe(CLEAR)

  await openSection(page, 'Source sheets')
  const recoloured = await png(page, 32, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff0000' }, { x: 16, y: 0, w: 16, h: 16, color: '#0000ff' }])
  await page.getByRole('region', { name: 'Source sheets' }).getByLabel('Replace image of tiles.png')
    .setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: recoloured })
  await expect.poll(() => pixel(page, 24, 8)).toBe('0,0,255,255')
  // The cut-off tile 1 no longer matches its raw cell, but no sync region needs new tiles: nothing is appended.
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(2)
  expect(await Promise.all([pixel(page, 8, 0), pixel(page, 8, 8)])).toEqual([CLEAR, RED])
})

test('paints a decoration layer from a second atlas over an autotiled map and generates cliff faces', async ({ page }) => {
  await enter(page)
  const texture = await png(page, 16, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#808080' }])
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Build from texture', exact: true }).click()
  await (await chooser).setFiles({ name: 'texture.png', mimeType: 'image/png', buffer: texture })
  const canvas = page.getByLabel('Tile map canvas')
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(16)
  for (const key of ['ArrowDown', 'ArrowRight', 'Space', 'ArrowRight', 'Space', 'ArrowRight', 'Space']) await canvas.press(key)

  await openSection(page, 'Source sheets')
  const sources = page.getByRole('region', { name: 'Source sheets' })
  const deco = await png(page, 32, 16, [{ x: 0, y: 0, w: 16, h: 16, color: '#ff00ff' }, { x: 16, y: 0, w: 16, h: 16, color: '#00ffff' }])
  await sources.getByLabel('Add source sheet').setInputFiles({ name: 'deco.png', mimeType: 'image/png', buffer: deco })
  await sources.getByRole('button', { name: 'Add tiles from deco.png' }).click()
  await expect(page.getByText('Added 2 new tiles.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(20)

  await page.getByRole('button', { name: 'New decoration layer' }).click()
  await paletteTile(page, 17).click()
  for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space']) await canvas.press(key)
  await expect.poll(() => pixel(page, 8, 8)).toBe('255,0,255,255')

  // Rebuilding the rule atlas would drop the second source and the decoration tiles, so it asks first.
  const rebuild = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Build from texture', exact: true }).click()
  await (await rebuild).setFiles({ name: 'texture.png', mimeType: 'image/png', buffer: texture })
  const dialog = page.getByRole('dialog', { name: 'Replace the tile set with the new atlas?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(20)
  await expect.poll(() => pixel(page, 8, 8)).toBe('255,0,255,255')

  await page.getByRole('button', { name: 'Edit layer Layer 1' }).click()
  await paletteTile(page, 1).click()
  await paletteTile(page, 11).click({ modifiers: ['Shift'] })
  await openSection(page, 'Cliff & wall faces')
  await page.getByRole('region', { name: 'Cliff & wall faces' }).getByRole('button', { name: 'Generate faces' }).click()
  await expect(page.getByLabel('Layer name').nth(1)).toHaveValue('Faces Layer 1 h2')

  const saved = await saveProject(page)
  expect(saved.version).toBe(2)
  expect(saved.layers.map((layer: { name: string; raw?: boolean }) => [layer.name, !!layer.raw]))
    .toEqual([['Layer 1', false], ['Faces Layer 1 h2', true], ['Decoration 1', true]])
  expect(saved.layers[2].cells[0]).toBe(16)
  expect(saved.layers[1].cells.slice(2 * 16, 2 * 16 + 5)).toEqual([-1, 0, 1, 2, -1])
  expect(saved.layers[1].cells.slice(3 * 16, 3 * 16 + 5)).toEqual([-1, 8, 9, 10, -1])
  expect(saved.layers[0].cells.slice(16, 21)).toEqual([-1, 2, 10, 8, -1])

  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'deco.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect.poll(() => pixel(page, 8, 8)).toBe('255,0,255,255')
  const again = await saveProject(page)
  expect(again.layers[2]).toMatchObject({ raw: true, cells: saved.layers[2].cells })
  expect(again.layers[1].cells).toEqual(saved.layers[1].cells)
})

test('converts a Tile15 wall sheet to Tile16 and restores it exactly with the recipe JSON', async ({ page }) => {
  await enter(page)
  const original = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(64, 64)
    for (let i = 0; i < 64 * 64; i++) image.data.set([(i % 64) * 4, Math.floor(i / 64) * 4, 128, 255], i * 4)
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await openSection(page, 'Tile15 ↔ Tile16 converter')
  const panel = page.getByRole('region', { name: 'Tile15 ↔ Tile16 converter' })
  await panel.getByLabel('Choose sheet PNG').setInputFiles({ name: 'wall.png', mimeType: 'image/png', buffer: original })
  await expect(panel.getByText('Cyclic shift')).toHaveCount(2)
  // Cutting only the top 16 rows grows the sheet by the cut and clears the cut strip; the bottom cut then
  // covers 64 of the 72 columns, so it grows the sheet too.
  await panel.getByLabel('Rows from top').fill('16')
  await expect(panel.getByText('Cut & splice')).toHaveCount(2)
  await panel.getByRole('button', { name: 'Convert', exact: true }).click()
  const spliced = await download(page, panel.getByRole('button', { name: 'Download PNG' }))
  expect(await pngPixels(page, spliced, [[0, 0], [0, 8], [64, 8], [71, 20], [10, 70]]))
    .toEqual(['0,224,128,255', CLEAR, '0,0,128,255', '28,48,128,255', CLEAR])
  await panel.getByRole('button', { name: 'Tile15 → Tile16' }).click()
  await expect(panel.getByText('Cyclic shift')).toHaveCount(2)
  await panel.getByRole('button', { name: 'Convert', exact: true }).click()
  const converted = await download(page, panel.getByRole('button', { name: 'Download PNG' }))
  const recipe = JSON.parse((await download(page, panel.getByRole('button', { name: 'Download recipe JSON' }))).toString())
  expect(recipe).toMatchObject({ format: 'frameronin-tile-shift', mode: 'tile15-to-tile16', width: 64, height: 64,
    steps: [{ axis: 'x', amount: 8, band: 64 }, { axis: 'y', amount: 8, band: 64 }] })
  // As in the hosted tool: every pixel moved 8 left (left cut) and 8 down (bottom cut), wrapping around the sheet.
  expect(await pngPixels(page, converted, [[0, 0], [60, 60]])).toEqual(['32,224,128,255', '16,208,128,255'])

  await panel.getByLabel('Choose sheet PNG').setInputFiles({ name: 'wall-tile16.png', mimeType: 'image/png', buffer: converted })
  await panel.getByLabel('Revert with recipe JSON').setInputFiles({ name: 'wall.shift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(recipe)) })
  await expect(panel.getByRole('img', { name: 'wall-tile16-tile15.png' })).toBeVisible()
  const restored = await download(page, panel.getByRole('button', { name: 'Download PNG' }))
  const points: [number, number][] = [[0, 0], [7, 9], [33, 50], [63, 63], [8, 8]]
  expect(await pngPixels(page, restored, points)).toEqual(await pngPixels(page, original, points))
})
