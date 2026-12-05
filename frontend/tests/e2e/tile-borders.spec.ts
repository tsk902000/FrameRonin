import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { retile, ruleLayout } from '../../src/lib/autotiles'
import { borderClassifier, type BorderEdgeStyle } from '../../src/lib/tileBorders'

const SIZE = 16
const COLS = 7

function random(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    return state / 2 ** 32
  }
}

/** Count pixels that differ across every seam between neighbouring tiles of random two-terrain maps. */
function seamMismatches(kind: 'blob' | 'wang', style: BorderEdgeStyle) {
  let mismatches = 0
  for (let seed = 1; seed <= 30; seed++) {
    const next = random(seed)
    const rule = kind === 'blob' ? 'terrain47' : 'wang16'
    const fill = kind === 'blob' ? 47 : 0
    const painted = Array.from({ length: COLS * COLS }, () => next() < 0.55 ? (kind === 'blob' ? 0 : 15) : fill)
    const tiles = retile(painted, COLS, rule, kind === 'blob' ? fill : undefined)
    const masks = ruleLayout(rule).masks
    const classify = (tile: number) => kind === 'blob' && tile === 47 ? () => false
      : borderClassifier(kind, kind === 'blob' ? masks[tile] : tile, { tileWidth: SIZE, tileHeight: SIZE, edge: 25, style })
    for (let y = 0; y < COLS; y++) for (let x = 0; x < COLS; x++) {
      const here = classify(tiles[y * COLS + x])
      if (x + 1 < COLS) {
        const right = classify(tiles[y * COLS + x + 1])
        for (let p = 0; p < SIZE; p++) if (here(SIZE - 1, p) !== right(0, p)) mismatches++
      }
      if (y + 1 < COLS) {
        const below = classify(tiles[(y + 1) * COLS + x])
        for (let p = 0; p < SIZE; p++) if (here(p, SIZE - 1) !== below(p, 0)) mismatches++
      }
    }
  }
  return mismatches
}

test('generated blob and Wang border tiles meet without seams on random two-terrain maps', () => {
  for (const style of ['straight', 'rounded', 'jagged'] as const) {
    expect(seamMismatches('blob', style), `blob ${style}`).toBe(0)
    expect(seamMismatches('wang', style), `wang ${style}`).toBe(0)
  }
  const full = borderClassifier('blob', 255, { tileWidth: SIZE, tileHeight: SIZE, edge: 25, style: 'rounded' })
  const island = borderClassifier('blob', 0, { tileWidth: SIZE, tileHeight: SIZE, edge: 25, style: 'rounded' })
  expect(full(0, 0) && full(15, 15)).toBe(true)
  expect([island(0, 8), island(8, 0), island(8, 8)]).toEqual([false, false, true])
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

async function buildBorders(page: Page, kind: 'Blob' | 'Wang', variants = false) {
  await page.getByText('Two-terrain borders').click()
  if (kind === 'Wang') await page.locator('.ant-segmented').getByText('Wang 16 (corners)').click()
  await page.getByLabel('Upload: Base tile').setInputFiles({ name: 'grass.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00') })
  await page.getByLabel('Upload: Border tile').setInputFiles({ name: 'dirt.png', mimeType: 'image/png', buffer: await solid(page, '#804000') })
  await expect(page.getByRole('img', { name: 'Border tile' })).toBeVisible()
  await page.getByLabel('Dark outline').uncheck()
  if (variants) await page.getByLabel('Add flipped interior variations').check()
  await page.getByRole('button', { name: `Build Borders (${kind})` }).click()
  await expect(page.getByText(`Relation: Grass over Dirt (${kind === 'Blob' ? 'Blob 47' : 'Wang 16'})`)).toBeVisible()
}

async function save(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  return JSON.parse((await readFile(await (await download).path())).toString())
}

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

test('builds two-terrain blob borders, paints base over border and exports both Godot terrains', async ({ page }) => {
  await openEditor(page)
  await page.getByLabel('Map columns').fill('5')
  await page.getByLabel('Map rows').fill('4')
  await buildBorders(page, 'Blob')
  await expect.poll(() => pixel(page, 8, 8)).toEqual([128, 64, 0, 255])
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('ArrowRight')
  await canvas.press('ArrowDown')
  await canvas.press('Space')
  await expect.poll(() => pixel(page, 24, 24)).toEqual([0, 255, 0, 255])
  expect(await pixel(page, 17, 24)).toEqual([128, 64, 0, 255])
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  const project = await save(page)
  // The set is written into the tile set as a terrain relation (version 3); the map has no whole-atlas rule.
  expect(project.version).toBe(3)
  expect(project.autoRule).toBeUndefined()
  expect(project.relations).toEqual([expect.objectContaining({ kind: 'blob', base: 'Grass', border: 'Dirt', offset: 0, fill: 47, full: 46 })])
  const masks = ruleLayout('terrain47').masks
  expect(project.cells[6]).toBe(masks.indexOf(2))
  expect(project.cells[7]).toBe(masks.indexOf(8))
  expect(project.cells.filter((cell: number) => cell === 47)).toHaveLength(18)

  await page.getByRole('button', { name: 'Border terrain', exact: true }).click()
  await canvas.press('Space')
  expect((await save(page)).cells.slice(6, 8)).toEqual([masks.indexOf(0), 47])

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Godot 4 ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const tileset = await zip.file('tiles/tileset.tres')!.async('string')
  expect(tileset).toContain('terrain_set_0/terrain_0/name = "Grass"')
  expect(tileset).toContain('terrain_set_0/terrain_1/name = "Dirt"')
  expect(tileset).toMatch(/^7:5\/0\/terrain = 1$/m)
  expect(tileset).toContain('0:0/0/terrains_peering_bit/top_side = 1')
  expect(tileset).toContain('6:5/0/terrains_peering_bit/top_left_corner = 0')
})

test('builds corner-based Wang borders and paints by corners with flipped interior variations', async ({ page }) => {
  await openEditor(page)
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('4')
  await buildBorders(page, 'Wang', true)
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('ArrowRight')
  await canvas.press('ArrowDown')
  await canvas.press('Space')
  const project = await save(page)
  expect(project.autoRule).toBeUndefined()
  expect(project.relations).toEqual([expect.objectContaining({ kind: 'wang', offset: 0, fill: 0, full: 15 })])
  expect(project.variations).toEqual({ 0: [18, 19], 15: [16, 17] })
  expect(project.cells).toEqual([2, 6, 4, 0, 3, 15, 12, 0, 1, 9, 8, 0, 0, 0, 0, 0])
  await expect.poll(() => pixel(page, 24, 24)).toEqual([0, 255, 0, 255])
  expect(await pixel(page, 56, 56)).toEqual([128, 64, 0, 255])

  await page.keyboard.press('Control+z')
  expect((await save(page)).cells.every((cell: number) => cell === 0)).toBe(true)
  await page.keyboard.press('Control+y')
  expect((await save(page)).cells[5]).toBe(15)

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Tiled JSON' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const tileset = JSON.parse(await zip.file('tileset.tsj')!.async('string'))
  const wang = tileset.wangsets[0]
  expect(wang).toMatchObject({ type: 'corner', colors: [{ name: 'Grass' }, { name: 'Dirt' }] })
  expect(wang.wangtiles.find((tile: { tileid: number }) => tile.tileid === 2).wangid).toEqual([0, 2, 0, 1, 0, 2, 0, 2])
  expect(wang.wangtiles.find((tile: { tileid: number }) => tile.tileid === 17).wangid).toEqual([0, 1, 0, 1, 0, 1, 0, 1])
})
