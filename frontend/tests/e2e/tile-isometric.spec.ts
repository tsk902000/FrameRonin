import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'
import { tileGodotProject } from '../../src/lib/tileGodot'
import { cellAt, cellOrigin, isoTileError, mapPixelSize } from '../../src/lib/tileIsometric'
import { placeRelation } from '../../src/lib/tileTerrain'
import type { TileExportInput } from '../../src/lib/tileExport/shared'

test('isometric grid maps every diamond centre back to its cell and validates tile sizes', () => {
  const grid = { tileWidth: 32, tileHeight: 16, columns: 5, rows: 4 }
  expect(mapPixelSize(grid, 'isometric')).toEqual({ width: 144, height: 72 })
  for (let y = 0; y < grid.rows; y++) for (let x = 0; x < grid.columns; x++) {
    const origin = cellOrigin(x, y, grid, 'isometric')
    expect(cellAt(origin.x + 16, origin.y + 8, grid, 'isometric')).toEqual({ x, y })
    expect(cellAt(origin.x + 16, origin.y + 1, grid, 'isometric')).toEqual({ x, y })
  }
  expect(cellAt(1, 1, grid, 'isometric')).toBeNull()
  expect([{ tileWidth: 32, tileHeight: 16 }, { tileWidth: 30, tileHeight: 16 }, { tileWidth: 6, tileHeight: 6 },
    { tileWidth: 32, tileHeight: 15 }, { tileWidth: 16, tileHeight: 32 }, { tileWidth: 512, tileHeight: 256 }].map(isoTileError))
    .toEqual([null, 'isoTileMultiple', 'isoTileMin', 'isoTileEven', 'isoTileWider', 'isoTileMax'])
  // Tiles up to 256 px wide are accepted (the hosted limit).
  expect([{ tileWidth: 256, tileHeight: 128 }, { tileWidth: 256, tileHeight: 64 }, { tileWidth: 256, tileHeight: 256 }].map(isoTileError))
    .toEqual([null, null, null])
})

const ISO_SIDES = ['top_right_side', 'bottom_right_side', 'bottom_left_side', 'top_left_side']
const ISO_CORNERS = ['right_corner', 'bottom_corner', 'left_corner', 'top_corner']

async function isoTileset(input: Pick<TileExportInput, 'layout' | 'rule' | 'relations'>) {
  const blob = await tileGodotProject({
    ...input, atlas: new Blob([new Uint8Array(8)]), grid: { tileWidth: 32, tileHeight: 16, columns: 2, rows: 2 },
    shape: 'isometric', layers: [], variations: {},
  })
  return (await JSZip.loadAsync(await blob.arrayBuffer())).file('tiles/tileset.tres')!.async('string')
}

const peeringBits = (tileset: string) => new Set([...tileset.matchAll(/terrains_peering_bit\/(\w+) =/g)].map(match => match[1]))

test('isometric Godot terrain exports use diamond peering bits for blob and Wang rules', async () => {
  const blob = await isoTileset({ layout: { columns: 8, rows: 6 }, rule: 'terrain47' })
  expect(blob).toContain('tile_shape = 1')
  expect(blob).toContain('terrain_set_0/mode = 0')
  expect([...peeringBits(blob)].sort()).toEqual([...ISO_SIDES, ...ISO_CORNERS].sort())
  expect(blob).toContain('6:5/0/terrains_peering_bit/top_corner = 0')
  expect(blob).toContain('6:5/0/terrains_peering_bit/top_right_side = 0')

  // A Wang relation set inside the tile set (the old single relation on a whole-atlas rule migrates to this).
  const wang = await isoTileset({
    layout: { columns: 4, rows: 4 },
    relations: [placeRelation({ kind: 'wang', base: 'Grass', border: 'Dirt', fill: 0, full: 15, edge: 25, style: 'straight', outline: false }, 0)],
  })
  expect(wang).toContain('terrain_set_0/mode = 1')
  expect([...peeringBits(wang)].sort()).toEqual([...ISO_CORNERS].sort())
  // Tile 1 (row 0, column 1) has only its north-east corner in the base terrain: the diamond's right corner.
  expect(wang).toContain('1:0/0/terrains_peering_bit/right_corner = 0')
  expect(wang).toContain('1:0/0/terrains_peering_bit/top_corner = 1')
})

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

async function download(page: Page, name: string | RegExp) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}

/** Members of a .unitypackage (gzipped tar) keyed by path inside the archive. */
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

test('creates an isometric project, paints diamonds with keyboard and pointer, and exports isometric engines', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'New isometric project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await expect(page.getByText('Isometric', { exact: true })).toBeVisible()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ;['#ff0000', '#0000ff'].forEach((fill, i) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(i * 32 + 16, 0); ctx.lineTo(i * 32 + 32, 8); ctx.lineTo(i * 32 + 16, 16); ctx.lineTo(i * 32, 8)
      ctx.closePath()
      ctx.fill()
    })
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'iso.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(2)
  await page.getByLabel('Map columns').fill('3')
  await page.getByLabel('Map rows').fill('3')
  const canvas = page.getByLabel('Tile map canvas')
  await expect(canvas).toHaveAttribute('width', '96')
  await expect(canvas).toHaveAttribute('height', '48')
  await canvas.press('Space')
  await expect.poll(() => pixel(page, 48, 8)).toEqual([255, 0, 0, 255])
  expect(await pixel(page, 33, 1)).toEqual([0, 0, 0, 0])

  await page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: 'Tile 2', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  await canvas.click({ position: { x: 16 / 96 * box.width, y: 24 / 48 * box.height } })
  await expect.poll(() => pixel(page, 16, 24)).toEqual([0, 0, 255, 255])

  const godot = await JSZip.loadAsync(await download(page, 'Godot 4 ZIP'))
  const tileset = await godot.file('tiles/tileset.tres')!.async('string')
  expect(tileset).toContain('tile_shape = 1')
  expect(tileset).toContain('tile_layout = 5')
  expect(tileset).toContain('tile_size = Vector2i(32, 16)')
  expect(await godot.file('tiles/map.tscn')!.async('string'))
    .toContain('PackedByteArray(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,0,0,0,1,0,0,0,0,0)')
  await expect(page.getByRole('button', { name: 'Defold' })).toBeDisabled()
  const tiled = await JSZip.loadAsync(await download(page, 'Tiled JSON'))
  expect(JSON.parse(await tiled.file('map.tmj')!.async('string'))).toMatchObject({ orientation: 'isometric', tilewidth: 32, tileheight: 16 })
  const unity = untar(await download(page, 'Unity package'))
  const prefabPath = [...unity].find(([name, value]) => name.endsWith('/pathname') && value.toString().endsWith('TileMap.prefab'))![0]
  const prefab = unity.get(prefabPath.replace('pathname', 'asset'))!.toString()
  expect(prefab).toContain('m_CellLayout: 2')
  expect(prefab).toContain('m_CellSize: {x: 1, y: 0.5, z: 1}')
  expect(prefab).toContain('- first: {x: -2, y: 0, z: 0}')

  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project).toMatchObject({ shape: 'isometric', tileWidth: 32, tileHeight: 16, cells: [0, -1, -1, -1, -1, -1, 1, -1, -1] })
  await page.getByRole('button', { name: 'New orthographic project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await expect(page.getByText('Orthographic', { exact: true })).toBeVisible()
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'iso.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByText('Isometric', { exact: true })).toBeVisible()
  await expect.poll(() => pixel(page, 16, 24)).toEqual([0, 0, 255, 255])
})

test('converts the current orthographic project to isometric diamonds', async ({ page }) => {
  await open(page)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 16, 16)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(16, 0, 16, 16)
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('3')
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await page.getByRole('button', { name: 'Convert to isometric (current project)' }).click()
  await expect(page.getByText('Isometric', { exact: true })).toBeVisible()
  await expect(canvas).toHaveAttribute('width', '112')
  await expect(canvas).toHaveAttribute('height', '56')
  await expect.poll(() => pixel(page, 48, 8)).toEqual([255, 0, 0, 255])
  expect(await pixel(page, 33, 1)).toEqual([0, 0, 0, 0])
  await expect(page.getByRole('button', { name: 'Convert to isometric (current project)' })).toBeDisabled()
  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project).toMatchObject({ shape: 'isometric', tileWidth: 32, tileHeight: 16 })
  const atlas = Buffer.from(project.atlas.png, 'base64')
  expect([atlas.readUInt32BE(16), atlas.readUInt32BE(20)]).toEqual([64, 16])
})
