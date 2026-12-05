import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

type Paint = [string, number, number, number, number]

/** Draws rectangles ([color, x, y, w, h]) on a transparent canvas and returns PNG bytes. */
async function png(page: Page, width: number, height: number, paints: Paint[]) {
  const base64 = await page.evaluate(({ width, height, paints }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    for (const [color, x, y, w, h] of paints) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, paints })
  return Buffer.from(base64, 'base64')
}

/** Reads RGBA pixels at the given points from an <img> on the page or from PNG bytes. */
async function pixels(page: Page, source: { selector: string } | { bytes: number[] }, points: [number, number][]) {
  return page.evaluate(async ({ source, points }) => {
    const blob = 'bytes' in source
      ? new Blob([new Uint8Array(source.bytes)], { type: 'image/png' })
      : await (await fetch((document.querySelector(source.selector) as HTMLImageElement).src)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data])
  }, { source, points })
}

async function attachMain(page: Page, name: string, bytes: Buffer) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: bytes })
  await expect(page.getByText(name, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
})

test('warns about edge risk, adds and undoes padding, and edits placement with keys and handles', async ({ page }) => {
  await attachMain(page, 'block.png', await png(page, 64, 64, [['red', 0, 0, 64, 64]]))
  await page.getByText('Motion padding and placement').click()
  const warning = page.getByText('The subject is close to the top, right, bottom, left edge(s) and may be clipped during motion. Add canvas padding first.')
  await expect(warning).toBeVisible()
  await expect(page.getByText(/Expand to 128 × 128 px/)).toBeVisible()
  const left = page.getByRole('spinbutton', { name: 'Left', exact: true })
  await page.getByRole('button', { name: 'Add padding' }).click()
  await expect(left).toHaveValue('16')
  await expect(page.getByRole('spinbutton', { name: 'Bottom', exact: true })).toHaveValue('16')
  await page.getByRole('button', { name: 'Undo padding' }).click()
  await expect(left).toHaveValue('0')
  await expect(warning).toBeVisible()
  await page.getByRole('button', { name: 'Don’t remind me' }).click()
  await expect(warning).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('frameronin-sequence-padding-reminder'))).toBe('off')

  await page.getByRole('button', { name: 'Preview pose canvases' }).click()
  await expect(page.getByText('64 × 64 · #00ffff')).toBeVisible()
  await page.getByRole('group', { name: 'Move image' }).click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByRole('spinbutton', { name: 'Horizontal offset', exact: true })).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'Vertical offset', exact: true })).toHaveValue('10')
  await expect(page.getByText('128 × 128 · #00ffff')).toBeVisible()
  const handle = page.getByRole('button', { name: /Drag the left handle outward/ })
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 32, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(left).toHaveValue('16')
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await expect(left).toHaveValue('8')
  await expect(page.getByRole('spinbutton', { name: 'Horizontal offset', exact: true })).toHaveValue('1')
  await page.getByRole('checkbox', { name: 'Alignment grid (32px)' }).check()
  await expect(page.getByTestId('pose-grid')).toBeAttached()
})

test('scales the source, removes the reference backdrop and builds a solid named-colour canvas', async ({ page }) => {
  // White backdrop, red body with a 6×6 enclosed hole (removed) and a 2×2 eye highlight (kept).
  const reference = await png(page, 24, 24, [['white', 0, 0, 24, 24], ['red', 4, 4, 16, 16], ['white', 8, 8, 6, 6], ['white', 16, 6, 2, 2]])
  await attachMain(page, 'body.png', reference)
  await page.getByText('Motion padding and placement').click()
  await page.getByLabel('Background', { exact: true }).selectOption('transparent')
  await page.getByRole('button', { name: 'Preview pose canvases' }).click()
  const img = { selector: 'img[alt="First frame"]' }
  await expect(page.getByText('64 × 64 · transparent')).toBeVisible()
  const probes: [number, number][] = [[20, 20], [30, 30], [36, 26], [25, 25]]
  expect(await pixels(page, img, probes)).toEqual([[255, 255, 255, 255], [255, 255, 255, 255], [255, 255, 255, 255], [255, 0, 0, 255]])

  await page.getByRole('checkbox', { name: 'Remove background' }).check()
  const interior = page.getByRole('spinbutton', { name: 'Minimum enclosed-background pixels' })
  await interior.fill('20')
  await interior.blur()
  await expect.poll(() => pixels(page, img, probes)).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [255, 255, 255, 255], [255, 0, 0, 255]])

  const scale = page.getByRole('spinbutton', { name: 'Source image scale' })
  await scale.fill('2')
  await scale.blur()
  // 48 px source centred at x = y = 8; probes map back to the 24 px reference at half scale.
  await expect.poll(() => pixels(page, img, [[15, 15], [16, 16], [41, 21]])).toEqual([[0, 0, 0, 0], [255, 0, 0, 255], [255, 255, 255, 255]])

  await page.getByRole('button', { name: 'Remove reference' }).click()
  await page.getByRole('checkbox', { name: 'Solid color canvas' }).check()
  const width = page.getByRole('spinbutton', { name: 'Canvas width' })
  await width.fill('100')
  await width.blur()
  await page.getByLabel('Background', { exact: true }).selectOption({ label: 'Green' })
  await expect(page.getByText('128 × 128 · #00ff00')).toBeVisible()
  await expect.poll(() => pixels(page, img, [[0, 0], [127, 127]])).toEqual([[0, 255, 0, 255], [0, 255, 0, 255]])
  await page.getByLabel('Motion', { exact: true }).fill('A glowing rune pulses')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  await expect(dialog.getByText('solid-canvas.png', { exact: false })).toBeVisible()
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Reference 1 is a blank canvas that fixes the frame size and backdrop colour\.[\s\S]*Endpoint canvases are 128×128 px with #00ff00 background/)
})

test('auto-processes a result, keeps the original and sends frames back as references', async ({ page }) => {
  await page.getByLabel('Frames', { exact: true }).fill('2')
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByRole('option', { name: '2 columns × 1 rows', exact: true }).click()
  // Green backdrop; cell 1 has a green-spill pixel and an isolated speck; cell 2 has an isolated speck.
  const sheet = await png(page, 16, 8, [
    ['#00ff00', 0, 0, 16, 8], ['red', 2, 2, 4, 4], ['rgb(40,245,40)', 6, 3, 1, 1], ['rgb(102,153,0)', 1, 6, 1, 1],
    ['red', 10, 2, 4, 4], ['yellow', 15, 7, 1, 1],
  ])
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'swing.png', mimeType: 'image/png', buffer: sheet })
  await page.getByRole('button', { name: 'Auto Process' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Processing complete.' })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  const first = [...await zip.file('frame_0001.png')!.async('uint8array')]
  const second = [...await zip.file('frame_0002.png')!.async('uint8array')]
  expect(await pixels(page, { bytes: first }, [[0, 0], [3, 3], [1, 6]]))
    .toEqual([[0, 0, 0, 0], [255, 0, 0, 255], [0, 0, 0, 0]])
  // The shared edge clean-up despills the green fringe pixel toward the red interior and keeps it opaque.
  const [[r, g, b, a]] = await pixels(page, { bytes: first }, [[6, 3]])
  expect(a).toBe(255)
  expect(r).toBeGreaterThan(g + 40)
  expect(r).toBeGreaterThan(b + 40)
  expect(await pixels(page, { bytes: second }, [[7, 7], [2, 2], [0, 0]]))
    .toEqual([[0, 0, 0, 0], [255, 0, 0, 255], [0, 0, 0, 0]])
  const original = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download original sheet' }).click()
  expect(await readFile(await (await original).path())).toEqual(sheet)

  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await page.getByLabel('Reference slot').selectOption('start')
  await page.getByRole('button', { name: 'Use as reference' }).click()
  await expect(page.getByText('result-frame-2.png', { exact: true })).toBeVisible()
  await expect(page.getByText('Result frame loaded as a reference.', { exact: false })).toBeVisible()

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Character Reskin' }).click()
  await expect(page.getByText('The current result is now the motion reference. Upload the new character reference.')).toBeVisible()
  await expect(page.getByText('result-frame-2.png', { exact: true })).toHaveCount(0)
  await (await chooser).setFiles({ name: 'new-hero.png', mimeType: 'image/png', buffer: await png(page, 8, 8, [['blue', 0, 0, 8, 8]]) })
  await expect(page.getByText('new-hero.png', { exact: true })).toBeVisible()
  await expect(page.getByText('result-motion.gif', { exact: true })).toBeVisible()
  await expect(page.getByText('GIF: 2 frames. Frame count set to 2; you can change it below.')).toBeVisible()
})

test('pre-processing keeps edges near the subject according to hard-edge protection and snaps to the pixel grid', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/lib/sequencePreprocess.ts'
    const { removeReferenceBackground, alignToPixelGrid, defaultPreprocess } = await import(path)
    // A white strip with a light-grey outline pixel touching the red subject.
    const strip = new ImageData(5, 3)
    for (let p = 0; p < 15; p++) strip.data.set([255, 255, 255, 255], p * 4)
    strip.data.set([220, 220, 220, 255], (5 + 2) * 4)
    strip.data.set([255, 0, 0, 255], (5 + 3) * 4)
    const alpha = (mode: string) => removeReferenceBackground(strip, { ...defaultPreprocess, removeBackground: true, tolerance: 70, edgeProtection: mode }).data[(5 + 2) * 4 + 3]
    // A 2× checkerboard with one off-colour pixel inside the first block.
    const board = new ImageData(8, 8)
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const dark = (Math.floor(x / 2) + Math.floor(y / 2)) % 2
      board.data.set(dark ? [20, 20, 20, 255] : [230, 230, 230, 255], (y * 8 + x) * 4)
    }
    board.data.set([180, 180, 180, 255], (1 * 8 + 1) * 4)
    const aligned = alignToPixelGrid(board)
    return { off: alpha('off'), light: alpha('light'), strong: alpha('strong'), snapped: [...aligned.data.slice((1 * 8 + 1) * 4, (1 * 8 + 1) * 4 + 4)] }
  })
  expect(result).toEqual({ off: 0, light: 255, strong: 255, snapped: [230, 230, 230, 255] })
})

test('effect-template results keep Auto Process but hide the reference and reskin actions', async ({ page }) => {
  await page.getByRole('button', { name: /Back to home/i }).click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  await page.getByRole('button', { name: 'Enter Free Sequence', exact: true }).click()
  await expect(page.getByText('Amber shockwave', { exact: true }).first()).toBeVisible()
  // The Amber shockwave template is 4 × 3 cells of 64 × 64 px.
  const sheet = await png(page, 256, 192, [['#00ff00', 0, 0, 256, 192], ['red', 8, 8, 16, 16]])
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'amber.png', mimeType: 'image/png', buffer: sheet })
  await expect(page.getByRole('button', { name: 'Auto Process' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use as reference' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Character Reskin' })).toHaveCount(0)
  await expect(page.getByLabel('Reference slot')).toHaveCount(0)
})
