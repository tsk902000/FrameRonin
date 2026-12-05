import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** Solid-colour PNG fixtures drawn in the page. */
async function solid(page: Page, width: number, height: number, colour: string): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height, colour }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = colour
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, colour })
  return Buffer.from(base64, 'base64')
}

async function centerPixel(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('[data-tile-key="0,0"] img')!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(2, 2, 1, 1).data)
  })
}

async function uploadVia(page: Page, button: string, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('[data-tile-key="0,0"]').getByRole('button', { name: button }).click()
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer })
}

test('tile cards upload, unload and download single layers, and replace the main image in place', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: await solid(page, 400, 200, '#00c800') })
  const panel = page.getByRole('complementary', { name: 'Layers' })
  const centre = page.locator('[data-tile-key="0,0"]')
  const tileCount = await page.locator('[data-tile-key]').count()
  await centre.click()

  await panel.getByText('Surface', { exact: true }).click()
  await uploadVia(page, 'Upload Surface', 'surface.png', await solid(page, 800, 400, '#0000ff'))
  await expect(page.getByText('Surface of 0,0 replaced with your image.')).toBeVisible()
  await expect.poll(() => centerPixel(page)).toEqual([0, 0, 255, 255])
  await centre.getByRole('button', { name: 'Unload Surface' }).click()
  await expect(centre).toHaveClass(/map-stitch-layer-missing/)

  await panel.getByText('Objects', { exact: true }).click()
  await uploadVia(page, 'Upload Objects', 'objects.png', await solid(page, 400, 200, '#ff0000'))
  await expect.poll(() => centerPixel(page)).toEqual([255, 0, 0, 255])
  // A new black layer makes the object layer built from the old pair stale, so it is dropped.
  await panel.getByText('Black', { exact: true }).click()
  await uploadVia(page, 'Upload Black', 'black.png', await solid(page, 400, 200, '#000000'))
  await panel.getByText('Objects', { exact: true }).click()
  await expect(centre).toHaveClass(/map-stitch-layer-missing/)

  await panel.getByText('Mask', { exact: true }).click()
  await expect(centre.getByRole('button', { name: 'Upload Mask' })).toBeDisabled()

  await panel.getByText('Overall', { exact: true }).click()
  await uploadVia(page, '上传', 'main.png', await solid(page, 400, 200, '#ffff00'))
  await expect(page.getByText('Main image replaced; tiles, regions and other layers are kept.')).toBeVisible()
  await expect.poll(() => centerPixel(page)).toEqual([255, 255, 0, 255])
  await expect(page.locator('[data-tile-key]')).toHaveCount(tileCount)

  const download = page.waitForEvent('download')
  await centre.getByRole('button', { name: 'Download overall' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('main.png')
  expect((await readFile((await file.path())!)).length).toBeGreaterThan(0)
})

test('tile cards cannot replace the main image or touch layers while auto expansion runs', async ({ page }) => {
  let release: (() => void) | null = null
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  // Each generation is held until the test releases it, so the run stays busy while the card is checked.
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    await new Promise<void>(resolve => { release = resolve })
    await route.fulfill({ status: 503, json: { detail: 'fixture outage' } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: await solid(page, 400, 200, '#00c800') })
  const panel = page.getByRole('complementary', { name: 'Layers' })
  const centre = page.locator('[data-tile-key="0,0"]')
  await centre.click()

  await page.getByRole('button', { name: '自动扩图' }).click()
  await page.getByRole('button', { name: '连接本地生成代理' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-map-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const runOnce = async (checks: () => Promise<void>) => {
    await page.getByRole('button', { name: '自动扩图' }).click()
    await dialog.getByLabel('地图提示词').fill('A mossy road')
    await dialog.getByRole('button', { name: '开始生成 2 块' }).click()
    await expect.poll(() => release !== null).toBe(true)
    await checks()
    await dialog.getByRole('button', { name: '停止队列' }).click()
    release?.()
    release = null
    await expect(dialog.getByRole('status')).toHaveText('已停止，已完成 0 块。')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  }

  const uploadMain = centre.getByRole('button', { name: '上传' })
  await runOnce(() => expect(uploadMain).toBeDisabled())
  await expect(uploadMain).toBeEnabled()

  await panel.getByText('Surface', { exact: true }).click()
  await uploadVia(page, 'Upload Surface', 'surface.png', await solid(page, 400, 200, '#0000ff'))
  const uploadSurface = centre.getByRole('button', { name: 'Upload Surface' })
  const unloadSurface = centre.getByRole('button', { name: 'Unload Surface' })
  await runOnce(async () => {
    await expect(uploadSurface).toBeDisabled()
    await expect(unloadSurface).toBeDisabled()
  })
  await expect(uploadSurface).toBeEnabled()
  await expect(unloadSurface).toBeEnabled()
})
