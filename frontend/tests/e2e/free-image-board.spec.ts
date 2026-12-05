import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { MAX_REFERENCE_DATA, emptyProject, keepReferences, readProject, serializeProject } from '../../src/lib/freeImageCanvas'

type Box = [number, number, number, number, string]

const DAMAGED_CACHE = '{"format":"frameronin-image-canvas/2","cards":"damaged"}'

/** Reads (or, with `value`, writes) the cached Free Image canvas in IndexedDB. */
function canvasCache(page: Page, value?: string): Promise<string | null> {
  return page.evaluate(value => new Promise<string | null>((resolve, reject) => {
    const request = indexedDB.open('frameronin-free-image', 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('canvas') }
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('canvas', value === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('canvas')
      const access = value === undefined ? store.get('current') : store.put(value, 'current')
      tx.oncomplete = () => { db.close(); resolve(value === undefined ? (typeof access.result === 'string' ? access.result : null) : value) }
      tx.onerror = () => reject(tx.error)
    }
    request.onerror = () => reject(request.error)
  }), value)
}

async function openFreeImage(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
}

async function png(page: Page, width: number, height: number, boxes: Box[], background?: string): Promise<Buffer> {
  return Buffer.from(await page.evaluate(({ width, height, boxes, background }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height) }
    for (const [x, y, w, h, color] of boxes) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h) }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, boxes, background }), 'base64')
}

test('several style cards and uploaded references are numbered, capped at three and kept in saved canvases', async ({ page }) => {
  await openFreeImage(page)
  const colors = ['#ff0000', '#00ff00', '#0000ff']
  const images = await Promise.all(colors.map(color => png(page, 6, 6, [], color)))
  await page.locator('input[multiple]').setInputFiles(images.map((buffer, i) => ({ name: `card-${i}.png`, mimeType: 'image/png', buffer })))
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(3)
  await cards.nth(0).getByRole('button', { name: 'Content reference' }).click()
  await cards.nth(1).getByRole('button', { name: 'Style reference' }).click()
  await cards.nth(2).getByRole('button', { name: 'Style reference' }).click()
  await expect(cards.nth(2).getByRole('button', { name: 'Style reference' })).toHaveAttribute('aria-pressed', 'true')
  const tray = page.getByRole('region', { name: 'Uploaded references' })
  await tray.getByLabel('Add reference images').setInputFiles({ name: 'upload.png', mimeType: 'image/png', buffer: images[0] })
  await expect(tray.getByRole('img', { name: 'upload.png' })).toBeVisible()
  await expect(tray.getByTestId('reference-count')).toHaveText('3 of 4 references are sent')
  await expect(tray.getByRole('status')).toContainText('so 1 are left out')

  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  const sent = page.waitForRequest('**/api/image-agents/generate-with-reference')
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: images[1] }))
  await page.getByLabel('Image description').fill('A lantern')
  await page.getByRole('button', { name: 'Generate with style reference' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-board-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  const request = await sent
  const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
  expect(String(form.get('prompt')).replace(/\r\n/g, '\n')).toContain('Use reference image 1 for content.\nUse reference images 2–3 for style.')
  expect((form.getAll('reference') as File[]).map(file => file.name)).toEqual(['card-0.png', 'card-1.png', 'card-2.png'])
  await dialog.getByRole('button', { name: 'Close' }).click()

  await tray.getByRole('button', { name: 'Remove reference upload.png' }).click()
  await expect(tray.getByTestId('reference-count')).toHaveText('3 of 3 references are sent')
  await tray.getByLabel('Add reference images').setInputFiles({ name: 'kept.png', mimeType: 'image/png', buffer: images[2] })
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save canvas' }).click()
  const saved = JSON.parse((await readFile(await (await saving).path())).toString('utf8'))
  expect(saved.format).toBe('frameronin-image-canvas/2')
  expect(saved.styles).toHaveLength(2)
  expect(saved.references.map((item: { name: string }) => item.name)).toEqual(['kept.png'])
  await page.getByRole('button', { name: 'New canvas' }).click()
  await page.getByRole('button', { name: 'OK' }).click()
  await page.locator('input[accept=".json"]').setInputFiles({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(1).getByRole('button', { name: 'Style reference' })).toHaveAttribute('aria-pressed', 'true')
  await expect(tray.getByRole('img', { name: 'kept.png' })).toBeVisible()
})

test('cards are placed freely, the wheel zooms and tidy returns them to the grid; a reload restores the canvas', async ({ page }) => {
  await openFreeImage(page)
  const image = await png(page, 6, 6, [], '#336699')
  await page.locator('input[multiple]').setInputFiles([0, 1].map(i => ({ name: `tile-${i}.png`, mimeType: 'image/png', buffer: image })))
  const wrappers = page.locator('[data-card-x]')
  await expect(wrappers).toHaveCount(2)
  await expect(wrappers.nth(1)).toHaveAttribute('data-card-x', '256')
  const handle = page.getByRole('button', { name: 'Move card tile-0.png' })
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-x', '16')
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-y', '64')
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 40, { steps: 5 })
  await page.mouse.up()
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-x', '116')
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-y', '104')

  const zoom = page.getByTestId('canvas-zoom')
  await page.getByRole('region', { name: 'Image canvas', exact: true }).hover()
  await page.mouse.wheel(0, -120)
  await expect(zoom).toHaveText('125%')
  await page.mouse.wheel(0, 120)
  await expect(zoom).toHaveText('100%')

  await page.getByRole('button', { name: 'Tidy cards' }).click()
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-x', '0')
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-y', '0')
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-x', '16')

  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
  await expect(page.getByTestId('canvas-cache')).toHaveText('Restored the unsaved canvas from the browser cache')
  await expect(wrappers).toHaveCount(2)
  await expect(wrappers.nth(0)).toHaveAttribute('data-card-x', '16')
})

test('a cached canvas that cannot be restored is kept until the canvas changes', async ({ page }) => {
  const unrestored = 'The cached canvas could not be restored. It stays in the browser cache until you change this canvas.'
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await canvasCache(page, DAMAGED_CACHE)
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByTestId('canvas-cache')).toHaveText(unrestored)
  // Neither the empty canvas nor reopening it saves over the cache that could not be read.
  await page.waitForTimeout(1200)
  expect(await canvasCache(page)).toBe(DAMAGED_CACHE)
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.keyboard.press('z')
  await expect(page.getByTestId('canvas-cache')).toHaveText(unrestored)
  await page.waitForTimeout(1200)
  expect(await canvasCache(page)).toBe(DAMAGED_CACHE)

  // Changing the canvas makes it the one the cache keeps.
  await page.locator('input[multiple]').setInputFiles({ name: 'fresh.png', mimeType: 'image/png', buffer: await png(page, 6, 6, [], '#123456') })
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByTestId('canvas-cache')).toHaveCount(0)
  await expect.poll(() => canvasCache(page)).toContain('fresh.png')
})

test('the reference tray keeps the newest uploads within its count and total size', () => {
  const reference = (id: string, size: number) => ({ id, name: `${id}.png`, data: 'x'.repeat(size), width: 1, height: 1 })
  const ids = (list: { id: string }[]) => list.map(item => item.id)
  expect(ids(keepReferences([reference('a', 10)], [reference('b', 10)]))).toEqual(['a', 'b'])
  expect(ids(keepReferences(['a', 'b', 'c', 'd'].map(id => reference(id, 10)), [reference('e', 10)]))).toEqual(['b', 'c', 'd', 'e'])
  const third = Math.floor(MAX_REFERENCE_DATA / 3)
  expect(ids(keepReferences([reference('a', third), reference('b', third)], [reference('c', third), reference('d', 10)]))).toEqual(['b', 'c', 'd'])
})

test('saved canvases whose uploaded references exceed the tray size are rejected', async () => {
  const data = 'data:image/png;base64,' + 'A'.repeat(MAX_REFERENCE_DATA)
  const text = serializeProject({ ...emptyProject, references: [{ id: 'big', name: 'big.png', data, width: 1, height: 1 }] })
  await expect(readProject(new File([text], 'canvas.json', { type: 'application/json' }))).rejects.toThrow('Invalid references')
})

test('Perfect Directions sends its sheet back to the source card as a branch', async ({ page }) => {
  await openFreeImage(page)
  const hero = await png(page, 8, 8, [[2, 1, 4, 6, '#c82828']])
  await page.locator('input[multiple]').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: hero })
  const heroId = await page.getByRole('article').first().getAttribute('data-card-id')
  await page.getByRole('article').first().getByLabel('Send card to').selectOption('turnaround')
  await expect(page.getByText('hero.png', { exact: true })).toBeVisible()
  const cells: Box[] = [0, 1, 2, 3, 5, 6, 7, 8].map(index => [(index % 3) * 8 + 2, Math.floor(index / 3) * 8 + 1, 4, 6, `rgb(${20 * (index + 1)},40,120)`])
  const grid = await png(page, 24, 24, cells, '#00ff00')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: grid }))
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Character Turnaround' })
  await dialog.getByLabel('Local connection token').fill('board-directions-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await page.getByRole('button', { name: 'Back to Free Image as a branch card' }).click()

  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
  const branch = page.getByRole('article', { name: /perfect-eight-directions\.png/ })
  await expect(branch).toHaveAttribute('data-parent-card-id', heroId!)
  await expect(page.getByRole('article')).toHaveCount(2)
})

test('legacy canvas files with a single style card still load', async ({ page }) => {
  await openFreeImage(page)
  const data = 'data:image/png;base64,' + (await png(page, 4, 4, [], '#123456')).toString('base64')
  const legacy = { format: 'frameronin-image-canvas/1', prompt: 'old', content: null, style: 'a1',
    cards: [{ id: 'a1', parent: null, name: 'old.png', data }] }
  await page.locator('input[accept=".json"]').setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) })
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article').getByRole('button', { name: 'Style reference' })).toHaveAttribute('aria-pressed', 'true')
})
