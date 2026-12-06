import { expect, test, type Locator, type Page } from '@playwright/test'

async function solidPng(page: Page, width: number, height: number, color: string): Promise<Buffer> {
  const data = await page.evaluate(([w, h, fill]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    return canvas.toDataURL('image/png').split(',')[1]
  }, [width, height, color] as const)
  return Buffer.from(data, 'base64')
}

async function openMapStitch(page: Page) {
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
}

async function connect(page: Page, opener: () => Promise<void>) {
  await opener()
  const generator = page.getByRole('dialog', { name: 'Generate with an agent' })
  await generator.getByLabel('Local connection token').fill('fixture-planning-token')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(generator.getByText('Codex detected locally.')).toBeVisible()
  await generator.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(generator).toBeHidden()
}

/** The target's box once dialog open animations have finished and it stopped moving. */
async function settledBox(page: Page, target: Locator) {
  await expect(page.locator('.ant-zoom-appear, .ant-zoom-enter, .ant-zoom-leave')).toHaveCount(0)
  let last = ''
  await expect.poll(async () => {
    const current = JSON.stringify(await target.boundingBox())
    const stable = current === last
    last = current
    return stable
  }).toBe(true)
  return (await target.boundingBox())!
}

async function drag(page: Page, target: Locator, path: ReadonlyArray<readonly [number, number]>) {
  const box = await settledBox(page, target)
  const [first, ...rest] = path
  await page.mouse.move(box.x + first[0] * box.width, box.y + first[1] * box.height)
  await page.mouse.down()
  for (const [fx, fy] of rest) await page.mouse.move(box.x + fx * box.width, box.y + fy * box.height, { steps: 8 })
  await page.mouse.up()
}

async function clickAt(page: Page, target: Locator, fx: number, fy: number) {
  const box = await settledBox(page, target)
  await page.mouse.click(box.x + fx * box.width, box.y + fy * box.height)
}

/** The bytes of one multipart file part, located by its filename. */
function multipartFile(body: Buffer, filename: string): Buffer {
  const text = body.toString('latin1')
  const marker = text.indexOf(`filename="${filename}"`)
  expect(marker, `missing ${filename}`).toBeGreaterThan(-1)
  const start = text.indexOf('\r\n\r\n', marker) + 4
  const end = text.indexOf('\r\n--', start)
  return Buffer.from(text.slice(start, end), 'latin1')
}

function pngSize(png: Buffer): [number, number] {
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

async function pixelAt(page: Page, png: Buffer, fx: number, fy: number): Promise<number[]> {
  return page.evaluate(async ([data, x, y]) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(Math.floor(x * image.width), Math.floor(y * image.height), 1, 1).data]
  }, [png.toString('base64'), fx, fy] as const)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
})

test('the first-map layout planner sends a rendered guide and a colour key with the beginner prompt', async ({ page }) => {
  const bodies: Buffer[] = []
  await page.goto('/')
  const map = await solidPng(page, 64, 36, '#556b2f')
  const element = await solidPng(page, 40, 20, '#123456')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    bodies.push(route.request().postDataBuffer()!)
    await route.fulfill({ contentType: 'image/png', body: map })
  })
  await openMapStitch(page)
  await page.getByRole('button', { name: 'Beginner map' }).first().click()
  const wizard = page.getByRole('dialog', { name: 'Beginner map generator' })
  await connect(page, () => wizard.getByRole('button', { name: 'Connect local image agent' }).click())
  await wizard.getByText('Village', { exact: true }).click()
  await wizard.getByText('Classic fantasy', { exact: true }).click()
  await expect(wizard.getByText('Optional: sketch the layout of the first map.')).toBeVisible()
  await wizard.getByRole('button', { name: 'Draw layout guide' }).click()

  const planner = page.getByRole('dialog', { name: 'Plan the first map' })
  const canvas = planner.getByRole('img', { name: 'Layout canvas' })
  await drag(page, canvas, [[0.05, 0.5], [0.5, 0.52], [0.95, 0.5]])
  await planner.getByLabel('Meaning of Road').fill('cobbled main street')
  await planner.getByText('River', { exact: true }).click()
  await planner.getByText('Rectangle', { exact: true }).click()
  await drag(page, canvas, [[0.1, 0.1], [0.3, 0.3]])
  await planner.getByText('Building', { exact: true }).click()
  await planner.getByText('Polygon', { exact: true }).click()
  for (const [fx, fy] of [[0.6, 0.1], [0.8, 0.1], [0.7, 0.3]] as const) await clickAt(page, canvas, fx, fy)
  await page.keyboard.press('Enter')
  await expect(planner.getByText('3 marks · 0 pictures')).toBeVisible()
  await planner.getByLabel('Add picture').setInputFiles({ name: 'well.png', mimeType: 'image/png', buffer: element })
  await expect(planner.getByText('3 marks · 1 pictures')).toBeVisible()
  await expect(canvas.locator('[data-layout-element] image')).toHaveCount(1)
  await planner.getByRole('button', { name: 'Undo' }).click()
  await expect(planner.getByText('3 marks · 0 pictures')).toBeVisible()
  await planner.getByLabel('Add picture').setInputFiles({ name: 'well.png', mimeType: 'image/png', buffer: element })
  await planner.getByRole('button', { name: 'Use guide' }).click()
  await expect(planner).toBeHidden()
  await expect(wizard.getByRole('button', { name: 'Edit layout guide' })).toBeVisible()
  await expect(wizard.getByRole('img', { name: 'Layout canvas' })).toBeVisible()

  const preview = wizard.getByLabel('Prompt preview')
  await expect(preview).toHaveValue(/Layout guide: The reference image is a rough layout plan of this map drawn on white\./)
  await expect(preview).toHaveValue(/orange \(#FF9F1C\) = cobbled main street/)
  await expect(preview).toHaveValue(/blue \(#1E90FF\) = rivers and water; red \(#E63946\) = buildings/)
  await expect(preview).toHaveValue(/1 placed picture element\(s\).*1: left \d/)
  await wizard.getByRole('button', { name: 'Generate map' }).click()
  await expect(wizard.getByRole('img', { name: 'Generated map preview' })).toBeVisible()
  expect(bodies).toHaveLength(1)
  const body = bodies[0].toString('latin1')
  expect(body).toContain('Layout guide: The reference image')
  const guide = multipartFile(bodies[0], 'first_map_layout_guide.png')
  expect(pngSize(guide)).toEqual([1280, 720])
  // The road mark, the placed picture (centred by default, drawn over the marks) and the white sheet.
  expect(await pixelAt(page, guide, 0.2, 0.507)).toEqual([0xff, 0x9f, 0x1c, 255])
  expect(await pixelAt(page, guide, 0.5, 0.5)).toEqual([0x12, 0x34, 0x56, 255])
  expect(await pixelAt(page, guide, 0.5, 0.9)).toEqual([255, 255, 255, 255])

  await wizard.getByRole('button', { name: 'Remove guide' }).click()
  await expect(preview).not.toHaveValue(/Layout guide/)
})

test('an expansion layout guide is painted under the overlap and steers queued and single tiles', async ({ page }) => {
  const bodies: Buffer[] = []
  await page.goto('/')
  const seed = await solidPng(page, 200, 100, '#4682b4')
  const tile = await solidPng(page, 200, 100, '#8fbc8f')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    bodies.push(route.request().postDataBuffer()!)
    await route.fulfill({ contentType: 'image/png', body: tile })
  })
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  await page.locator('[data-tile-key="0.85,0"]').click()
  await page.locator('[data-tile-key="0.85,0"]').getByRole('button', { name: 'Layout' }).click()
  const planner = page.getByRole('dialog', { name: 'Expansion layout for 0.85,0' })
  const canvas = planner.getByRole('img', { name: 'Layout canvas' })
  await expect(canvas.locator('image').first()).toHaveAttribute('href', /^blob:/)
  await drag(page, canvas, [[0.02, 0.5], [0.5, 0.5], [0.98, 0.5]])
  await planner.getByRole('button', { name: 'Use guide' }).click()
  await expect(page.getByText('Layout guide saved for 0.85,0.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Expansion layout for 0.85,0' })).toBeVisible()

  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await connect(page, () => queue.getByRole('button', { name: '连接本地生成代理' }).click())
  await page.getByRole('button', { name: '自动扩图' }).click()
  await queue.getByLabel('安排图块').click()
  await page.locator('.ant-select-item-option[title="按指定位置生成"]').click()
  await queue.getByLabel('按生成顺序选择图块').click()
  await page.locator('.ant-select-item-option[title="右侧 (0.85,0)"]').click()
  await queue.getByLabel('地图提示词').fill('Meadow road')
  await queue.getByText('Prompt preview').click()
  await expect(queue.getByLabel('Prompt preview')).toHaveValue(/Coloured marks inside the transparent part of the second reference plan this new tile/)
  await queue.getByRole('button', { name: '开始生成 1 块' }).click()
  await expect(queue.getByRole('status')).toHaveText('已完成 1 块。')
  expect(bodies).toHaveLength(1)
  expect(bodies[0].toString('latin1')).toContain('orange (#FF9F1C) = roads and paths')
  const template = multipartFile(bodies[0], 'tile_0.85_0_layout_template.png')
  expect(pngSize(template)).toEqual([200, 100])
  // The neighbours' overlap (left 15%) covers the mark; the open part shows it.
  expect(await pixelAt(page, template, 0.05, 0.5)).toEqual([0x46, 0x82, 0xb4, 255])
  expect(await pixelAt(page, template, 0.6, 0.5)).toEqual([0xff, 0x9f, 0x1c, 255])
  expect((await pixelAt(page, template, 0.6, 0.1))[3]).toBe(0)
  await queue.getByRole('button', { name: 'Close', exact: true }).click()

  // A hand-made generation of another guided frame gets the guided template as its first reference.
  await page.locator('[data-tile-key="0,0.85"]').click()
  await page.locator('[data-tile-key="0,0.85"]').getByRole('button', { name: 'Layout' }).click()
  const second = page.getByRole('dialog', { name: 'Expansion layout for 0,0.85' })
  await second.getByText('Ellipse', { exact: true }).click()
  await drag(page, second.getByRole('img', { name: 'Layout canvas' }), [[0.4, 0.5], [0.8, 0.9]])
  await second.getByRole('button', { name: 'Use guide' }).click()
  await page.getByRole('button', { name: 'Generate selected tile' }).click()
  const generator = page.getByRole('dialog', { name: 'Generate selected tile' })
  await expect(generator.getByLabel('Image description')).toHaveValue(/Coloured marks inside the transparent part of the first reference/)
})

test('a style description is inferred from a picture and outside pictures join the style sheet', async ({ page }) => {
  const chats: Array<Record<string, unknown>> = []
  const bodies: string[] = []
  await page.goto('/')
  const seed = await solidPng(page, 200, 100, '#a0522d')
  const outside = await solidPng(page, 300, 300, '#ffd700')
  await page.route('**/api/studio/chat', async route => {
    chats.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { text: '## Style\n- Soft painterly pixel art with warm dusk light, chunky dark outlines and a muted earthy palette.' } })
  })
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    bodies.push(route.request().postDataBuffer()!.toString('latin1'))
    await route.fulfill({ contentType: 'image/png', body: seed })
  })
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await connect(page, () => queue.getByRole('button', { name: '连接本地生成代理' }).click())
  await page.getByRole('button', { name: '自动扩图' }).click()
  await queue.getByText('Infer from an image', { exact: true }).first().click()
  const inference = queue.getByRole('region', { name: 'Infer from an image' })
  await expect(inference.getByLabel('Model')).toHaveValue('gemma3')
  await expect(inference.getByText('Open FrameRonin on localhost and connect the local token to use a vision route.')).toHaveCount(0)
  await inference.getByRole('button', { name: 'Infer style' }).click()
  await expect(inference.getByText('Style description filled from seed.png.')).toBeVisible()
  await expect(queue.getByLabel('Style description')).toHaveValue('Soft painterly pixel art with warm dusk light, chunky dark outlines and a muted earthy palette.')
  expect(chats).toHaveLength(1)
  expect(chats[0].provider).toBe('ollama')
  expect(chats[0].model).toBe('gemma3')
  const [message] = chats[0].messages as Array<{ text: string; images: string[] }>
  expect(message.text).toContain('Describe only qualities that transfer to other scenes')
  expect(message.images[0]).toMatch(/^data:image\/jpeg;base64,/)

  // A picture from outside the map joins the style sheet.
  await queue.getByLabel('Add style image').setInputFiles({ name: 'mood.png', mimeType: 'image/png', buffer: outside })
  await expect(queue.getByRole('img', { name: 'mood.png' })).toBeVisible()
  await queue.getByLabel('地图提示词').fill('Autumn town')
  await queue.getByText('Prompt preview').click()
  const preview = queue.getByLabel('Prompt preview')
  await expect(preview).toHaveValue(/Style description to follow: Soft painterly pixel art/)
  await expect(preview).toHaveValue(/style sheet that includes pictures from outside this map/)
  await queue.getByRole('button', { name: '开始生成 2 块' }).click()
  await expect(queue.getByRole('status').last()).toHaveText('已完成 2 块。')
  expect(bodies).toHaveLength(2)
  for (const body of bodies) {
    expect(body).toContain('filename="style_reference.jpg"')
    expect(body).toContain('Style description to follow: Soft painterly')
  }

  // A slow inference can be stopped; nothing is filled in.
  await page.unroute('**/api/studio/chat')
  await page.route('**/api/studio/chat', () => undefined)
  await queue.getByLabel('Style description').fill('')
  await inference.getByRole('button', { name: 'Infer style' }).click()
  await expect(inference.getByText('Reading the image…')).toBeVisible()
  await inference.getByRole('button', { name: 'Stop' }).click()
  await expect(inference.getByText('Reading the image…')).toBeHidden()
  await expect(queue.getByLabel('Style description')).toHaveValue('')
  await queue.getByRole('button', { name: 'Remove style image mood.png' }).click()
  await expect(queue.getByRole('img', { name: 'mood.png' })).toHaveCount(0)

  // A typed key belongs to its route: switching routes clears it, and the page stores it nowhere.
  const keyField = inference.getByLabel('API key (kept in this tab only)')
  await inference.getByLabel('Vision route').click()
  await page.locator('.ant-select-item-option[title="Alibaba Model Studio"]').click()
  await keyField.fill('fixture-qwen-key')
  await inference.getByLabel('Vision route').click()
  await page.locator('.ant-select-item-option[title="GrsAI"]').click()
  await expect(keyField).toHaveValue('')
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
  expect(stored).not.toContain('fixture-qwen-key')
})

test('full auto keeps adding frames in every direction, nearest first, until stopped', async ({ page }) => {
  const keys: string[] = []
  await page.goto('/')
  const seed = await solidPng(page, 200, 100, '#6b8e23')
  let reachedEight!: () => void
  let release!: () => void
  const eight = new Promise<void>(resolve => { reachedEight = resolve })
  // Released by the test, or after a minute so a failed run never leaves the request handler waiting forever.
  const released = new Promise<void>(resolve => {
    release = resolve
    setTimeout(resolve, 60_000).unref()
  })
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    keys.push(body.match(/Generate one complete map tile at \(([^)]+)\)/)![1])
    if (keys.length === 8) {
      reachedEight()
      await released
    }
    await route.fulfill({ contentType: 'image/png', body: seed })
  })
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await connect(page, () => queue.getByRole('button', { name: '连接本地生成代理' }).click())
  await page.getByRole('button', { name: '自动扩图' }).click()
  await queue.getByLabel('安排图块').click()
  await page.locator('.ant-select-item-option[title="Full auto (all directions)"]').click()
  await expect(queue.getByTestId('map-ring-hint')).toContainText('512 tiles')
  await queue.getByLabel('地图提示词').fill('Endless farmland')
  await queue.getByRole('button', { name: 'Start full auto' }).click()
  await eight
  await queue.getByRole('button', { name: 'Stop full auto' }).click()
  await expect(queue.getByRole('button', { name: '等待当前图块' })).toBeDisabled()
  release()
  await expect(queue.getByRole('status').last()).toHaveText('Full auto stopped: 8 tiles generated.')
  expect(keys).toEqual(['0,-0.85', '0.85,0', '0,0.85', '-0.85,0', '-0.85,-0.85', '0.85,-0.85', '0.85,0.85', '-0.85,0.85'])
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(8)
  // The next ring is already framed around the finished tiles.
  for (const key of ['1.7,0', '0,-1.7', '-1.7,-0.85']) await expect(page.locator(`[data-tile-key="${key}"]`)).toHaveCount(1)
})

test('full auto skips a frame after three failed attempts and ends when every frame is filled or skipped', async ({ page }) => {
  const attempts: string[] = []
  await page.goto('/')
  const seed = await solidPng(page, 200, 100, '#6b8e23')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    attempts.push(body.match(/Generate one complete map tile at \(([^)]+)\)/)![1])
    await route.fulfill({ status: 500, json: { detail: 'fixture agent failure' } })
  })
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await connect(page, () => queue.getByRole('button', { name: '连接本地生成代理' }).click())
  await page.getByRole('button', { name: '自动扩图' }).click()
  await queue.getByLabel('安排图块').click()
  await page.locator('.ant-select-item-option[title="Full auto (all directions)"]').click()
  await queue.getByLabel('地图提示词').fill('Endless farmland')
  await queue.getByRole('button', { name: 'Start full auto' }).click()
  await expect(queue.getByRole('status').last())
    .toHaveText('Every frame around the map is filled or skipped. 4 tile(s) skipped after 3 failed attempts.')
  // No tile finished, so the frontier never grew: each of the four first frames was tried exactly three times.
  expect(attempts).toHaveLength(12)
  for (const key of ['0,-0.85', '0.85,0', '0,0.85', '-0.85,0']) expect(attempts.filter(item => item === key)).toHaveLength(3)
  await expect(queue.getByRole('button', { name: 'Start full auto' })).toBeVisible()
})

test('the full-auto frontier respects the tile limit, skipped tiles and differently sized frames', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/mapStitchQueue.ts'
    const lib: typeof import('../../src/lib/mapStitchQueue') = await import(path)
    const overlap = { horizontal: 0.15, vertical: 0.15 }
    const unit = (x: number, y: number) => ({ x, y, w: 1, h: 1 })
    const empty = lib.ringFrontier({ layout: {}, completed: new Set(['0,0']), skipped: new Set() }, overlap, 512)
    const capped = lib.ringFrontier({ layout: { '0.85,0': unit(0.85, 0) }, completed: new Set(['0,0']), skipped: new Set(['0,-0.85']) }, overlap, 3)
    const blocked = lib.ringFrontier({ layout: { '0,0.85': { x: 0, y: 0.85, w: 0.5, h: 0.5 } }, completed: new Set(['0,0']), skipped: new Set() }, overlap, 512)
    const keyOf = (tiles: Array<{ x: number; y: number }>) => tiles.map(tile => `${Math.round(tile.x * 100) / 100},${Math.round(tile.y * 100) / 100}`)
    return { empty: keyOf(empty.frames), capped: { frames: keyOf(capped.frames), added: capped.added.length, capped: capped.capped }, blocked: keyOf(blocked.frames) }
  })
  expect(result.empty).toEqual(['0,-0.85', '0.85,0', '0,0.85', '-0.85,0'])
  expect(result.capped).toEqual({ frames: ['0.85,0', '0,0.85'], added: 1, capped: true })
  expect(result.blocked).toEqual(['0,-0.85', '0.85,0', '-0.85,0'])
})
