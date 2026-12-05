import { expect, test, type Page } from '@playwright/test'

async function openRonin(page: Page, tool: RegExp) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: tool }).click()
}

test('Sheet Pro onion skins render neighboring native cells with offsets and zoom only changes preview scale', async ({ page }) => {
  await openRonin(page, /Sheet Pro/)
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 32
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#00dd00'
    for (let i = 0; i < 6; i++) ctx.fillRect(i * 8 + i, 1, 1, 1)
    return c.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').first().setInputFiles({ name: 'sequence.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Onion skin (previous red, next blue)').check()
  const preview = page.locator('.sprite-adjust-anim-display')
  const previous = preview.locator('canvas[aria-label="Prev"]')
  const next = preview.locator('canvas[aria-label="Next"]')
  const active = preview.locator('canvas:not([aria-label])')
  const sample = (selector: typeof next, x: number) => selector.evaluate((canvas: HTMLCanvasElement, px) =>
    [canvas.width, canvas.height, ...canvas.getContext('2d')!.getImageData(px, 1, 1, 1).data], x)
  await expect(previous).toHaveCount(0)
  await expect.poll(() => sample(next, 1)).toEqual([8, 8, 0, 0, 255, 255])
  await page.getByTitle('Shift right 1px', { exact: true }).last().click()
  await page.getByTitle('Next', { exact: true }).click()
  await expect.poll(() => sample(previous, 1)).toEqual([8, 8, 255, 0, 0, 255])
  await expect.poll(() => sample(next, 2)).toEqual([8, 8, 0, 0, 255, 255])
  await expect.poll(() => sample(active, 1)).toEqual([8, 8, 0, 221, 0, 255])
  const before = await active.evaluate(el => (el as HTMLCanvasElement).style.width)
  await page.getByLabel('2× nearest-neighbor magnifier').check()
  expect(await active.evaluate(el => (el as HTMLCanvasElement).style.width)).toBe(parseInt(before) * 2 + 'px')
  await expect.poll(() => sample(active, 1)).toEqual([8, 8, 0, 221, 0, 255])
  await page.getByLabel('Onion skin (previous red, next blue)').uncheck()
  await expect(previous).toHaveCount(0)
  await expect(next).toHaveCount(0)
})

test('duplicate finder switches from exact RGBA groups to matching visible silhouettes', async ({ page }) => {
  await openRonin(page, /Find duplicate frames after split/)
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 2
    const ctx = c.getContext('2d')!
    for (const [x, color] of [[0,'red'],[2,'red'],[4,'rgba(0,0,255,.5)'],[7,'blue']] as const) {
      ctx.fillStyle = color
      ctx.fillRect(x, 1, 1, 1)
    }
    return c.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').first().setInputFiles({ name:'sheet.png', mimeType:'image/png', buffer:Buffer.from(png,'base64') })
  await page.getByRole('spinbutton').nth(0).fill('4')
  await page.getByRole('spinbutton').nth(1).fill('1')
  await page.getByRole('button', { name:/Find duplicates$/ }).click()
  await expect(page.getByText('Identical pixels — frame #s: 1, 2', {exact:true})).toBeVisible()
  await page.getByLabel('Compare frames by').selectOption('silhouette')
  await page.getByRole('button', { name:/Find duplicates$/ }).click()
  await expect(page.getByText('Matching silhouettes — 1, 2, 3', {exact:true})).toBeVisible()
})
