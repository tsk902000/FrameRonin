import { expect, test, type Page, type Request } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/** RGB within a tolerance (the reference carries a little texture), fully opaque. */
const near = (actual: number[], expected: number[], tolerance = 40) =>
  actual[3] === 255 && expected.every((value, index) => Math.abs(actual[index] - value) <= tolerance)

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}

/** The "restyled" agent result: the reference upscaled 4× with red and blue swapped (a recolour that keeps the layout). */
async function restyled(page: Page, reference: Buffer): Promise<Buffer> {
  const data = await page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const small = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = small.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    for (let i = 0; i < pixels.data.length; i += 4) [pixels.data[i], pixels.data[i + 2]] = [pixels.data[i + 2], pixels.data[i]]
    ctx.putImageData(pixels, 0, 0)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = bitmap.width * 4
    const big = canvas.getContext('2d')!
    big.imageSmoothingEnabled = false
    big.drawImage(small, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }, reference.toString('base64'))
  return Buffer.from(data, 'base64')
}

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

test('one agent run restyles the layout reference into four terrain sets that paint and save as relations', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  await page.getByLabel('Map columns').fill('6')
  await page.getByLabel('Map rows').fill('4')
  await page.getByText('Themed terrain atlas (lab)').click()
  const lab = page.getByRole('group', { name: 'Themed terrain atlas (lab)' })
  await expect(lab.getByRole('img', { name: 'Layout reference' })).toHaveJSProperty('naturalWidth', 128)
  await lab.getByLabel('Theme').fill('snowfield')
  await lab.getByLabel('Group 3 inside terrain').fill('Ice')
  const reference = await download(page, 'Download reference')
  const result = await restyled(page, reference)

  let sent: Request | undefined
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate*', route => {
    sent = route.request()
    return route.fulfill({ contentType: 'image/png', body: result })
  })
  await lab.getByRole('button', { name: 'Generate themed atlas' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('test-theme-local-connection')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(page.getByText('Added 4 terrain sets.')).toBeVisible()
  const form = await new Response(sent!.postDataBuffer(), { headers: { 'Content-Type': sent!.headers()['content-type'] } }).formData()
  expect(String(form.get('prompt'))).toContain('snowfield')
  expect(String(form.get('prompt'))).toContain('Group 3 (bottom-left): Ice inside, Grass around it.')
  expect(form.getAll('reference')).toHaveLength(1)

  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(192)
  // The map starts in the first set's surrounding terrain (path, recoloured).
  await expect.poll(async () => near(await pixel(page, 8, 8), [0x6a, 0xa3, 0xc9])).toBe(true)
  // Paint the second set's inside terrain: a lone grass cell surrounded by its own border band.
  const second = page.locator('[data-relation]').nth(1)
  await second.getByRole('button', { name: 'Paint Grass' }).click()
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(async () => near(await pixel(page, 40, 24), [0x3a, 0x9e, 0x4f])).toBe(true)
  expect(near(await pixel(page, 33, 17), [0xc8, 0x78, 0x3c])).toBe(true)

  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project.relations.map((relation: { base: string; border: string; offset: number }) => [relation.base, relation.border, relation.offset]))
    .toEqual([['Grass', 'Path', 0], ['Grass', 'Water', 48], ['Ice', 'Grass', 96], ['Sand', 'Water', 144]])

  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(page.getByText('No terrain sets yet. Build Borders adds one to the tile set.')).toBeVisible()
})
