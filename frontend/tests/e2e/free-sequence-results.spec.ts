import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

/** Free Sequence result side: colour matte, background suppression, dual versions, auto post-processing, frame picker, session cache and GIF canvas. */

async function enter(page: Page) {
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

/** A 4 × 2 sheet of 8 × 8 cells: `backdrop` everywhere (null = transparent) with a 4 × 4 `sprite` square in each cell. */
function sheet(page: Page, backdrop: number[] | null, sprite: number[], name = 'sheet.png') {
  return page.evaluate(async ([back, front]) => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    if (back) { ctx.fillStyle = `rgb(${back.join(',')})`; ctx.fillRect(0, 0, 32, 16) }
    ctx.fillStyle = `rgb(${front.join(',')})`
    for (let i = 0; i < 8; i++) ctx.fillRect((i % 4) * 8 + 2, Math.floor(i / 4) * 8 + 2, 4, 4)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, [backdrop, sprite] as const).then(data => ({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }))
}

async function importSheets(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles(files)
  await expect(page.getByRole('checkbox', { name: 'Frame 8', exact: true })).toBeVisible()
}

async function decode(page: Page, bytes: Buffer) {
  return page.evaluate(async b64 => {
    const blob = await (await fetch('data:image/png;base64,' + b64)).blob()
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: canvas.width, data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) }
  }, bytes.toString('base64'))
}

async function downloadPng(page: Page) {
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download sequence PNG' }).click()
  const file = await saving
  return { name: file.suggestedFilename(), image: await decode(page, await readFile(await file.path())) }
}

const pixel = (image: { width: number; data: number[] }, x: number, y: number) => image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)
const panel = (page: Page, name: string) => page.getByRole('button', { name: `collapsed ${name}`, exact: true }).click()
const delay = (page: Page) => page.getByRole('spinbutton', { name: 'Duration (ms)' })

async function setDelay(field: Locator, value: string) {
  await field.fill(value)
  await field.press('Tab')
}

test('colour matte keys a clicked colour with a live preview and applies it to every frame', async ({ page }) => {
  await enter(page)
  await importSheets(page, [await sheet(page, [200, 40, 160], [255, 255, 255])])
  await panel(page, 'Colour matte')
  await expect(page.getByLabel('Colour matte preview')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Smoothness' })).toHaveValue('15')
  await page.getByLabel('Original frame (click to pick the key colour)').click({ position: { x: 4, y: 4 } })
  await expect(page.getByText('Key colour #c828a0 picked at 0, 0.')).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Erosion (px)' }).fill('0')
  await page.getByRole('button', { name: 'Apply colour matte' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  const { image } = await downloadPng(page)
  expect(pixel(image, 0, 0)[3], 'picked backdrop removed').toBe(0)
  expect(pixel(image, 27, 11), 'sprite kept').toEqual([255, 255, 255, 255])
})

test('background suppression removes the green cast from an already transparent result', async ({ page }) => {
  await enter(page)
  await importSheets(page, [await sheet(page, null, [100, 200, 100])])
  await panel(page, 'Background colour suppression')
  await page.getByRole('spinbutton', { name: 'Suppression (%)' }).fill('100')
  await page.getByRole('spinbutton', { name: 'Suppression (%)' }).press('Tab')
  await page.getByRole('button', { name: 'Apply background suppression' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  const { image } = await downloadPng(page)
  expect(pixel(image, 3, 3)).toEqual([100, 100, 100, 255])
  expect(pixel(image, 0, 0)[3]).toBe(0)
})

test('automatic post-processing keeps cutout and original versions side by side with their own edits, and the picker continues from any frame', async ({ page }) => {
  await enter(page)
  await page.getByRole('checkbox', { name: 'Automatic post-processing' }).check()
  await importSheets(page, [await sheet(page, [0, 255, 0], [200, 30, 30], 'green.png'), await sheet(page, [0, 0, 255], [240, 220, 40], 'blue.png')])
  await page.getByLabel('Result variant').selectOption({ label: '1. green.png' })
  const cutout = await downloadPng(page)
  expect(cutout.name).toBe('green-auto-sequence.png')
  expect(pixel(cutout.image, 0, 0)[3], 'auto-processed backdrop').toBe(0)
  expect(pixel(cutout.image, 3, 3)).toEqual([200, 30, 30, 255])

  const versions = page.getByRole('radiogroup', { name: 'Result version' })
  await setDelay(delay(page), '300')
  await versions.getByText('Original background', { exact: true }).click()
  // The original version opens in the cutout's order and timing, then is edited on its own.
  await expect(page.getByRole('button', { name: 'Download sequence PNG' })).toBeVisible()
  const original = await downloadPng(page)
  expect(original.name).toBe('green-sequence.png')
  expect(pixel(original.image, 0, 0)).toEqual([0, 255, 0, 255])
  await expect(delay(page)).toHaveValue('300')
  await setDelay(delay(page), '250')
  await versions.getByText('Cutout', { exact: true }).click()
  await expect(delay(page)).toHaveValue('300')
  await setDelay(delay(page), '320')
  await versions.getByText('Original background', { exact: true }).click()
  await expect(delay(page)).toHaveValue('250')
  await versions.getByText('Cutout', { exact: true }).click()
  await expect(delay(page)).toHaveValue('320')

  await page.getByRole('button', { name: 'Pick a frame…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Continue from a frame' })
  await dialog.getByRole('combobox', { name: 'Result' }).click()
  await page.getByTitle('2. blue.png').click()
  await dialog.getByText('Original background', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Frame 3', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Frame 3', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Use this frame' }).click()
  await expect(page.getByText('Result frame loaded as a reference.')).toBeVisible()
  await expect(page.getByText('result-frame-3.png')).toBeVisible()
})

async function sessionDraft(page: Page) {
  return page.evaluate(() => new Promise<unknown>(resolve => {
    const request = indexedDB.open('frameronin-sequence-session')
    request.onsuccess = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('draft')) { db.close(); resolve(null); return }
      const get = db.transaction('draft').objectStore('draft').get('current')
      get.onsuccess = () => { resolve(get.result?.fields?.description ?? null); db.close() }
    }
    request.onerror = () => resolve(null)
  }))
}

test('caches results, frame edits, layout and the form, restores them after a reload and clears the cache', async ({ page }) => {
  await enter(page)
  await page.getByLabel('Motion', { exact: true }).fill('Lantern swing')
  await importSheets(page, [await sheet(page, [0, 0, 0], [255, 200, 0], 'lantern.png')])
  await page.getByLabel('Export columns').fill('3')
  await page.getByLabel('Export columns').press('Tab')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await setDelay(delay(page), '270')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('4')
  await page.getByRole('button', { name: 'Remove frame' }).click()
  await expect(page.getByText('1 cached result (')).toBeVisible()
  await expect.poll(() => sessionDraft(page)).toBe('Lantern swing')

  await enter(page)
  await expect(page.getByText('Restored 1 cached result from your last session.')).toBeVisible()
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue('Lantern swing')
  await expect(page.getByRole('checkbox', { name: /^Frame \d+$/ })).toHaveCount(7)
  await expect(page.getByLabel('Export columns')).toHaveValue('3')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await expect(delay(page)).toHaveValue('270')

  await page.getByRole('button', { name: 'Clear result cache' }).click()
  await expect(page.getByText('0 cached results (0.0 MB).')).toBeVisible()
  await enter(page)
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue('')
  await expect(page.getByText(/^Restored \d+ cached result/)).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Frame 1', exact: true })).toHaveCount(0)
})

/** A three-frame 40 × 40 GIF whose red 6 × 6 square moves diagonally on a transparent background. */
function motionGif(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/lib/sequenceFrames.ts'
    const { encodeSequenceGif } = await import(path)
    const frames = [10, 12, 14].map(offset => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 40
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'rgb(255,0,0)'
      ctx.fillRect(offset, offset, 6, 6)
      return { canvas, delay: 100 }
    })
    const { blob } = encodeSequenceGif(frames, 0, { exactColors: true })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    bytes.forEach(byte => { text += String.fromCharCode(byte) })
    return btoa(text)
  }).then(data => ({ name: 'move.gif', mimeType: 'image/gif', buffer: Buffer.from(data, 'base64') }))
}

function reference(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 80
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(20,120,220)'
    ctx.fillRect(0, 0, 80, 80)
    return canvas.toDataURL('image/png').split(',')[1]!
  }).then(data => ({ name: 'hero.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }))
}

test('fits the GIF canvas to 32 px steps, adjusts edges with undo and warns when the main image does not fit', async ({ page }) => {
  await enter(page)
  await page.getByLabel('Motion reference GIF').setInputFiles(await motionGif(page))
  const tools = page.getByRole('group', { name: 'GIF canvas' })
  await expect(tools.getByText('GIF canvas: 40 × 40 px')).toBeVisible()
  await tools.getByRole('button', { name: 'Fit canvas' }).click()
  await expect(tools.getByText('GIF canvas: 32 × 32 px')).toBeVisible()
  await tools.getByRole('button', { name: 'Expand Right edge by 32 px' }).click()
  await expect(tools.getByText('GIF canvas: 64 × 32 px')).toBeVisible()
  await tools.getByRole('button', { name: 'Undo canvas edit' }).click()
  await expect(tools.getByText('GIF canvas: 32 × 32 px')).toBeVisible()
  await tools.getByRole('button', { name: 'Crop Top edge by 32 px' }).click()
  await expect(tools.getByText('A side cannot be smaller than 32 px.')).toBeVisible()

  await page.getByLabel('Choose reference image').setInputFiles(await reference(page))
  await page.getByRole('checkbox', { name: 'Image size' }).uncheck()
  await expect(tools.getByText('Generation size: 32 × 32 px')).toBeVisible()
  await expect(tools.getByText('The main image (80 × 80 px) does not fit the 32 × 32 px GIF canvas.', { exact: false })).toBeVisible()
  await tools.getByRole('button', { name: 'Expand to fit image' }).click()
  await expect(tools.getByText('Generation size: 96 × 96 px')).toBeVisible()
  await expect(tools.getByText(/does not fit the/)).toHaveCount(0)
})
