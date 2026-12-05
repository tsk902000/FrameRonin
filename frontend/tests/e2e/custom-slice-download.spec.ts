import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('downloads the selected custom region as its original PNG pixels', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom Slice', { exact: true }).click()
  await page.getByRole('tab', { name: 'Custom regions' }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 2, 2)
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(3, 1, 1, 1)
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').filter({ visible: false }).first().setInputFiles({
    name: 'regions.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  const add = page.getByRole('button', { name: 'Add region' })
  await add.click()
  await add.click()
  const fields = page.getByRole('tabpanel', { name: 'Custom regions' }).getByRole('spinbutton')
  await fields.nth(4).fill('2')
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  await page.getByLabel('Frame index', { exact: true }).fill('2')
  const link = page.getByRole('link', { name: 'Download PNG' })
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  expect(download.suggestedFilename()).toBe('frame_001.png')
  const file = await readFile((await download.path())!)
  const result = await page.evaluate(async data => {
    const blob = await (await fetch('data:image/png;base64,' + data)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { size: [canvas.width, canvas.height], pixels: [...ctx.getImageData(0, 0, 2, 2).data] }
  }, file.toString('base64'))
  expect(result.size).toEqual([2, 2])
  expect(result.pixels).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 255])
})
