import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** 3 columns of 8×8 blocks: [screen, 50% mix of the glow over the screen, opaque glow]; second row holds gray smoke at 50%. */
async function screenImage(page: Page, screen: [number, number, number], glow: [number, number, number]) {
  return page.evaluate(({ screen, glow }) => {
    const c = document.createElement('canvas')
    c.width = 24
    c.height = 16
    const ctx = c.getContext('2d')!
    const mix = (f: number[], a: number) => f.map((v, k) => Math.round(a * v + (1 - a) * screen[k]!))
    const fill = (rgb: number[], x: number, y: number) => { ctx.fillStyle = `rgb(${rgb.join(',')})`; ctx.fillRect(x, y, 8, 8) }
    fill(screen, 0, 0); fill(mix(glow, 0.5), 8, 0); fill(glow, 16, 0)
    fill(screen, 0, 8); fill(mix([128, 128, 128], 0.5), 8, 8); fill(screen, 16, 8)
    return c.toDataURL().split(',')[1]!
  }, { screen, glow })
}

async function resultPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByLabel('Effect matte result').evaluate((canvas: HTMLCanvasElement, [px, py]) => [...canvas.getContext('2d')!.getImageData(px!, py!, 1, 1).data], [x, y])
}

test('translucent effect matte recovers glow colour, smoke alpha and black-screen glow', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Matte & BG Removal', { exact: true }).first().click()
  await page.getByText('Translucent FX', { exact: true }).click()
  const input = page.locator('input[type=file][accept*=".png"]').first()
  await input.setInputFiles({ name: 'glow.png', mimeType: 'image/png', buffer: Buffer.from(await screenImage(page, [0, 255, 0], [255, 0, 0]), 'base64') })
  await expect(page.getByTestId('effect-matte')).toBeVisible()

  await page.getByRole('button', { name: 'Green screen' }).click()
  await expect(page.getByTestId('effect-matte-key')).toHaveAttribute('data-color', '#00ff00')
  await page.getByRole('spinbutton', { name: 'Background cleanup' }).fill('0')
  await expect.poll(() => resultPixel(page, 1, 1)).toEqual([0, 0, 0, 0])
  const mixed = await resultPixel(page, 10, 2)
  expect(mixed[0]).toBeGreaterThan(245)
  expect(mixed[1]).toBeLessThan(8)
  expect(Math.abs(mixed[3]! - 128)).toBeLessThanOrEqual(2)
  expect(await resultPixel(page, 18, 2)).toEqual([255, 0, 0, 255])
  const smokeColour = (await resultPixel(page, 10, 10))[3]!
  expect(Math.abs(smokeColour - 64)).toBeLessThanOrEqual(3)
  await page.getByText('Smoke / veil', { exact: true }).click()
  await expect.poll(async () => (await resultPixel(page, 10, 10))[3]!).toBeGreaterThan(124)

  await page.getByText('Alpha mask', { exact: true }).click()
  await expect.poll(() => resultPixel(page, 18, 2)).toEqual([255, 255, 255, 255])
  await page.getByText('Check on black', { exact: true }).click()
  await expect(page.getByTestId('effect-matte-backdrop')).toHaveAttribute('data-backdrop', 'black')
  await page.getByText('Colour result', { exact: true }).click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download transparent PNG' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('glow_fx.png')
  const bytes = (await readFile(await file.path())).toString('base64')
  const exported = await page.evaluate(async (b64) => {
    const blob = await (await fetch('data:image/png;base64,' + b64)).blob()
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none' })
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ctx.getImageData(1, 1, 1, 1).data[3], ctx.getImageData(18, 2, 1, 1).data[3]]
  }, bytes)
  expect(exported).toEqual([24, 16, 0, 255])

  await page.getByLabel('Source').click({ position: { x: 2, y: 2 } })
  await expect(page.getByText('(Sampled)')).toBeVisible()
  await expect(page.getByTestId('effect-matte-key')).toHaveAttribute('data-color', '#00ff00')

  await input.setInputFiles({ name: 'flash.png', mimeType: 'image/png', buffer: Buffer.from(await screenImage(page, [0, 0, 0], [255, 128, 0]), 'base64') })
  await expect(page.getByRole('button', { name: 'Black screen' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('spinbutton', { name: 'Residual despill' })).toHaveCount(0)
  await page.getByRole('spinbutton', { name: 'Background cleanup' }).fill('0')
  await expect.poll(() => resultPixel(page, 1, 1)).toEqual([0, 0, 0, 0])
  const flash = await resultPixel(page, 10, 2)
  expect(flash[0]).toBeGreaterThan(250)
  expect(Math.abs(flash[1]! - 128)).toBeLessThanOrEqual(3)
  expect(Math.abs(flash[3]! - 128)).toBeLessThanOrEqual(2)
})
