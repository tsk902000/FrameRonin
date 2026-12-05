import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { decompressFrames, parseGIF } from 'gifuct-js'
import { expect, test, type Locator, type Page } from '@playwright/test'

type Paint = [string, number, number, number, number]

async function png(page: Page, width: number, height: number, paints: Paint[]) {
  return Buffer.from(await page.evaluate(({ width, height, paints }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    for (const [color, x, y, w, h] of paints) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, paints }), 'base64')
}

async function download(page: Page, button: Locator) {
  const saving = page.waitForEvent('download')
  await button.click()
  return readFile(await (await saving).path())
}

async function choose(page: Page, button: string, name: string, bytes: Buffer) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: button }).click()
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: bytes })
  await expect(page.getByText(name, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
})

test('GIF download keeps exact colours up to 255 per frame and reports frames it had to reduce', async ({ page }) => {
  // 4 × 2 cells of 16 px: cell 1 holds 256 distinct colours, the rest two shades that share one RGB565 bucket.
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    const pixels = ctx.createImageData(64, 32)
    for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
      const first = x < 16 && y < 16
      pixels.data.set(first ? [y * 16 + x, 255 - x, y, 255] : [x % 2 ? 103 : 100, 50, 50, 255], (y * 64 + x) * 4)
    }
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'shades.png', mimeType: 'image/png', buffer: sheet })
  const exact = page.getByRole('checkbox', { name: 'Keep original colours in GIF' })
  await expect(exact).toBeChecked()
  const gifButton = page.getByRole('button', { name: 'Download animated GIF' })
  const decode = (bytes: Buffer) => decompressFrames(parseGIF(Uint8Array.from(bytes).buffer), true)
  const frames = decode(await download(page, gifButton))
  expect(frames).toHaveLength(8)
  expect(Array.from(frames[1].patch.slice(0, 8))).toEqual([100, 50, 50, 255, 103, 50, 50, 255])
  await expect(page.getByText('1 of 8 GIF frames have more than 255 colours and were reduced to 255.', { exact: false })).toBeVisible()

  await exact.uncheck()
  expect(await page.evaluate(() => localStorage.getItem('frameronin-sequence-exact-gif'))).toBe('off')
  const reduced = decode(await download(page, gifButton))
  // The default quantizer merges the two shades into one entry.
  expect(Array.from(reduced[1].patch.slice(0, 3))).toEqual(Array.from(reduced[1].patch.slice(4, 7)))
  await expect(page.getByText(/GIF frames have more than 255 colours/)).toHaveCount(0)
})

test('negative padding crops, reference width applies, the last frame moves on its own and the archive keeps references', async ({ page }) => {
  const first = await png(page, 32, 24, [['red', 0, 0, 32, 24]])
  const last = await png(page, 32, 24, [['blue', 0, 0, 32, 24]])
  await choose(page, 'Choose first-frame reference', 'first.png', first)
  await choose(page, 'Choose last-frame reference', 'last.png', last)
  await page.getByText('Motion padding and placement').click()
  await page.getByLabel('Background', { exact: true }).selectOption('transparent')
  const exact = page.getByRole('checkbox', { name: 'Exact canvas size (no 64 px square)' })
  await expect(exact).not.toBeChecked()
  const left = page.getByRole('spinbutton', { name: 'Left', exact: true })
  await left.fill('-8')
  await left.blur()
  await expect(exact).toBeChecked()
  await page.getByRole('button', { name: 'Preview pose canvases' }).click()
  await expect(page.getByText('24 × 24 · transparent')).toBeVisible()

  await page.getByRole('spinbutton', { name: 'Reference width' }).fill('40')
  await page.getByRole('button', { name: 'Apply size' }).click()
  await expect(left).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Right', exact: true })).toHaveValue('4')
  await expect(page.getByText('40 × 24 · transparent')).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Reference width' }).fill('20')
  await page.getByRole('button', { name: 'Apply size' }).click()
  await expect(left).toHaveValue('-6')
  await expect(page.getByText('20 × 24 · transparent')).toBeVisible()

  const endX = page.getByRole('spinbutton', { name: 'Last-frame horizontal offset' })
  await endX.fill('3')
  await endX.blur()
  // Both subjects must fit, so the canvas grows by twice the travel.
  await expect(page.getByText('26 × 24 · transparent')).toBeVisible()
  await page.getByRole('group', { name: 'Move last-frame subject' }).click()
  await page.keyboard.press('ArrowRight')
  await expect(endX).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Horizontal offset', exact: true })).toHaveValue('0')

  await page.getByLabel('Motion', { exact: true }).fill('Dash to the right')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  await expect(dialog.getByLabel('Image description')).toHaveValue(/The last-frame subject sits 4 px horizontally and 0 px vertically/)
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'dash.png', mimeType: 'image/png', buffer: await png(page, 32, 16, [['green', 0, 0, 32, 16]]) })
  await page.getByLabel('Archive name').fill('Dash refs')
  await page.getByRole('button', { name: 'Archive current result' }).click()
  await page.getByRole('button', { name: 'Details Dash refs' }).click()
  const details = page.getByTestId('archive-details')
  await expect(details.getByRole('list', { name: 'Reference images' }).getByRole('listitem')).toHaveText(['First-frame reference', 'Last-frame reference'])
  await expect(details.getByText(/padding L -6 R -6 .* last-frame offset 4, 0 · exact size/)).toBeVisible()
  await details.getByRole('button', { name: 'Back to all results' }).click()

  // Clear both slots and reset the offset, then reopen the archived entry: references and canvas come back.
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Remove reference' }).first().click()
  await endX.fill('0')
  await endX.blur()
  await expect(page.getByText('first.png', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Open Dash refs' }).click()
  await expect(page.getByText('first.png', { exact: true })).toBeVisible()
  await expect(page.getByText('last.png', { exact: true })).toBeVisible()
  await expect(endX).toHaveValue('4')
  await expect(left).toHaveValue('-6')

  const backup = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Export locally' })))
  const manifest = JSON.parse(await backup.file('manifest.json')!.async('string'))
  expect(manifest.version).toBe(2)
  const entry = manifest.entries.find((item: { name: string }) => item.name === 'Dash refs')
  expect(entry.references.map((item: { role: string }) => item.role)).toEqual(['start', 'end'])
  expect(entry.pose.canvas.endOffset).toEqual({ x: 4, y: 0 })
  expect(await backup.file(entry.references[0].path)!.async('nodebuffer')).toEqual(first)

  // A version 2 backup restores the references too, into an emptied archive.
  await page.getByRole('button', { name: 'Clear module cache' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear cache' }).click()
  await expect(page.getByText('No archived results')).toBeVisible()
  const zip = await backup.generateAsync({ type: 'nodebuffer' })
  await page.getByLabel('Import locally').setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: zip })
  await page.getByRole('button', { name: 'Details Dash refs' }).click()
  await expect(page.getByTestId('archive-details').getByRole('list', { name: 'Reference images' }).getByRole('listitem')).toHaveCount(2)
})

test('archive browser filters latest and older results and says when no reference was saved', async ({ page }) => {
  await page.evaluate(async () => {
    const path = '/src/lib/sequenceResultArchive.ts'
    const { saveSequenceResult } = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'))
    const base = { columns: 1, rows: 1, frames: [{ sourceIndex: 0, delay: 100 }], view: { index: 0, columns: 1 },
      output: { grid: 'off', cell: 1, aa: false }, description: '', character: '' }
    await saveSequenceResult({ ...base, name: 'Fresh', original: new File([blob], 'a.png', { type: 'image/png' }), createdAt: Date.now() })
    await saveSequenceResult({ ...base, name: 'Old', original: new File([blob], 'b.png', { type: 'image/png' }), createdAt: Date.now() - 30 * 86_400_000 })
  })
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const list = page.getByRole('list', { name: 'Archived results' })
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await page.getByText('Latest (1)').click()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list).toContainText('Fresh')
  await page.getByText('Older (1)').click()
  await expect(list).toContainText('Old')
  await page.getByRole('button', { name: 'Details Old' }).click()
  await expect(page.getByText('No reference saved')).toBeVisible()
})
