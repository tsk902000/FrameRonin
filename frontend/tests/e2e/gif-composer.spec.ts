import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { decompressFrames, parseGIF } from 'gifuct-js'
import gifenc from 'gifenc'

type Rgba = number[]

/** PNG whose pixels are given row by row as CSS colours ('' = transparent). */
async function png(page: Page, rows: string[][]): Promise<Buffer> {
  const base64 = await page.evaluate(rows => {
    const canvas = document.createElement('canvas')
    canvas.width = rows[0].length
    canvas.height = rows.length
    const ctx = canvas.getContext('2d')!
    rows.forEach((row, y) => row.forEach((color, x) => { if (color) { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1) } }))
    return canvas.toDataURL('image/png').split(',')[1]
  }, rows)
  return Buffer.from(base64, 'base64')
}

/** A 2×2 two-frame GIF (red, then blue). */
function tinyGif(): Buffer {
  const gif = gifenc.GIFEncoder()
  gif.writeFrame(new Uint8Array(4), 2, 2, { palette: [[255, 0, 0], [0, 0, 255]], delay: 100 })
  gif.writeFrame(new Uint8Array([1, 1, 1, 1]), 2, 2, { palette: [[255, 0, 0], [0, 0, 255]], delay: 100 })
  gif.finish()
  return Buffer.from(gif.bytes())
}

async function openComposer(page: Page, init = true) {
  if (init) await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('g')
  await expect(page.getByRole('region', { name: 'GIF Composer' })).toBeVisible()
}

async function chooseSource(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Layer source' }).click()
  await page.getByTitle(name, { exact: true }).click()
}

async function addLayer(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  await page.getByLabel('Add layer').setInputFiles({ name, mimeType, buffer })
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue(name)
}

async function previewPixel(page: Page, x: number, y: number): Promise<Rgba> {
  return page.getByLabel('GIF composition preview canvas').evaluate((canvas: HTMLCanvasElement, [px, py]) =>
    Array.from(canvas.getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])
}

function near(actual: Rgba, expected: Rgba, tolerance = 0) {
  expect(actual.length).toBe(expected.length)
  actual.forEach((value, i) => expect(Math.abs(value - expected[i]), `${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance))
}

test('G opens the GIF composer; scale, rotation, opacity, end behaviour, canvas, duration and loop decode in the GIF', async ({ page }) => {
  await openComposer(page)
  await chooseSource(page, 'Image sequence')
  const blue = Array.from({ length: 4 }, () => Array(4).fill('#0000ff'))
  await addLayer(page, 'bg.png', await png(page, blue))
  await page.getByRole('spinbutton', { name: 'Opacity (%)' }).fill('50')
  await chooseSource(page, 'Sprite sheet')
  await page.getByRole('spinbutton', { name: 'Columns' }).fill('2')
  await expect(page.getByRole('spinbutton', { name: 'Frames', exact: true })).toHaveValue('2')
  const sheet = await png(page, [['#ff0000', '#00ff00', '#00ffff', '#00ffff'], ['#ff00ff', '#ffff00', '#00ffff', '#00ffff']])
  await addLayer(page, 'quad.png', sheet)
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('1')
  await page.getByRole('spinbutton', { name: 'Y', exact: true }).fill('1')
  await page.getByRole('spinbutton', { name: 'Rotation (°)' }).fill('90')
  await page.getByRole('combobox', { name: 'After playback' }).click()
  await page.getByTitle('Hide layer', { exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Canvas width' }).fill('6')
  await page.getByRole('checkbox', { name: 'Transparent background' }).uncheck()
  await page.getByRole('checkbox', { name: 'Follow longest visible layer' }).uncheck()
  await page.getByRole('spinbutton', { name: 'Duration (s)' }).fill('0.4')
  await page.getByRole('checkbox', { name: 'Loop playback' }).uncheck()
  await expect(page.getByText('6 × 4 · 4 frames')).toBeVisible()
  await page.getByRole('button', { name: 'Export layered GIF' }).click()
  await expect(page.getByRole('img', { name: 'Composed GIF' })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download GIF' }).click()
  const bytes = await readFile(await (await downloading).path())
  expect(bytes.includes(Buffer.from('NETSCAPE2.0'))).toBe(false)
  const gif = parseGIF(Uint8Array.from(bytes).buffer)
  expect([gif.lsd.width, gif.lsd.height]).toEqual([6, 4])
  const frames = decompressFrames(gif, true)
  expect(frames.map(frame => frame.delay)).toEqual([100, 100, 100, 100])
  const at = (frame: number, x: number, y: number) => Array.from(frames[frame].patch.slice((y * 6 + x) * 4, (y * 6 + x) * 4 + 4))
  // Rotated 90° clockwise about the layer centre: magenta | red over yellow | lime.
  expect([at(0, 1, 1), at(0, 2, 1), at(0, 1, 2), at(0, 2, 2)]).toEqual([[255, 0, 255, 255], [255, 0, 0, 255], [255, 255, 0, 255], [0, 255, 0, 255]])
  near(at(0, 0, 0), [128, 128, 255, 255], 12)
  expect(at(0, 4, 0)).toEqual([255, 255, 255, 255])
  expect(at(1, 1, 1)).toEqual([0, 255, 255, 255])
  near(at(2, 1, 1), [128, 128, 255, 255], 12)
  near(at(3, 2, 2), [128, 128, 255, 255], 12)
})

test('layer order, scale, centring, frame reversal and the frame-cell timeline with keyboard navigation', async ({ page }) => {
  await openComposer(page)
  await chooseSource(page, 'Image sequence')
  await addLayer(page, 'red.png', await png(page, [['#ff0000', '#ff0000'], ['#ff0000', '#ff0000']]))
  await addLayer(page, 'green.png', await png(page, [['#00ff00']]))
  await page.getByRole('spinbutton', { name: 'Scale (%)' }).fill('200')
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Center layer' }).click()
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('0')
  expect(await previewPixel(page, 1, 1)).toEqual([0, 255, 0, 255])
  await page.getByRole('button', { name: 'Move green.png down' }).click()
  expect(await previewPixel(page, 1, 1)).toEqual([255, 0, 0, 255])
  await page.getByRole('button', { name: 'Move green.png up' }).click()
  expect(await previewPixel(page, 1, 1)).toEqual([0, 255, 0, 255])
  await page.getByRole('button', { name: 'Move green.png down' }).click()
  await page.getByRole('button', { name: /^red\.png/ }).click()
  await page.getByRole('spinbutton', { name: 'Start (ms)' }).fill('100')
  await page.getByRole('combobox', { name: 'After playback' }).click()
  await page.getByTitle('Hold last frame', { exact: true }).click()
  await chooseSource(page, 'Sprite sheet')
  await page.getByRole('spinbutton', { name: 'Columns' }).fill('3')
  await addLayer(page, 'strip.png', await png(page, [['#ff0000', '#00ff00', '#0000ff']]))
  const grid = page.getByRole('grid', { name: 'Layer frame cells; arrow keys step frames and switch layers' })
  await expect(grid.getByRole('gridcell', { name: 'strip.png, frame 2, source frame 2' })).toBeVisible()
  await expect(grid.getByRole('gridcell', { name: 'red.png, frame 1, empty' })).toBeVisible()
  await expect(grid.getByRole('gridcell', { name: 'red.png, frame 2, source frame 1' })).toBeVisible()
  await expect(grid.getByRole('gridcell', { name: 'red.png, frame 3, held frame 1' })).toBeVisible()
  const current = page.getByRole('spinbutton', { name: 'Current frame' })
  await grid.getByRole('gridcell', { name: 'strip.png, frame 1, source frame 1' }).click()
  await expect(current).toHaveValue('1')
  await page.keyboard.press('ArrowRight')
  await expect(current).toHaveValue('2')
  expect(await previewPixel(page, 0, 0)).toEqual([0, 255, 0, 255])
  await page.keyboard.press('End')
  await expect(current).toHaveValue('3')
  await page.keyboard.press('Home')
  await expect(current).toHaveValue('1')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue('red.png')
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue('strip.png')
  await page.getByText('Frame order · 3 frames').click()
  await page.getByRole('button', { name: 'Reverse order' }).click()
  expect(await previewPixel(page, 0, 0)).toEqual([0, 0, 255, 255])
  // Preview zoom presets scale the canvas box; "fit canvas" grows the canvas to every visible layer.
  const preview = page.getByLabel('GIF composition preview canvas')
  await page.getByRole('button', { name: 'Preview 200%' }).click()
  await expect(preview).toHaveCSS('width', '4px')
  await page.getByRole('button', { name: /^green\.png/ }).click()
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('3')
  await page.getByRole('button', { name: 'Fit canvas to layers' }).click()
  await expect(page.getByText('5 × 2 · 3 frames')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Canvas width' })).toHaveValue('5')
})

test('GIF multi-select adds one layer each, the 16-layer cap, save/restore across reloads and the stash bar', async ({ page }) => {
  await openComposer(page)
  // Nothing to save yet: an empty composition must never replace a saved one.
  await expect(page.getByRole('button', { name: 'Save state' })).toBeDisabled()
  const gif = tinyGif()
  await page.getByLabel('Add layer').setInputFiles([
    { name: 'a.gif', mimeType: 'image/gif', buffer: gif },
    { name: 'b.gif', mimeType: 'image/gif', buffer: gif },
  ])
  await expect(page.getByText('2 / 16 · upper layers cover lower ones')).toBeVisible()
  await expect(page.getByText('2 frames · 0.20 s')).toHaveCount(2)
  await page.getByLabel('Add layer').setInputFiles(Array.from({ length: 15 }, (_, i) => ({ name: `extra-${i}.gif`, mimeType: 'image/gif', buffer: gif })))
  await expect(page.getByRole('alert').filter({ hasText: 'At most 16 layers can be added.' })).toBeVisible()
  await expect(page.getByText('2 / 16 · upper layers cover lower ones')).toBeVisible()
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('3')
  await page.getByRole('button', { name: 'Save state' }).click()
  await expect(page.getByText('State saved in this browser; it is restored next time.')).toBeVisible()
  await openComposer(page, false)
  await expect(page.getByText('Restored the last saved state.')).toBeVisible()
  await expect(page.getByText('2 / 16 · upper layers cover lower ones')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue('b.gif')
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('3')
  await page.getByRole('button', { name: 'Export layered GIF' }).click()
  await page.getByRole('button', { name: 'Add to stash' }).click()
  await expect(page.getByText('Added to the stash.')).toBeVisible()
  await page.getByRole('button', { name: 'Stash bar' }).click()
  await page.getByRole('button', { name: 'Add layers.gif as a layer' }).click()
  await expect(page.getByText('3 / 16 · upper layers cover lower ones')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue('layers.gif')
})

/** Just a PNG signature and an IHDR chunk declaring width × height; there is no image data to decode. */
function pngHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(64)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0)
  header.writeUInt32BE(13, 8)
  header.write('IHDR', 12, 'ascii')
  header.writeUInt32BE(width, 16)
  header.writeUInt32BE(height, 20)
  header.writeUInt8(8, 24)
  header.writeUInt8(6, 25)
  return header
}

test('a sequence frame whose header declares a huge image is refused before decoding', async ({ page }) => {
  await openComposer(page)
  await chooseSource(page, 'Image sequence')
  await page.getByLabel('Add layer').setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: pngHeader(30000, 30000) })
  // A decode attempt would fail as "unsupported image"; the header check reports the size limit instead.
  await expect(page.getByRole('alert').filter({ hasText: 'Frames must be at most 4096 px per side and 4 MP.' })).toBeVisible()
  await expect(page.getByText('Add material to start composing')).toBeVisible()
})
