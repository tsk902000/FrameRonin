import { expect, test, type Locator, type Page, type Request } from '@playwright/test'

const token = 'fixture-frameronin-e2e-valid-token'
type Rect = [x: number, y: number, w: number, h: number, color: string]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

async function makePng(page: Page, width: number, height: number, background: string, rects: Rect[]): Promise<Buffer> {
  const data = await page.evaluate(({ width, height, background, rects }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
    for (const [x, y, w, h, color] of rects) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, background, rects })
  return Buffer.from(data, 'base64')
}

async function readImage(image: Locator, points: number[][]) {
  await expect(image).toHaveAttribute('src', /^blob:/)
  return image.evaluate(async (img: HTMLImageElement, pts: number[][]) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, pixels: pts.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, points)
}

async function formOf(request: Request) {
  return new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
}

async function openCatalogueTemplate(page: Page, name: string) {
  await page.goto('/api-image')
  await page.getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog', { name, exact: true })
}

async function connect(dialog: Locator) {
  await dialog.getByLabel('Local connection token').fill(token)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
}

test('RPG N remembers its settings, sends the publisher sample before the character and returns the processed walker', async ({ page }) => {
  await page.goto('/')
  const sample = await makePng(page, 30, 30, '#ffffff', [[5, 5, 20, 20, '#888888']])
  const role = await makePng(page, 16, 16, '#ffffff', [[4, 4, 8, 8, '#ff8800']])
  const sheet = await makePng(page, 240, 240, '#00ff00', [
    [20, 20, 40, 40, '#ff0000'], [20, 100, 20, 40, '#0000ff'], [40, 100, 20, 40, '#ffff00'], [20, 180, 40, 40, '#ff00ff'],
  ])
  const sampleRequests: string[] = []
  await page.route('https://frameronin.com/base/**', route => {
    sampleRequests.push(decodeURIComponent(new URL(route.request().url()).pathname))
    return route.fulfill({ contentType: 'image/png', body: sample, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  const sent: Request[] = []
  await page.route('**/api/image-agents/generate-with-reference', route => {
    sent.push(route.request())
    return route.fulfill({ contentType: 'image/png', body: sheet })
  })

  let dialog = await openCatalogueTemplate(page, 'RPG N')
  await expect(dialog.getByLabel('Aspect ratio')).toHaveValue('1:1')
  await expect(dialog.getByLabel('Layout reference')).toHaveValue('local')
  await expect(dialog.getByRole('img', { name: /rpg-n-layout-guide\.png$/ })).toBeVisible()
  expect(sampleRequests).toEqual([])
  await dialog.getByLabel('Layout reference').selectOption('publisher')
  await dialog.getByLabel('Character description').fill('Knight with a blue scarf')
  await dialog.getByLabel('Aspect ratio').selectOption('21:9')
  await dialog.getByLabel('Resolution goal').selectOption('2K')
  await dialog.getByLabel('Count').fill('2')
  await dialog.getByLabel('Background colour').selectOption('green')
  await dialog.getByRole('radio', { name: 'Cartoon' }).check()
  await dialog.getByRole('checkbox', { name: 'Has weapon or item' }).check()
  await dialog.getByLabel('Character image (optional)').setInputFiles({ name: 'role.png', mimeType: 'image/png', buffer: role })
  await expect(dialog.getByRole('img', { name: /role\.png$/ })).toBeVisible()
  await expect(dialog.getByText(/belong to frameronin\.com/).first()).toBeVisible()
  expect(sampleRequests).toEqual(['/base/rpgN.png'])

  await connect(dialog)
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(2)
  expect(sent).toHaveLength(2)
  const form = await formOf(sent[0])
  expect((form.getAll('reference') as File[]).map(file => file.name)).toEqual(['rpgN.png', 'role.png'])
  const prompt = String(form.get('prompt'))
  for (const fragment of ['Template: RPG N.', 'official template sample', 'last attached image is the character', 'Character: Knight with a blue scarf',
    'aspect ratio 21:9', 'about 2K', 'pure green (#00ff00)', 'Do not use pixel art', 'weapon or item from the description']) {
    expect(prompt).toContain(fragment)
  }

  const processed = dialog.getByRole('img', { name: /^Processed: rpg-n_.*_rpgN\.png$/ })
  await expect(processed).toHaveCount(2)
  const decoded = await readImage(processed.first(), [[5, 5], [30, 120], [30, 200], [70, 200], [40, 280]])
  expect([decoded.width, decoded.height]).toEqual([240, 320])
  expect(decoded.pixels[0][3]).toBe(0)
  expect(decoded.pixels[1].slice(0, 3)).toEqual([0, 0, 255])
  expect(decoded.pixels[2].slice(0, 3)).toEqual([255, 255, 0])
  expect(decoded.pixels[3][3]).toBe(0)
  expect(decoded.pixels[4].slice(0, 3)).toEqual([255, 0, 255])
  await expect(dialog.getByRole('img', { name: /^Original: rpg-n_/ })).toHaveCount(2)

  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'RPG N', exact: true }).click()
  dialog = page.getByRole('dialog', { name: 'RPG N', exact: true })
  await expect(dialog.getByLabel('Character description')).toHaveValue('Knight with a blue scarf')
  await expect(dialog.getByLabel('Aspect ratio')).toHaveValue('21:9')
  await expect(dialog.getByLabel('Count')).toHaveValue('2')
  await expect(dialog.getByLabel('Background colour')).toHaveValue('green')
  await expect(dialog.getByLabel('Layout reference')).toHaveValue('publisher')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByRole('tab', { name: 'Template results' }).click()
  await expect(history.locator('li[data-template-history="rpg-n"]')).toHaveCount(2)
  await expect(history.getByRole('link', { name: /_rpgN\.png$/ })).toHaveCount(2)
  await history.getByRole('button', { name: 'Restore', exact: true }).first().click()
  const restored = page.getByRole('dialog', { name: 'RPG N', exact: true })
  await expect(restored.getByText('Restored from history')).toBeVisible()
  await expect(restored.getByRole('img', { name: /^Processed: rpg-n_.*_rpgN\.png$/ })).toHaveCount(1)
  await expect(restored.getByLabel('Character description')).toHaveValue('Knight with a blue scarf')
})

test('V2.3OT one-click matte, a tactics portrait with a guide fallback and a shooter that keeps its weapon', async ({ page }) => {
  await page.goto('/')
  const portrait = await makePng(page, 128, 128, '#ffffff', [[10, 10, 80, 80, '#ff0000'], [100, 5, 20, 20, '#0000ff']])
  const tall = await makePng(page, 64, 64, '#ffffff', [[16, 16, 32, 32, '#000000']])
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  const plain: string[] = []
  await page.route('**/api/image-agents/generate', route => {
    plain.push(route.request().postDataJSON().prompt)
    return route.fulfill({ contentType: 'image/png', body: tall })
  })
  const withReference: Request[] = []
  await page.route('**/api/image-agents/generate-with-reference', route => {
    withReference.push(route.request())
    return route.fulfill({ contentType: 'image/png', body: portrait })
  })

  let dialog = await openCatalogueTemplate(page, 'V2.3OT')
  await dialog.getByLabel('Layout reference').selectOption('publisher')
  await expect(dialog.getByText(/publisher sample could not be downloaded/)).toBeVisible()
  await dialog.getByLabel('Layout reference').selectOption('none')
  await connect(dialog)
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)
  expect(plain[0]).toContain('Both hands stay empty')
  await expect(dialog.getByLabel('Processing preset')).toHaveValue('v23ot-256-connected-matte')
  await dialog.getByRole('button', { name: 'One-click process' }).click()
  const matte = dialog.getByRole('img', { name: /^Processed: character-v2-3ot_.*_256x256_connected-matte\.png$/ })
  const decoded = await readImage(matte, [[2, 2], [128, 128]])
  expect([decoded.width, decoded.height]).toEqual([256, 256])
  expect(decoded.pixels[0][3]).toBe(0)
  expect(decoded.pixels[1]).toEqual([0, 0, 0, 255])
  await expect(dialog.getByRole('button', { name: 'Re-run processing' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Tactics RPG portrait', exact: true }).click()
  dialog = page.getByRole('dialog', { name: 'Tactics RPG portrait', exact: true })
  await expect(dialog.getByLabel('Character image (optional)')).toHaveCount(0)
  await dialog.getByLabel('Gender').selectOption('male')
  await expect(dialog.getByRole('img', { name: /fe-avatar-layout-guide\.png$/ })).toBeVisible()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.getByRole('img', { name: /^Processed: fe-avatar_.*_direct-feavata\.png$/ })).toBeVisible()
  const form = await formOf(withReference[0])
  expect(String(form.get('prompt'))).toContain('The character is a man.')
  expect(String(form.get('prompt'))).toContain('layout guide')
  const guide = (form.getAll('reference') as File[])[0]
  expect(guide.name).toBe('fe-avatar-layout-guide.png')
  const guideBytes = Buffer.from(await guide.arrayBuffer())
  expect([guideBytes.readUInt32BE(16), guideBytes.readUInt32BE(20)]).toEqual([256, 256])
  const avatar = await readImage(dialog.getByRole('img', { name: /^Processed: fe-avatar_/ }), [[2, 2], [50, 50]])
  expect([avatar.width, avatar.height]).toEqual([96, 96])
  expect(avatar.pixels[0][3]).toBe(0)
  expect(avatar.pixels[1]).toEqual([255, 0, 0, 255])
  await expect(dialog.getByRole('img', { name: /^Original: / })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'One image shooter', exact: true }).click()
  dialog = page.getByRole('dialog', { name: 'One image shooter', exact: true })
  await expect(dialog.getByText('This template always keeps the weapon in hand.')).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: 'Has weapon or item' })).toHaveCount(0)
  const shooterPrompt = await dialog.getByLabel('Image description').inputValue()
  expect(shooterPrompt).toContain('holds the same firearm with both hands in every frame')
  expect(shooterPrompt).not.toContain('Both hands stay empty')
  await expect(dialog.getByRole('checkbox', { name: 'Auto-process after generation' })).toBeChecked()
})

test('a family of samples is packed into one reference when a character image fills the third slot', async ({ page }) => {
  await page.goto('/')
  const colours: Record<string, string> = { 'rpgmaker1.1_child.png': '#ff0000', 'rpgmaker1.1_fm.png': '#00ff00', 'rpgmaker1.1_man.png': '#0000ff' }
  const samples = Object.fromEntries(await Promise.all(Object.entries(colours).map(async ([name, colour]) =>
    [name, await makePng(page, 48, 48, colour, [])] as const)))
  await page.route('https://frameronin.com/base/**', route => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!)
    return route.fulfill({ contentType: 'image/png', body: samples[name], headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  const dialog = await openCatalogueTemplate(page, 'RPG Maker V1.1')
  await dialog.getByLabel('Layout reference').selectOption('publisher')
  const references = dialog.getByLabel('References sent to the agent, in order').getByRole('img')
  await expect(references).toHaveCount(3)
  await dialog.getByLabel('Character image (optional)').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: samples['rpgmaker1.1_fm.png'] })
  await expect(references).toHaveCount(2)
  await expect(dialog.getByText(/packed into one image/)).toBeVisible()
  const packed = await readImage(references.first(), [[10, 10], [66, 10], [122, 10]])
  expect([packed.width, packed.height]).toEqual([160, 48])
  expect(packed.pixels.map(pixel => pixel.slice(0, 3))).toEqual([[255, 0, 0], [0, 255, 0], [0, 0, 255]])
  await expect(dialog.getByLabel('Image description')).toHaveValue(/combines the official template samples side by side/)
  await dialog.getByLabel('Body type').selectOption('child')
  await expect(references).toHaveCount(2)
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Use short child proportions/)
})

test('a V3 battler result is processed together with a second sheet from another round', async ({ page }) => {
  await page.goto('/')
  const cells = (colour: string): Rect[] => Array.from({ length: 16 }, (_, index) =>
    [(index % 4) * 64 + 16, Math.floor(index / 4) * 64 + 16, 32, 32, colour] as Rect)
  const sheetA = await makePng(page, 256, 256, '#ffffff', cells('#ff0000'))
  const sheetB = await makePng(page, 256, 256, '#ffffff', cells('#0000ff'))
  const sheets = [sheetA, sheetB]
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: sheets.shift()! }))

  const dialog = await openCatalogueTemplate(page, 'RPG Maker V3 battler')
  await dialog.getByLabel('Layout reference').selectOption('none')
  await connect(dialog)
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Start a new round' }).click()
  await dialog.getByLabel('Sample sheet').selectOption('b')
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(2)

  const first = dialog.locator('[data-template-result="1"]')
  await expect(first.getByLabel('Processing preset')).toHaveValue('rpgmakerV3X')
  await expect(first.getByText(/both halves repeat it/)).toBeVisible()
  await first.getByLabel('Second sheet (image 2)').selectOption({ label: '#2' })
  await expect(first.getByText(/both halves repeat it/)).toHaveCount(0)
  await first.getByRole('button', { name: 'One-click process' }).click()
  const decoded = await readImage(first.getByRole('img', { name: /^Processed: / }), [[32, 32], [32, 224], [160, 96], [160, 288]])
  expect([decoded.width, decoded.height]).toEqual([576, 384])
  expect(decoded.pixels[0]).toEqual([255, 0, 0, 255])
  expect(decoded.pixels[1]).toEqual([0, 0, 255, 255])
  expect(decoded.pixels[2]).toEqual([255, 0, 0, 255])
  expect(decoded.pixels[3]).toEqual([0, 0, 255, 255])
})

test('region repaint stays available in the template dialog and does not add a result', async ({ page }) => {
  await page.goto('/')
  const sheet = await makePng(page, 32, 32, '#ff0000', [])
  const patch = await makePng(page, 8, 8, '#0000ff', [])
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: patch }))
  const dialog = await openCatalogueTemplate(page, 'Eight directions + idle')
  await dialog.getByLabel('Layout reference').selectOption('none')
  await connect(dialog)
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)

  await dialog.getByLabel('Repaint an area').check()
  await dialog.getByRole('button', { name: 'Use preview as source' }).click()
  const source = dialog.getByRole('img', { name: 'Repaint source' })
  await expect(source).toHaveJSProperty('naturalWidth', 32)
  await source.scrollIntoViewIfNeeded()
  const box = (await source.boundingBox())!
  await page.mouse.move(box.x + box.width * 8.5 / 32, box.y + box.height * 8.5 / 32)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 15.5 / 32, box.y + box.height * 15.5 / 32)
  await page.mouse.up()
  await dialog.getByLabel('Image description').fill('Blue square')
  await dialog.getByRole('button', { name: 'Repaint selection' }).click()
  const output = dialog.getByRole('link', { name: 'Download image' })
  await expect(output).toHaveAttribute('download', 'frameronin-codex-repaint.png')
  const pixels = await output.evaluate(async link => {
    const bitmap = await createImageBitmap(await (await fetch((link as HTMLAnchorElement).href)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [[2, 2], [12, 12]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  })
  expect(pixels).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]])
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)
})

test('imports an authorized Studio prompt for one template and restores its local recipe', async ({ page }) => {
  const dialog = await openCatalogueTemplate(page, 'RPG N')
  await dialog.getByLabel('Character description').fill('Pine knight')
  const upload = dialog.getByLabel('Import authorized prompt (.txt)')
  await upload.setInputFiles({ name: 'licensed.txt', mimeType: 'text/plain', buffer: Buffer.from('Render this authorized layout.') })
  await expect(dialog.getByLabel('Image description')).toHaveValue('Render this authorized layout.\nPine knight')
  await upload.setInputFiles({ name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) })
  await expect(dialog.getByRole('alert').filter({ hasText: 'Choose a UTF-8 text file' })).toBeVisible()
  await expect(dialog.getByLabel('Image description')).toHaveValue('Render this authorized layout.\nPine knight')
  await dialog.getByRole('button', { name: 'Use local recipe' }).click()
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Template: RPG N/)
})

test('hosted cavalry uses one reviewed publisher ticket and retrieves the same job', async ({ page }) => {
  const submit: Record<string, unknown>[] = []
  const png = await page.goto('/').then(() => makePng(page, 32, 32, '#ffffff', []))
  await page.route('**/api/studio/protected-templates/**', route => {
    const req = route.request()
    expect(req.headers()['x-frameronin-hosted-key']).toBe('fixture-studio')
    const path = new URL(req.url()).pathname.split('/').pop()
    if (path === 'prepare') {
      expect(req.postDataJSON()).toMatchObject({ template: 'three-kingdoms-cavalry', description: 'Blue cavalry', account: 'studio' })
      return route.fulfill({ json: { ticket: 'prepared', count: 1, price: null } })
    }
    if (path === 'submit') {
      submit.push(req.postDataJSON())
      return route.fulfill({ json: { id: 'same-job', status: 'pending' } })
    }
    expect(path).toBe('same-job')
    return route.fulfill({ json: { id: 'same-job', status: 'completed', source: 'data:image/png;base64,' + png.toString('base64') } })
  })
  const dialog = await openCatalogueTemplate(page, 'Three Kingdoms cavalry')
  await dialog.getByLabel('Character description').fill('Blue cavalry')
  await dialog.getByText('Publisher template', { exact: true }).click()
  const form = dialog.locator('details').filter({ has: dialog.page().getByText('Publisher template', { exact: true }) })
  await form.getByLabel('Publisher API key').fill('fixture-studio')
  await form.getByLabel('Local token for publisher requests').fill(token)
  await form.getByRole('button', { name: 'Prepare one hosted image' }).click()
  await expect(form.getByText(/no price quote or spending cap/)).toBeVisible()
  expect(submit).toEqual([])
  await form.getByRole('button', { name: 'Approve one image at unknown cost' }).click()
  await expect(form.getByLabel('Task ID')).toHaveValue('same-job')
  await expect(form.getByRole('status')).toHaveText('Completed', { timeout: 15000 })
  expect(submit).toEqual([{ ticket: 'prepared', acceptUnknownCharge: true }])
})

test('publisher credentials stay unavailable on a non-loopback deployment', async ({ page, baseURL }) => {
  const forwarded: string[] = []
  await page.route('https://frameronin.example/**', async route => {
    const target = new URL(route.request().url())
    if (target.pathname.startsWith('/api/studio/protected-templates/')) {
      forwarded.push(target.pathname)
      return route.abort()
    }
    const response = await route.fetch({ url: baseURL + target.pathname + target.search })
    return route.fulfill({ response })
  })
  await page.goto('https://frameronin.example/api-image')
  await page.getByRole('button', { name: 'Three Kingdoms cavalry', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Three Kingdoms cavalry', exact: true })
  await dialog.getByText('Publisher template', { exact: true }).click()
  await expect(dialog.getByText('Open the local FrameRonin app to use publisher credentials.')).toBeVisible()
  await expect(dialog.getByLabel('Publisher API key')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Prepare one hosted image' })).toHaveCount(0)
  expect(forwarded).toEqual([])
})
