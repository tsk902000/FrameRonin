import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

async function home(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function ronin(page: Page, tool: RegExp) {
  await home(page)
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: tool }).click()
}

async function canvasPng(page: Page, width: number, height: number, cells = false) {
  return Buffer.from(await page.evaluate(([w, h, grid]) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    if (grid) {
      // 16 px cells kept clear of the bottom-right corner, where watermark removal works.
      for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) {
        ctx.fillStyle = ['#d02020', '#20a020', '#2020d0'][(x + y) % 3]!
        ctx.fillRect(x * 16, y * 16, 16, 16)
      }
    } else {
      ctx.fillStyle = '#3366cc'
      ctx.fillRect(0, 0, w / 2, h / 2)
    }
    return c.toDataURL().split(',')[1]
  }, [width, height, cells] as const), 'base64')
}

test('Large Image Splitter caps 400 tiles, renders a slice gallery and zips plain tiles', async ({ page }) => {
  await ronin(page, /Large Map Split/)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'world.png', mimeType: 'image/png', buffer: await canvasPng(page, 40, 20) })
  await expect(page.getByText('Default 15%, the same overlap Map Stitch uses.')).toBeVisible()
  const rows = page.getByLabel('Rows', { exact: true })
  const cols = page.getByLabel('Columns', { exact: true })
  await cols.fill('25')
  await cols.press('Tab')
  await rows.fill('20')
  await rows.press('Tab')
  await expect(page.getByRole('alert')).toHaveText('At most 400 tiles per split. Reduce the rows or columns.')
  await expect(page.getByRole('button', { name: 'Download Map Stitch project' })).toBeDisabled()
  await cols.fill('2')
  await cols.press('Tab')
  await rows.fill('2')
  await rows.press('Tab')
  await page.getByRole('button', { name: /Generate slices/ }).click()
  await expect(page.getByTestId('split-summary')).toHaveText(/^4 tiles · first tile \d+ × \d+ px · /)
  await expect(page.getByRole('img', { name: 'r2 c2' })).toBeVisible()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download image ZIP/ }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('world_tiles.zip')
  const zip = await JSZip.loadAsync(await readFile((await file.path())!))
  expect(Object.keys(zip.files).sort()).toEqual(['tile_r1_c1.png', 'tile_r1_c2.png', 'tile_r2_c1.png', 'tile_r2_c2.png'])
  const overlap = page.getByLabel('Overlap (%)', { exact: true })
  await overlap.fill('30')
  await overlap.press('Tab')
  await expect(page.getByText('Parameters changed. Generate the slices again.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Download image ZIP/ })).toBeDisabled()
})

test('Unify Size clears every loaded image with one button', async ({ page }) => {
  await ronin(page, /Unify Size/)
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: await canvasPng(page, 8, 6) },
    { name: 'b.png', mimeType: 'image/png', buffer: await canvasPng(page, 4, 10) },
  ])
  const clear = page.getByRole('button', { name: /Clear images/ })
  await expect(clear).toBeVisible()
  await clear.click()
  await expect(clear).toHaveCount(0)
  await expect(page.getByText('a.png')).toHaveCount(0)
})

test('One image all actions (advanced) mattes, reduces to one pixel per cell and trims 4 px', async ({ page }) => {
  await home(page)
  await page.keyboard.press('v')
  await page.getByText('Normal', { exact: true }).click()
  await page.locator('main input[type=file]').first().setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await canvasPng(page, 256, 256, true) })
  await page.getByRole('button', { name: 'One image all actions (advanced)' }).click()
  await expect(page.getByText('Advanced all-actions processing finished')).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: /\bDownload$/ }).click()
  const saved = await readFile((await (await saving).path())!)
  const pixels = await page.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(3, 3, 1, 1).data[3]]
  }, saved.toString('base64'))
  expect(pixels).toEqual([12, 12, 0, 255])
})
