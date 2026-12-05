import { expect, test, type Page } from '@playwright/test'

/** In-memory stand-in for the File System Access directory picker. */
function installFakeFolder() {
  const files = new Map<string, File>()
  const fileHandle = (name: string) => ({
    kind: 'file' as const, name,
    getFile: async () => files.get(name) ?? new File([], name),
    createWritable: async () => {
      const parts: BlobPart[] = []
      return {
        write: async (data: BlobPart) => { parts.push(data) },
        close: async () => { files.set(name, new File(parts, name, { type: 'application/json' })) },
      }
    },
  })
  const folder = {
    kind: 'directory' as const, name: 'fixture-folder',
    async *values() { for (const name of files.keys()) yield fileHandle(name) },
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      if (!files.has(name) && !options?.create) throw new DOMException('missing', 'NotFoundError')
      return fileHandle(name)
    },
    removeEntry: async (name: string) => { files.delete(name) },
  }
  Object.assign(window, { showDirectoryPicker: async () => folder })
}

async function openFreeImage(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.addInitScript(installFakeFolder)
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
}

async function tinyPng(page: Page, color: string): Promise<Buffer> {
  return Buffer.from(await page.evaluate(fill => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, 4, 4)
    return canvas.toDataURL().split(',')[1]
  }, color), 'base64')
}

test('zooms, focuses the newest card and accepts dropped files and image links', async ({ page }) => {
  await openFreeImage(page)
  const red = await tinyPng(page, '#ff0000')
  await page.route('https://assets.example.test/sprites/hero%20icon.png', route => route.fulfill({
    contentType: 'image/png', body: red, headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  await page.route('https://assets.example.test/readme.txt', route => route.fulfill({
    contentType: 'text/plain', body: 'not an image', headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  const zoom = page.getByTestId('canvas-zoom')
  await expect(zoom).toHaveText('100%')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(zoom).toHaveText('125%')
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect(zoom).toHaveText('80%')
  const viewport = page.getByRole('region', { name: 'Image canvas', exact: true })
  await viewport.hover()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.keyboard.up('Control')
  await expect(zoom).toHaveText('100%')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Reset view' }).click()
  await expect(zoom).toHaveText('100%')

  const dropZone = page.getByRole('region', { name: 'Drop a stashed image here to add a card' })
  await dropZone.evaluate((element, base64) => {
    const transfer = new DataTransfer()
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    transfer.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }))
    element.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, red.toString('base64'))
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('dropped.png')
  const dropLink = (url: string) => dropZone.evaluate((element, link) => {
    const transfer = new DataTransfer()
    transfer.setData('text/uri-list', link)
    element.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, url)
  await dropLink('https://assets.example.test/sprites/hero%20icon.png')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(1)).toContainText('hero_icon.png')
  await expect(cards.nth(1).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + red.toString('base64'))
  await dropLink('https://assets.example.test/readme.txt')
  await expect(page.getByRole('alert')).toContainText('The dropped link is not a readable image')
  await dropLink('javascript:alert(1)')
  await expect(cards).toHaveCount(2)
  const unsupportedHandled = await dropZone.evaluate(element => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['GIF89a'], 'spinner.gif', { type: 'image/gif' }))
    return !element.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  })
  expect(unsupportedHandled).toBe(true)
  await expect(page.getByRole('alert')).toContainText('Only PNG, JPEG or WebP images can be dropped here')
  await expect(cards).toHaveCount(2)

  await page.getByRole('button', { name: 'Focus newest image' }).click()
  await expect(cards.nth(1)).toHaveAttribute('data-focused', 'true')
  await expect(cards.first()).not.toHaveAttribute('data-focused', 'true')

  await cards.first().getByRole('button', { name: 'Split', exact: true }).click()
  const split = page.getByRole('dialog', { name: 'Split image' })
  await split.getByLabel('Split rows').fill('1')
  await split.getByLabel('Split columns').fill('2')
  await split.getByRole('button', { name: 'Split into cards' }).click()
  await expect(cards).toHaveCount(4)
  await expect(cards.nth(1)).toContainText('hero_icon.png')
  await page.getByRole('button', { name: 'Tidy cards' }).click()
  await expect(cards.nth(1)).toContainText('dropped-r1c1.png')
  await expect(cards.nth(2)).toContainText('dropped-r1c2.png')
  await expect(cards.nth(3)).toContainText('hero_icon.png')
})

test('saves canvases into the chosen local folder and loads them back', async ({ page }) => {
  await openFreeImage(page)
  const blue = await tinyPng(page, '#0000ff')
  await page.locator('input[multiple]').setInputFiles({ name: 'blue.png', mimeType: 'image/png', buffer: blue })
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(1)
  const archives = page.getByRole('region', { name: 'Local folder archives' })
  await archives.getByRole('button', { name: 'Choose local folder' }).click()
  await expect(archives).toContainText('Local folder archives · fixture-folder')
  await expect(archives).toContainText('This folder has no Free Image canvas archives yet.')
  await archives.getByRole('button', { name: 'Save to folder' }).click()
  await expect(archives.getByRole('listitem')).toHaveCount(1)
  await expect(archives.getByRole('listitem')).toContainText(/free-image-canvas_\d{8}-\d{6}\.json/)

  await page.getByRole('button', { name: 'New canvas' }).click()
  await page.getByRole('button', { name: 'OK' }).click()
  await expect(cards).toHaveCount(0)
  await archives.getByRole('button', { name: 'Load this archive' }).click()
  await expect(cards).toHaveCount(1)
  await expect(cards.first().getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + blue.toString('base64'))

  await page.locator('input[multiple]').setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: blue })
  await expect(cards).toHaveCount(2)
  await archives.getByRole('button', { name: 'Load this archive' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(cards).toHaveCount(2)
})
