import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { parseGIF } from 'gifuct-js'

async function sheet(page: Page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 32
    const ctx = c.getContext('2d')!
    for (let i = 0; i < 22; i++) {
      const color = i <= 2 ? 0 : i
      ctx.fillStyle = `hsl(${color * 15}, 80%, 50%)`
      ctx.fillRect((i % 6) * 8 + 2, Math.floor(i / 6) * 8 + 2, 4, 4)
    }
    return c.toDataURL().split(',')[1]
  })
}

async function save(page: Page, name: string) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  const file = await pending
  return { name: file.suggestedFilename(), data: await readFile((await file.path())!) }
}

test('Sheet Pro detects the grid, cleans frames, adjusts the combined sheet and scales GIF export', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Sheet Pro/ }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'walk.png', mimeType: 'image/png', buffer: Buffer.from(await sheet(page), 'base64') })
  const count = page.getByTestId('sheet-pro-selected-count')
  await expect(count).toHaveText('6 / 32 frames selected')

  await page.getByRole('combobox', { name: 'Presets (columns × rows)' }).click()
  await page.getByTitle('6 × 9', { exact: true }).click()
  await expect(count).toHaveText('6 / 54 frames selected')
  await page.getByRole('button', { name: /Auto-detect columns × rows/ }).click()
  await expect(page.getByText('Detected 6 columns × 4 rows')).toBeVisible()
  await expect(count).toHaveText('6 / 24 frames selected')
  await page.getByTitle('Select row').first().click()
  await expect(count).toHaveText('0 / 24 frames selected')
  await page.getByRole('button', { name: 'Delete unselected frames' }).click()
  await expect(page.getByText('No frames are selected, so nothing was deleted. Select the frames to keep first.')).toBeVisible()
  await expect(count).toHaveText('0 / 24 frames selected')

  await page.getByRole('button', { name: 'Select all frames' }).click()
  await expect(count).toHaveText('24 / 24 frames selected')
  await page.getByRole('button', { name: 'Exclude blank frames' }).click()
  await expect(page.getByText('Unchecked 2 blank frame(s)')).toBeVisible()
  await expect(count).toHaveText('22 / 24 frames selected')
  await page.getByRole('button', { name: 'Delete identical frames' }).click()
  await expect(page.getByText('Deleted 2 identical frame(s)')).toBeVisible()
  await expect(count).toHaveText('20 / 22 frames selected')
  await page.getByRole('button', { name: 'Delete unselected frames' }).click()
  await expect(page.getByText('Deleted 2 unselected frame(s)')).toBeVisible()
  await expect(count).toHaveText('20 / 20 frames selected')
  await page.getByRole('button', { name: 'Delete blank frames' }).click()
  await expect(page.getByText('No blank frames found')).toBeVisible()

  const display = page.locator('.sprite-adjust-anim-display')
  await page.getByRole('switch', { name: 'HD mode' }).click()
  await expect(page.getByTestId('sheet-preview-zoom')).toHaveText('1×')
  await display.hover()
  await page.mouse.wheel(0, -100)
  await expect(page.getByTestId('sheet-preview-zoom')).toHaveText('2×')

  const scale = page.getByRole('spinbutton', { name: 'GIF scale' })
  await scale.fill('3')
  await scale.press('Tab')
  const gif = await save(page, 'Export GIF')
  const parsed = parseGIF(gif.data.buffer.slice(gif.data.byteOffset, gif.data.byteOffset + gif.data.byteLength) as ArrayBuffer)
  expect([parsed.lsd.width, parsed.lsd.height]).toEqual([24, 24])

  await page.getByRole('button', { name: 'Recombine', exact: true }).click()
  const size = page.getByTestId('sheet-pro-recombined-size')
  await expect(size).toHaveText('Result 48 × 32 px')
  const edge = (side: string) => page.getByRole('spinbutton', { name: 'Combined sheet crop / expand ' + side })
  await edge('Top').fill('2')
  await edge('Top').press('Tab')
  await edge('Left').fill('-3')
  await edge('Left').press('Tab')
  await expect(size).toHaveText('Result 51 × 30 px')
  await edge('Bottom').fill('40')
  await edge('Bottom').press('Tab')
  await expect(page.getByText('Edge values out of range: the crop cannot remove the whole sheet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'download Download', exact: true })).toBeDisabled()
  await edge('Bottom').fill('0')
  await edge('Bottom').press('Tab')
  await expect(size).toHaveText('Result 51 × 30 px')
  const combined = await save(page, 'download Download')
  expect(combined.name).toBe('recombined_6x4_8x8_51x30.png')
  const pixels = await page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ctx.getImageData(1, 5, 1, 1).data[3], ctx.getImageData(5, 0, 1, 1).data[3]]
  }, combined.data.toString('base64'))
  expect(pixels).toEqual([51, 30, 0, 255])
  await page.getByRole('button', { name: 'inbox Add to stash', exact: true }).click()
  await expect(page.getByText('Added to stash')).toBeVisible()
})
