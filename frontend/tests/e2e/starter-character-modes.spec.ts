import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import JSZip from 'jszip'

type Rgb = [number, number, number]
interface Box { x: number; y: number; w: number; h: number; color: Rgb }

const WHITE: Rgb = [255, 255, 255]
const GREEN: Rgb = [0, 255, 0]
const INK: Rgb = [40, 30, 90]

async function png(page: Page, width: number, height: number, boxes: Box[], background?: Rgb): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height, boxes, background }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) { ctx.fillStyle = `rgb(${background.join(',')})`; ctx.fillRect(0, 0, width, height) }
    for (const box of boxes) { ctx.fillStyle = `rgb(${box.color.join(',')})`; ctx.fillRect(box.x, box.y, box.w, box.h) }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, boxes, background })
  return Buffer.from(base64, 'base64')
}

async function imagePixels(image: Locator, points: [number, number][]) {
  return image.evaluate(async (element, points) => {
    const img = element as HTMLImageElement
    await img.decode()
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.canvas.width = img.naturalWidth
    ctx.canvas.height = img.naturalHeight
    ctx.drawImage(img, 0, 0)
    return { width: img.naturalWidth, height: img.naturalHeight, values: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]) }
  }, points)
}

async function runDialog(page: Page, batch = 0) {
  const dialog = page.getByRole('dialog', { name: 'Starter Character' })
  await dialog.getByLabel('Local connection token').fill('starter-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  if (batch) {
    await expect(dialog.getByRole('button', { name: new RegExp(`^Generate image \\(${batch}/${batch}\\)`) })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Close' }).click()
  } else {
    await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  }
  await expect(dialog).toBeHidden()
}

async function chooseTemplate(page: Page, label: string) {
  await page.getByLabel('Template', { exact: true }).click()
  await page.getByTitle(label, { exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Starter Character', exact: true }).click()
})

test('splits a multi-size sheet into clickable characters with their sizes', async ({ page }) => {
  await chooseTemplate(page, 'Multi-size sheet · 6')
  await page.getByRole('button', { name: 'Silhouettes and sizes' }).hover()
  await expect(page.getByRole('img', { name: 'Multi-size sheet · 6 · Silhouettes and sizes' })).toBeVisible()
  await page.getByLabel('Background hex').fill('#00FF00')
  await page.getByLabel('Character description (optional)').fill('A moss knight')
  const boxes: Box[] = [
    { x: 10, y: 10, w: 40, h: 144, color: [200, 0, 0] }, { x: 70, y: 42, w: 30, h: 112, color: [0, 0, 200] },
    { x: 120, y: 74, w: 24, h: 80, color: [200, 200, 0] }, { x: 10, y: 190, w: 20, h: 56, color: [0, 200, 200] },
    { x: 50, y: 206, w: 16, h: 40, color: [200, 0, 200] }, { x: 90, y: 218, w: 12, h: 28, color: [120, 60, 0] },
    { x: 104, y: 230, w: 2, h: 4, color: [120, 60, 0] },
  ]
  const sheet = await png(page, 512, 512, boxes.map(box => ({ x: box.x * 2, y: box.y * 2, w: box.w * 2, h: box.h * 2, color: box.color })), GREEN)
  await page.route('**/api/image-agents/generate', async route => {
    const prompt = route.request().postDataJSON().prompt as string
    expect(prompt).toContain('Character heights in logical pixels, tallest first: 1) 144 px, 2) 112 px')
    expect(prompt).toContain('Character: A moss knight.')
    expect(prompt).toContain('flat #00FF00')
    await route.fulfill({ contentType: 'image/png', body: sheet })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)

  const pieces = page.getByRole('group', { name: 'Characters in this draw' }).getByRole('button')
  await expect(pieces).toHaveCount(6)
  await expect(pieces.nth(0)).toHaveAccessibleName('Select character 1, 40×144 px')
  // The detached 2×4 px weapon two pixels away joins the last character.
  await expect(pieces.nth(5)).toHaveAccessibleName('Select character 6, 16×28 px')
  await pieces.nth(2).click()
  const main = page.getByRole('img', { name: 'Starter Character' })
  expect(await imagePixels(main, [[0, 0], [12, 40]])).toEqual({ width: 24, height: 80, values: [[200, 200, 0, 255], [200, 200, 0, 255]] })
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await download).suggestedFilename()).toBe('starter-character-multisize-03-24x80.png')
  await pieces.nth(5).click()
  expect((await imagePixels(main, [[13, 0]])).values).toEqual([[0, 0, 0, 0]])
})

test('trims two draws to a custom height and keeps generation records', async ({ page }) => {
  await chooseTemplate(page, 'Trim to height')
  await page.getByLabel('Character height').click()
  await page.getByTitle('Custom…', { exact: true }).click()
  await page.getByLabel('Custom height (32–256 px)').fill('100')
  await page.getByLabel('Draws (1–10)').fill('2')
  const images = [await png(page, 60, 80, [{ x: 20, y: 10, w: 10, h: 50, color: INK }], WHITE), await png(page, 60, 80, [{ x: 10, y: 20, w: 25, h: 50, color: [0, 120, 0] }], WHITE)]
  let calls = 0
  await page.route('**/api/image-agents/generate', async route => {
    expect(route.request().postDataJSON().prompt).toContain('designed to read clearly as a 100-pixel-tall sprite')
    await route.fulfill({ contentType: 'image/png', body: images[calls++] })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page, 2)
  await expect(page.getByRole('button', { name: /^Candidate \d$/ })).toHaveCount(2)
  const main = page.getByRole('img', { name: 'Starter Character' })
  await expect(main).toHaveJSProperty('naturalHeight', 100)
  await expect(main).toHaveJSProperty('naturalWidth', 50)
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await download).suggestedFilename()).toBe('starter-character-100px-2.png')
  await page.getByRole('button', { name: 'Candidate 1' }).click()
  await expect(main).toHaveJSProperty('naturalWidth', 20)

  // The tool route survives a reload, so Starter Character reopens directly.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Starter Character' })).toBeVisible()
  await page.getByText('Generation records (2)').click()
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'View', exact: true }).last().click()
  await expect(main).toHaveJSProperty('naturalWidth', 20)
  await page.getByRole('button', { name: 'Fine processing' }).click()
  await expect(page.getByTestId('fine-replace-strip')).toContainText('starter-character-100px.png')
})

test('draws run up to the bridge limit at once and only answers where nothing ran are retried', async ({ page }) => {
  await chooseTemplate(page, 'Trim to height')
  await page.getByLabel('Draws (1–10)').fill('3')
  const image = await png(page, 60, 80, [{ x: 20, y: 10, w: 10, h: 50, color: INK }], WHITE)
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 2 } }))
  const bridge = { calls: 0, generating: 0, peak: 0 }
  await page.route('**/api/image-agents/generate', async route => {
    // The third request finds the bridge full (another tool holds the slot): nothing runs, so it is retried.
    if (++bridge.calls === 3) return route.fulfill({ status: 409, json: { detail: 'The local image agents are busy. Try again when a generation finishes.' } })
    bridge.generating++
    bridge.peak = Math.max(bridge.peak, bridge.generating)
    await new Promise(resolve => setTimeout(resolve, 300))
    bridge.generating--
    await route.fulfill({ contentType: 'image/png', body: image })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Starter Character' })
  await dialog.getByLabel('Local connection token').fill('starter-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByTestId('bridge-limit')).toHaveText('The local bridge runs 2 generations at once, so up to 2 of these draws run together; the rest start as slots free up.')
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.getByRole('button', { name: /^Generate image \(3\/3\)/ })).toBeDisabled({ timeout: 15_000 })
  expect(bridge).toMatchObject({ calls: 4, peak: 2 })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: /^Candidate \d$/ })).toHaveCount(3)
})

test('repairs the cutout from the opaque original while keeping small light details', async ({ page }) => {
  await chooseTemplate(page, 'Classic source size')
  // A ring encloses a 16×16 white pocket; a dark block holds a 1×2 white highlight.
  const raw = await png(page, 40, 40, [
    { x: 4, y: 4, w: 20, h: 20, color: INK }, { x: 6, y: 6, w: 16, h: 16, color: WHITE },
    { x: 26, y: 26, w: 10, h: 10, color: INK }, { x: 30, y: 30, w: 1, h: 2, color: WHITE },
  ], WHITE)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: raw }))
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)
  const main = page.getByRole('img', { name: 'Starter Character' })
  const points: [number, number][] = [[0, 0], [14, 14], [30, 30], [5, 5]]
  expect((await imagePixels(main, points)).values).toEqual([[0, 0, 0, 0], [255, 255, 255, 255], [255, 255, 255, 255], [...INK, 255]])
  await page.getByRole('button', { name: 'Repair cutout' }).click()
  await expect(page.getByText(/Cutout repaired/)).toBeVisible()
  expect((await imagePixels(main, points)).values).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [255, 255, 255, 255], [...INK, 255]])
})

test('high-pixel, source-height and sample-height templates produce their sizes', async ({ page }) => {
  await chooseTemplate(page, 'High-pixel character · 2 versions')
  await expect(page.getByLabel('Reference image (optional)')).toHaveCount(0)
  const detailed = await png(page, 64, 96, [{ x: 16, y: 8, w: 32, h: 80, color: INK }, { x: 24, y: 16, w: 8, h: 8, color: [250, 200, 0] }], WHITE)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: detailed }))
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)
  await expect(page.getByRole('button', { name: 'Adaptive pixel version · 4×10' })).toBeVisible()
  // The 32×80 figure is cropped to its visible pixels, so the character itself is 384 px tall.
  await page.getByRole('button', { name: '384 px tall version · 154×384' }).click()
  const tall = page.getByRole('img', { name: 'Starter Character' })
  await expect(tall).toHaveJSProperty('naturalHeight', 384)
  expect(await imagePixels(tall, [[120, 0], [120, 383], [0, 383], [153, 0]])).toEqual({
    width: 154, height: 384, values: [[...INK, 255], [...INK, 255], [...INK, 255], [...INK, 255]],
  })
  await page.getByRole('button', { name: 'New candidate group' }).click()

  await chooseTemplate(page, 'Source height')
  await page.getByLabel('Character height').click()
  await page.getByTitle('64 px', { exact: true }).click()
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(page.getByText('Upload the source image first.')).toBeVisible()
  const source = await png(page, 50, 100, [{ x: 10, y: 10, w: 30, h: 80, color: INK }], [10, 10, 10])
  await page.getByLabel('Source image (required)').setInputFiles({ name: 'source.png', mimeType: 'image/png', buffer: source })
  await page.getByLabel('Background hex').fill('#336699')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    expect(body).toContain('filename="source.png"')
    expect(body).toContain('replace only the background')
    expect(body).toContain('flat #336699')
    await route.fulfill({ contentType: 'image/png', body: await png(page, 100, 200, [{ x: 20, y: 20, w: 60, h: 160, color: INK }], [51, 102, 153]) })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)
  const main = page.getByRole('img', { name: 'Starter Character' })
  expect(await imagePixels(main, [[0, 0]])).toEqual({ width: 32, height: 64, values: [[51, 102, 153, 255]] })
  await page.getByRole('button', { name: 'New candidate group' }).click()

  await chooseTemplate(page, 'Custom height from sample')
  await page.getByLabel('Size sample (required)').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await png(page, 30, 60, [{ x: 5, y: 6, w: 20, h: 48, color: INK }]) })
  await expect(page.getByText('Sample height: 48 px')).toBeVisible()
  await page.getByLabel('New character art (required)').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: source })
  await page.unroute('**/api/image-agents/generate-with-reference')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    expect(body.indexOf('filename="sample.png"')).toBeLessThan(body.indexOf('filename="portrait.png"'))
    expect(body).toContain('(48 px tall)')
    await route.fulfill({ contentType: 'image/png', body: await png(page, 80, 120, [{ x: 20, y: 10, w: 30, h: 96, color: INK }], WHITE) })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)
  await expect(main).toHaveJSProperty('naturalHeight', 48)
  await expect(main).toHaveJSProperty('naturalWidth', 15)
})

test('single 128 reduces to the 128 logical canvas and trims to the character and its gear', async ({ page }) => {
  await chooseTemplate(page, 'Single character · 128')
  await expect(page.getByLabel('Character height')).toHaveCount(0)
  await page.getByLabel('Character description (optional)').fill('A lantern guard with a spear')
  // A 2× render: a 24×100 logical body and a detached 4×30 spear 6 logical px to its right.
  const raw = await png(page, 256, 256, [{ x: 80, y: 40, w: 48, h: 200, color: INK }, { x: 140, y: 100, w: 8, h: 60, color: [200, 160, 40] }], GREEN)
  await page.route('**/api/image-agents/generate', async route => {
    const prompt = route.request().postDataJSON().prompt as string
    expect(prompt).toContain('128×128 logical pixel canvas')
    expect(prompt).toContain('weapon, shield or carried gear')
    expect(prompt).toContain('Character: A lantern guard with a spear.')
    await route.fulfill({ contentType: 'image/png', body: raw })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await runDialog(page)
  const main = page.getByRole('img', { name: 'Starter Character' })
  expect(await imagePixels(main, [[0, 0], [25, 0], [30, 30], [33, 99]])).toEqual({
    width: 34, height: 100, values: [[...INK, 255], [0, 0, 0, 0], [200, 160, 40, 255], [0, 0, 0, 0]],
  })
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await download).suggestedFilename()).toBe('starter-character-single-128-34x100.png')
})

test('converts a batch of materials to the sample height and zips the results', async ({ page }) => {
  await chooseTemplate(page, 'Batch material conversion')
  const tooLarge = await png(page, 300, 20, [{ x: 0, y: 0, w: 10, h: 10, color: INK }])
  await page.getByLabel('Material images').setInputFiles([{ name: 'huge.png', mimeType: 'image/png', buffer: tooLarge }])
  await expect(page.getByText(/each at most 256 px per side and 4 MB\.$/)).toBeVisible()
  const materials = await Promise.all(['tree', 'fox', 'tree'].map(async (name, index) => ({
    name: `${name}.png`, mimeType: 'image/png', buffer: await png(page, 40, 40, [{ x: 10, y: 5 + index, w: 12, h: 30, color: INK }]),
  })))
  await page.getByLabel('Material images').setInputFiles(materials)
  await page.getByLabel('Size sample (optional)').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await png(page, 20, 40, [{ x: 4, y: 4, w: 10, h: 32, color: INK }]) })
  await expect(page.getByText('sample.png · Sample height: 32 px')).toBeVisible()
  await expect(page.getByLabel('Match sample height')).toBeChecked()
  let calls = 0
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    expect(body).toContain('filename="sample.png"')
    expect(body).toContain('Reference 2 is a size sample character (32 px tall)')
    if (++calls === 1) await held
    await route.fulfill({ contentType: 'image/png', body: await png(page, 64, 64, [{ x: 16, y: 8, w: 16, h: 48, color: INK }], WHITE) })
  })
  await page.getByLabel('Local connection token').fill('starter-fixture-token-0123456789')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await page.getByRole('button', { name: 'Convert 3 materials' }).click()
  // Leaving the template or the page mid-run would abort the batch and drop its results.
  await expect(page.getByRole('button', { name: 'Stop after the running materials' })).toBeVisible()
  await expect(page.getByLabel('Template', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Back to home' })).toBeDisabled()
  release()
  await expect(page.getByRole('listitem').filter({ hasText: 'Done' })).toHaveCount(3)
  await expect(page.getByLabel('Template', { exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Back to home' })).toBeEnabled()
  expect(calls).toBe(3)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  expect(Object.keys(zip.files).sort()).toEqual(['fox-pixel.png', 'tree-pixel-2.png', 'tree-pixel.png'])
  const bytes = await zip.files['fox-pixel.png'].async('uint8array')
  const size = await page.evaluate(async data => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }))
    return [bitmap.width, bitmap.height]
  }, [...bytes])
  expect(size).toEqual([11, 32])
})

test('converts materials through the bridge limit, waits out a busy bridge, keeps going past a failure and stops cleanly', async ({ page }) => {
  test.setTimeout(90_000)
  await chooseTemplate(page, 'Batch material conversion')
  const names = ['a', 'b', 'c', 'd', 'e']
  await page.getByLabel('Material images').setInputFiles(await Promise.all(names.map(async (name, index) => ({
    name: `${name}.png`, mimeType: 'image/png', buffer: await png(page, 40, 40, [{ x: 10, y: 5 + index, w: 12, h: 30, color: INK }]),
  }))))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 2 } }))
  const gates = new Map<string, () => void>()
  const held = (name: string) => new Promise<void>(resolve => gates.set(name, resolve))
  const calls: string[] = []
  const flight = { now: 0, max: 0 }
  const result = await png(page, 64, 64, [{ x: 16, y: 8, w: 16, h: 48, color: INK }], WHITE)
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const name = /filename="(\w)\.png"/.exec(route.request().postDataBuffer()!.toString('latin1'))![1]
    calls.push(name)
    // b first finds the bridge full (nothing ran); c fails for real the first time.
    if (name === 'b' && calls.filter(call => call === 'b').length === 1) return route.fulfill({ status: 409, json: { detail: 'busy' } })
    if (name === 'c' && calls.filter(call => call === 'c').length === 1) return route.fulfill({ status: 500, json: { detail: 'Agent crashed.' } })
    flight.max = Math.max(flight.max, ++flight.now)
    if (name === 'a' || name === 'd') await held(name)
    flight.now--
    await route.fulfill({ contentType: 'image/png', body: result })
  })
  await page.getByLabel('Local connection token').fill('starter-fixture-token-0123456789')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Up to 2 materials convert at once', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Convert 5 materials' }).click()

  const item = (name: string) => page.getByRole('listitem').filter({ hasText: `${name}.png ·` })
  // a waits while b (after its busy retry) finishes, c fails and d starts: never more than two at once.
  await expect(item('b')).toContainText('Done')
  await expect(item('c')).toContainText('Agent crashed.')
  await expect.poll(() => gates.has('d')).toBe(true)
  await page.getByRole('button', { name: 'Stop after the running materials' }).click()
  gates.get('a')!()
  gates.get('d')!()
  await expect(item('a')).toContainText('Done')
  await expect(item('d')).toContainText('Done')
  await expect(page.getByRole('button', { name: 'Convert 1 materials' })).toBeEnabled()
  await expect(item('e')).toContainText('Waiting')
  expect(flight.max).toBe(2)
  expect(calls.filter(call => call === 'e')).toEqual([])

  // Retry runs just the failed material; the waiting one is untouched.
  await item('c').getByRole('button', { name: 'Retry' }).click()
  await expect(item('c')).toContainText('Done')
  await expect(item('e')).toContainText('Waiting')
  expect(calls.filter(call => call === 'c')).toHaveLength(2)
})
