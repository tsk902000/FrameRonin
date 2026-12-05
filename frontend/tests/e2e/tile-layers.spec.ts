import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { emptyTileDoc } from '../../src/components/tileMap/tileDoc'
import { initialTileHistory, tileHistoryReducer, withLayerCells } from '../../src/components/tileMap/tileHistory'
import {
  applyPaint, brushPositions, convertRuleCells, createLayer, layerSalt, rectPositions, variantTile,
} from '../../src/lib/tileLayers'

const COLORS: Record<string, number[]> = { red: [255, 0, 0, 255], lime: [0, 255, 0, 255], blue: [0, 0, 255, 255], yellow: [255, 255, 0, 255], none: [0, 0, 0, 0] }

test('brush, rectangle, variation and history helpers behave predictably', () => {
  const grid = { columns: 4, rows: 3 }
  expect(brushPositions(0, 0, 2, grid)).toEqual([0, 1, 4, 5])
  expect(brushPositions(1, 1, 3, grid)).toEqual([0, 1, 2, 4, 5, 6, 8, 9, 10])
  expect(rectPositions({ x: 3, y: 2 }, { x: 2, y: 1 }, grid)).toEqual([6, 7, 10, 11])
  const cells = Array<number>(12).fill(-1)
  const painted = applyPaint(cells, [0, 1], { kind: 'tile', tile: 2 }, { columns: 4 })
  expect(painted.slice(0, 3)).toEqual([2, 2, -1])
  expect(applyPaint(painted, [0, 1], { kind: 'tile', tile: 2 }, { columns: 4 })).toBe(painted)

  const variations = { 0: [1, 2] }
  const picks = new Set(Array.from({ length: 64 }, (_, i) => variantTile(0, i % 8, Math.floor(i / 8), 7, variations)))
  expect([...picks].sort()).toEqual([0, 1, 2])
  expect(variantTile(0, 3, 5, 7, variations)).toBe(variantTile(0, 3, 5, 7, variations))
  expect(variantTile(3, 3, 5, 7, variations)).toBe(3)

  expect(convertRuleCells([47, 0, -1, 47], 2, { rule: 'terrain47', fill: 47 }, { rule: 'wang16', fill: 0 })).toEqual([3, 15, 1, 9])
  expect(convertRuleCells([0, 15, 0, 0], 2, { rule: 'wang16', fill: 0 }, { rule: 'terrain47', fill: 47 })).toEqual([47, 0, 47, 47])

  const layer = createLayer('Ground', 12)
  let history = initialTileHistory(emptyTileDoc('orthogonal', { tileWidth: 16, tileHeight: 16, columns: 4, rows: 3 }, [layer]))
  const paint = (position: number) => tileHistoryReducer(history, {
    type: 'apply', update: layers => withLayerCells(layers, layer.id, current => applyPaint(current, [position], { kind: 'tile', tile: 1 }, { columns: 4 })),
  })
  history = tileHistoryReducer(history, { type: 'begin' })
  history = paint(0)
  history = paint(1)
  history = tileHistoryReducer(history, { type: 'end' })
  expect(history.past).toHaveLength(1)
  history = paint(2)
  expect(history.past).toHaveLength(2)
  history = paint(2)
  expect(history.past).toHaveLength(2)
  history = tileHistoryReducer(history, { type: 'undo' })
  history = tileHistoryReducer(history, { type: 'undo' })
  expect(history.present.layers[0].cells.slice(0, 3)).toEqual([-1, -1, -1])
  history = tileHistoryReducer(history, { type: 'redo' })
  expect(history.present.layers[0].cells.slice(0, 3)).toEqual([1, 1, -1])

  // Tile set state (here variations) shares the same history as the map cells.
  history = tileHistoryReducer(history, { type: 'edit', update: doc => ({ ...doc, variations: { 1: [2] } }) })
  expect(history.future).toEqual([])
  history = tileHistoryReducer(history, { type: 'undo' })
  expect(history.present.variations).toEqual({})
  expect(history.present.layers[0].cells.slice(0, 3)).toEqual([1, 1, -1])
  history = tileHistoryReducer(history, { type: 'redo' })
  expect(history.present.variations).toEqual({ 1: [2] })
})

test('Wang border and erase brushes keep border tiles around the brushed cell of a two-terrain map', () => {
  const rule = { columns: 6, rule: 'wang16' as const, fill: 0 }
  const border = Array<number>(36).fill(0)
  const based = applyPaint(border, [14], { kind: 'base' }, rule)
  expect(based[14]).toBe(15)
  expect([based[7], based[8], based[9], based[13], based[15], based[19], based[20], based[21]]).toEqual([2, 6, 4, 3, 12, 1, 9, 8])

  const bordered = applyPaint(based, [14], { kind: 'border' }, rule)
  expect(bordered).not.toContain(-1)
  expect(bordered).toEqual(border)

  const erased = applyPaint(based, [14], { kind: 'erase' }, rule)
  expect(erased).toEqual(border.map((cell, index) => index === 14 ? -1 : cell))
  expect(applyPaint(based, [14], { kind: 'erase' }, { columns: 6, rule: 'wang16' }).filter(cell => cell === -1)).toHaveLength(9)
})

async function openWithAtlas(page: Page, columns: number, rows: number) {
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
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(4)
  await page.getByLabel('Map columns').fill(String(columns))
  await page.getByLabel('Map rows').fill(String(rows))
}

async function color(page: Page, x: number, y: number) {
  const value = await page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
    Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data).join(','), [x, y])
  return Object.entries(COLORS).find(([, rgba]) => rgba.join(',') === value)?.[0] ?? value
}

async function saveProject(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  return JSON.parse((await readFile(await (await download).path())).toString())
}

test('paints on stacked layers with brush size, rectangle, hide/show, undo/redo, rename and Godot layers', async ({ page }) => {
  await openWithAtlas(page, 4, 3)
  const canvas = page.getByLabel('Tile map canvas')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await canvas.press('Space')
  await page.getByRole('button', { name: 'New layer' }).click()
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await page.getByLabel('Brush size').fill('2')
  await canvas.press('Space')
  await expect.poll(() => color(page, 8, 8)).toBe('lime')
  expect(await color(page, 24, 24)).toBe('lime')
  await page.getByRole('button', { name: 'Hide/show layer Layer 2' }).click()
  await expect.poll(() => color(page, 8, 8)).toBe('red')
  expect(await color(page, 24, 24)).toBe('none')
  await page.getByRole('button', { name: 'Hide/show layer Layer 2' }).click()
  await expect.poll(() => color(page, 8, 8)).toBe('lime')

  await canvas.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
  await expect.poll(() => color(page, 8, 8)).toBe('red')
  expect(await color(page, 24, 24)).toBe('none')
  await page.keyboard.press('Control+y')
  await expect.poll(() => color(page, 24, 24)).toBe('lime')

  await page.getByRole('button', { name: 'Rectangle' }).click()
  await palette.getByRole('button', { name: 'Tile 3', exact: true }).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Space', 'ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(() => color(page, 40, 24)).toBe('blue')
  expect([await color(page, 56, 40), await color(page, 40, 8)]).toEqual(['blue', 'none'])

  const nameInputs = page.getByLabel('Layer name')
  await nameInputs.first().fill('Trees')
  await nameInputs.first().press('Enter')
  const saved = await saveProject(page)
  expect(saved.cells).toEqual([0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1])
  expect(saved.layers.map((layer: { name: string }) => layer.name)).toEqual(['Layer 1', 'Trees'])
  expect(saved.layers[1].cells).toEqual([1, 1, -1, -1, 1, 1, 2, 2, -1, -1, 2, 2])

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Godot 4 ZIP' }).click()
  const scene = await (await JSZip.loadAsync(await readFile(await (await downloading).path()))).file('tiles/map.tscn')!.async('string')
  expect(scene).toContain('[node name="Map" type="Node2D"]')
  expect(scene).toContain('[node name="Layer 1" type="TileMapLayer" parent="."]')
  expect(scene).toContain('[node name="Trees" type="TileMapLayer" parent="."]')
  expect(scene.match(/tile_map_data = /g)).toHaveLength(2)

  await page.getByRole('button', { name: 'Delete layer Trees' }).click()
  await expect.poll(() => color(page, 40, 24)).toBe('none')
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'layers.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect(page.getByRole('button', { name: 'Delete layer Trees' })).toBeVisible()
  await expect.poll(() => color(page, 40, 24)).toBe('blue')
})

test('variation groups pick a stable alternate per cell and survive save and load', async ({ page }) => {
  await openWithAtlas(page, 6, 4)
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await palette.getByRole('button', { name: 'Tile 1', exact: true }).click()
  await page.getByRole('button', { name: 'Add variations' }).click()
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await palette.getByRole('button', { name: 'Tile 3', exact: true }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Remove variation 3' })).toBeVisible()
  const canvas = page.getByLabel('Tile map canvas')
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await canvas.press('Space')
  for (let i = 0; i < 5; i++) await canvas.press('ArrowRight')
  for (let i = 0; i < 3; i++) await canvas.press('ArrowDown')
  await canvas.press('Space')
  const saved = await saveProject(page)
  expect(saved.variations).toEqual({ 0: [1, 2] })
  expect(saved.cells.every((cell: number) => cell === 0)).toBe(true)
  const salt = layerSalt(saved.layers[0].id)
  const names = ['red', 'lime', 'blue']
  const expected = Array.from({ length: 24 }, (_, i) => names[variantTile(0, i % 6, Math.floor(i / 6), salt, saved.variations)])
  const rendered = () => Promise.all(expected.map((_, i) => color(page, (i % 6) * 16 + 8, Math.floor(i / 6) * 16 + 8)))
  await expect.poll(rendered).toEqual(expected)
  expect(new Set(expected).size).toBe(3)

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Tiled JSON' }).click()
  const map = JSON.parse(await (await JSZip.loadAsync(await readFile(await (await downloading).path()))).file('map.tmj')!.async('string'))
  expect(map.layers[0].data).toEqual(expected.map(name => names.indexOf(name) + 1))

  await page.getByRole('button', { name: 'Remove variation 3' }).click()
  await expect.poll(async () => (await rendered()).includes('blue')).toBe(false)
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'variations.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect.poll(rendered).toEqual(expected)
})
