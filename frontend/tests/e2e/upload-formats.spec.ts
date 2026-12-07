import { expect, test, type Page } from '@playwright/test'

/** Drop a fake PNG of `megabytes` onto the first upload zone (sizes are checked before decoding). */
async function dropBytes(page: Page, megabytes: number, name: string) {
  await page.locator('.ant-upload-drag').first().evaluate((zone, { size, name }) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(size)], name, { type: 'image/png' }))
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, { size: Math.round(megabytes * 1024 * 1024), name })
}

test('Sheet Pro accepts JFIF and 30 MB drops, and reports larger ones instead of dropping them silently', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/ronin-pro?feature=sheetPro')
  const input = page.locator('input[type=file]').first()
  expect(await input.getAttribute('accept')).toContain('.jfif')
  await dropBytes(page, 31, 'huge.png')
  await expect(page.getByText('Image must be under 30MB')).toBeVisible()
  await dropBytes(page, 25, 'big-sheet.png')
  await expect(page.getByText('big-sheet.png', { exact: true })).toBeVisible()
})

test('sprite sheet and GIF converter pickers list JFIF', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/tool/spritesheet')
  const accepts = await page.locator('input[type=file]').evaluateAll(inputs => inputs.map(input => input.getAttribute('accept') ?? ''))
  expect(accepts.some(accept => accept.includes('.jfif'))).toBe(true)
  await page.goto('/tool/gif')
  const gifAccepts = await page.locator('input[type=file]').evaluateAll(inputs => inputs.map(input => input.getAttribute('accept') ?? ''))
  expect(gifAccepts.some(accept => accept.includes('.jfif'))).toBe(true)
})
