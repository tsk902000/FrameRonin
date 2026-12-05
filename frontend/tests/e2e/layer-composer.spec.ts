import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function pngFixture(page: Page, foreground: boolean) {
  const base64 = await page.evaluate((foreground) => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = foreground ? '#0000ff' : '#ff0000'
    ctx.fillRect(0, 0, 2, 2)
    if (foreground) ctx.clearRect(1, 0, 1, 1)
    return canvas.toDataURL('image/png').split(',')[1]
  }, foreground)
  return Buffer.from(base64, 'base64')
}

test('composes an imported and a generated layer and exports a transparent PNG', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Layer Composer', { exact: true }).click()
  await page.getByRole('tab', { name: 'PSD / raster composer' }).click()
  await page.getByLabel('Canvas width').fill('8')
  await page.getByLabel('Canvas height').fill('8')

  const background = await pngFixture(page, false)
  const foreground = await pngFixture(page, true)
  const picker = page.waitForEvent('filechooser')
  await page.getByText('Choose or drop images', { exact: true }).click()
  await (await picker).setFiles({ name: 'base.png', mimeType: 'image/png', buffer: background })
  await expect(page.getByRole('button', { name: 'base.png', exact: true })).toHaveAttribute('aria-pressed', 'true')

  async function place(x: number, y: number) {
    await page.getByLabel('X position').fill(String(x))
    await page.getByLabel('Y position').fill(String(y))
    await page.getByLabel('Scale (%)').fill('200')
  }

  await place(1, 1)
  const preview = page.getByRole('img', { name: 'Composition preview' })
  const pixel = (x: number, y: number) =>
    preview.evaluate((canvas: HTMLCanvasElement, [x, y]) =>
      Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data), [x, y])
  await expect.poll(() => pixel(1, 1)).toEqual([255, 0, 0, 255])
  await expect.poll(() => pixel(0, 0)).toEqual([0, 0, 0, 0])

  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ json: { codex: true, antigravity: true, claude: true } }),
  )
  await page.route('**/api/image-agents/generate', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ provider: 'antigravity', prompt: 'An isolated blue tile.' })
    await route.fulfill({ contentType: 'image/png', body: foreground })
  })
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const generator = page.getByRole('dialog')
  await generator.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).click()
  await generator.getByLabel('Image description').fill('An isolated blue tile.')
  await generator.getByLabel('Local connection token').fill('composer-fixture-token-1234567890')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(generator.getByText('Antigravity detected locally.')).toBeVisible()
  await generator.getByRole('button', { name: 'Generate image', exact: true }).click()
  await generator.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(generator).toBeHidden()
  await expect(page.getByRole('button', { name: 'frameronin-antigravity.png', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await place(2, 2)
  await expect.poll(() => pixel(2, 2)).toEqual([0, 0, 255, 255])
  await expect.poll(() => pixel(3, 2)).toEqual([0, 0, 255, 255])
  await expect.poll(() => pixel(4, 2)).toEqual([255, 0, 0, 255])

  await page.getByLabel('Opacity (%)').fill('50')
  await expect.poll(async () => {
    const [red, , blue, alpha] = await pixel(2, 2)
    return red > 100 && blue > 100 && alpha === 255
  }).toBe(true)
  await page.getByLabel('Opacity (%)').fill('100')
  await page.getByRole('button', { name: 'Send backward', exact: true }).click()
  await expect.poll(() => pixel(2, 2)).toEqual([255, 0, 0, 255])
  await page.getByRole('button', { name: 'Hide layer base.png', exact: true }).click()
  await expect.poll(() => pixel(2, 2)).toEqual([0, 0, 255, 255])

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download transparent PNG', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('layer-composition.png')
  const bytes = [...await readFile(await download.path())]
  const exported = await page.evaluate(async (data: number[]) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }))
    try {
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return {
        size: [canvas.width, canvas.height],
        visible: Array.from(ctx.getImageData(2, 2, 1, 1).data),
        transparent: Array.from(ctx.getImageData(4, 2, 1, 1).data),
      }
    } finally {
      image.close()
    }
  }, bytes)
  expect(exported).toEqual({ size: [8, 8], visible: [0, 0, 255, 255], transparent: [0, 0, 0, 0] })
})
