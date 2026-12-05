import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function decode(page: Page, png: Buffer) {
  return page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const colors = new Set<string>()
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) colors.add(data.slice(i, i + 3).join(','))
    return { width: canvas.width, height: canvas.height, colors: colors.size, origin: [...data.slice(0, 4)] }
  }, png.toString('base64'))
}

async function download(page: Page, name: RegExp) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const file = await pending
  return { name: file.suggestedFilename(), data: await readFile((await file.path())!) }
}

test('Pixel Engine re-runs live, keeps both panes in sync and exports optimized and 1 px per cell PNGs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Pixel Engine/ }).click()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 64, 64)
    for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) {
      ctx.fillStyle = ['#e01010', '#10c010', '#1010e0'][(x + y) % 3]
      ctx.fillRect(x * 8, y * 8, 8, 8)
    }
    return c.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').first().setInputFiles({ name: 'grid.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const status = page.getByRole('status').filter({ hasText: /Cell/ })
  await expect(status).toHaveText('Cell 8px · 8×8 cells · 4 colours')

  const original = page.getByLabel('Original', { exact: true })
  const result = page.getByLabel('Optimized', { exact: true })
  const before = await original.getAttribute('data-zoom')
  const box = (await original.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -200)
  await expect(original).not.toHaveAttribute('data-zoom', before!)
  await expect.poll(async () => [await original.getAttribute('data-zoom'), await original.getAttribute('data-center')])
    .toEqual([await result.getAttribute('data-zoom'), await result.getAttribute('data-center')])

  const gridPixels = () => result.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] === 0 && data[i + 1] === 229 && data[i + 2] === 255) count++
    return count
  })
  expect(await gridPixels()).toBe(0)
  await page.getByRole('checkbox', { name: 'Show grid' }).check()
  await expect.poll(gridPixels).toBeGreaterThan(0)

  await page.getByText('Manual', { exact: true }).click()
  const cell = page.getByRole('spinbutton', { name: 'Cell size' })
  await cell.fill('16')
  await cell.press('Tab')
  await expect(status).toHaveText(/^Cell 16px · 4×4 cells/)
  const colors = page.getByRole('spinbutton', { name: 'Colours', exact: true })
  await colors.fill('2')
  await colors.press('Tab')
  await expect(status).toHaveText('Cell 16px · 4×4 cells · 2 colours')
  const cells = await download(page, /Download 1 px per cell PNG/)
  expect(cells.name).toBe('grid_optimized-1px.png')
  const small = await decode(page, cells.data)
  expect([small.width, small.height, small.colors]).toEqual([4, 4, 2])
  expect(small.origin[3]).toBe(255)

  await page.getByRole('checkbox', { name: /Remove background first/ }).check()
  await expect.poll(async () => (await decode(page, (await download(page, /Download 1 px per cell PNG/)).data)).origin[3]).toBe(0)
  const optimized = await download(page, /Download optimized PNG/)
  expect(optimized.name).toBe('grid_optimized.png')
  const full = await decode(page, optimized.data)
  expect([full.width, full.height, full.origin[3]]).toEqual([64, 64, 0])

  await page.getByRole('button', { name: 'Send to fine editor' }).click()
  await expect(page.getByText('grid_optimized.png', { exact: true }).first()).toBeVisible()
})
