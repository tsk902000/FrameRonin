import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

const CELLS = 12
const SCALE = 5

/** Two pixel-art sprites (12×12 logical cells drawn at 5×) on a transparent sheet. */
async function pixelSheet(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(({ cells, scale }) => {
    const side = cells * scale
    const canvas = document.createElement('canvas')
    canvas.width = side * 2 + 20
    canvas.height = side + 10
    const ctx = canvas.getContext('2d')!
    let seed = 7
    const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (const offsetX of [5, side + 15]) {
      for (let y = 0; y < cells; y += 1) {
        for (let x = 0; x < cells; x += 1) {
          ctx.fillStyle = `rgb(${Math.floor(next() * 255)},${Math.floor(next() * 255)},${Math.floor(next() * 255)})`
          ctx.fillRect(offsetX + x * scale, 5 + y * scale, scale, scale)
        }
      }
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { cells: CELLS, scale: SCALE })
  return Buffer.from(base64, 'base64')
}

async function pngSize(page: Page, png: Buffer) {
  return page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  }, png.toString('base64'))
}

async function downloadZip(page: Page): Promise<JSZip> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download scatter ZIP' }).click()])
  return JSZip.loadAsync(await readFile((await download.path())!))
}

test('Scatter Slice runs Perfect Pixel on each detected slice and exports the results', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/ronin-pro?feature=scatterSlice')
  const sheet = await pixelSheet(page)
  await page.locator('main input[type=file]').first().setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: sheet })

  await page.getByRole('checkbox', { name: /Run Perfect Pixel on every slice/ }).check()
  await expect(page.getByTestId('scatter-pp-status')).toHaveText('Auto-detect or add slices first.')
  await page.getByRole('button', { name: 'Auto detect' }).click()

  const previews = page.getByTestId('scatter-pp-preview')
  await expect(previews).toHaveCount(2)
  await expect(page.getByTestId('scatter-pp-status')).toContainText('2 Perfect Pixel preview(s) ready')
  // The detector estimates the cell grid; it must collapse each 5× block to roughly one pixel.
  const caption = (await previews.first().locator('figcaption').textContent()) ?? ''
  const [, cellW, cellH] = /(\d+)×(\d+)/.exec(caption) ?? []
  const cellSize = { width: Number(cellW), height: Number(cellH) }
  expect(cellSize.width).toBeGreaterThanOrEqual(CELLS - 3)
  expect(cellSize.width).toBeLessThanOrEqual(CELLS + 3)

  const zip = await downloadZip(page)
  expect(Object.keys(zip.files).sort()).toEqual(['sprite-001.png', 'sprite-002.png'])
  expect(await pngSize(page, await zip.file('sprite-001.png')!.async('nodebuffer'))).toEqual(cellSize)

  await page.getByRole('combobox', { name: 'Perfect Pixel output size' }).click()
  await page.getByText('Back to the crop size (same aspect)').click()
  await expect(previews.first()).toContainText(`#1 · ${CELLS * SCALE}×${CELLS * SCALE}`)
  await page.getByRole('button', { name: 'Refresh Perfect Pixel previews' }).click()
  await expect(page.getByTestId('scatter-pp-status')).toContainText('2 Perfect Pixel preview(s) ready')

  const matched = await downloadZip(page)
  expect(await pngSize(page, await matched.file('sprite-002.png')!.async('nodebuffer'))).toEqual({ width: CELLS * SCALE, height: CELLS * SCALE })

  await page.getByRole('combobox', { name: 'Perfect Pixel output size' }).click()
  await page.getByText('Detected cell count (default)').click()
  await expect(previews.first()).toContainText(`#1 · ${cellSize.width}×${cellSize.height}`)
  await page.getByRole('checkbox', { name: /Run Perfect Pixel on every slice/ }).uncheck()
  const raw = await downloadZip(page)
  expect(await pngSize(page, await raw.file('sprite-001.png')!.async('nodebuffer'))).toEqual({ width: CELLS * SCALE, height: CELLS * SCALE })
})
