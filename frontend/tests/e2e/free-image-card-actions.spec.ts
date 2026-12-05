import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

type Rect = [number, number, number, number, string]

async function openFreeImage(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
}

async function drawPng(page: Page, width: number, height: number, rects: Rect[], background?: string): Promise<Buffer> {
  const data = await page.evaluate(({ width, height, rects, background }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height) }
    for (const [x, y, w, h, color] of rects) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h) }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, rects, background })
  return Buffer.from(data, 'base64')
}

async function pixel(card: Locator, x: number, y: number): Promise<number[]> {
  return card.getByRole('img').first().evaluate((img: HTMLImageElement, [px, py]) => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return [...ctx.getImageData(px, py, 1, 1).data]
  }, [x, y])
}

async function filePixel(page: Page, file: File, x: number, y: number): Promise<number[]> {
  const base64 = Buffer.from(await file.arrayBuffer()).toString('base64')
  return page.evaluate(async ({ base64, x, y }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [...ctx.getImageData(x, y, 1, 1).data]
  }, { base64, x, y })
}

test('splits, extracts, binarizes and runs a blueprint node into child cards', async ({ page }) => {
  await openFreeImage(page)
  const sheet = await drawPng(page, 40, 20, [[2, 2, 6, 6, '#ff0000'], [25, 2, 8, 8, '#0000ff'], [14, 3, 5, 5, '#00ff00'], [5, 12, 10, 6, '#ffff00']])
  const alpha = await drawPng(page, 4, 1, [[1, 0, 1, 1, 'rgba(0,0,0,0.235)'], [2, 0, 1, 1, 'rgba(0,0,0,0.55)'], [3, 0, 1, 1, '#000000']])
  await page.locator('input[multiple]').setInputFiles([{ name: 'sheet.png', mimeType: 'image/png', buffer: sheet }, { name: 'alpha.png', mimeType: 'image/png', buffer: alpha }])
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  const source = cards.first()
  const sourceId = await source.getAttribute('data-card-id')

  await source.getByRole('button', { name: 'Split', exact: true }).click()
  let dialog = page.getByRole('dialog', { name: 'Split image' })
  await dialog.getByLabel('Split rows').fill('11')
  await dialog.getByLabel('Split columns').fill('10')
  await expect(dialog.getByText(/at most 100 pieces/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Split into cards' })).toBeDisabled()
  await dialog.getByLabel('Split rows').fill('2')
  await dialog.getByLabel('Split columns').fill('4')
  await dialog.getByRole('button', { name: 'Split into cards' }).click()
  await expect(dialog).toBeHidden()
  await expect(cards).toHaveCount(10)
  const r1c1 = page.getByRole('article', { name: /sheet-r1c1\.png/ })
  await expect(r1c1).toContainText('10 × 10')
  await expect(r1c1).toHaveAttribute('data-parent-card-id', sourceId!)
  expect(await pixel(r1c1, 4, 4)).toEqual([255, 0, 0, 255])
  expect(await pixel(page.getByRole('article', { name: /sheet-r1c3\.png/ }), 6, 4)).toEqual([0, 0, 255, 255])
  await expect(page.getByRole('article', { name: /sheet-r2c4\.png/ })).toBeVisible()

  await source.getByRole('button', { name: 'Extract elements' }).click()
  dialog = page.getByRole('dialog', { name: 'Crop or extract elements' })
  await dialog.getByRole('button', { name: 'Auto' }).click()
  await expect(dialog.getByRole('status')).toHaveText('4 boxes')
  await dialog.getByRole('button', { name: 'Extract boxes' }).click()
  await expect(cards).toHaveCount(14)
  for (const [index, size, color] of [[1, '6 × 6', [255, 0, 0, 255]], [2, '8 × 8', [0, 0, 255, 255]], [3, '5 × 5', [0, 255, 0, 255]], [4, '10 × 6', [255, 255, 0, 255]]] as const) {
    const part = page.getByRole('article', { name: new RegExp(`sheet-part${index}\\.png`) })
    await expect(part).toContainText(size)
    expect(await pixel(part, 0, 0)).toEqual(color)
  }

  await cards.nth(1).getByRole('button', { name: 'Alpha binarize' }).click()
  dialog = page.getByRole('dialog', { name: 'Alpha binarize' })
  await dialog.getByLabel('Alpha threshold').fill('100')
  await dialog.getByRole('button', { name: 'Run' }).click()
  const binarized = page.getByRole('article', { name: /alpha-alpha100\.png/ })
  await expect(binarized).toBeVisible()
  const alphas = []
  for (let x = 0; x < 4; x++) alphas.push((await pixel(binarized, x, 0))[3])
  expect(alphas).toEqual([0, 0, 255, 255])

  await source.getByRole('button', { name: 'Blueprint node' }).click()
  dialog = page.getByRole('dialog', { name: 'Run a blueprint node' })
  await dialog.getByLabel('Node').selectOption('padExpand')
  await dialog.getByLabel('Pad: Pad top').fill('3')
  await dialog.getByRole('button', { name: 'Run' }).click()
  const padded = page.getByRole('article', { name: /sheet-padExpand\.png/ })
  await expect(padded).toContainText('40 × 23')
  expect(await pixel(padded, 4, 7)).toEqual([255, 0, 0, 255])

  await source.getByRole('button', { name: 'Delete card' }).click()
  await expect(cards).toHaveCount(15)
  await expect(r1c1).not.toHaveAttribute('data-parent-card-id', /.+/)
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save canvas' }).click()
  const saved = await readFile(await (await saving).path())
  await page.getByRole('button', { name: 'New canvas' }).click()
  await page.getByRole('button', { name: 'OK' }).click()
  await expect(cards).toHaveCount(0)
  await page.locator('input[accept=".json"]').setInputFiles({ name: 'canvas.json', mimeType: 'application/json', buffer: saved })
  await expect(cards).toHaveCount(15)
})

async function connectAgent(page: Page) {
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 2 } }))
  await page.getByLabel('Image description').fill('connect first')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-token-for-card-actions')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('Codex detected locally')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
}

async function drawLasso(page: Page, image: Locator, points: [number, number][]) {
  await image.hover()
  const box = (await image.boundingBox())!
  const scale = box.width / 64
  await page.mouse.move(box.x + points[0][0] * scale, box.y + points[0][1] * scale)
  await page.mouse.down()
  for (const [x, y] of points.slice(1)) await page.mouse.move(box.x + x * scale, box.y + y * scale, { steps: 4 })
  await page.mouse.up()
}

test('lasso repaint, replace character and copy prompt run as background jobs', async ({ page }) => {
  await openFreeImage(page)
  await connectAgent(page)
  const hero = await drawPng(page, 64, 64, [], '#ffffff')
  const patch = await drawPng(page, 16, 16, [], '#ff00ff')
  const replaced = await drawPng(page, 8, 8, [], '#00aa00')
  const forms: FormData[] = []
  let fail = false
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const request = route.request()
    forms.push(await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData())
    if (fail) return route.fulfill({ status: 502, json: { detail: 'Fixture renderer offline' } })
    await route.fulfill({ contentType: 'image/png', body: forms.length === 1 ? patch : replaced })
  })
  await page.locator('input[multiple]').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: hero })
  const cards = page.getByRole('article')
  const source = cards.first()
  const heroId = await source.getAttribute('data-card-id')

  await source.getByRole('button', { name: 'Repaint area' }).click()
  const repaint = page.getByRole('dialog', { name: 'Repaint: circle the area to replace' })
  await drawLasso(page, repaint.getByRole('img', { name: 'Lasso canvas' }), [[16, 16], [48, 16], [48, 48], [16, 48], [16, 17]])
  await expect(repaint.getByRole('status')).toHaveText('Selection closed')
  await repaint.getByLabel('Replacement prompt').fill('a glowing lamp')
  await repaint.getByLabel('Transparent repaint').check()
  await repaint.getByRole('button', { name: 'Send repaint' }).click()
  await expect(repaint).toBeHidden()
  const dock = page.getByRole('region', { name: 'Background image jobs' })
  await expect(dock.getByRole('group', { name: '#1 Repaint area' })).toHaveAttribute('data-job-status', 'done')
  await expect(cards).toHaveCount(2)
  const prompt = String(forms[0].get('prompt'))
  expect(prompt).toContain('Inside the outline, paint: a glowing lamp.')
  expect(prompt).toContain('already cut out to transparency')
  const [cut, outline] = forms[0].getAll('reference') as File[]
  expect([cut.name, outline.name]).toEqual(['hero-repaint-source.png', 'hero-repaint-outline.png'])
  expect((await filePixel(page, cut, 1, 1))[3]).toBe(255)
  expect((await filePixel(page, cut, 20, 20))[3]).toBe(0)
  const edge = await filePixel(page, outline, 4, 20)
  expect(edge[0]).toBeGreaterThan(200)
  expect(edge[1]).toBeLessThan(80)

  const result = cards.nth(1)
  await expect(result).toHaveAttribute('data-parent-card-id', heroId!)
  expect(await pixel(result, 32, 32)).toEqual([255, 0, 255, 255])
  expect(await pixel(result, 4, 4)).toEqual([255, 255, 255, 255])
  expect(await pixel(result, 10, 32)).toEqual([255, 255, 255, 255])
  const overlay = result.locator('[data-card-prompt]')
  await expect(overlay).toContainText('a glowing lamp')
  await page.getByRole('heading', { name: 'Free Image Canvas' }).click()
  await page.keyboard.press('g')
  await expect(overlay).toHaveCount(0)
  await page.keyboard.press('g')
  await expect(overlay).toBeVisible()

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.body.dataset.copied = text } },
  }))
  await result.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-copied', /Inside the outline, paint: a glowing lamp/)

  const resultName = (await result.getByRole('img').first().getAttribute('alt'))!
  await source.getByRole('button', { name: 'Replace character' }).click()
  let replace = page.getByRole('dialog', { name: 'Replace the character' })
  await replace.getByLabel('With a second card').check()
  await replace.getByLabel('Second reference card').selectOption({ label: resultName })
  await replace.getByRole('button', { name: 'Generate' }).click()
  await expect(cards).toHaveCount(3)
  expect(String(forms[1].get('prompt'))).toContain('with the character from reference image 2')
  expect((forms[1].getAll('reference') as File[]).map(file => file.name)).toEqual(['hero.png', resultName])
  await expect(cards.nth(2)).toHaveAttribute('data-parent-card-id', heroId!)
  expect(await pixel(cards.nth(2), 2, 2)).toEqual([0, 170, 0, 255])

  fail = true
  await source.getByRole('button', { name: 'Replace character' }).click()
  replace = page.getByRole('dialog', { name: 'Replace the character' })
  await replace.getByLabel('Replace with').fill('an armoured knight')
  await replace.getByRole('button', { name: 'Generate' }).click()
  const failed = dock.getByRole('group', { name: '#3 Replace character' })
  await expect(failed).toHaveAttribute('data-job-status', 'failed')
  await expect(failed).toContainText('Fixture renderer offline')
  await page.getByRole('button', { name: 'History (3)' }).click()
  const history = page.getByRole('region', { name: 'History' })
  await expect(history.locator('[data-history-status="failed"]')).toContainText('an armoured knight')
  await history.getByRole('button', { name: 'Delete failed records (1)' }).click()
  await expect(history.locator('li')).toHaveCount(2)
  fail = false
  await failed.getByRole('button', { name: 'Retry' }).click()
  await expect(failed).toHaveAttribute('data-job-status', 'done')
  await expect(cards).toHaveCount(4)
  await expect(history.locator('[data-history-status="done"]')).toHaveCount(3)
})

test('cards run the fine editor inside the canvas and hand off to Perfect Directions', async ({ page }) => {
  await openFreeImage(page)
  const art = await drawPng(page, 16, 16, [[4, 4, 8, 8, '#3366ff']])
  await page.locator('input[multiple]').setInputFiles({ name: 'knight.png', mimeType: 'image/png', buffer: art })
  const knightId = await page.getByRole('article').first().getAttribute('data-card-id')
  await page.getByRole('article').first().getByLabel('Send card to').selectOption('fine')
  const fine = page.getByRole('dialog', { name: 'Fine edit: the result becomes a branch card' })
  await expect(fine.getByTestId('fine-editor-layers')).toBeVisible()
  await fine.getByRole('button', { name: 'Save to canvas' }).click()
  await expect(fine).toBeHidden()
  const branch = page.getByRole('article', { name: /knight-fine\.png/ })
  await expect(branch).toHaveAttribute('data-parent-card-id', knightId!)
  await expect(branch).toContainText('16 × 16')
  await page.getByRole('article').first().getByRole('button', { name: 'Fine edit' }).click()
  await expect(page.getByRole('dialog', { name: 'Fine edit: the result becomes a branch card' })).toBeVisible()
  await page.keyboard.press('Escape')

  // A reload restores the unsaved canvas from the browser cache.
  await expect.poll(() => page.evaluate(() => new Promise<number>(resolve => {
    const request = indexedDB.open('frameronin-free-image', 1)
    request.onsuccess = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('canvas')) { db.close(); resolve(0); return }
      const get = db.transaction('canvas').objectStore('canvas').get('current')
      get.onsuccess = () => { db.close(); resolve(typeof get.result === 'string' ? JSON.parse(get.result).cards.length : 0) }
    }
    request.onerror = () => resolve(-1)
  }))).toBe(2)
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByTestId('canvas-cache')).toHaveText('Restored the unsaved canvas from the browser cache')
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.getByRole('article').first().getByLabel('Send card to').selectOption('turnaround')
  // Character Turnaround is Perfect Directions; the card arrives as its source character.
  await expect(page.getByRole('button', { name: 'Choose character image' })).toBeVisible()
  await expect(page.getByText('knight.png', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Generate directions/ })).toBeEnabled()

  // The hand-off must not discard the unsaved canvas.
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.keyboard.press('z')
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(page.getByRole('article').first()).toContainText('knight.png')
})

test('a lasso drawn faster than React re-renders keeps every vertex', async ({ page }) => {
  await openFreeImage(page)
  const hero = await drawPng(page, 64, 64, [], '#ffffff')
  await page.locator('input[multiple]').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: hero })
  await page.getByRole('article').first().getByRole('button', { name: 'Repaint area' }).click()
  const repaint = page.getByRole('dialog', { name: 'Repaint: circle the area to replace' })
  const lasso = repaint.getByRole('img', { name: 'Lasso canvas' })
  await expect(lasso).toBeVisible()
  // All pointer events are dispatched in one task, so no re-render happens between the moves.
  await lasso.evaluate((img: HTMLImageElement) => {
    const box = img.getBoundingClientRect()
    const scale = box.width / img.naturalWidth
    const at = (type: string, [x, y]: number[]) => img.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: box.left + x * scale, clientY: box.top + y * scale,
    }))
    const corners = [[16, 16], [48, 16], [48, 48], [16, 48], [16, 20]]
    at('pointerdown', corners[0])
    for (const corner of corners.slice(1)) at('pointermove', corner)
    at('pointerup', corners[corners.length - 1])
  })
  await expect(repaint.getByRole('status')).toHaveText('Selection closed')
  const vertices = await repaint.locator('svg polygon').getAttribute('points')
  expect(vertices?.trim().split(/\s+/)).toHaveLength(5)
})
