import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const atlas = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
})

test('paints and erases tiles with the keyboard, then restores a project and exports PNG', async ({ page }) => {
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: atlas })
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await expect(palette.getByRole('button')).toHaveCount(4)
  await page.getByLabel('Map columns').fill('3')
  await page.getByLabel('Map rows').fill('2')
  const canvas = page.getByLabel('Tile map canvas')
  await expect(canvas).toHaveAttribute('width', '48')
  await expect(canvas).toHaveAttribute('height', '32')
  await canvas.press('Space')
  await palette.getByRole('button', { name: 'Tile 1', exact: true }).press('ArrowRight')
  await expect(palette.getByRole('button', { name: 'Tile 2', exact: true })).toBeFocused()
  await canvas.press('ArrowRight')
  await canvas.press('Space')

  const hasPaintedTileTwo = () => canvas.evaluate((element) => {
    const ctx = (element as HTMLCanvasElement).getContext('2d')!
    return ctx.getImageData(16, 0, 16, 16).data.some((byte, index) => index % 4 === 3 && byte > 0)
  })
  await expect.poll(hasPaintedTileTwo).toBe(true)
  const savedFile = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const project = await readFile(await (await savedFile).path())
  expect(JSON.parse(project.toString())).toMatchObject({
    version: 1, tileWidth: 16, tileHeight: 16, columns: 3, rows: 2,
    atlas: { name: 'tiles.png', png: atlas.toString('base64') },
    cells: [0, 1, -1, -1, -1, -1],
  })

  await page.getByRole('button', { name: 'Erase' }).click()
  await canvas.press('Space')
  await expect.poll(hasPaintedTileTwo).toBe(false)
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'tile-map.json', mimeType: 'application/json', buffer: project })
  await expect.poll(hasPaintedTileTwo).toBe(true)

  const exportFile = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export PNG' }).click()
  const png = await readFile(await (await exportFile).path())
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(png.readUInt32BE(16)).toBe(48)
  expect(png.readUInt32BE(20)).toBe(32)
})

test('rejects a project with a remote atlas URL without requesting it', async ({ page }) => {
  let fetched = false
  await page.route('https://example.test/**', (route) => {
    fetched = true
    return route.abort()
  })
  await page.getByLabel('Load project', { exact: true }).setInputFiles({
    name: 'invalid-map.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      version: 1, columns: 1, rows: 1, tileWidth: 16, tileHeight: 16, cells: [0],
      atlas: { name: 'tile.png', png: 'https://example.test/not-local.png' },
    })),
  })
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export PNG' })).toBeDisabled()
  expect(fetched).toBe(false)
})

test('imports tiles through distinct horizontal and vertical gutters and margins', async ({ page }) => {
  const bytes = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 2 * 3 + 2 * 16 + 5
    c.height = 2 * 2 + 2 * 16 + 1
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'magenta'; ctx.fillRect(0, 0, c.width, c.height)
    ;['red','lime','blue','yellow'].forEach((color, i) => {
      ctx.fillStyle = color
      ctx.fillRect(3 + (i % 2) * 21, 2 + Math.floor(i / 2) * 17, 16, 16)
    })
    return c.toDataURL().split(',')[1]
  })
  await page.getByText('Atlas import spacing (px)').click()
  for (const [label, value] of [['Horizontal margin', '3'], ['Vertical margin', '2'], ['Horizontal gutter', '5'], ['Vertical gutter', '1']]) {
    await page.getByLabel(label).fill(value)
  }
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'spaced.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') })
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await expect(palette.getByRole('button')).toHaveCount(4)
  await palette.getByRole('button', { name: 'Tile 4', exact: true }).click()
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  const checkPaint = () => canvas.evaluate(element => {
    const data = (element as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 16, 16).data
    return data.every((v, i) => v === (i % 4 === 2 ? 0 : 255))
  })
  await expect.poll(checkPaint).toBe(true)
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const project = await readFile((await (await pending).path())!)
  const atlas = Buffer.from(JSON.parse(project.toString()).atlas.png, 'base64')
  expect([atlas.readUInt32BE(16), atlas.readUInt32BE(20)]).toEqual([32,32])
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: project })
  await expect.poll(checkPaint).toBe(true)
})
