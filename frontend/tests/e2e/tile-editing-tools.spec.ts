import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { emptyTileDoc, type TileDoc } from '../../src/components/tileMap/tileDoc'
import { boundedPast, TILE_HISTORY_IMAGE_BUDGET } from '../../src/components/tileMap/tileHistory'
import { lineCells } from '../../src/components/tileMap/useTileStrokes'
import type { AutoRule } from '../../src/lib/autotiles'
import {
  clearCells, copyCells, copyTiles, moveCells, pasteCells, pastedExtras, pasteTiles, type TileSetExtras,
} from '../../src/lib/tileClipboard'
import { identityTileSet } from '../../src/lib/tileDefinitions'
import { prunedWeights, removeVariation, setVariationWeight, variantTile } from '../../src/lib/tileLayers'
import { saveTileMapProject } from '../../src/lib/tileMapProject'
import { coveredCells, settlePlacements, type TileProp } from '../../src/lib/tileProps'
import { placeRelation, TILE_MAP_MAX_RELATIONS } from '../../src/lib/tileTerrain'
import {
  parseRelations, parseTerrainProxies, parseVariationWeights, storedTerrainProxies, storedVariationWeights,
} from '../../src/lib/tileTerrainFile'
import { themeSheetColumns } from '../../src/lib/tileThemeAtlas'

const RED = '255,0,0,255'
const GREEN = '0,255,0,255'
const YELLOW = '255,255,0,255'
const CLEAR = '0,0,0,0'

test('weighted variations pick by weight, exclude weight 0 and refuse an all-zero group', () => {
  const variations = { 0: [1, 2] }
  const base = setVariationWeight(variations, {}, 0, 0, 3)!
  const weights = setVariationWeight(variations, base, 0, 2, 0)!
  expect(weights).toEqual({ 0: { 0: 3, 2: 0 } })
  const picks = Array.from({ length: 4096 }, (_, i) => variantTile(0, i % 64, Math.floor(i / 64), 9, variations, weights))
  const share = (tile: number) => picks.filter(pick => pick === tile).length / picks.length
  expect(share(2)).toBe(0)
  expect(share(0)).toBeGreaterThan(0.7)
  expect(share(0)).toBeLessThan(0.8)
  expect(variantTile(0, 5, 7, 9, variations, weights)).toBe(variantTile(0, 5, 7, 9, variations, weights))
  expect(setVariationWeight(variations, { 0: { 0: 0, 1: 0 } }, 0, 2, 0)).toBeNull()
  expect(setVariationWeight(variations, weights, 0, 0, 1)).toEqual({ 0: { 2: 0 } })
  expect(prunedWeights({ 0: [1] }, weights)).toEqual({ 0: { 0: 3 } })

  // Base and variant 2 at weight 0 are allowed while variant 1 weighs 1; removing variant 1 must not leave an all-zero group.
  const zeroes = setVariationWeight(variations, setVariationWeight(variations, {}, 0, 0, 0)!, 0, 2, 0)!
  expect(zeroes).toEqual({ 0: { 0: 0, 2: 0 } })
  const left = removeVariation(variations, 0, 1)
  const pruned = prunedWeights(left, zeroes)
  expect(pruned).toEqual({})
  expect(parseVariationWeights(storedVariationWeights(pruned), left, 4)).toEqual({})
})

/** The extras pass the version 3 loader checks (throws like opening the saved file would). */
function expectLoadable(extras: TileSetExtras, tileCount: number, rule?: AutoRule) {
  const relations = parseRelations(extras.relations.map(relation => ({ ...relation })), tileCount)
  expect(rule !== undefined && relations.length > 0).toBe(false)
  parseTerrainProxies(storedTerrainProxies(extras.proxies), tileCount, relations, rule)
  parseVariationWeights(storedVariationWeights(extras.weights), extras.variations, tileCount)
}

test('clipboard cells paste over the map without erasing, move as one cut and paste, and tiles keep their relations', () => {
  const map = { columns: 4, rows: 3 }
  const cells = [0, 1, -1, -1, 2, -1, -1, -1, -1, -1, -1, -1]
  const clip = { columns: 2, rows: 2, cells: copyCells(cells, 4, { x: 0, y: 0, columns: 2, rows: 2 }) }
  expect(clip.cells).toEqual([0, 1, 2, -1])
  const pasted = pasteCells([...cells.slice(0, 7), 3, ...cells.slice(8)], map, { x: 2, y: 1 }, clip, 4)
  expect(pasted.slice(4, 12)).toEqual([2, -1, 0, 1, -1, -1, 2, -1])
  expect(pasteCells(cells, map, { x: 0, y: 0 }, clip, 4)).toBe(cells)
  expect(moveCells(cells, map, { x: 0, y: 0, columns: 2, rows: 2 }, { x: 1, y: 1 }, 4))
    .toEqual([-1, -1, -1, -1, -1, 0, 1, -1, -1, 2, -1, -1])
  expect(clearCells(cells, 4, { x: 0, y: 0, columns: 1, rows: 2 })).toEqual([-1, 1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1])

  const model = identityTileSet({ id: 'sheet', name: 'sheet.png', width: 128, height: 64 }, { tileWidth: 16, tileHeight: 16 })
  const wang = placeRelation({ kind: 'wang', base: 'Dirt', border: 'Water', fill: 0, full: 0, edge: 25, style: 'straight', outline: false }, 0)
  const extras = { relations: [wang], proxies: { 20: 15 }, variations: { 15: [20] }, weights: { 15: { 20: 2 } } }
  const tiles = Array.from({ length: 24 }, (_, i) => i)
  const copied = copyTiles(model, tiles, { columns: 8, rows: 3 }, extras, () => ({ layers: [] }))
  expect(copied.relations).toHaveLength(1)
  const paste = (clip: typeof copied, at: number) => {
    const result = pasteTiles(model, clip, at, { tileWidth: 16, tileHeight: 16 }, definition => definition)
    if (typeof result === 'string') throw new Error(result)
    return result
  }
  const result = paste(copied, 24)
  expect(result.model.tiles[24]).toEqual(model.tiles[0])
  const after = pastedExtras(extras, copied, result.mapping)
  expect(after.relations.map(relation => [relation.offset, relation.fill, relation.full])).toEqual([[0, 0, 15], [24, 24, 39]])
  expect(after.proxies).toEqual({ 20: 15, 44: 39 })
  expect(after.variations).toEqual({ 15: [20], 39: [44] })
  expect(after.weights).toEqual({ 15: { 20: 2 }, 39: { 44: 2 } })
  expect(after.skippedRelations).toBe(0)
  expectLoadable(after, 48)

  // Pasting one plain tile over a set tile drops the set, and with it the proxy that stood for one of its tiles.
  const single = copyTiles(model, [30], { columns: 1, rows: 1 }, extras, () => ({ layers: [] }))
  const overSet = pastedExtras(extras, single, paste(single, 5).mapping)
  expect(overSet.relations).toEqual([])
  expect(overSet.proxies).toEqual({})
  expectLoadable(overSet, 32)

  // A proxy copied with its target but without the whole set would target a plain tile: it is dropped.
  const partial = copyTiles(model, [14, 15, 16, 17, 18, 19, 20, 21], { columns: 8, rows: 1 }, extras, () => ({ layers: [] }))
  expect(partial.proxies).toEqual({ 20: 15 })
  const partialAfter = pastedExtras(extras, partial, paste(partial, 24).mapping)
  expect(partialAfter.proxies).toEqual({ 20: 15 })
  expectLoadable(partialAfter, 32)

  // A map with a whole-atlas rule takes no relations; a project at the limit takes no more.
  const ruled = pastedExtras({ ...extras, relations: [], proxies: {} }, copied, result.mapping, 'wang16')
  expect(ruled.relations).toEqual([])
  expect(ruled.skippedRelations).toBe(1)
  expectLoadable(ruled, 48, 'wang16')
  const full = Array.from({ length: TILE_MAP_MAX_RELATIONS }, (_, i) => placeRelation(wang, 64 + i * 16))
  const crowded = pastedExtras({ ...extras, relations: full, proxies: {} }, copied, result.mapping)
  expect(crowded.relations).toHaveLength(TILE_MAP_MAX_RELATIONS)
  expect(crowded.skippedRelations).toBe(1)
  expectLoadable(crowded, 64 + TILE_MAP_MAX_RELATIONS * 16)

  // A copied group whose only variant is the tile it is pasted onto gets no variations, so its weights are not kept.
  const group = { relations: [], proxies: {}, variations: { 0: [8] }, weights: { 0: { 0: 0 } } }
  const lone = copyTiles(model, [0], { columns: 1, rows: 1 }, group, () => ({ layers: [] }))
  const refused = pastedExtras(group, lone, paste(lone, 8).mapping)
  expect(refused.variations).toEqual({ 0: [8] })
  expect(refused.weights).toEqual({ 0: { 0: 0 } })
  expectLoadable(refused, 32)
})

test('undo history drops its oldest steps once their decoded source sheets pass the memory budget', () => {
  const side = 4096
  const sheetBytes = side * side * 4
  const docWith = (id: number): TileDoc => {
    const bitmap = { width: side, height: side } as ImageBitmap
    const sources = new Map([[`s${id}`, { file: new File([], 'sheet.png'), bitmap }]])
    const tileSet = { model: identityTileSet({ id: `s${id}`, name: 'sheet.png', width: 16, height: 16 }, { tileWidth: 16, tileHeight: 16 }), sources,
      size: { tileWidth: 16, tileHeight: 16 } }
    return { ...emptyTileDoc('orthogonal', { tileWidth: 16, tileHeight: 16, columns: 1, rows: 1 }, []), tileSet }
  }
  const docs = Array.from({ length: 40 }, (_, i) => docWith(i))
  const kept = boundedPast(docs.slice(0, 39), docs[39], [])
  expect(kept.length).toBe(Math.floor(TILE_HISTORY_IMAGE_BUDGET / sheetBytes) - 1)
  expect(kept[kept.length - 1]).toBe(docs[38])
  // Steps that share one decoded sheet cost nothing extra.
  const shared = Array.from({ length: 40 }, () => docs[0])
  expect(boundedPast(shared, docs[0], [])).toHaveLength(40)
})

test('saving refuses a document the loader would reject, and themed sheets widen for large tiles', async () => {
  const header = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 32, 0, 0, 0, 32])
  const atlas = new File([header], 'tiles.png', { type: 'image/png' })
  const doc = {
    shape: 'orthogonal' as const, grid: { tileWidth: 16, tileHeight: 16, columns: 2, rows: 2 }, relations: [],
    terrainProxies: { 2: 1 }, layers: [{ id: 'layer-a', name: 'Layer 1', visible: true, cells: [-1, -1, -1, -1] }],
    variations: {}, variationWeights: {}, props: [],
  }
  await expect(saveTileMapProject(doc, atlas)).rejects.toThrow('INVALID_TILE_PROJECT')
  await expect(saveTileMapProject({ ...doc, terrainProxies: {}, variations: { 0: [1] }, variationWeights: { 0: { 0: 0, 1: 0 } } }, atlas))
    .rejects.toThrow('INVALID_TILE_PROJECT')

  expect(themeSheetColumns({ tileWidth: 16, tileHeight: 16 }, 192)).toBe(8)
  expect(themeSheetColumns({ tileWidth: 64, tileHeight: 32 }, 192)).toBe(8)
  expect(themeSheetColumns({ tileWidth: 200, tileHeight: 200 }, 192)).toBe(16)
  expect(themeSheetColumns({ tileWidth: 170, tileHeight: 256 }, 192)).toBe(16)
  expect(themeSheetColumns({ tileWidth: 256, tileHeight: 256 }, 192)).toBeUndefined()
  // The full nine-grid sheet (316 tiles) does not fit at 200 px, 170 × 256 or 256 × 128 iso; its flat-only sheet
  // (the old 192 tiles) still does, and so does the full Tile16 sheet (188 tiles).
  expect(themeSheetColumns({ tileWidth: 200, tileHeight: 200 }, 316)).toBeUndefined()
  expect(themeSheetColumns({ tileWidth: 170, tileHeight: 256 }, 316)).toBeUndefined()
  expect(themeSheetColumns({ tileWidth: 256, tileHeight: 128 }, 316)).toBeUndefined()
  expect(themeSheetColumns({ tileWidth: 256, tileHeight: 128 }, 192)).toBe(8)
  expect(themeSheetColumns({ tileWidth: 200, tileHeight: 200 }, 188)).toBe(16)
})

test('linked props restore their background when painted over and lines between pointer events have no gaps', () => {
  const prop: TileProp = { id: 'prop-a', name: 'Bench', columns: 2, rows: 1, tiles: [5, 6], background: 9 }
  const grid = { columns: 3, rows: 2 }
  const placements = [{ prop: 'prop-a', x: 0, y: 0 }]
  expect([...coveredCells(placements, [prop], grid)]).toEqual([[0, 9], [1, 9]])
  expect(settlePlacements([5, 6, -1, -1, -1, -1], placements, [prop], grid).broken).toBe(false)
  expect(settlePlacements([5, 3, -1, -1, -1, -1], placements, [prop], grid)).toEqual({ cells: [9, 3, -1, -1, -1, -1], placements: [], broken: true })
  expect(settlePlacements([-1, 6, -1, -1, -1, -1], placements, [prop], grid).cells.slice(0, 2)).toEqual([9, 9])

  const line = lineCells({ x: 0, y: 0 }, { x: 7, y: 3 })
  expect(line[0]).toEqual({ x: 0, y: 0 })
  expect(line[line.length - 1]).toEqual({ x: 7, y: 3 })
  expect(line.every((cell, i) => i === 0 || (Math.abs(cell.x - line[i - 1].x) <= 1 && Math.abs(cell.y - line[i - 1].y) <= 1))).toBe(true)
  expect(new Set(line.map(cell => cell.x))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]))
})

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

const palette = (page: Page) => page.getByRole('group', { name: 'Tile palette' })
const tile = (page: Page, n: number) => palette(page).getByRole('button', { name: `Tile ${n}`, exact: true })
const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data).join(','), [x, y])

/** A 2 × 2 atlas of 16 px tiles: red, green, blue, yellow. */
async function uploadAtlas(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ;['#ff0000', '#00ff00', '#0000ff', '#ffff00'].forEach((fill, i) => { ctx.fillStyle = fill; ctx.fillRect((i % 2) * 16, Math.floor(i / 2) * 16, 16, 16) })
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await expect(palette(page).getByRole('button')).toHaveCount(4)
}

async function save(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  return JSON.parse((await readFile(await (await pending).path())).toString())
}

async function newProject(page: Page) {
  await page.getByRole('button', { name: 'New orthographic project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
}

/** Centre of map cell (x, y) on screen. */
async function cellPoint(page: Page, x: number, y: number, columns: number, rows: number) {
  const box = (await page.getByLabel('Tile map canvas').boundingBox())!
  return { x: box.x + (x + 0.5) * box.width / columns, y: box.y + (y + 0.5) * box.height / rows }
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps: number) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
}

test('selects, copies, pastes, deletes and drags map cells, and pastes copied raw pixels as new tiles', async ({ page }) => {
  await openEditor(page)
  await uploadAtlas(page)
  await page.getByLabel('Map columns').fill('6')
  await page.getByLabel('Map rows').fill('4')
  const canvas = page.getByLabel('Tile map canvas')
  await tile(page, 1).click()
  await canvas.press('Space')
  await tile(page, 2).click()
  await canvas.press('ArrowRight')
  await canvas.press('Space')

  await page.getByRole('button', { name: 'Select' }).click()
  for (const key of ['ArrowLeft', 'Space', 'ArrowRight', 'Space']) await canvas.press(key)
  await page.keyboard.press('Control+c')
  await expect(page.getByText('Copied.')).toBeVisible()
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'Space', 'Space']) await canvas.press(key)
  await page.keyboard.press('Control+v')
  await expect.poll(() => Promise.all([pixel(page, 40, 40), pixel(page, 56, 40)])).toEqual([RED, GREEN])
  await page.keyboard.press('Delete')
  await expect.poll(() => pixel(page, 40, 40)).toBe(CLEAR)
  await page.keyboard.press('Control+z')
  await expect.poll(() => pixel(page, 56, 40)).toBe(GREEN)

  // Drag the selected cells by (+2, +1): one cut-and-paste undo step.
  await drag(page, await cellPoint(page, 2, 2, 6, 4), await cellPoint(page, 4, 3, 6, 4), 4)
  const moved = await save(page)
  expect(moved.cells).toEqual([0, 1, ...Array<number>(20).fill(-1), 0, 1])

  // Copy Raw on the palette, then paste into the tile set: the pixels become a new source sheet of new tiles.
  await tile(page, 1).click()
  await tile(page, 4).click({ modifiers: ['Shift'] })
  await page.keyboard.press('Control+Shift+c')
  await expect(page.getByText('Copied the flattened pixels.')).toBeVisible()
  await tile(page, 4).click()
  await page.keyboard.press('Control+v')
  await expect(palette(page).getByRole('button')).toHaveCount(8)
  const withRaw = await save(page)
  expect(withRaw.tileSet.sources.map((source: { name: string }) => source.name)).toEqual(['tiles.png', 'copied-tiles.png'])
  await page.keyboard.press('Control+z')
  await expect(palette(page).getByRole('button')).toHaveCount(4)
})

test('variation weights show each share, exclude weight 0 from painting and survive save and load', async ({ page }) => {
  await openEditor(page)
  await uploadAtlas(page)
  await page.getByLabel('Map columns').fill('8')
  await page.getByLabel('Map rows').fill('8')
  await tile(page, 1).click()
  await page.getByRole('button', { name: 'Add variations' }).click()
  await tile(page, 3).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('variation-share-0')).toHaveText('50%')
  const weight = (n: number) => page.getByLabel(`Weight of tile ${n}`)
  await weight(1).fill('3')
  await expect(page.getByTestId('variation-share-0')).toHaveText('75%')
  await expect(page.getByTestId('variation-share-2')).toHaveText('25%')
  await weight(3).fill('0')
  await expect(page.getByTestId('variation-share-2')).toHaveText('0%')
  await weight(1).fill('0')
  await expect(page.getByText('At least one tile of the group needs a weight above 0.')).toBeVisible()
  await weight(1).blur()

  await page.getByLabel('Brush size').fill('8')
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Space']) await canvas.press(key)
  const colours = await canvas.evaluate(element => {
    const ctx = (element as HTMLCanvasElement).getContext('2d')!
    const seen = new Set<string>()
    for (let i = 0; i < 64; i++) seen.add(Array.from(ctx.getImageData((i % 8) * 16 + 8, Math.floor(i / 8) * 16 + 8, 1, 1).data).join(','))
    return [...seen]
  })
  expect(colours).toEqual([RED])
  const saved = await save(page)
  expect(saved.version).toBe(3)
  expect(saved.variationWeights).toEqual({ 0: { 0: 3, 2: 0 } })

  await newProject(page)
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'weights.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await tile(page, 1).click()
  await expect(weight(1)).toHaveValue('3')
  await expect(page.getByTestId('variation-share-0')).toHaveText('100%')
})

test('the editor is full width with Back clear of the stash panel, zooms, pans and draws gap-free strokes', async ({ page }) => {
  await openEditor(page)
  await expect.poll(() => page.title()).toBe('RoninTile · Tile editor')
  const back = page.getByRole('button', { name: 'Back to home' })
  // The open stash panel is fixed at the top left: Back must stay clickable wherever the page is scrolled.
  await page.evaluate(() => window.scrollTo(0, 0))
  await back.evaluate(element => element.scrollIntoView({ block: 'start' }))
  const point = (await back.boundingBox())!
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? '', [point.x + point.width / 2, point.y + point.height / 2])
  expect(hit).toContain('Back to home')
  expect(await page.locator('.tile-map-content').evaluate(element => getComputedStyle(element).maxWidth)).toBe('none')

  await uploadAtlas(page)
  await page.getByLabel('Map columns').fill('20')
  const canvas = page.getByLabel('Tile map canvas')
  await tile(page, 3).click()
  await canvas.scrollIntoViewIfNeeded()
  // One pointer move across 12 cells still paints every cell on the way.
  await drag(page, await cellPoint(page, 0, 0, 20, 12), await cellPoint(page, 12, 0, 20, 12), 1)
  const row = await save(page)
  expect(row.cells.slice(0, 14), JSON.stringify(row.cells.slice(0, 40))).toEqual([...Array<number>(13).fill(2), -1])

  await page.keyboard.press('Control+=')
  await expect(page.getByTestId('tile-zoom-level')).toHaveText(/^\d+%$/)
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 8 && await canvas.getAttribute('data-zoom') !== '8'; i++) await zoomIn.click()
  await expect(canvas).toHaveAttribute('data-zoom', '8')
  await expect(page.getByTestId('tile-zoom-level')).toHaveText('800%')
  const viewport = page.getByTestId('tile-map-viewport')
  await viewport.scrollIntoViewIfNeeded()
  const box = (await viewport.boundingBox())!
  await page.keyboard.down('Alt')
  await drag(page, { x: box.x + 300, y: box.y + 200 }, { x: box.x + 150, y: box.y + 120 }, 3)
  await page.keyboard.up('Alt')
  expect(await viewport.evaluate(element => element.scrollLeft)).toBeGreaterThan(100)
  await page.keyboard.press('Control+0')
  await expect(page.getByTestId('tile-zoom-level')).toHaveText('Fit')
  // Panning never paints.
  expect((await save(page)).cells).toEqual(row.cells)

  await back.click()
  await expect.poll(() => page.title()).toBe('FrameRonin - Video to Sprite Sheet')
})

test('a single-tile prop with a background restores it when erased, props stamp from any of their tiles, and 256 px tiles are accepted', async ({ page }) => {
  await openEditor(page)
  await uploadAtlas(page)
  await page.getByLabel('Map columns').fill('5')
  await page.getByLabel('Map rows').fill('4')
  await tile(page, 1).click()
  const group = page.getByRole('button', { name: 'Group as Prop' })
  await expect(group).toBeDisabled()
  await page.getByLabel('Background tile').fill('4')
  await group.click()
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(() => pixel(page, 24, 24)).toBe(RED)
  await page.getByRole('button', { name: 'Erase' }).click()
  await canvas.press('Space')
  await expect.poll(() => pixel(page, 24, 24)).toBe(YELLOW)

  await page.getByRole('button', { name: 'Paint' }).click()
  await tile(page, 2).click({ modifiers: ['Alt'] })
  await tile(page, 4).click({ modifiers: ['Shift'] })
  await page.getByLabel('Background tile').fill('')
  await group.click()
  // Painting with the prop's lower tile places the prop with that tile under the cursor.
  await tile(page, 4).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(() => Promise.all([pixel(page, 56, 24), pixel(page, 56, 40)])).toEqual([GREEN, YELLOW])
  const saved = await save(page)
  expect(saved.props).toEqual([expect.objectContaining({ tiles: [0], background: 3 }), expect.objectContaining({ columns: 1, rows: 2, tiles: [1, 3] })])
  expect(saved.props[1].background).toBeUndefined()
  expect(saved.layers[0].placements).toEqual([{ prop: saved.props[1].id, x: 3, y: 1 }])
  expect(saved.cells[6]).toBe(3)

  await newProject(page)
  const width = page.getByRole('region', { name: 'Tileset, relations & layers' }).getByLabel('Tile width')
  await width.fill('200')
  await width.blur()
  await expect(width).toHaveValue('200')
  await expect(page.getByText('These dimensions exceed the map limits', { exact: false })).toHaveCount(0)
})
