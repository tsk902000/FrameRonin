import { expect, test } from '@playwright/test'

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

test('sends stash images into the sandboxed SkelForm editor as textures', async ({ page }) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    if (window !== window.top) return
    localStorage.setItem('spritebook_lang', 'en')
    const canvas = document.createElement('canvas')
    canvas.width = 12
    canvas.height = 20
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c03030'
    ctx.fillRect(2, 2, 8, 16)
    sessionStorage.setItem('spritebook_stash', JSON.stringify([{ id: 'arm', url: canvas.toDataURL('image/png'), name: 'upper arm.png' }]))
  })
  await page.route(/^https?:\/\//, route => ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort())
  await page.goto('/tool/skelForm')
  const editor = page.frameLocator('iframe[title="SkelForm"]')
  const canvas = editor.locator('#canvas')
  await expect(canvas).toBeVisible()
  await expect(editor.locator('#ui-slider')).toHaveCSS('visibility', 'hidden', { timeout: 30_000 })
  await editor.locator('#file-input').setInputFiles('public/skelform-0.9.1/_skellina.skf')
  await expect.poll(() => canvas.evaluate(() => window.getFileName()), { timeout: 20_000 }).toBe('')

  await page.getByText(/^Send materials · Stash 1 images/).click()
  await page.getByRole('checkbox', { name: 'upper arm.png' }).check()
  await page.getByRole('button', { name: 'Send 1 to SkelForm' }).click()
  await expect(page.getByText('SkelForm received 1 images.')).toBeVisible()
  // The editor polls the bridge every frame and empties the queue once the textures are imported.
  await expect.poll(() => canvas.evaluate(() => (window as unknown as { getLoadedImageLen: () => number }).getLoadedImageLen()), { timeout: 15_000 }).toBe(0)
})
