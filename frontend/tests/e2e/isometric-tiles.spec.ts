import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('projects square tiles in source order with transparent corners, padding and stable sampling', async ({ page }) => {
  await page.goto('/')
  const actual = await page.evaluate(async () => {
    const path = '/src/lib/isometricTiles.ts'
    const { projectTiles, tileLayout }: typeof import('../../src/lib/isometricTiles') = await import(path)
    const source = new ImageData(6, 2)
    for (let y = 0; y < 2; y++) for (let x = 0; x < 6; x++) {
      const tile = Math.floor(x / 2)
      source.data.set([10 + x, 20 + y, tile, tile === 2 ? 128 : 255], (6 * y + x) * 4)
    }
    const nearest = projectTiles(source, 2, 2, 'nearest')
    const linear = projectTiles(source, 2, 2, 'linear')
    const pixel = (image: ImageData, x: number, y: number) =>
      Array.from(image.data.slice((image.width * y + x) * 4, (image.width * y + x) * 4 + 4))
    let rejectedLarge = false
    try { tileLayout(32, 32, 32, 129) } catch { rejectedLarge = true }
    return {
      size: [nearest.width, nearest.height], rejectedLarge,
      samples: [[0,0],[1,0],[0,1],[2,1],[5,0],[1,2],[5,2]].map(([x,y]) => pixel(nearest, x, y)),
      linearTile: pixel(linear, 1, 2),
    }
  })
  expect(actual).toEqual({
    size: [8,4], rejectedLarge: true,
    samples: [[0,0,0,0],[10,20,0,255],[0,0,0,0],[11,21,0,255],[12,20,1,255],[14,20,2,128],[0,0,0,0]],
    linearTile: [14,20,2,128],
  })
})

test('converts an uploaded atlas and exports a transparent PNG through RoninPro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Square to Isometric/ }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f00'
    ctx.fillRect(0,0,4,4)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Source tile atlas', { exact: true }).setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByText(/Both atlas dimensions/)).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Tile side (px)' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Output columns' }).fill('2')
  await page.getByRole('button', { name: 'Convert to diamonds' }).click()
  await expect(page.getByRole('img', { name: 'Square to Isometric' })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: /PNG/i }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('tiles-isometric.png')
  const bytes = await readFile(await download.path())
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([16,4])
  await page.getByRole('spinbutton', { name: 'Tile side (px)' }).fill('3')
  await expect(page.getByRole('button', { name: 'Convert to diamonds' })).toBeDisabled()
  await expect(page.getByRole('link', { name: /PNG/i })).toHaveCount(0)
})

test('keeps a rejected generator result available and retains the original atlas', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Square to Isometric/ }).click()
  const fixture = async (width: number) => Buffer.from(await page.evaluate(w => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = 1
    return canvas.toDataURL().split(',')[1]
  }, width), 'base64')
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: await fixture(32) })
  const source = page.getByRole('img', { name: 'Source tile atlas', exact: true })
  await expect(source).toHaveJSProperty('naturalWidth', 32)
  const rejected = await fixture(8193)
  await page.route('**/api/image-agents', r => r.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', r => r.fulfill({ contentType: 'image/png', body: rejected }))
  await page.getByRole('button', { name: 'Get source from CLI' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('test-isometric-local-connection')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog.getByText(/8192 pixels per side/)).toBeVisible()
  await expect(dialog.getByRole('img', { name: 'Generated image preview' })).toHaveJSProperty('naturalWidth', 8193)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(source).toHaveJSProperty('naturalWidth', 32)
})
