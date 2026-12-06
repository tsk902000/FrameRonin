import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function home(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function decode(page: Page, png: Buffer) {
  return page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return { width: canvas.width, height: canvas.height, data: [...ctx.getImageData(0, 0, canvas.width, canvas.height).data] }
  }, png.toString('base64'))
}

test('RoninPro hub lists the hosted tools and routes embedded and full-page modules', async ({ page }) => {
  await home(page)
  await page.getByText('RoninPro', { exact: true }).first().click()
  for (const name of ['GIF Composer', 'Map Stitch 2', 'Tile Editor Pro', 'Control Test', 'Scene Character Draw', 'Simple crop', 'Expand & Shrink', 'Remove GEMINI Watermark']) {
    await expect(page.getByRole('button', { name: new RegExp('^[a-z-]+ ' + name + ' ') })).toBeVisible()
  }
  await page.getByRole('button', { name: /^file-gif GIF Composer/ }).click()
  await expect(page.getByRole('combobox', { name: 'Layer source' })).toBeVisible()
  await page.getByRole('button', { name: 'arrow-left Back', exact: true }).click()
  await page.getByRole('button', { name: /^control Control Test/ }).click()
  await expect(page.getByRole('button', { name: /Top-down control test/ })).toBeVisible()
  await page.getByRole('button', { name: /Arcade control test/ }).click()
  await expect(page.getByRole('heading', { name: 'RoninPro' })).toHaveCount(0)
  await page.keyboard.press('b')
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /^team Scene Character Draw/ }).click()
  await expect(page.getByRole('combobox', { name: 'Image agent' })).toBeVisible()
  await page.keyboard.press('b')
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /^global Map Stitch 2/ }).click()
  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toBeVisible()
})

test('home hotkeys F and G open Simple crop and the GIF composer', async ({ page }) => {
  await home(page)
  await page.keyboard.press('f')
  await expect(page.getByText('Click or drag one PNG / JPEG / WebP here')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'RoninPro' })).toBeVisible()
  await page.keyboard.press('b')
  await page.keyboard.press('g')
  await expect(page.getByRole('combobox', { name: 'Layer source' })).toBeVisible()
})

test('Simple crop tightens to opaque pixels, locks a fixed box and renders the downloadable result', async ({ page }) => {
  await home(page)
  await page.keyboard.press('f')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 12
    c.height = 10
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(3, 2, 5, 4)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(7, 5, 1, 1)
    return c.toDataURL().split(',')[1]
  })
  await page.locator('main input[type=file]').first().setInputFiles({ name: 'sprite.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 12 × 10 px')
  await page.getByRole('switch', { name: 'Selection box' }).click()
  await expect(page.getByLabel('Crop preview')).toBeVisible()
  await page.getByRole('button', { name: 'Tight (opaque)' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Left', exact: true })).toHaveValue('3')
  await expect(page.getByRole('spinbutton', { name: 'Bottom', exact: true })).toHaveValue('4')
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 5 × 4 px')
  await page.getByRole('button', { name: 'Full image' }).click()
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 12 × 10 px')
  await page.getByRole('button', { name: 'Tight (opaque)' }).click()
  await page.getByRole('checkbox', { name: 'Fixed box size' }).check()
  const width = page.getByRole('spinbutton', { name: 'Box width' })
  await width.fill('3')
  await width.press('Tab')
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 3 × 4 px')
  const canvas = page.getByLabel('Crop preview')
  const box = (await canvas.boundingBox())!
  const scale = box.width / 12
  await page.mouse.move(box.x + 5.5 * scale, box.y + 4 * scale)
  await page.mouse.down()
  await page.mouse.move(box.x + 7.5 * scale, box.y + 4 * scale, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 3 × 4 px')
  await expect(page.getByRole('spinbutton', { name: 'Left', exact: true })).toHaveValue('6')
  await page.getByRole('button', { name: /Apply & preview$/ }).click()
  await expect(page.getByText('Cropped preview · 3 × 4 px')).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: /\bDownload$/ }).click()
  const file = await saving
  expect(file.suggestedFilename()).toBe('sprite_crop.png')
  const out = await decode(page, await readFile((await file.path())!))
  expect([out.width, out.height]).toEqual([3, 4])
  expect(out.data.slice(0, 4)).toEqual([255, 0, 0, 255])
  expect(out.data.slice((3 * 3 + 1) * 4, (3 * 3 + 2) * 4)).toEqual([0, 0, 255, 255])
  for (const edge of ['Left', 'Right']) {
    const input = page.getByRole('spinbutton', { name: edge, exact: true })
    await input.fill('6')
    await input.press('Tab')
  }
  await expect(page.getByRole('alert')).toContainText('cannot cut through')
  await expect(page.getByRole('button', { name: /Apply & preview$/ })).toBeDisabled()
})

test('Simple crop downloads real PNG bytes for an untouched JPEG and limits only padded output size', async ({ page }) => {
  await home(page)
  await page.keyboard.press('f')
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 6
    c.height = 4
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, 6, 4)
    return c.toDataURL('image/jpeg').split(',')[1]
  })
  await page.locator('main input[type=file]').first().setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await expect(page.getByTestId('simple-crop-output')).toHaveText('Output 6 × 4 px')
  await page.getByRole('button', { name: /Apply & preview$/ }).click()
  await expect(page.getByText('Cropped preview · 6 × 4 px')).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: /\bDownload$/ }).click()
  const file = await saving
  expect(file.suggestedFilename()).toBe('photo_crop.png')
  const bytes = await readFile((await file.path())!)
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const left = page.getByRole('spinbutton', { name: 'Left', exact: true })
  await left.fill('-16380')
  await left.press('Tab')
  await expect(page.getByRole('alert')).toContainText('Padded output too large')
  await expect(page.getByRole('button', { name: /Apply & preview$/ })).toBeDisabled()
})

test('Simple crop warns when the image has no opaque pixels', async ({ page }) => {
  await home(page)
  await page.keyboard.press('f')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 4
    return c.toDataURL().split(',')[1]
  })
  await page.locator('main input[type=file]').first().setInputFiles({ name: 'clear.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('switch', { name: 'Selection box' }).click()
  await page.getByRole('button', { name: 'Tight (opaque)' }).click()
  await expect(page.getByText('No opaque pixels. Use Full image or draw the box by hand.')).toBeVisible()
})
