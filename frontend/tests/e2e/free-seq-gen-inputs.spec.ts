import { expect, test, type Page } from '@playwright/test'

const MOTION_GIF = 'R0lGODlhAwABAIEAAAAAAP8AAAD/AAAA/yH5BAUKAAAALAAAAAADAAEAAAgGAAMAABAQACH5BA0KAAAALAAAAAACAAEAAAgFAAEICAgAIfkECQoAAAAsAQAAAAIAAQAACAUAAQwICAAh+QQFCgAAACwBAAAAAQABAAAIBAAFBAQAOw=='

async function solidPng(page: Page, width: number, height: number, color: string) {
  const base64 = await page.evaluate(({ width, height, color }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, color })
  return Buffer.from(base64, 'base64')
}

async function animatedGif(page: Page, frames: number, size: number) {
  const base64 = await page.evaluate(async ({ frames, size }) => {
    const path = '/src/lib/sequenceFrames.ts'
    const { sequenceGif } = await import(path)
    const list = Array.from({ length: frames }, (_, i) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = `rgb(${(i * 4) % 256}, 80, 160)`
      ctx.fillRect(0, 0, size, size)
      return { canvas, delay: 50 }
    })
    const blob: Blob = sequenceGif(list)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
    return btoa(binary)
  }, { frames, size })
  return Buffer.from(base64, 'base64')
}

async function connect(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Codex', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  return dialog
}

async function openFreeSequence(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', (route) => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await openFreeSequence(page)
})

test('packs reordered auxiliary references with their roles into one labelled sheet', async ({ page }) => {
  await page.getByLabel('Motion', { exact: true }).fill('Swing the sword once')
  const main = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await main).setFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await solidPng(page, 8, 8, 'red') })
  const extras = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add reference images' }).click()
  await (await extras).setFiles([
    { name: 'sword.png', mimeType: 'image/png', buffer: await solidPng(page, 6, 6, 'blue') },
    { name: 'back.png', mimeType: 'image/png', buffer: await solidPng(page, 5, 5, 'yellow') },
    { name: 'shield.png', mimeType: 'image/png', buffer: await solidPng(page, 4, 4, 'cyan') },
  ])
  await page.getByLabel('Picture 2: Role', { exact: false }).fill('weapon design')
  await page.getByLabel('Picture 3: Role', { exact: false }).fill('the same character from behind')
  await page.getByLabel('Picture 4: Role', { exact: false }).fill('shield')
  await page.getByRole('button', { name: 'Picture 4 earlier' }).click()
  await expect(page.getByLabel('Picture 3: Role', { exact: false })).toHaveValue('shield')
  await expect(page.getByRole('button', { name: 'Add reference images' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove Picture 4' }).click()
  await expect(page.getByLabel('Picture 4: Role', { exact: false })).toHaveCount(0)
  const again = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add reference images' }).click()
  await (await again).setFiles({ name: 'back.png', mimeType: 'image/png', buffer: await solidPng(page, 5, 5, 'yellow') })
  await page.getByLabel('Picture 4: Role', { exact: false }).fill('the same character from behind')
  await page.getByLabel('Motion reference GIF').setInputFiles({ name: 'swing.gif', mimeType: 'image/gif', buffer: Buffer.from(MOTION_GIF, 'base64') })
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('4')

  const sent: { names: string[]; prompt: string; sheet: number[] } = { names: [], prompt: '', sheet: [] }
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
    const files = form.getAll('reference') as File[]
    sent.names = files.map((file) => file.name)
    sent.prompt = String(form.get('prompt'))
    sent.sheet = [...new Uint8Array(await files[1].arrayBuffer())]
    await route.fulfill({ contentType: 'image/png', body: await solidPng(page, 16, 16, 'purple') })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = await connect(page)
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(dialog.getByRole('img', { name: 'Generated image preview' })).toBeVisible()
  expect(sent.names).toEqual(['hero.png', 'labelled-references.png', 'motion-reference.png'])
  expect(sent.prompt).toContain('Reference 1 is the primary source artwork.')
  expect(sent.prompt).toContain('Reference 2 is a labelled sheet of extra references, left to right: "Picture 2" (left) is weapon design; "Picture 3" is shield; "Picture 4" is the same character from behind.')
  expect(sent.prompt).toContain('Reference 3 is a motion guide with 4 poses in reading order, 2 columns.')
  const tiles = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    return { size: [bitmap.width, bitmap.height], sword: at(2, 18), shield: at(15, 17), back: at(27, 18) }
  }, sent.sheet)
  expect(tiles).toEqual({ size: [6 + 4 + 5 + 16, 16 + 6], sword: [0, 0, 255, 255], shield: [0, 255, 255, 255], back: [255, 255, 0, 255] })
})

test('filters presets by category and search, keeps one template and reminds the recommended frames', async ({ page }) => {
  await page.getByText('Motion prompt library (12)').click()
  const template = page.getByLabel('Motion template', { exact: true })
  const categories = page.getByLabel('Preset category')
  await categories.getByText('Turn', { exact: true }).click()
  await expect(template.locator('option')).toHaveText(['Turn in place · 54 frames suggested', 'Eight-direction step turn · 54 frames suggested'])
  await categories.getByText('All', { exact: true }).click()
  await page.getByLabel('Search prompt templates').fill('crawl')
  await expect(template.locator('option')).toHaveCount(1)
  await page.getByLabel('Search prompt templates').fill('##自转多向8')
  await expect(template.locator('option')).toHaveText(['Turn in place · 54 frames suggested'])
  const description = page.getByLabel('Motion', { exact: true })
  await description.fill('Keep the red scarf.')
  await page.getByRole('button', { name: 'Use motion prompt' }).click()
  await expect(description).toHaveValue(/^Rotate through a complete turn[\s\S]*\nKeep the red scarf\.$/)
  await expect(page.getByText('This template recommends 54 frames. Check the frame count below.')).toBeVisible()
  await page.getByRole('button', { name: 'Use 54 frames' }).click()
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('54')
  await expect(page.getByText(/This template recommends/)).toHaveCount(0)

  await page.getByLabel('Search prompt templates').fill('')
  await template.selectOption('combo')
  await page.getByLabel('Element', { exact: true }).selectOption({ label: 'Ice' })
  await page.getByRole('button', { name: 'Use motion prompt' }).click()
  await expect(description).toHaveValue(/^Animate three distinct strikes[\s\S]*Element · Ice\nKeep the red scarf\.$/)
  await expect(description).not.toHaveValue(/Rotate through/)
  await expect(page.getByText('This template recommends 36 frames. Check the frame count below.')).toBeVisible()
})

test('auto-saves edited prompts and supports search, fill, delete and paging', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('frameronin-sequence-motion-history', JSON.stringify(Array.from({ length: 10 }, (_, i) => `Saved prompt ${i + 1}`)))
  })
  await openFreeSequence(page)
  const description = page.getByLabel('Motion', { exact: true })
  await description.fill('Lantern swinging in the wind')
  await page.getByText(/^Prompt library \(\d+\)$/).click()
  const list = page.getByRole('list', { name: 'Prompt library' })
  await expect(list.getByRole('listitem').first()).toContainText('Lantern swinging in the wind')
  await description.fill('Lantern swinging in a storm')
  await expect(list.getByRole('listitem').first()).toContainText('Lantern swinging in a storm')
  await expect(list.getByText('Lantern swinging in the wind', { exact: true })).toHaveCount(0)
  await expect(list.getByRole('listitem')).toHaveCount(8)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(list.getByRole('listitem')).toHaveCount(11)

  await page.getByLabel('Search prompts').fill('prompt 7')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await list.getByRole('button', { name: 'Use prompt: Saved prompt 7' }).click()
  await expect(description).toHaveValue('Saved prompt 7')
  await page.getByLabel('Search prompts').fill('prompt 3')
  await list.getByRole('button', { name: 'Delete: Saved prompt 3' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
  await expect(page.getByText('No matching prompts')).toBeVisible()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('frameronin-sequence-motion-history') ?? '[]')[0])).toBe('Saved prompt 7')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('frameronin-sequence-motion-history') ?? '[]'))
  expect(stored).not.toContain('Saved prompt 3')
  expect(stored).toContain('Lantern swinging in a storm')
  expect(stored).toHaveLength(10)
})

test('matches the GIF frame count, samples long GIFs and sizes the canvas from the GIF on request', async ({ page }) => {
  const input = page.getByLabel('Motion reference GIF')
  await input.setInputFiles({ name: 'still.gif', mimeType: 'image/gif', buffer: await animatedGif(page, 1, 8) })
  await expect(page.getByText('Use an animated GIF: up to 8 MB, 2–240 frames and 1024 pixels per side.')).toBeVisible()
  await input.setInputFiles({ name: 'long.gif', mimeType: 'image/gif', buffer: await animatedGif(page, 60, 8) })
  await expect(page.getByText('GIF: 60 frames, sampled evenly to 56 (at most 56, rounded down to fit a balanced grid). Frame count set to 56; you can change it below.')).toBeVisible()
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('56')
  await expect(page.getByRole('spinbutton', { name: 'Frame', exact: true })).toHaveAttribute('aria-valuemax', '56')

  const main = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await main).setFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await solidPng(page, 4, 4, 'red') })
  await page.getByLabel('Motion', { exact: true }).fill('Copy the motion')
  const prompt = async () => {
    await page.getByRole('button', { name: 'Generate sheet' }).click()
    const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
    const text = await dialog.getByLabel('Image description').inputValue()
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(dialog).toBeHidden()
    return text
  }
  expect(await prompt()).toContain('Endpoint canvases are 64×64 px')
  await page.getByRole('checkbox', { name: 'Image size' }).uncheck()
  expect(await prompt()).toContain('Endpoint canvases are 8×8 px')
})

test('rounds awkward GIF frame counts to a balanced grid and decodes only the sampled frames of large GIFs', async ({ page }) => {
  const input = page.getByLabel('Motion reference GIF')
  // 37 frames would only tile as one 37-row column; 36 fits a balanced grid.
  await input.setInputFiles({ name: 'prime.gif', mimeType: 'image/gif', buffer: await animatedGif(page, 37, 8) })
  await expect(page.getByText('GIF: 37 frames, sampled evenly to 36 (at most 56, rounded down to fit a balanced grid). Frame count set to 36; you can change it below.')).toBeVisible()
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('36')
  await expect(page.locator('caption').filter({ hasText: /^4 columns × 9 rows$/ })).toBeVisible()
  // 1024 × 1024 × 32 frames is 33.5 MP in total; only the 30 sampled frames are decoded (and fit the 6 × 5 motion guide).
  await input.setInputFiles({ name: 'large.gif', mimeType: 'image/gif', buffer: await animatedGif(page, 32, 1024) })
  await expect(page.getByText('GIF: 32 frames, sampled evenly to 30 (at most 56, rounded down to fit a balanced grid). Frame count set to 30; you can change it below.')).toBeVisible()
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('30')
  await expect(page.getByRole('spinbutton', { name: 'Frame', exact: true })).toHaveAttribute('aria-valuemax', '30')
})
