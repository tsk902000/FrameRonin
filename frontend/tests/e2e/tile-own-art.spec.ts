import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { ruleLayout } from '../../src/lib/autotiles'
import {
  blobRole, DRC_ROLE_CELLS, OwnArtError, TILE_ROLES, validateOwnArt, type OwnArtErrorCode, type OwnArtSettings,
} from '../../src/lib/tileOwnArt'

const MASKS = ruleLayout('terrain47').masks
// Nine-grid cells: NW, N, NE, W, C, E, SW, S, SE. Quarter: [vertical bit, horizontal bit, corner, vertical-open, horizontal-open].
const QUARTERS = [[1, 8, 0, 1, 3], [1, 2, 2, 1, 5], [4, 8, 6, 7, 3], [4, 2, 8, 7, 5]] as const

/** The nine-grid cell each quarter of a mask's tile is drawn from, away from any inside-corner notch. */
function expectedQuarters(mask: number): number[] {
  return QUARTERS.map(([vertical, horizontal, corner, verticalOpen, horizontalOpen]) => {
    const a = (mask & vertical) !== 0, b = (mask & horizontal) !== 0
    return a && b ? 4 : a ? horizontalOpen : b ? verticalOpen : corner
  })
}

function codeOf(run: () => void): OwnArtErrorCode | undefined {
  try { run() } catch (error) { return error instanceof OwnArtError ? error.code : undefined }
  return undefined
}

test('validation reports typed codes for tile size, origin, edge width and region', () => {
  const base: OwnArtSettings = { mode: 'blob47', tileSize: 16, originX: 0, originY: 0, edgeWidth: 4 }
  const image = { width: 48, height: 48 }
  expect(codeOf(() => validateOwnArt(base, image))).toBeUndefined()
  for (const tileSize of [6, 7, 9, 130, 16.5]) expect(codeOf(() => validateOwnArt({ ...base, tileSize }, image))).toBe('tileSize')
  for (const origin of [-1, 1.5, Number.NaN]) expect(codeOf(() => validateOwnArt({ ...base, originX: origin }, image))).toBe('origin')
  for (const edgeWidth of [3, 13, 4.5]) expect(codeOf(() => validateOwnArt({ ...base, edgeWidth }, image))).toBe('edgeWidth')
  expect(codeOf(() => validateOwnArt({ ...base, mode: 'role16', edgeWidth: 0, tileSize: 12 }, image))).toBeUndefined()
  expect(codeOf(() => validateOwnArt({ ...base, originY: 2 }, image))).toBe('region')
  expect(codeOf(() => validateOwnArt({ ...base, mode: 'role16' }, image))).toBe('region')
})

test('every Blob 47 mask maps to a role and every role is used', () => {
  const roles = MASKS.map(blobRole)
  expect(roles).toHaveLength(47)
  expect(new Set(roles)).toEqual(new Set(TILE_ROLES))
  const N = 1, E = 2, S = 4, W = 8, NE = 16, SE = 32, SW = 64, NW = 128, CROSS = N | E | S | W
  expect([0, 255, E | S | SE, S | W | SW, N | E | NE, N | W | NW].map(blobRole)).toEqual(['isolated', 'center', 'outerTL', 'outerTR', 'outerBL', 'outerBR'])
  expect([255 & ~NW, 255 & ~NE, 255 & ~SW, 255 & ~SE].map(blobRole)).toEqual(['innerTL', 'innerTR', 'innerBL', 'innerBR'])
  expect([CROSS | NW | SE, CROSS | NE | SW].map(blobRole)).toEqual(['diagTLBR', 'diagTRBL'])
  expect([E | S | W | SE | SW, N | E | W | NE | NW, N | E | S | NE | SE, N | S | W | SW | NW].map(blobRole)).toEqual(['top', 'bottom', 'left', 'right'])
  expect([S, N, E, W, N | S, E | W].map(blobRole)).toEqual(['top', 'bottom', 'left', 'right', 'left', 'top'])
})

/** Builds both modes in the browser (ImageData) from solid-coloured cells and reports which cell each sampled pixel shows. */
async function buildInBrowser(page: Page, masks: readonly number[]) {
  await page.goto('/')
  return page.evaluate(async (order) => {
    const own: typeof import('../../src/lib/tileOwnArt') = await import('/src/lib/tileOwnArt.ts' as string)
    const colour = (cell: number) => [cell * 15 + 5, 250 - cell * 15, (cell * 37) % 256, 255]
    const region = (cells: number, size: number) => {
      const image = new ImageData(cells * size, cells * size)
      for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
        image.data.set(colour(Math.floor(y / size) * cells + Math.floor(x / size)), (y * image.width + x) * 4)
      }
      return image
    }
    const cellAt = (image: ImageData, x: number, y: number) => {
      const i = (y * image.width + x) * 4
      if (!image.data[i + 3]) return -1
      return Array.from({ length: 16 }, (_, cell) => cell).find(cell => colour(cell).every((v, k) => v === image.data[i + k])) ?? -2
    }
    const innerTopLeft = (tileSize: number, edgeWidth: number, points: number[][]) => {
      const tile = own.blobTilesFromSample(region(3, tileSize), tileSize, edgeWidth)[order.indexOf(255 & ~128)]
      return points.map(([x, y]) => cellAt(tile, x, y))
    }
    const settings = { mode: 'blob47' as const, tileSize: 16, originX: 0, originY: 0, edgeWidth: 4 }
    const blob = own.buildOwnArtTerrain(region(3, 16), settings)
    const role = own.buildOwnArtTerrain(region(4, 8), { ...settings, mode: 'role16', tileSize: 8 })
    let empty = ''
    try { own.buildOwnArtTerrain(new ImageData(48, 48), settings) } catch (error) { empty = error instanceof own.OwnArtError ? error.code : 'other' }
    return {
      size: [blob.atlas.width, blob.atlas.height], paintIsAtlas: blob.paint === blob.atlas, lastAlpha: blob.atlas.data[(95 * 128 + 127) * 4 + 3],
      quarters: Array.from({ length: 47 }, (_, tile) => [[6, 6], [9, 6], [6, 9], [9, 9]]
        .map(([x, y]) => cellAt(blob.atlas, (tile % 8) * 16 + x, Math.floor(tile / 8) * 16 + y))),
      notch16: innerTopLeft(16, 4, [[0, 0], [2, 2], [3, 3], [15, 15], [8, 0]]),
      notch32: innerTopLeft(32, 4, [[5, 5], [6, 6]]),
      notch32wide: innerTopLeft(32, 8, [[10, 10], [11, 11]]),
      roleSize: [role.atlas.width, role.atlas.height, role.paint.width, role.paint.height],
      roleCells: Array.from({ length: 16 }, (_, r) => cellAt(role.atlas, (r % 4) * 8 + 3, Math.floor(r / 4) * 8 + 3)),
      paintCells: Array.from({ length: 47 }, (_, t) => cellAt(role.paint, (t % 8) * 8 + 3, Math.floor(t / 8) * 8 + 3)),
      empty,
    }
  }, [...masks])
}

test('47 tiles follow the terrain47 mask order, fill inside-corner notches and scale the edge width', async ({ page }) => {
  const result = await buildInBrowser(page, MASKS)
  expect(result.size).toEqual([128, 96])
  expect(result.paintIsAtlas).toBe(true)
  expect(result.lastAlpha).toBe(0)
  expect(result.quarters).toEqual(MASKS.map(expectedQuarters))
  // Inside top-left corner: the NW cell (0) shows in a notch of radius 4 at 16 px, the centre (4) everywhere else.
  expect(result.notch16).toEqual([0, 0, 4, 4, 4])
  // The same edge width doubles with the tile size; a wider edge widens the notch.
  expect(result.notch32).toEqual([0, 4])
  expect(result.notch32wide).toEqual([0, 4])
  expect(result.empty).toBe('empty')
})

test('a DRC-ordered 4 × 4 group is rearranged by role and expanded to 47 tiles for painting', async ({ page }) => {
  const result = await buildInBrowser(page, MASKS)
  expect(result.roleSize).toEqual([32, 32, 64, 48])
  expect(result.roleCells).toEqual(DRC_ROLE_CELLS)
  expect(result.paintCells).toEqual(MASKS.map(mask => DRC_ROLE_CELLS[TILE_ROLES.indexOf(blobRole(mask))]))
})

async function sampleImage(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 48
    const ctx = canvas.getContext('2d')!
    for (let cell = 0; cell < 9; cell++) {
      ctx.fillStyle = cell === 4 ? '#3c8a2e' : `hsl(${cell * 40}, 60%, 45%)`
      ctx.fillRect((cell % 3) * 16, Math.floor(cell / 3) * 16, 16, 16)
    }
    return canvas.toDataURL().split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

test('Tile Adjustment Pro builds terrain from a 3 × 3 sample and paints with the 47-tile rule', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await page.getByRole('button', { name: 'Tile Adjustment Pro' }).click()
  await page.getByLabel('Import tile atlas').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await sampleImage(page) })
  await page.getByText('Auto-connecting terrain from your art (16 / 47)').click()
  const generate = page.getByRole('button', { name: 'Generate preview' })
  const tileSize = page.getByRole('spinbutton', { name: 'Tile size (even, 8–128 px)' })
  const startX = page.getByRole('spinbutton', { name: 'Sample start X (px)' })
  await tileSize.fill('7')
  await generate.click()
  await expect(page.getByRole('alert')).toHaveText('Tile size must be an even number from 8 to 128.')
  await tileSize.fill('16')
  await startX.fill('8')
  await generate.click()
  await expect(page.getByRole('alert')).toHaveText('The sample region leaves the image. Adjust the tile size or the start.')
  await startX.fill('0')
  await page.getByRole('radio', { name: '16 tiles · from a DRC 4 × 4 group' }).check()
  await expect(page.getByRole('list', { name: 'Expected source layout (DRC order)' }).getByRole('listitem').first()).toHaveText('0. Inner bottom-left')
  await tileSize.fill('12')
  await generate.click()
  await expect(page.getByText('16 tiles · 4 × 4 standard role order (painting uses the 47-tile rule)')).toBeVisible()
  await page.getByRole('radio', { name: '47 tiles · from a 3 × 3 sample' }).check()
  await tileSize.fill('16')
  await generate.click()
  await expect(page.getByText('47 tiles · 8 × 6 atlas, last cell empty')).toBeVisible()
  await expect(page.getByLabel('Auto-connecting terrain preview')).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('own-terrain-47.png')
  const png = await readFile(await download.path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([128, 96])
  await page.getByRole('button', { name: 'Paint with this terrain' }).click()
  await expect(page.getByLabel('Autotiles')).toHaveValue('terrain47')
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const project = JSON.parse((await readFile(await (await saving).path())).toString())
  expect(project.autoRule).toBe('terrain47')
  expect(project.cells.slice(0, 2)).toEqual([2, 8])
})
