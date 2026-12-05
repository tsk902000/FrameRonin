import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'
import { safeNames } from '../../src/lib/tileExport/shared'

test('engine names keep non-Latin letters, drop leading dashes and stay unique; ids can be ASCII', () => {
  expect(safeNames(['图层 1', 'レイヤー', '- top', 'a/b', '', '图层 1'], 'Layer')).toEqual(['图层 1', 'レイヤー', 'top', 'a_b', 'Layer5', '图层 1_2'])
  expect(safeNames(['图层 1', '--', 'Trees'], 'layer', { ascii: true })).toEqual(['_ 1', 'layer2', 'Trees'])
})

async function paintTwoLayers(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ;['#ff0000', '#00ff00', '#0000ff', '#ffff00'].forEach((fill, i) => { ctx.fillStyle = fill; ctx.fillRect(i * 16, 0, 16, 16) })
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'colors.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('3')
  const canvas = page.getByLabel('Tile map canvas')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await canvas.press('Space')
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  await page.getByRole('button', { name: 'New layer' }).click()
  await palette.getByRole('button', { name: 'Tile 4', exact: true }).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'Space']) await canvas.press(key)
  await page.getByRole('button', { name: 'Hide/show layer Layer 2' }).click()
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const result = await pending
  return { name: result.suggestedFilename(), data: await readFile(await result.path()) }
}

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

test('exports a Unity package with sliced sprites, Tile assets and one Tilemap per layer', async ({ page }) => {
  await paintTwoLayers(page)
  // The layer list shows the top layer first, so the last name input is the bottom layer (Layer 1).
  const bottomName = page.getByLabel('Layer name').last()
  await bottomName.fill('- 图层 top')
  await bottomName.press('Enter')
  const file = await download(page, 'Unity package')
  expect(file.name).toBe('tile-map.unitypackage')
  const members = untar(file.data)
  const assets = new Map([...members].filter(([name]) => name.endsWith('/pathname'))
    .map(([name, value]) => [value.toString(), name.slice(0, -'/pathname'.length)]))
  const paths = [...assets.keys()]
  expect(paths.filter(path => path.endsWith('.png'))).toHaveLength(4)
  expect(paths.filter(path => path.endsWith('.asset'))).toHaveLength(4)
  const guidOf = (suffix: string) => assets.get(paths.find(path => path.endsWith(suffix))!)!
  const sprite = members.get(guidOf('Sprites/tile_0001.png') + '/asset')!
  expect([sprite.readUInt32BE(16), sprite.readUInt32BE(20)]).toEqual([16, 16])
  expect(members.get(guidOf('Sprites/tile_0001.png') + '/asset.meta')!.toString()).toContain('spritePixelsToUnits: 16')
  const tile = members.get(guidOf('Tiles/tile_0001.asset') + '/asset')!.toString()
  expect(tile).toContain('m_Script: {fileID: 13312, guid: 0000000000000000e000000000000000, type: 0}')
  expect(tile).toContain(`m_Sprite: {fileID: 21300000, guid: ${guidOf('Sprites/tile_0001.png')}, type: 3}`)
  const prefab = members.get(guidOf('TileMap.prefab') + '/asset')!.toString()
  expect(prefab.match(/^Tilemap:$/gm)).toHaveLength(2)
  expect(prefab).toContain('m_CellLayout: 0')
  expect(prefab).toContain('- first: {x: 0, y: -1, z: 0}')
  expect(prefab).toContain('- first: {x: 1, y: -1, z: 0}')
  expect(prefab).toContain('- first: {x: 3, y: -3, z: 0}')
  expect(prefab).toContain(`m_Data: {fileID: 11400000, guid: ${guidOf('Tiles/tile_0003.asset')}, type: 2}`)
  expect(prefab).toMatch(/m_Name: Layer 2\n {2}m_TagString: Untagged\n {2}m_IsActive: 0/)
  expect(prefab).toMatch(/m_Name: 图层 top\n {2}m_TagString: Untagged\n {2}m_IsActive: 1/)
  expect(prefab).toContain('m_Size: {x: 4, y: 3, z: 1}')
})

test('exports Defold and Tiled JSON projects with every layer', async ({ page }) => {
  await paintTwoLayers(page)
  const defold = await JSZip.loadAsync((await download(page, 'Defold')).data)
  const tilemap = await defold.file('tiles/map.tilemap')!.async('string')
  expect(tilemap).toContain('tile_set: "/tiles/tileset.tilesource"')
  expect(tilemap).toMatch(/id: "Layer_1"\n {2}z: 0\.00\n {2}is_visible: 1/)
  expect(tilemap).toMatch(/id: "Layer_2"\n {2}z: 0\.05\n {2}is_visible: 0/)
  expect(tilemap).toContain('    x: 1\n    y: 2\n    tile: 1')
  expect(tilemap).toContain('    x: 3\n    y: 0\n    tile: 3')
  expect(await defold.file('tiles/tileset.tilesource')!.async('string')).toContain('tile_width: 16')
  expect(await defold.file('game.project')!.async('string')).toContain('main_collection = /main/main.collectionc')
  expect(await defold.file('main/main.collection')!.async('string')).toContain('/tiles/map.tilemap')

  const tiled = await JSZip.loadAsync((await download(page, 'Tiled JSON')).data)
  const map = JSON.parse(await tiled.file('map.tmj')!.async('string'))
  expect(map).toMatchObject({ orientation: 'orthogonal', width: 4, height: 3, tilewidth: 16, tileheight: 16 })
  expect(map.layers[0].data).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  expect(map.layers[1]).toMatchObject({ name: 'Layer 2', visible: false })
  expect(map.layers[1].data[11]).toBe(4)
  const tileset = JSON.parse(await tiled.file('tileset.tsj')!.async('string'))
  expect(tileset).toMatchObject({ image: 'atlas.png', imagewidth: 64, columns: 4, tilecount: 4 })
  expect(tileset.wangsets).toBeUndefined()
  expect((await tiled.file('atlas.png')!.async('nodebuffer')).readUInt32BE(16)).toBe(64)
})
