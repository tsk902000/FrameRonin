import { expect, test, type Page } from '@playwright/test'

type Rgb = [number, number, number]

/** A PNG with optional flat background and solid boxes. */
async function png(page: Page, width: number, height: number, boxes: [number, number, number, number, Rgb][], background?: Rgb): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height, boxes, background }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) {
      ctx.fillStyle = `rgb(${background.join(',')})`
      ctx.fillRect(0, 0, width, height)
    }
    for (const [x, y, w, h, color] of boxes) {
      ctx.fillStyle = `rgb(${color.join(',')})`
      ctx.fillRect(x, y, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, boxes, background })
  return Buffer.from(base64, 'base64')
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
})

test('the API turnaround route offers direction follow-ups and keeps Free Sequence inside the API routes', async ({ page }) => {
  await page.goto('/api-image/simple?preset=turnaround')
  const source = await png(page, 8, 8, [[2, 1, 4, 6, [200, 40, 40]]])
  await page.getByLabel('Choose character image').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: source })
  const cells = [0, 1, 2, 3, 5, 6, 7, 8].map(index => [(index % 3) * 8 + 2, Math.floor(index / 3) * 8 + 1, 4, 6, [20 * (index + 1), 40, 120]] as [number, number, number, number, Rgb])
  const grid = await png(page, 24, 24, cells, [0, 255, 0])
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: grid }))
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Character Turnaround' })
  await dialog.getByLabel('Local connection token').fill('route-handoff-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole('button', { name: 'Add weapon' })).toBeVisible()
  await page.getByRole('button', { name: 'Front ↓' }).click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  await expect(page).toHaveURL(/\/api-image\/simple\?preset=free-sequence$/)
  await expect(page.getByRole('heading', { name: 'Free Sequence' })).toBeVisible()
  await expect(page.getByText('direction-front.png', { exact: true })).toBeVisible()
})

test('the API free-sequence route hands its result sheet to Sheet Pro', async ({ page }) => {
  await page.goto('/api-image/simple?preset=free-sequence')
  const colors: Rgb[] = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255], [128, 64, 0], [64, 0, 128]]
  const sheet = await png(page, 32, 16, colors.map((color, i) => [(i % 4) * 8, Math.floor(i / 4) * 8, 8, 8, color]))
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'walk.png', mimeType: 'image/png', buffer: sheet })
  await expect(page.getByRole('checkbox', { name: 'Frame 8', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Send to Sheet Pro' }).click()
  await expect(page.getByText('walk-sequence.png').first()).toBeVisible()
})
