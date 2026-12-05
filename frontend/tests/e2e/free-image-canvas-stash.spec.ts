import { expect, test, type Locator } from '@playwright/test'

async function pixels(locator: Locator) {
  return locator.evaluate(async element => {
    const image = element as HTMLImageElement
    await image.decode()
    const c = document.createElement('canvas')
    c.width = image.naturalWidth
    c.height = image.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return Array.from(ctx.getImageData(0, 0, c.width, c.height).data)
  })
}

test('stash and restore a named canvas card by dragging the actual stash item', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  const expected = [255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128]
  const data = await page.evaluate(values => {
    const canvas = document.createElement('canvas')
    canvas.width = 3
    canvas.height = 1
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(values), 3, 1), 0, 0)
    return canvas.toDataURL().split(',')[1]
  }, expected)
  await page.locator('input[multiple]').setInputFiles({ name: 'pose.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  const cards = page.getByRole('article')
  await cards.first().getByRole('button', { name: 'Add to stash' }).click()
  const stashItem = page.locator('.image-stash-item-draggable').first()
  await expect(stashItem).toBeVisible()
  expect(await pixels(stashItem.locator('img'))).toEqual(expected)
  await stashItem.dragTo(page.getByRole('region', { name: 'Drop a stashed image here to add a card' }), { sourcePosition: { x: 2, y: 2 } })
  await expect(cards).toHaveCount(2)
  expect(await pixels(cards.nth(1).getByRole('img', { name: 'pose.png' }))).toEqual(expected)
  const picker = page.getByRole('combobox', { name: 'Choose a stashed image' })
  await picker.selectOption({ label: 'pose.png' })
  await expect(cards).toHaveCount(3)
  expect(await pixels(cards.nth(2).getByRole('img'))).toEqual(expected)
})
