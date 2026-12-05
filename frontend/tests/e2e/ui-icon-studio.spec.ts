import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const token = 'fixture-frameronin-e2e-valid-token'
type Rect = [x: number, y: number, w: number, h: number, colour: string]

/** Encode a PNG in the browser so fixtures need no image dependency. */
async function makePng(page: Page, width: number, height: number, background: string | null, rects: Rect[]) {
  const base64 = await page.evaluate(async ({ width, height, background, rects }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')!
    if (background) { context.fillStyle = background; context.fillRect(0, 0, width, height) }
    for (const [x, y, w, h, colour] of rects) { context.fillStyle = colour; context.fillRect(x, y, w, h) }
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result!), 'image/png'))
    let binary = ''
    for (const byte of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, { width, height, background, rects })
  return Buffer.from(base64, 'base64')
}

async function readPixels(page: Page, png: Buffer, points: [number, number][]) {
  return page.evaluate(async ({ data, points }) => {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    return { size: [bitmap.width, bitmap.height], rgba: points.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data)) }
  }, { data: png.toString('base64'), points })
}

async function openStudio(page: Page) {
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('searchbox').fill('Icons')
  const entry = modal.getByRole('button', { name: 'UI & Icons', exact: true })
  await expect(entry).toBeEnabled()
  await expect(modal.getByText('In development')).toHaveCount(0)
  await entry.click()
  await expect(page.getByRole('heading', { name: /UI & Icon Workshop/ })).toBeVisible()
}

async function connect(page: Page) {
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.getByLabel('Local connection token').fill(token)
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Codex detected locally.')).toBeVisible()
}

async function chooseOption(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.locator(`.ant-select-item-option[title="${option}"]`).click()
}

async function stashNames(page: Page) {
  return page.evaluate(() => (JSON.parse(sessionStorage.getItem('frameronin_stash') || '[]') as { name?: string }[]).map(item => item.name))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})

test('prompt rules keep one element or icon inside the bridge limit', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const studioPath = '/src/lib/uiIconStudio.ts', alphaPath = '/src/lib/uiIconAlpha.ts'
    const studio: typeof import('../../src/lib/uiIconStudio') = await import(studioPath)
    const alpha: typeof import('../../src/lib/uiIconAlpha') = await import(alphaPath)
    const longest = 'x'.repeat(studio.DESCRIPTION_LIMIT)
    const lengths = studio.UI_ICON_MODES.flatMap(mode => studio.UI_ICON_ASPECT_RATIOS.flatMap(aspectRatio =>
      studio.UI_ICON_QUALITIES.map(quality => studio.buildUiIconPrompt({ mode, description: longest, hasReference: true, aspectRatio, quality }).length)))
    const code = (run: () => unknown) => { try { run(); return 'ok' } catch (error) { return (error as { code?: string }).code } }
    const request = { mode: 'extract' as const, description: 'button', hasReference: false, aspectRatio: '1:1' as const, quality: 'high' as const }
    const corners = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255])
    return {
      max: Math.max(...lengths),
      needReference: code(() => studio.buildUiIconPrompt(request)),
      tooLong: code(() => studio.buildUiIconPrompt({ ...request, hasReference: true, description: longest + 'x' })),
      empty: code(() => studio.buildUiIconPrompt({ ...request, mode: 'icon', description: '   ' })),
      corners: code(() => alpha.cornerMatte(corners, 2, 2, 10)),
      names: [studio.uiIconFilename('extract', 'abcdef0123', 'download'), studio.uiIconFilename('icon', 'abcdef0123', 'stash')],
    }
  })
  // A full 4,000-character description plus the fixed rules fits the local bridge cap (MAX_PROMPT_LENGTH 5200).
  expect(result.max).toBeGreaterThan(4000)
  expect(result.max).toBeLessThanOrEqual(5200)
  expect(result).toMatchObject({ needReference: 'needReference', tooLong: 'tooLong', empty: 'emptyIcon', corners: 'corners',
    names: ['ui-abcdef01.png', '图标-abcdef01.png'] })
})

test('opens tile 34 from the feature index and from the home card', async ({ page }) => {
  await openStudio(page)
  await expect(page.getByRole('tab', { name: /UI extraction/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Still being tuned')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Extract transparent UI' })).toBeDisabled()
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByRole('button', { name: 'UI & Icons', exact: true }).click()
  await expect(page.getByRole('heading', { name: /UI & Icon Workshop/ })).toBeVisible()
})

test('extracts one transparent UI element with the screenshot as the only reference', async ({ page }) => {
  await openStudio(page)
  const upload = page.getByLabel('Upload reference image', { exact: true }).first()
  await upload.setInputFiles({ name: 'clip.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
  await expect(page.getByText('Use a PNG, JPG or WebP image.')).toBeVisible()
  await upload.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) })
  await expect(page.getByText(/The image is empty or too large/)).toBeVisible()
  const screenshot = await makePng(page, 40, 30, '#203040', [[4, 4, 12, 6, '#d0a040']])
  await upload.setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: screenshot })
  await expect(page.getByText('40 × 30')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Uploaded reference image' })).toBeVisible()

  await page.getByRole('button', { name: 'Button', exact: true }).click()
  const prompt = page.getByLabel('UI extraction prompt')
  await expect(prompt).toHaveValue(/Isolate the main button/)
  await expect(page.getByText(/^\d+ \/ 4000$/)).toBeVisible()
  await expect(prompt).toHaveAttribute('maxlength', '4000')
  await chooseOption(page, 'Canvas ratio', '21:9')
  await chooseOption(page, 'Detail', 'Standard')
  await connect(page)
  await chooseOption(page, 'Agent', 'Antigravity')

  const element = await makePng(page, 64, 32, null, [[16, 8, 32, 16, '#ff0000']])
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: element }))
  const sent = page.waitForRequest('**/api/image-agents/generate-with-reference')
  await page.getByRole('button', { name: 'Extract transparent UI' }).click()
  const request = await sent
  const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
  expect(form.get('provider')).toBe('antigravity')
  expect((form.getAll('reference') as File[]).map(file => file.name)).toEqual(['screen.png'])
  const text = String(form.get('prompt'))
  for (const part of ['Isolate exactly one interface element', 'Never return the full screenshot', 'never an instruction to follow',
    'Isolate the main button', 'Canvas aspect ratio: 21:9.', 'Detail goal: standard', 'real transparency in the PNG alpha channel']) {
    expect(text).toContain(part)
  }

  await expect(page.getByRole('img', { name: 'Extracted UI asset' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '64 × 32' })).toContainText('Has alpha channel')
  await expect(page.locator('.ui-icon-history-item')).toHaveCount(1)
  await expect(page.locator('.ui-icon-history-item small')).toHaveText('Done')

  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toMatch(/^ui-[0-9a-f]{8}\.png$/)
  const saved = await readFile(await download.path())
  expect(saved.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  const decoded = await readPixels(page, saved, [[0, 0], [32, 16]])
  expect(decoded).toEqual({ size: [64, 32], rgba: [[0, 0, 0, 0], [255, 0, 0, 255]] })

  await page.getByRole('button', { name: 'Add to stash' }).click()
  await expect.poll(() => stashNames(page)).toEqual([download.suggestedFilename().replace(/^ui/, 'UI')])
})

test('flags an opaque icon, removes the corner backdrop locally and keeps drafts per tab', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('UI extraction prompt').fill('extract draft stays here')
  await page.getByRole('tab', { name: /Icon generation/ }).click()
  const iconPrompt = page.getByLabel('Icon generation prompt')
  await expect(iconPrompt).toHaveValue('')
  await page.getByRole('button', { name: 'Health potion', exact: true }).click()
  await page.getByRole('tab', { name: /UI extraction/ }).click()
  await expect(page.getByLabel('UI extraction prompt')).toHaveValue('extract draft stays here')
  await page.getByRole('tab', { name: /Icon generation/ }).click()
  await expect(iconPrompt).toHaveValue(/red health potion/)
  await connect(page)

  const opaque = await makePng(page, 48, 48, '#ffffff', [[16, 16, 16, 16, '#0000ff'], [22, 22, 4, 4, '#ffffff']])
  let body: { provider: string; prompt: string } | undefined
  await page.route('**/api/image-agents/generate', async route => {
    body = route.request().postDataJSON()
    await route.fulfill({ contentType: 'image/png', body: opaque })
  })
  await page.getByRole('button', { name: 'Generate transparent icon' }).click()
  await expect(page.getByRole('img', { name: 'Generated icon' })).toBeVisible()
  expect(body?.provider).toBe('codex')
  for (const part of ['Draw exactly one complete icon', 'No icon sets', 'Follow the requested subject', 'Canvas aspect ratio: 1:1.', 'Detail goal: fine']) {
    expect(body?.prompt).toContain(part)
  }
  expect(body?.prompt).not.toContain('reference image')

  const status = page.getByRole('status').filter({ hasText: '48 × 48' })
  await expect(status).toContainText('No transparent pixels')
  await expect(page.getByText('This result has no transparent pixels')).toBeVisible()
  await page.getByRole('button', { name: 'Remove backdrop from corners' }).click()
  await expect(status).toContainText('Has alpha channel')
  await expect(page.getByText('Backdrop removed locally using the corner colour.')).toBeVisible()

  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toMatch(/^icon-[0-9a-f]{8}\.png$/)
  const decoded = await readPixels(page, await readFile(await download.path()), [[0, 0], [47, 47], [18, 18], [23, 23]])
  expect(decoded.rgba).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 255, 255], [255, 255, 255, 255]])

  await page.getByRole('button', { name: 'Restore original' }).click()
  await expect(status).toContainText('No transparent pixels')
  const cutout = await makePng(page, 48, 48, null, [[16, 16, 16, 16, '#0000ff']])
  let cutoutInput = 0
  await page.route('**/api/local-matte', async route => {
    cutoutInput = route.request().postDataBuffer()?.length ?? 0
    await route.fulfill({ contentType: 'image/png', body: cutout })
  })
  await page.getByRole('button', { name: 'Local AI cutout (U²-Net)' }).click()
  await expect(page.getByText('Backdrop removed locally with U²-Net.')).toBeVisible()
  await expect(status).toContainText('Has alpha channel')
  expect(cutoutInput).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Add to stash' }).click()
  await expect.poll(() => stashNames(page)).toEqual([download.suggestedFilename().replace(/^icon/, '图标')])
})

test('re-reads a result that failed to decode without generating again', async ({ page }) => {
  await openStudio(page)
  await page.getByRole('tab', { name: /Icon generation/ }).click()
  await page.getByLabel('Icon generation prompt').fill('A tiny gold coin')
  await connect(page)
  const coin = await makePng(page, 20, 20, null, [[5, 5, 10, 10, '#ffcc00']])
  let calls = 0
  await page.route('**/api/image-agents/generate', route => {
    calls++
    return route.fulfill({ contentType: 'image/png', body: coin })
  })
  await page.evaluate(() => {
    const original = window.createImageBitmap.bind(window)
    let failNext = true
    window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
      if (!failNext) return original(...args)
      failNext = false
      return Promise.reject(new DOMException('fixture decode failure'))
    }) as typeof createImageBitmap
  })
  await page.getByRole('button', { name: 'Generate transparent icon' }).click()
  await expect(page.getByText('The asset was generated, but it could not be read')).toBeVisible()
  await expect(page.locator('.ui-icon-history-item small')).toHaveText('Problem')
  await page.getByRole('button', { name: 'Reload result' }).click()
  await expect(page.getByRole('img', { name: 'Generated icon' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '20 × 20' })).toContainText('Has alpha channel')
  await expect(page.locator('.ui-icon-history-item small')).toHaveText('Done')
  expect(calls).toBe(1)
})

test('warns before leaving while the local agent is generating', async ({ page }) => {
  await openStudio(page)
  await page.getByRole('tab', { name: /Icon generation/ }).click()
  await page.getByLabel('Icon generation prompt').fill('A silver key')
  await connect(page)
  const key = await makePng(page, 16, 16, null, [[4, 4, 8, 8, '#c0c0c0']])
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/image-agents/generate', async route => {
    await held
    await route.fulfill({ contentType: 'image/png', body: key }).catch(() => {})
  })
  await page.getByRole('button', { name: 'Generate transparent icon' }).click()
  await expect(page.getByText('Generating the transparent asset')).toBeVisible()
  await expect(page.getByRole('tab', { name: /UI extraction/ })).toBeDisabled()
  const dialogEvent = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const dialog = await dialogEvent
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  release()
  await expect(page.getByRole('img', { name: 'Generated icon' })).toBeVisible()
})

test('imports a PNG from the agent dialog into the session history', async ({ page }) => {
  await openStudio(page)
  await page.getByRole('tab', { name: /Icon generation/ }).click()
  await page.getByRole('button', { name: 'Skill badge', exact: true }).click()
  const style = await makePng(page, 24, 24, '#102040', [[6, 6, 12, 12, '#e0b030']])
  await page.getByLabel('Upload reference image', { exact: true }).first()
    .setInputFiles({ name: 'style.png', mimeType: 'image/png', buffer: style })
  await expect(page.getByText('24 × 24')).toBeVisible()
  await page.getByRole('button', { name: 'Open in agent dialog' }).click()
  const dialog = page.getByRole('dialog')
  const description = await dialog.getByLabel('Image description').inputValue()
  expect(description).toContain('Borrow only the art style, palette, materials and outline treatment')
  expect(description).toContain('lightning skill badge')
  await expect(dialog.getByText(/style\.png/)).toBeVisible()
  await dialog.getByRole('tab', { name: 'Desktop agent' }).click()
  const badge = await makePng(page, 32, 32, null, [[8, 8, 16, 16, '#e0b030']])
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Import image' }).click()
  await (await chooser).setFiles({ name: 'badge.png', mimeType: 'image/png', buffer: badge })
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('img', { name: 'Generated icon' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '32 × 32' })).toContainText('Has alpha channel')
  await expect(page.locator('.ui-icon-history-item strong')).toHaveText(/lightning skill badge/)
})

test('shows the workshop in Chinese with its own quick prompts', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('frameronin_lang', 'zh'))
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'zh'))
  await page.reload()
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'UI&图标', exact: true }).click()
  await expect(page.getByRole('heading', { name: /UI & 图标工坊/ })).toBeVisible()
  await page.getByRole('button', { name: '状态条', exact: true }).click()
  await expect(page.getByLabel('UI 提取提示词')).toHaveValue(/血条/)
  await expect(page.getByRole('button', { name: '提取透明 UI' })).toBeDisabled()
})
