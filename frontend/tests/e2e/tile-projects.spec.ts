import { expect, test, type Page } from '@playwright/test'

async function dismissNotice(page: Page) {
  await page.getByRole('button', { name: '继续使用' }).click()
}

const editorHeading = (page: Page) => page.getByRole('heading', { name: 'Tile Map Editor', level: 4 })

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

const autosaved = (page: Page) => page.evaluate(() => new Promise<boolean>((resolve) => {
  const request = indexedDB.open('frameronin-tile-autosave', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('projects')
  request.onerror = () => resolve(false)
  request.onsuccess = () => {
    const db = request.result
    const get = db.transaction('projects', 'readonly').objectStore('projects').get('current')
    get.onsuccess = () => { db.close(); resolve(!!get.result) }
    get.onerror = () => { db.close(); resolve(false) }
  }
}))

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('opens the tile editor from the /tile deep link and keeps the route in browser history', async ({ page }) => {
  await page.goto('/tile')
  await expect(editorHeading(page)).toBeVisible()
  await page.getByRole('button', { name: 'Back to home' }).click()
  await expect(page).toHaveURL(/\/$/)
  await dismissNotice(page)
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await expect(page).toHaveURL(/\/tile$/)
  await expect(editorHeading(page)).toBeVisible()
  await page.goBack()
  await expect(editorHeading(page)).toBeHidden()
  await page.goForward()
  await expect(editorHeading(page)).toBeVisible()
})

test('autosaves the working project, offers restore after reload and remembers brush preferences', async ({ page }) => {
  await page.goto('/tile')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 16, 16)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(16, 0, 16, 16)
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Brush size').fill('2')
  await page.getByLabel('Tile map canvas').press('Space')
  await expect.poll(() => pixel(page, 24, 24)).toEqual([255, 0, 0, 255])
  await expect.poll(() => autosaved(page), { timeout: 10_000 }).toBe(true)

  await page.reload()
  await expect(page.getByText(/An autosaved tile project from/)).toBeVisible()
  await expect(page.getByLabel('Brush size')).toHaveValue('2')
  await expect.poll(() => pixel(page, 24, 24)).toEqual([0, 0, 0, 0])
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect.poll(() => pixel(page, 24, 24)).toEqual([255, 0, 0, 255])
  await expect(page.getByText(/An autosaved tile project from/)).toBeHidden()

  await page.reload()
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByText(/An autosaved tile project from/)).toBeHidden()
  await expect.poll(() => autosaved(page)).toBe(false)
  await page.reload()
  await expect(editorHeading(page)).toBeVisible()
  await expect(page.getByText(/An autosaved tile project from/)).toHaveCount(0)
})
