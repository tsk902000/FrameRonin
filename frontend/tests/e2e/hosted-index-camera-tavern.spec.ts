import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})

test('finds all hosted entries, pins a camera tool and transfers measured angles', async ({ page }) => {
  const index = page.getByRole('button', { name: 'Feature index', exact: true })
  await index.click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('listitem')).toHaveCount(79)
  await modal.getByRole('searchbox').fill('相机视角')
  await expect(modal.getByRole('listitem')).toHaveCount(1)
  await modal.getByRole('button', { name: 'Pin Camera Angle Prompts' }).click()
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
  await page.getByRole('button', { name: 'Camera Angle Prompts', exact: true }).click()
  await page.getByRole('button', { name: 'Front', exact: true }).click()
  const prompt = page.getByRole('textbox', { name: 'Camera prompt' })
  await expect(prompt).toHaveValue(/0\.0° to the horizontal plane, 90\.0° to the coronal plane/)
  await page.getByLabel('Azimuth', { exact: true }).fill('90')
  await expect(prompt).toHaveValue(/90\.0° to the sagittal plane/)
  const canvas = page.getByRole('img', { name: 'Camera orbit preview' }).or(page.locator('canvas[aria-label="Camera orbit preview"]')).first()
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 80, box.y + 70)
  await page.mouse.down()
  await page.mouse.move(box.x + 100, box.y + 80)
  await page.mouse.up()
  await expect(page.getByLabel('Azimuth', { exact: true })).not.toHaveValue('90')
  const actual = await prompt.inputValue()
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Image description' })).toHaveValue(actual)
})

test('opens the Max Edition index entry directly on the Max+1 generator', async ({page}) => {
  await page.getByRole('button', {name: 'Feature index', exact: true}).click()
  await page.getByRole('button', {name: 'HD2D Character Max Edition', exact: true}).click()
  await expect(page.getByText('Max+1 (384×832)', {exact:true})).toBeVisible()
  await expect(page.getByRole('button', {name:'Import completed Max+1 PNG'})).toBeVisible()
  await page.getByRole('button', {name:'Back to home'}).click()
  await page.getByRole('button', {name:'HD-2D Max+1 / Max+2', exact:true}).click()
  await expect(page.getByRole('button', {name:'Import completed Max+1 PNG'})).toBeVisible()
})

test('keeps generated NPCs and hands a selected tavern character to the scene', async ({ page }) => {
  await page.getByRole('button', { name: 'Scene Character Draw', exact: true }).click()
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 6; canvas.height = 8
    canvas.getContext('2d')!.fillRect(0, 0, 6, 8)
    return canvas.toDataURL().split(',')[1]
  })
  let calls = 0
  await page.route('**/api/image-agents/generate', route => {
    const body = route.request().postDataJSON()
    expect(body.provider).toBe('antigravity')
    expect(body.prompt).toMatch(/NPC.*keeper/)
    calls++
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(data, 'base64') })
  })
  await page.getByLabel('Characters per batch').fill('2')
  await page.getByLabel('Character description').fill('Tavern keeper')
  await page.getByLabel('Image agent', { exact: true }).selectOption('antigravity')
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate characters (2)' }).click()
  await expect(page.getByRole('heading', { name: 'Tavern records (2)' })).toBeVisible()
  expect(calls).toBe(2)
  await page.goto('/') // refresh keeps the open tool, so start again from home
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Scene Character Draw', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tavern records (2)' })).toBeVisible()
  await page.getByRole('button', { name: 'Use in scene' }).first().click()
  const npc = page.getByRole('img', { name: 'NPC', exact: true })
  await expect(npc).toBeVisible()

  // Leaving with the browser Back button drops the hand-off, so reopening the playground starts empty.
  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await page.getByRole('button', { name: 'Scene Playground', exact: true }).click()
  const play = page.getByRole('button', { name: 'Play scene' })
  await expect(play).toBeEnabled()
  // A stale import would start on mount (decode, then FileReader); let the same steps run once before checking.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob')))))
    ;(await createImageBitmap(blob)).close()
    await new Promise(resolve => { const reader = new FileReader(); reader.onloadend = resolve; reader.readAsDataURL(blob) })
  })
  await expect(play).toBeEnabled()
  await expect(npc).toHaveCount(0)
})

test('opens the bundled PhotoCraft offline editor without giving the frame the app origin', async ({ page }) => {
  await page.route(/^https?:\/\//, route => {
    const host = new URL(route.request().url()).hostname
    return host === 'localhost' || host === '127.0.0.1' ? route.continue() : route.abort()
  })
  await page.keyboard.press('p')
  const frame = page.frameLocator('iframe[title*="PhotoCraft"]')
  await expect(frame.locator('canvas')).toBeVisible()
  await expect(frame.locator('#photocraft_loading')).toHaveCount(0, { timeout: 35_000 })
  await expect(page.locator('iframe[title*="PhotoCraft"]')).toHaveAttribute('sandbox', 'allow-scripts allow-downloads')
})

test('removes atlas margins and gutters and opens the result in the map painter', async ({ page }) => {
  await page.getByRole('button', { name: 'Tile Adjustment Pro', exact: true }).click()
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 6; c.height = 2
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'red'; ctx.fillRect(1, 0, 2, 2)
    ctx.fillStyle = 'blue'; ctx.fillRect(4, 0, 2, 2)
    return c.toDataURL().split(',')[1]
  })
  await page.getByLabel('Import tile atlas').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
  const width = page.getByRole('spinbutton', { name: 'Tile width', exact: true })
  await width.fill('2')
  await width.press('Tab')
  await page.getByLabel('Start X', { exact: true }).fill('1')
  await page.getByLabel('Horizontal gap').fill('1')
  const ready = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Compact atlas PNG', exact: true }).click()
  const download = await ready
  expect(download.suggestedFilename()).toBe('compact-atlas.png')
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile((await download.path())!)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([4, 2])
  await page.getByRole('button', { name: 'Paint with this atlas' }).click()
  await expect(page.locator('[data-tile-index="1"]')).toBeVisible()
})
