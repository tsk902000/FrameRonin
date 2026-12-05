import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { applyStamp, paletteRange, parseProps, stampPlacements } from '../../src/lib/tileProps'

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
