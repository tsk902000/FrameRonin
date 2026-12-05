import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const RED = [255, 0, 0, 255]
const BLUE = [0, 0, 255, 255]

async function sheet(page: Page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 8
    const ctx = c.getContext('2d')!
    const square = (frame: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect((frame % 4) * 4 + 1, Math.floor(frame / 4) * 4 + 1, 2, 2)
    }
    square(0, '#ff0000')
    square(1, '#ff0000')
    square(3, '#0000ff')
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(4, 4, 3, 1)
    ctx.fillRect(5, 5, 1, 2)
    square(6, '#ff0000')
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(12, 4, 1, 1)
    return c.toDataURL().split(',')[1]
  })
}

async function exportSheet(page: Page, mode: string) {
  await page.getByText(mode, { exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download processed sheet/ }).click()
  const file = await pending
  const png = await readFile((await file.path())!)
  const pixels = await page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    return { size: [canvas.width, canvas.height], slots: Array.from({ length: 8 }, (_, i) => at((i % 4) * 4 + 1, Math.floor(i / 4) * 4 + 1)) }
  }, png.toString('base64'))
  return { name: file.suggestedFilename(), ...pixels }
}

test('duplicate frames skip blanks, confirm outline merges and export deduped or pixel-unified sheets', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Find duplicate frames after split/ }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'walk.png', mimeType: 'image/png', buffer: Buffer.from(await sheet(page), 'base64') })
  await page.getByRole('spinbutton').nth(0).fill('4')
  await page.getByRole('spinbutton').nth(1).fill('2')
  await page.getByRole('button', { name: /Find duplicates$/ }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Same outline, different colours')
  await dialog.getByRole('button', { name: 'Only warn' }).click()
  await expect(page.getByText('Skipped 2 blank frame(s): 3, 5', { exact: true })).toBeVisible()
  await expect(page.locator('[data-frame="3"]').getByText('Blank', { exact: true })).toBeVisible()
  await expect(page.getByText('Identical pixels — frame #s: 1, 2, 7', { exact: true })).toBeVisible()
  await expect(page.getByText('Same outline, different colours or pixels — frame #s: 1, 2, 4, 7', { exact: true })).toBeVisible()

  const deduped = await exportSheet(page, 'Deduplicate (remove later frames)')
  expect(deduped.name).toBe('walk_deduped.png')
  expect(deduped.size).toEqual([16, 8])
  expect(deduped.slots[0]).toEqual(RED)
  expect(deduped.slots[1][3]).toBe(0)
  expect(deduped.slots[2]).toEqual(BLUE)
  await expect(page.getByText('Deduplicated sheet ready: kept 6 frame(s), removed 2')).toBeVisible()

  await page.getByText('Copy first frame pixels (keep frame count)', { exact: true }).click()
  await page.getByRole('button', { name: /Download processed sheet/ }).click()
  await expect(page.getByText('No frames need replacing')).toBeVisible()

  await page.getByRole('button', { name: /Find duplicates$/ }).click()
  await dialog.getByRole('button', { name: 'Merge into results' }).click()
  await expect(page.getByText('Same outline, merged by your choice — frame #s: 1, 2, 4, 7', { exact: true })).toBeVisible()
  const unified = await exportSheet(page, 'Copy first frame pixels (keep frame count)')
  expect(unified.name).toBe('walk_unified.png')
  expect(unified.size).toEqual([16, 8])
  expect(unified.slots[3]).toEqual(RED)
  expect(unified.slots[6]).toEqual(RED)
  await expect(page.getByText('Pixel-unified sheet ready: 8 frame(s), replaced 1')).toBeVisible()
  const merged = await exportSheet(page, 'Deduplicate (remove later frames)')
  expect(merged.slots.slice(0, 5).map(pixel => pixel[3] > 0)).toEqual([true, false, false, true, false])
  await expect(page.getByText('Deduplicated sheet ready: kept 5 frame(s), removed 3')).toBeVisible()

  // Editing the grid inputs after analysis must not change how the analysed cells are repacked.
  await page.getByRole('spinbutton').nth(0).fill('8')
  const repacked = await exportSheet(page, 'Deduplicate (remove later frames)')
  expect(repacked.size).toEqual([16, 8])
})
