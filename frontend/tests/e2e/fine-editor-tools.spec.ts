import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

type Px = [number, number, number, number]

test.use({ viewport: { width: 1400, height: 1600 } })

async function openFineEditor(page: Page, name: string, pixels: (x: number, y: number) => string | null, w = 16, h = 16) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Quick & detailed processing', { exact: true }).first().click()
  await page.getByText('Fine Edit', { exact: true }).first().click()
  const cells: (string | null)[][] = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => pixels(x, y)))
  const png = await page.evaluate(({ cells, w, h }) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    cells.forEach((row, y) => row.forEach((col, x) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1) } }))
    return c.toDataURL().split(',')[1]!
  }, { cells, w, h })
  await page.locator('input[type=file][accept*=".png"]').first().setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByTestId('fine-replace-strip')).toContainText(name)
  await expect(page.getByTestId('fine-editor-layers')).toBeVisible()
}

async function pointAt(page: Page, x: number, y: number) {
  const canvas = page.getByTestId('fine-editor-canvas')
  const box = (await canvas.boundingBox())!
  const size = await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])
  return { x: box.x + ((x + 0.5) * box.width) / size[0]!, y: box.y + ((y + 0.5) * box.height) / size[1]! }
}

async function click(page: Page, x: number, y: number) {
  const p = await pointAt(page, x, y)
  await page.mouse.click(p.x, p.y)
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await pointAt(page, ...from)
  const b = await pointAt(page, ...to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2)
  await page.mouse.move(b.x, b.y)
  await page.mouse.up()
}

async function pixel(page: Page, x: number, y: number): Promise<Px> {
  return page.getByTestId('fine-editor-canvas').evaluate((c: HTMLCanvasElement, [px, py]) => [...c.getContext('2d')!.getImageData(px!, py!, 1, 1).data] as Px, [x, y])
}

async function exported(page: Page): Promise<{ width: number; height: number; at: (x: number, y: number) => Px }> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'download Download', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('fine-edited.png')
  const b64 = (await readFile(await file.path())).toString('base64')
  const decoded = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob(), { premultiplyAlpha: 'none' })
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, data: [...ctx.getImageData(0, 0, bitmap.width, bitmap.height).data] }
  }, b64)
  return { width: decoded.width, height: decoded.height, at: (x, y) => decoded.data.slice((y * decoded.width + x) * 4, (y * decoded.width + x) * 4 + 4) as Px }
}

const RED: Px = [255, 0, 0, 255]
const BLUE: Px = [0, 0, 255, 255]
const BLACK: Px = [0, 0, 0, 255]
const CLEAR: Px = [0, 0, 0, 0]

test('fine editor draw tools, shortcuts, undo / redo and eyedropper', async ({ page }) => {
  await openFineEditor(page, 'pixel.png', (x, y) => (y >= 12 ? null : x < 8 ? '#ff0000' : '#0000ff'))
  await page.keyboard.press('g')
  await expect(page.getByRole('button', { name: 'Fill', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await click(page, 1, 1)
  await expect.poll(() => pixel(page, 1, 1)).toEqual(BLACK)
  expect(await pixel(page, 9, 1)).toEqual(BLUE)
  await page.keyboard.press('Control+z')
  await expect.poll(() => pixel(page, 1, 1)).toEqual(RED)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(() => pixel(page, 5, 10)).toEqual(BLACK)
  await page.keyboard.press('Control+z')

  await page.keyboard.press('l')
  for (let i = 0; i < 3; i++) await page.keyboard.press('[')
  await expect(page.getByText('Line width: 1')).toBeVisible()
  await drag(page, [0, 13], [7, 13])
  await expect.poll(() => pixel(page, 3, 13)).toEqual(BLACK)
  expect(await pixel(page, 3, 14)).toEqual(CLEAR)

  await page.keyboard.press('u')
  await page.getByLabel('Filled shape').check()
  await drag(page, [9, 13], [11, 15])
  await expect.poll(() => pixel(page, 10, 14)).toEqual(BLACK)
  expect(await pixel(page, 12, 14)).toEqual(CLEAR)
  await page.keyboard.press('Shift+U')
  await expect(page.getByRole('button', { name: 'Ellipse', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('i')
  await click(page, 9, 1)
  await expect(page.getByRole('button', { name: 'Brush', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('g')
  await click(page, 1, 1)
  await expect.poll(() => pixel(page, 1, 1)).toEqual(BLUE)
  const out = await exported(page)
  expect([out.width, out.height]).toEqual([16, 16])
  expect(out.at(1, 1)).toEqual(BLUE)
  expect(out.at(3, 13)).toEqual(BLACK)
  expect(out.at(3, 14)).toEqual(CLEAR)
})

test('magic eraser whole-image mode and crosshair cutout', async ({ page }) => {
  const reds = new Set(['2,2', '10,10', '13,3'])
  await openFineEditor(page, 'dots.png', (x, y) => (reds.has(`${x},${y}`) ? '#ff0000' : '#ffffff'))
  await page.keyboard.press('s')
  await click(page, 2, 2)
  await expect.poll(() => pixel(page, 2, 2)).toEqual(CLEAR)
  expect(await pixel(page, 10, 10)).toEqual(RED)
  await page.keyboard.press('Control+z')
  await page.getByLabel('Whole image').check()
  await click(page, 2, 2)
  await expect.poll(() => pixel(page, 10, 10)).toEqual(CLEAR)
  expect(await pixel(page, 13, 3)).toEqual(CLEAR)
  expect((await pixel(page, 0, 0))[3]).toBe(255)
  await page.keyboard.press('Control+z')
  await page.getByLabel('Whole image').uncheck()
  await page.getByRole('button', { name: 'Crosshair cutout' }).click()
  await expect.poll(() => pixel(page, 0, 0)).toEqual(CLEAR)
  expect(await pixel(page, 10, 10)).toEqual(RED)
})

test('selections, clipboard layers, layer actions and canvas view tools', async ({ page }) => {
  await openFineEditor(page, 'square.png', (x, y) => (x >= 2 && x <= 5 && y >= 2 && y <= 5 ? '#ff0000' : null), 20, 10)
  await page.keyboard.press('m')
  await drag(page, [1, 1], [6, 6])
  await expect(page.getByTestId('fine-editor-selection')).toBeVisible()
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect(page.getByRole('button', { name: 'Layer 1', exact: true })).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(() => pixel(page, 11, 3)).toEqual(RED)
  expect(await pixel(page, 3, 3)).toEqual(RED)

  await page.getByRole('button', { name: 'Show / hide: Layer 1' }).click()
  await expect.poll(() => pixel(page, 11, 3)).toEqual(CLEAR)
  await page.getByRole('button', { name: 'Show / hide: Layer 1' }).click()
  await page.keyboard.press('Delete')
  await expect.poll(() => pixel(page, 11, 3)).toEqual(CLEAR)
  await page.getByRole('button', { name: 'undo Undo', exact: true }).click()
  await expect.poll(() => pixel(page, 11, 3)).toEqual(RED)

  await page.getByText('Polygon', { exact: true }).click()
  await click(page, 1, 1)
  await click(page, 6, 1)
  await click(page, 6, 6)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('fine-editor-selection')).toBeVisible()
  await page.getByRole('button', { name: 'Layer 1', exact: true }).click()
  await page.getByRole('button', { name: 'Base', exact: true }).click()
  await page.getByRole('button', { name: 'Move to new layer' }).click()
  await expect(page.getByRole('button', { name: 'Layer 2', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Merge all layers' }).click()
  await expect(page.getByRole('button', { name: 'Layer 2', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Flip H', exact: true }).click()
  await expect.poll(() => pixel(page, 16, 3)).toEqual(RED)
  await page.getByRole('spinbutton', { name: 'Stroke width' }).fill('1')
  await page.getByRole('button', { name: 'Outer stroke' }).click()
  await expect.poll(() => pixel(page, 13, 3)).toEqual(BLACK)

  await page.getByRole('button', { name: 'Indexed colours' }).click()
  await expect(page.getByRole('option', { name: '#ff0000' })).toBeVisible()
  await expect(page.getByRole('option', { name: '#000000' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Pixel grid' }).click()
  await expect(page.getByTestId('fine-editor-grid')).toBeVisible()
  await page.getByRole('button', { name: 'Fit view' }).click()
  const before = (await page.getByTestId('fine-editor-canvas').boundingBox())!.width
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(async () => (await page.getByTestId('fine-editor-canvas').boundingBox())!.width).toBeLessThan(before)
  await page.getByRole('button', { name: 'Fit view' }).click()
  await expect.poll(async () => (await page.getByTestId('fine-editor-canvas').boundingBox())!.width).toBeCloseTo(before, 0)

  await page.getByRole('button', { name: 'Expand ×32' }).click()
  await expect(page.getByTestId('fine-editor-bounds-hint')).toHaveText('Image 20×10 · draw inside the blue frame · 32×32')
  await expect(page.getByTestId('fine-editor-bounds')).toBeAttached()
  const out = await exported(page)
  expect([out.width, out.height]).toEqual([32, 32])
  expect(out.at(16, 3)).toEqual(RED)
  expect(out.at(13, 3)).toEqual(BLACK)
  expect(out.at(25, 25)).toEqual(CLEAR)
})

test('selections drop on undo, hidden layers block moves and focused controls keep Space / arrows', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openFineEditor(page, 'keys.png', (x, y) => (x >= 2 && x <= 5 && y >= 2 && y <= 5 ? '#ff0000' : null), 20, 20)
  const canvasX = async () => (await page.getByTestId('fine-editor-canvas').boundingBox())!.x
  await page.getByTestId('fine-editor-stage').hover()
  const x0 = await canvasX()
  await page.keyboard.press('ArrowRight')
  await expect.poll(canvasX).toBeCloseTo(x0 + 32, 0)

  await page.keyboard.press('s')
  await page.getByLabel('Whole image').focus()
  await page.keyboard.press('Space')
  await expect(page.getByLabel('Whole image')).toBeChecked()

  await page.getByRole('button', { name: 'Expand ×32' }).click()
  await page.keyboard.press('m')
  await drag(page, [20, 20], [28, 28])
  await expect(page.getByTestId('fine-editor-selection')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('fine-editor-bounds-hint')).toHaveCount(0)
  await expect(page.getByTestId('fine-editor-selection')).toHaveCount(0)
  for (const key of ['Control+c', 'ArrowRight', 'Delete']) await page.keyboard.press(key)

  await drag(page, [1, 1], [6, 6])
  await page.getByRole('button', { name: 'Show / hide: Base' }).click()
  await expect(page.getByRole('button', { name: 'Move to new layer' })).toBeDisabled()
  await drag(page, [3, 3], [12, 3])
  await page.keyboard.press('Shift+ArrowRight')
  await page.getByRole('button', { name: 'Show / hide: Base' }).click()
  await expect.poll(() => pixel(page, 3, 3)).toEqual(RED)
  expect(await pixel(page, 11, 3)).toEqual(CLEAR)
  expect(errors).toEqual([])
})
