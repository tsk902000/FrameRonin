import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('previews and aligns eleven pose bands to Max cells while keeping the source PNG', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  const original = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 384, 832)
    ctx.fillStyle = '#854322'
    for (let r = 0; r < 11; r++) for (let c = 0; c < 6; c++) ctx.fillRect(c * 64 + 16, 6 + r * 75, 32, 68)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const upload = page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input')
  await upload.setInputFiles({ name: 'max.png', mimeType: 'image/png', buffer: original })
  await page.getByRole('button', { name: 'Align pose rows' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Actual pose rows' })).toHaveValue('11')
  const ranges = page.getByLabel(/Source row ranges/)
  const detected = await ranges.inputValue()
  await ranges.fill('0-120')
  await page.getByRole('button', { name: 'Preview alignment' }).click()
  await expect(page.getByRole('button', { name: 'Use aligned atlas' })).toHaveCount(0)
  await ranges.fill(detected)
  await page.getByRole('button', { name: 'Preview alignment' }).click()
  await page.getByRole('button', { name: 'Use aligned atlas' }).click()
  const originalLink = page.getByRole('link', { name: 'Download atlas before alignment' })
  await expect(originalLink).toBeVisible()
  const originalDownload = page.waitForEvent('download')
  await originalLink.click()
  expect(await readFile(await (await originalDownload).path())).toEqual(original)
  const link = page.getByRole('link', { name: 'Download atlas PNG' })
  const occupied = await link.evaluate(async element => {
    const image = await createImageBitmap(await (await fetch((element as HTMLAnchorElement).href)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return Array.from({ length: 13 }, (_, row) => Array.from({ length: 6 }, (_, col) =>
      ctx.getImageData(col * 64, row * 64, 64, 64).data.some((v, i) => i % 4 === 3 && v > 0)).filter(Boolean).length)
  })
  expect(occupied).toEqual([...Array(11).fill(6), 0, 0])
})
