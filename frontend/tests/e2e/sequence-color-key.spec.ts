import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('keys and shrinks each native frame, rebuilds the alpha edges and preserves the original sheet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  let segmentationRequests = 0
  await page.route('**/api/local-matte', route => {
    if (route.request().method() !== 'GET') segmentationRequests++
    return route.fulfill({ json: { ready: true, model: 'u2netp' } })
  })
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const ai = page.getByLabel('Local AI · U²-Net small')
  const traditional = page.getByLabel('Traditional color key')
  await ai.check()
  await traditional.check()
  await expect(ai).not.toBeChecked()
  await page.getByLabel('Key color').fill('#ff00ff')
  await page.getByLabel('Color tolerance').fill('12')
  const source = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 10
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(0, 0, 20, 10)
    ctx.fillStyle = '#fa00ff'
    ctx.fillRect(0, 0, 1, 1)
    ctx.clearRect(2, 2, 1, 1)
    ctx.fillStyle = 'rgba(255,0,0,0.6)'
    ctx.fillRect(2, 2, 1, 1)
    return c.toDataURL().split(',')[1]
  })
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({
    name: 'poses.png', mimeType: 'image/png', buffer: Buffer.from(source, 'base64'),
  })
  const preview = page.locator('canvas[aria-label="Frame 1"]')
  const alpha = () => preview.evaluate((element: HTMLCanvasElement) => {
    const ctx = element.getContext('2d')!
    return [element.width, element.height, ...[[0, 0], [2, 2], [4, 2], [3, 2]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])]
  })
  await expect.poll(alpha).toEqual([5, 5, 0, 153, 255, 255])
  await page.getByLabel('Edge shrink (px)').fill('1')
  await page.getByLabel('Hard alpha edges').check()
  const rebuild = page.getByRole('button', { name: 'Rebuild frames from original with current settings' })
  await rebuild.click()
  await expect.poll(alpha).toEqual([5, 5, 0, 255, 0, 255])
  const downloaded = page.waitForEvent('download')
  await page.getByText('Download original sheet', { exact: true }).click()
  expect(await readFile(await (await downloaded).path())).toEqual(Buffer.from(source, 'base64'))
  await traditional.uncheck()
  await rebuild.click()
  await expect.poll(alpha).toEqual([5, 5, 255, 153, 255, 255])
  await traditional.check()
  await page.getByRole('button', { name: 'Fishing and gathering', exact: true }).click()
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(source, 'base64') }))
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/solid #ff00ff background/)
  await dialog.getByLabel('Local connection token').fill('offline-color-key-fixture')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect.poll(alpha).toEqual([4, 5, 0, 0, 0, 0])
  expect(segmentationRequests).toBe(0)
})
