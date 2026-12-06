import { expect, test, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'
import { emptyTileDoc, withCellEdit, type TileDoc } from '../../src/components/tileMap/tileDoc'
import { exportData } from '../../src/lib/tileExport/custom'
import { declaredTiles, exportLayers, type TileExportInput } from '../../src/lib/tileExport/shared'
import type { TileLayer } from '../../src/lib/tileLayers'
import { stampPlacements, type TileProp } from '../../src/lib/tileProps'
import { paintTerrain, placeRelation } from '../../src/lib/tileTerrain'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''

const grid = { tileWidth: 16, tileHeight: 16, columns: 4, rows: 3 }
const tree: TileProp = { id: 'tree', name: 'Tree', columns: 1, rows: 1, tiles: [1], background: 2 }
const hut: TileProp = { id: 'hut', name: 'Hut', columns: 2, rows: 1, tiles: [3, 1], background: 0 }

function exportInput(layers: TileLayer[], props: TileProp[]): TileExportInput {
  return { atlas: new Blob(), layout: { columns: 2, rows: 2 }, grid, shape: 'orthogonal', layers, variations: {}, props }
}

test('placed props with a background export a background layer right under their own layer', () => {
  const ground: TileLayer = {
    id: 'ground', name: 'Ground', visible: false, cells: [0, 1, -1, -1, 3, 1, 0, -1, -1, -1, -1, -1],
    placements: [{ prop: 'tree', x: 1, y: 0 }, { prop: 'hut', x: 0, y: 1 }],
  }
  const decor: TileLayer = { id: 'decor', name: 'Decor', visible: true, cells: Array(12).fill(-1), raw: true }
  const layers = exportLayers(exportInput([ground, decor], [tree, hut]))
  expect(layers.map(layer => [layer.name, layer.visible, !!layer.background])).toEqual([
    ['Ground background', false, true], ['Ground', false, false], ['Decor', true, false],
  ])
  // Under the tree (tile 1) its background tile 2; under the hut its background 0, except where a hut cell already is 0.
  expect(layers[0].cells).toEqual([-1, 2, -1, -1, 0, 0, -1, -1, -1, -1, -1, -1])
  expect(layers[1].cells).toEqual(ground.cells)
  // Without props (or without placements) the layers are exported exactly as before.
  expect(exportLayers(exportInput([ground, decor], [])).map(layer => layer.name)).toEqual(['Ground', 'Decor'])
  // Custom export formats see the extra layer too, flagged so a template can treat it differently ({{?background}}).
  const data = exportData(exportInput([ground, decor], [tree, hut]), () => 'guid')
  expect((data.layers as { name: string; background: boolean }[]).map(layer => [layer.name, layer.background]))
    .toEqual([['Ground background', true], ['Ground', false], ['Decor', false]])
  // With a whole-atlas rule only the used tiles are declared: a background tile that is never painted is declared too.
  const onlyTree = { ...ground, cells: [-1, 1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1], placements: [{ prop: 'tree', x: 1, y: 0 }] }
  const declared = declaredTiles({ ...exportInput([onlyTree], [tree]), layout: { columns: 8, rows: 8 }, rule: 'wall16' })
  expect(declared).toContain(2)
})

const wang = placeRelation({ kind: 'wang', base: 'Grass', border: 'Water', fill: 0, full: 0, edge: 25, style: 'rounded', outline: false }, 0, 'rel-wang')
const ringGrid = { tileWidth: 16, tileHeight: 16, columns: 6, rows: 5 }
const NE = 1, SE = 2, SW = 4, NW = 8

function stampWang(cells: number[], prop: TileProp, x: number, y: number): number[] {
  const layer: TileLayer = { id: 'ground', name: 'Ground', visible: true, cells }
  const doc: TileDoc = { ...emptyTileDoc('orthogonal', ringGrid, [layer]), relations: [wang], props: [prop] }
  const placements = stampPlacements(prop, x, y, ringGrid)
  const next = withCellEdit(doc, 'ground', current => {
    const copy = [...current]
    for (const { position, tile } of placements) copy[position] = tile
    return copy
  }, { placement: { prop: prop.id, x, y }, positions: placements.map(entry => entry.position) })
  return next.layers[0].cells
}

test('a Wang 16 background paints its ring like a Blob background: the ring takes the terrain and the next cells blend', () => {
  const ring = [7, 8, 9, 13, 15, 19, 20, 21]
  const flower: TileProp = { id: 'flower', name: 'Flower', columns: 1, rows: 1, tiles: [60], background: wang.full }
  const water = Array<number>(30).fill(wang.fill)
  const cells = stampWang(water, flower, 2, 2)
  expect(cells[14]).toBe(60)
  expect(ring.map(position => cells[position])).toEqual(Array(8).fill(wang.full))
  // The cells one further out share corners with the grass ring and take the transition tiles.
  expect([cells[0], cells[1], cells[2], cells[4], cells[5], cells[12]]).toEqual([SE, SE | SW, SE | SW, SW, 0, NE | SE].map(mask => wang.offset + mask))
  // The same as brushing the ring with the background terrain by hand.
  const settled = stampWang(water, { ...flower, background: undefined }, 2, 2)
  expect(paintTerrain(settled, ring, { kind: 'base', relation: wang }, 6, { relations: [wang], covered: new Map([[14, wang.full]]) })).toEqual(cells)

  // A border-terrain (water) background carves a water ring out of grass.
  const pond: TileProp = { id: 'pond', name: 'Pond', columns: 1, rows: 1, tiles: [61], background: wang.fill }
  const meadow = stampWang(Array<number>(30).fill(wang.full), pond, 2, 2)
  expect(ring.map(position => meadow[position])).toEqual(Array(8).fill(wang.fill))
  expect(meadow[0]).toBe(wang.offset + (NE | NW | SW))
})

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

/** 2 × 2 atlas: green, a red disc on transparency (the prop), blue (its background) and yellow. */
async function atlasPng(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 16, 16)
    ctx.fillStyle = '#ff0000'
    ctx.beginPath()
    ctx.arc(24, 8, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(0, 16, 16, 16)
    ctx.fillStyle = '#ffff00'
    ctx.fillRect(16, 16, 16, 16)
    return canvas.toDataURL().split(',')[1]
  })
  return Buffer.from(data, 'base64')
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}

function untar(buffer: Buffer): Map<string, Buffer> {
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

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function runSmoke(godot: JSZip, dir: string) {
  for (const file of Object.values(godot.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/tile_prop_background_smoke.gd', join(dir, 'tile_prop_background_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://tile_prop_background_smoke.gd'])
  expect(smoke.output).toContain('TILE PROP BACKGROUND SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
}

test('Godot, Tiled, Unity and Defold exports draw a stamped prop\'s background under its transparent pixels', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  await openEditor(page)
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'props.png', mimeType: 'image/png', buffer: await atlasPng(page) })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('3')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await page.getByLabel('Background tile', { exact: true }).fill('3')
  await page.getByRole('button', { name: 'Group as Prop' }).click()
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toHaveAttribute('aria-pressed', 'true')
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'Space']) await canvas.press(key)
  // The editor already shows blue through the transparent corner of the stamped red disc.
  await expect.poll(() => canvas.evaluate(element => Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(17, 1, 1, 1).data)))
    .toEqual([0, 0, 255, 255])

  const godot = await JSZip.loadAsync(await download(page, 'Godot 4 ZIP'))
  const scene = await godot.file('tiles/map.tscn')!.async('string')
  const order = [...scene.matchAll(/\[node name="([^"]+)" type="TileMapLayer"/g)].map(match => match[1])
  expect(order).toEqual(['Layer 1 background', 'Layer 1'])
  // Both layers hold one cell at (1, 0): the background layer atlas tile (0, 1), the prop layer (1, 0).
  expect(scene).toContain('tile_map_data = PackedByteArray(0,0,1,0,0,0,0,0,0,0,1,0,0,0)')
  expect(scene).toContain('tile_map_data = PackedByteArray(0,0,1,0,0,0,0,0,1,0,0,0,0,0)')

  const tiled = await JSZip.loadAsync(await download(page, 'Tiled JSON'))
  const map = JSON.parse(await tiled.file('map.tmj')!.async('string'))
  expect(map.layers.map((layer: { name: string; data: number[] }) => [layer.name, layer.data.slice(0, 4)]))
    .toEqual([['Layer 1 background', [0, 3, 0, 0]], ['Layer 1', [0, 2, 0, 0]]])
  expect(map.nextlayerid).toBe(3)

  const unity = untar(await download(page, 'Unity package'))
  const prefab = [...unity.values()].map(data => data.toString('utf8')).find(text => text.includes('Tilemap:'))!
  expect([...prefab.matchAll(/m_Name: '?([^'\n]+)'?\n/g)].map(match => match[1])).toEqual(['TileMap', 'Layer 1 background', 'Layer 1'])
  expect([...prefab.matchAll(/m_SortingOrder: (\d+)/g)].map(match => Number(match[1]))).toEqual([0, 1])

  const defold = await JSZip.loadAsync(await download(page, 'Defold'))
  const tilemap = await defold.file('tiles/map.tilemap')!.async('string')
  expect([...tilemap.matchAll(/id: "([^"]+)"/g)].map(match => match[1])).toEqual(['Layer_1_background', 'Layer_1'])
  expect(tilemap).toMatch(/id: "Layer_1_background"\n {2}z: 0\.00\n {2}is_visible: 1\n {2}cell \{\n {4}x: 1\n {4}y: 2\n {4}tile: 2/)

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  await runSmoke(godot, testInfo.outputPath('godot-prop-background'))
})
