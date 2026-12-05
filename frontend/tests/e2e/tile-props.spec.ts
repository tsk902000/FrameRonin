import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { emptyTileDoc, withCellEdit, type TileDoc } from '../../src/components/tileMap/tileDoc'
import { ruleLayout } from '../../src/lib/autotiles'
import type { TileLayer } from '../../src/lib/tileLayers'
import {
  applyStamp, paletteRange, parseProps, propRangeError, ringPositions, stampPlacements, TILE_MAP_MAX_PROPS, TILE_PROP_MAX_SIDE,
  type PropPlacement, type TileProp,
} from '../../src/lib/tileProps'
import { placeRelation } from '../../src/lib/tileTerrain'

const blobMasks = ruleLayout('terrain47').masks
const grass = placeRelation({ kind: 'blob', base: 'Grass', border: 'Dirt', fill: 0, full: 0, edge: 25, style: 'rounded', outline: false }, 0, 'rel-grass')
const ringGrid = { tileWidth: 16, tileHeight: 16, columns: 6, rows: 5 }

function ringDoc(cells: number[], props: TileProp[], options: { raw?: boolean; placements?: PropPlacement[] } = {}): TileDoc {
  const layer: TileLayer = {
    id: 'ground', name: 'Ground', visible: true, cells, ...(options.raw ? { raw: true } : {}),
    ...(options.placements ? { placements: options.placements } : {}),
  }
  return { ...emptyTileDoc('orthogonal', ringGrid, [layer]), relations: [grass], props }
}

function stampOn(doc: TileDoc, prop: TileProp, x: number, y: number): number[] {
  const placements = stampPlacements(prop, x, y, ringGrid)
  const next = withCellEdit(doc, 'ground', cells => applyStamp(cells, placements),
    { placement: { prop: prop.id, x, y }, positions: placements.map(entry => entry.position) })
  return next.layers[0].cells
}

test('stamping a prop paints its Blob background terrain in the ring around it and nowhere else', () => {
  const tree: TileProp = { id: 'tree', name: 'Tree', columns: 1, rows: 1, tiles: [60], background: grass.full }
  const rock: TileProp = { id: 'rock', name: 'Rock', columns: 1, rows: 1, tiles: [61] }
  expect(ringPositions([14], ringGrid)).toEqual([7, 8, 9, 13, 15, 19, 20, 21])
  expect(ringPositions([0, 1], ringGrid)).toEqual([2, 6, 7, 8])

  const dirt = Array<number>(30).fill(grass.fill)
  const cells = stampOn(ringDoc(dirt, [tree, rock]), tree, 2, 2)
  expect(cells[14]).toBe(60)
  // The ring becomes grass that joins the prop (it counts as grass) and turns its edges toward the dirt outside.
  expect(cells[7]).toBe(blobMasks.indexOf(2 | 4 | 32))
  expect(cells[8]).toBe(blobMasks.indexOf(2 | 4 | 8 | 32 | 64))
  expect(cells[20]).toBe(blobMasks.indexOf(1 | 2 | 8 | 16 | 128))
  expect(cells.filter((cell, index) => cell !== grass.fill && ![7, 8, 9, 13, 14, 15, 19, 20, 21].includes(index))).toEqual([])

  // Plain tiles and other placed props in the ring are left alone; a prop without a background paints no ring.
  const busy = [...dirt]
  busy[9] = 70
  busy[21] = 61
  const kept = stampOn(ringDoc(busy, [tree, rock], { placements: [{ prop: 'rock', x: 3, y: 3 }] }), tree, 2, 2)
  expect([kept[9], kept[21]]).toEqual([70, 61])
  expect(kept[13]).toBe(blobMasks.indexOf(1 | 2 | 4 | 16 | 32))
  expect(stampOn(ringDoc(dirt, [tree, rock]), rock, 2, 2).filter(cell => cell !== grass.fill)).toEqual([61])
  // Decoration layers take raw tiles only.
  expect(stampOn(ringDoc(dirt, [tree, rock], { raw: true }), tree, 2, 2).filter(cell => cell !== grass.fill)).toEqual([60])

  // A border-terrain background carves a ring of dirt out of grass.
  const pond: TileProp = { id: 'pond', name: 'Pond', columns: 1, rows: 1, tiles: [62], background: grass.fill }
  const meadow = stampOn(ringDoc(Array<number>(30).fill(grass.full), [pond]), pond, 2, 2)
  expect([7, 8, 9, 13, 15, 19, 20, 21].map(index => meadow[index])).toEqual(Array(8).fill(grass.fill))
  expect(meadow[1]).toBe(blobMasks.indexOf(2 | 8))
})

test('palette ranges become clipped stamps and malformed props are rejected', () => {
  expect(paletteRange(3, 0, 2)).toEqual({ columns: 2, rows: 2, tiles: [0, 1, 2, 3] })
  expect(paletteRange(5, 2, 4)).toEqual({ columns: 2, rows: 2, tiles: [1, 2, 5, 6] })
  const prop = { id: 'prop-1', name: 'Tree', columns: 2, rows: 2, tiles: [4, -1, 6, 7] }
  expect(stampPlacements(prop, 2, 1, { columns: 3, rows: 3 })).toEqual([{ position: 5, tile: 4 }, { position: 8, tile: 6 }])
  const cells = Array<number>(9).fill(-1)
  const stamped = applyStamp(cells, stampPlacements(prop, 0, 0, { columns: 3, rows: 3 }))
  expect(stamped).toEqual([4, -1, -1, 6, 7, -1, -1, -1, -1])
  expect(applyStamp(stamped, stampPlacements(prop, 0, 0, { columns: 3, rows: 3 }))).toBe(stamped)
  expect(() => parseProps([{ columns: 2, rows: 2, tiles: [0, 1, 2] }], 4)).toThrow()
  expect(() => parseProps([{ columns: 1, rows: 1, tiles: [9] }], 4)).toThrow()
  expect(parseProps([{ columns: 1, rows: 1, tiles: [3] }], 4)).toEqual([{ id: 'prop-1', name: 'Prop 1', columns: 1, rows: 1, tiles: [3] }])
})

test('props are refused at creation exactly where the project loader would reject them', () => {
  const side = TILE_PROP_MAX_SIDE
  expect(propRangeError({ columns: side, rows: side }, TILE_MAP_MAX_PROPS - 1)).toBeNull()
  expect(propRangeError({ columns: side + 1, rows: 1 }, 0)).toBe('propTooLarge')
  expect(propRangeError({ columns: 1, rows: side + 1 }, 0)).toBe('propTooLarge')
  expect(propRangeError({ columns: 1, rows: 1 }, TILE_MAP_MAX_PROPS)).toBe('propLimit')

  const tiles = Array.from({ length: side * side }, (_, i) => i)
  const atLimit = Array.from({ length: TILE_MAP_MAX_PROPS }, (_, i) => ({ id: `prop-${i}`, name: `Prop ${i}`, columns: side, rows: side, tiles }))
  expect(parseProps(atLimit, side * side)).toHaveLength(TILE_MAP_MAX_PROPS)
  expect(() => parseProps([...atLimit, atLimit[0]], side * side)).toThrow()
  expect(() => parseProps([{ columns: side + 1, rows: 1, tiles: tiles.slice(0, side + 1) }], side * side)).toThrow()
})

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data).join(','), [x, y])

test('groups a palette rectangle as a prop and stamps it as one undoable placement', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ;['#ff0000', '#00ff00', '#0000ff', '#ffff00'].forEach((fill, i) => { ctx.fillStyle = fill; ctx.fillRect((i % 2) * 16, Math.floor(i / 2) * 16, 16, 16) })
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'house.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('4')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await palette.getByRole('button', { name: 'Tile 1', exact: true }).click()
  await palette.getByRole('button', { name: 'Tile 4', exact: true }).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: 'Group as Prop' }).click()
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toHaveAttribute('aria-pressed', 'true')

  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('ArrowRight')
  await canvas.press('ArrowDown')
  await canvas.press('Space')
  const quad = () => Promise.all([pixel(page, 24, 24), pixel(page, 40, 24), pixel(page, 24, 40), pixel(page, 40, 40), pixel(page, 8, 8)])
  await expect.poll(quad).toEqual(['255,0,0,255', '0,255,0,255', '0,0,255,255', '255,255,0,255', '0,0,0,0'])
  await page.keyboard.press('Control+z')
  await expect.poll(() => pixel(page, 40, 40)).toBe('0,0,0,0')
  await page.keyboard.press('Control+y')
  await expect.poll(() => pixel(page, 40, 40)).toBe('255,255,0,255')

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const saved = JSON.parse((await readFile(await (await pending).path())).toString())
  expect(saved.props).toEqual([expect.objectContaining({ name: 'Prop 1', columns: 2, rows: 2, tiles: [0, 1, 2, 3] })])
  expect(saved.cells.slice(4, 12)).toEqual([-1, 0, 1, -1, -1, 2, 3, -1])

  await page.getByRole('button', { name: 'Delete prop Prop 1' }).click()
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toHaveCount(0)
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'props.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toBeVisible()
})

test('refuses props wider than the loader allows and reloads a project with a prop at the size limit', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 17 * 16
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < 17; i++) { ctx.fillStyle = `hsl(${i * 20}, 80%, 50%)`; ctx.fillRect(i * 16, 0, 16, 16) }
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await expect(palette.getByRole('button')).toHaveCount(17)
  const group = page.getByRole('button', { name: 'Group as Prop' })
  await palette.getByRole('button', { name: 'Tile 1', exact: true }).click()
  await palette.getByRole('button', { name: 'Tile 17', exact: true }).click({ modifiers: ['Shift'] })
  await expect(group).toBeDisabled()
  await expect(page.getByText('A prop can be at most 16 × 16 tiles.', { exact: false })).toBeVisible()

  await palette.getByRole('button', { name: 'Tile 16', exact: true }).click({ modifiers: ['Shift'] })
  await expect(page.getByText('A prop can be at most 16 × 16 tiles.', { exact: false })).toHaveCount(0)
  await group.click()
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Tile map canvas').press('Space')

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const saved = JSON.parse((await readFile(await (await pending).path())).toString())
  expect(saved.props).toEqual([expect.objectContaining({ columns: 16, rows: 1 })])
  expect(saved.cells.slice(0, 16)).toEqual(Array.from({ length: 16 }, (_, i) => i))

  await page.getByRole('button', { name: 'Delete prop Prop 1' }).click()
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'wide.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toBeVisible()
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toHaveCount(0)
})

async function solidPng(page: Page, color: string): Promise<Buffer> {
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

test('a stamped prop with a grass background grows a grass ring on dirt in one undo step', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await page.getByLabel('Map columns').fill('5')
  await page.getByLabel('Map rows').fill('5')
  await page.getByText('Two-terrain borders').click()
  await page.getByLabel('Base terrain name').fill('Grass')
  await page.getByLabel('Border terrain name').fill('Dirt')
  await page.getByLabel('Upload: Base tile').setInputFiles({ name: 'base.png', mimeType: 'image/png', buffer: await solidPng(page, '#00ff00') })
  await page.getByLabel('Upload: Border tile').setInputFiles({ name: 'border.png', mimeType: 'image/png', buffer: await solidPng(page, '#804000') })
  await expect(page.getByRole('img', { name: 'Border tile' })).toBeVisible()
  if (await page.getByLabel('Dark outline').isChecked()) await page.getByLabel('Dark outline').uncheck()
  await page.getByRole('button', { name: 'Build Borders (Blob)' }).click()
  await expect(page.getByText('Relation: Grass over Dirt (Blob 47)')).toBeVisible()

  // A single-tile prop (the lone grass island tile) standing on grass: background is tile 47, the pure grass tile.
  await page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: 'Tile 1', exact: true }).click()
  await page.getByLabel('Background tile').fill('47')
  await page.getByRole('button', { name: 'Group as Prop' }).click()
  await expect(page.getByRole('button', { name: 'Stamp prop Prop 1' })).toHaveAttribute('aria-pressed', 'true')
  const canvas = page.getByLabel('Tile map canvas')
  const dirt = '128,64,0,255', green = '0,255,0,255'
  await expect.poll(() => pixel(page, 24, 24)).toBe(dirt)
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'Space']) await canvas.press(key)
  // Ring cells around (2, 2) turn to grass; the cell beyond the ring stays dirt.
  await expect.poll(() => Promise.all([pixel(page, 24, 24), pixel(page, 56, 56), pixel(page, 40, 24), pixel(page, 8, 8)]))
    .toEqual([green, green, green, dirt])

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const saved = JSON.parse((await readFile(await (await pending).path())).toString())
  expect(saved.layers[0].placements).toEqual([{ prop: saved.props[0].id, x: 2, y: 2 }])
  const ring = [6, 7, 8, 11, 13, 16, 17, 18]
  expect(ring.every(index => saved.cells[index] >= 0 && saved.cells[index] < 47)).toBe(true)
  expect(saved.cells[0]).toBe(47)

  await page.keyboard.press('Control+z')
  await expect.poll(() => Promise.all([pixel(page, 24, 24), pixel(page, 40, 40)])).toEqual([dirt, dirt])
  await page.keyboard.press('Control+y')
  await expect.poll(() => pixel(page, 24, 24)).toBe(green)
})

test('a prop background shows through the transparent pixels of the prop tile', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/tileRender.ts'
    const render: typeof import('../../src/lib/tileRender') = await import(path)
    const atlas = document.createElement('canvas')
    atlas.width = 32
    atlas.height = 16
    const a = atlas.getContext('2d')!
    a.fillStyle = '#ff0000'
    a.fillRect(0, 0, 16, 16)
    a.fillStyle = '#0000ff'
    a.fillRect(20, 4, 8, 8)
    const target = document.createElement('canvas')
    target.width = target.height = 16
    const ctx = target.getContext('2d')!
    const grid = { tileWidth: 16, tileHeight: 16, columns: 1, rows: 1 }
    const layer = { id: 'l', name: 'L', visible: true, cells: [1], placements: [{ prop: 'p', x: 0, y: 0 }] }
    const read = () => [ctx.getImageData(1, 1, 1, 1).data.join(','), ctx.getImageData(8, 8, 1, 1).data.join(',')]
    render.drawTileLayers(ctx, { atlas, grid, shape: 'orthogonal', layers: [layer], variations: {} })
    const plain = read()
    render.drawTileLayers(ctx, {
      atlas, grid, shape: 'orthogonal', layers: [layer], variations: {}, props: [{ id: 'p', name: 'P', columns: 1, rows: 1, tiles: [1], background: 0 }],
    })
    return { plain, withBackground: read() }
  })
  expect(result.plain).toEqual(['0,0,0,0', '0,0,255,255'])
  expect(result.withBackground).toEqual(['255,0,0,255', '0,0,255,255'])
})
