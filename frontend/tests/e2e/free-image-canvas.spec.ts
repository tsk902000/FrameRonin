import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('accepts a desktop-agent WebP result as a canvas card', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await page.getByLabel('Image description').fill('Use my desktop result')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Desktop agent' }).click()
  const webp = await page.evaluate(() => document.createElement('canvas').toDataURL('image/webp').split(',')[1])
  await dialog.locator('input[type=file]').setInputFiles({name: 'desktop.webp', mimeType: 'image/webp', buffer: Buffer.from(webp, 'base64')})
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  const result = page.getByRole('article')
  await expect(result).toHaveCount(1)
  await expect(result.getByRole('img')).toHaveAttribute('src', 'data:image/webp;base64,' + webp)
})

test('branches a local canvas, restores lineage and rejects a corrupt project atomically', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 6
    canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(1, 1, 4, 2)
    return canvas.toDataURL().split(',')[1]
  })
  const buffer = Buffer.from(data, 'base64')
  await page.locator('input[multiple]').setInputFiles(['seed.png', 'style.png'].map(name => ({ name, mimeType: 'image/png', buffer })))
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  const seed = cards.first()
  const id = await seed.getAttribute('data-card-id')
  await seed.getByRole('button', { name: 'Content reference' }).click()
  await cards.nth(1).getByRole('button', { name: 'Style reference' }).click()
  await page.getByLabel('Image description').fill('A'.repeat(4000))
  await page.getByRole('button', { name: 'Generate with style reference' }).click()
  await expect(page.getByRole('alert')).toContainText('4,000 characters')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Image description').fill('A small red sprite')
  await page.getByRole('button', { name: 'Generate with style reference' }).click()
  await expect(page.getByRole('dialog').getByLabel('Image description')).toHaveValue(/reference image 1 for content[\s\S]*reference image 2 for style/)
  await page.keyboard.press('Escape')
  for (const chain of [['Crop', 'Resize'], ['Resize', 'Crop']]) {
    await seed.getByRole('button', { name: 'Process image' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Apply chain' })).toBeDisabled()
    for (const name of chain) await dialog.getByRole('button', { name, exact: true }).click()
    await dialog.getByLabel('Crop margin on each edge').fill('1')
    await dialog.getByLabel('Resize width').fill('8')
    await dialog.getByLabel('Resize height').fill('8')
    await dialog.getByRole('button', { name: 'Apply chain' }).click()
    await expect(dialog).toBeHidden()
  }
  await expect(cards).toHaveCount(4)
  const child = cards.nth(2)
  await expect(child).toHaveAttribute('data-parent-card-id', id!)
  await expect(cards.nth(3)).toHaveAttribute('data-parent-card-id', id!)
  await expect(child).toContainText('8 × 8')
  await expect(cards.nth(3)).toContainText('6 × 6')
  const downloading = page.waitForEvent('download')
  await child.locator('[download]').click()
  const png = await readFile(await (await downloading).path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([8, 8])
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save canvas' }).click()
  const saved = await readFile(await (await saving).path())
  expect(JSON.parse(saved.toString()).cards[0].data).toBe('data:image/png;base64,' + data)
  await page.goto('/') // refresh keeps the open tool, so start again from home
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Image Canvas', exact: true }).click()
  const picker = page.locator('input[accept=".json"]')
  await picker.setInputFiles({ name: 'canvas.json', mimeType: 'application/json', buffer: saved })
  await expect(cards).toHaveCount(4)
  await expect(child).toHaveAttribute('data-parent-card-id', id!)
  await expect(seed.getByRole('button', { name: 'Content reference' })).toHaveAttribute('aria-pressed', 'true')
  const bad = JSON.parse(saved.toString())
  bad.cards[2].parent = 'missing'
  await picker.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) })
  await expect(page.getByRole('alert')).toContainText('Invalid card')
  await expect(cards).toHaveCount(4)
})


test('runs cleanup and palette nodes and preserves the source', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 32, 32)
    ctx.fillStyle = 'blue'
    ctx.fillRect(8, 8, 16, 16)
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[multiple]').setInputFiles({ name: 'tile.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  const cards = page.getByRole('article')
  await cards.first().getByRole('button', { name: 'Process image' }).click()
  const dialog = page.getByRole('dialog')
  for (const name of ['Remove connected background', 'Color quantization', 'Perfect Pixel']) {
    await dialog.getByRole('button', { name, exact: true }).click()
  }
  await dialog.getByRole('button', { name: 'Apply chain' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Could not detect a pixel grid')
  await expect(cards).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Perfect Pixel', exact: true }).click()
  await dialog.getByRole('button', { name: 'Apply chain' }).click()
  await expect(cards).toHaveCount(2)
  await expect(cards.first().getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + data)
  const alphas = await cards.last().getByRole('img').evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return [ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3]]
  })
  expect(alphas).toEqual([0, 255])
})
