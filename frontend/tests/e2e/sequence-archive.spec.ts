import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function download(page: Page, button: Locator) {
  const saving = page.waitForEvent('download')
  await button.click()
  return readFile(await (await saving).path())
}

test('reopens the named current variant with its original, selected frames, timing, and prompt history', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  async function enter() {
    await page.goto('/')
    const notice = page.locator('.migration-notice-secondary')
    if (await notice.isVisible()) await notice.click()
    await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  }
  await enter()
  const prompt = 'Lantern swinging in the wind'
  await page.getByLabel('Motion', { exact: true }).fill(prompt)
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const art = await page.evaluate(() => ['red', 'blue'].map(color => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 4
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 8, 4)
    ctx.fillStyle = 'white'
    ctx.fillRect(2, 0, 2, 1)
    return c.toDataURL().split(',')[1]
  }))
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles(art.map((data, i) => ({
    name: 'lantern-' + i + '.png', buffer: Buffer.from(data, 'base64'), mimeType: 'image/png',
  })))
  await expect(page.getByLabel('Result variant')).toContainText('lantern-1.png')
  const frame = page.getByRole('spinbutton', { name: 'Frame', exact: true })
  await frame.fill('2')
  await page.getByRole('button', { name: 'Move earlier' }).click()
  await page.getByRole('spinbutton', { name: 'Duration (ms)' }).fill('270')
  await frame.fill('4')
  await page.getByRole('button', { name: 'Remove frame' }).click()
  await page.getByLabel('Export columns').fill('3')
  const zipButton = page.getByRole('button', { name: 'Download frames and timing (ZIP)' })
  const before = await JSZip.loadAsync(await download(page, zipButton))
  await page.getByLabel('Archive name').fill('Swing edit')
  await page.getByRole('button', { name: 'Archive current result' }).click()
  await expect(page.getByLabel('Archived results')).toHaveValue('Swing edit')
  await enter()
  await page.getByLabel('Prompt history').selectOption(prompt)
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue(prompt)
  await page.getByLabel('Motion', { exact: true }).fill('Another motion')
  await page.getByLabel('Archived results').selectOption('Swing edit')
  await page.getByRole('button', { name: 'Reopen result' }).click()
  await expect(frame).toHaveValue('4')
  await expect(page.getByLabel('Export columns')).toHaveValue('3')
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue(prompt)
  expect(await download(page, page.getByRole('link', { name: 'Download original sheet' }))).toEqual(Buffer.from(art[1], 'base64'))
  const after = await JSZip.loadAsync(await download(page, zipButton))
  const meta = JSON.parse(await after.file('sequence.json')!.async('string'))
  expect(meta.frames).toHaveLength(7)
  expect(meta.frames[0].durationMs).toBe(270)
  expect(meta.columns).toBe(3)
  expect(Object.keys(after.files)).toEqual(Object.keys(before.files))
  for (const file of Object.keys(before.files)) {
    expect(await after.file(file)!.async('nodebuffer')).toEqual(await before.file(file)!.async('nodebuffer'))
  }
})
