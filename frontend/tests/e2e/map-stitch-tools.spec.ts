import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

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
  await generator.getByLabel('Local connection token').fill('fixture-tools-token')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(generator.getByText('Codex detected locally.')).toBeVisible()
  await generator.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(generator).toBeHidden()
}

async function savedState(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '保存拼接状态' }).click()
  return readFile((await (await download).path())!)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
})

test('beginner generator builds a camera-correct 4K prompt, locks dark fantasy to isometric and starts the map', async ({ page }) => {
  const prompts: string[] = []
  await page.goto('/')
  const map = await solidPng(page, 48, 27, '#556b2f')
  await page.route('**/api/image-agents/generate', async route => {
    prompts.push(JSON.parse(route.request().postData() ?? '{}').prompt)
    await route.fulfill({ contentType: 'image/png', body: map })
  })
  await openMapStitch(page)
  await page.getByRole('button', { name: 'Beginner map' }).first().click()
  const wizard = page.getByRole('dialog', { name: 'Beginner map generator' })
  await expect(wizard.getByRole('button', { name: 'Generate map' })).toBeDisabled()
  await connect(page, () => wizard.getByRole('button', { name: 'Connect local image agent' }).click())
  await wizard.getByText('Dungeon ruins', { exact: true }).click()
  await expect(wizard.getByRole('button', { name: 'Generate map' })).toBeDisabled()
  await wizard.getByText('Dark fantasy', { exact: true }).click()
  await expect(wizard.getByText('The dark fantasy preset only works with the 45° isometric camera.')).toBeVisible()
  await expect(wizard.getByRole('radio', { name: 'top-down' })).toBeDisabled()
  await expect(wizard.getByRole('radio', { name: '45° oblique' })).toBeChecked()
  const preview = wizard.getByLabel('Prompt preview')
  await expect(preview).toHaveValue(/dungeon ruins of connected stone chambers/)
  await expect(preview).toHaveValue(/45-degree isometric orthographic view/)
  await expect(preview).toHaveValue(/3840 × 2160/)
  await wizard.getByText('Square 1:1', { exact: true }).click()
  await expect(preview).toHaveValue(/4096 × 4096/)
  await wizard.getByLabel('Extra ideas (optional)').fill('a collapsed bell tower')
  await wizard.getByRole('button', { name: 'Generate map' }).click()
  await expect(wizard.getByRole('img', { name: 'Generated map preview' })).toBeVisible()
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('Extra details: a collapsed bell tower')
  expect(prompts[0]).toContain('no sky')
  await wizard.getByRole('button', { name: 'Use this map' }).click()
  await expect(wizard).toBeHidden()
  await expect(page.getByLabel('Map view')).toHaveValue('angled45')
  await expect(page.locator('[data-tile-key="0,0"] img')).toHaveAttribute('src', /^blob:/)
})

test('settings JSON, batch JPG, hidden cards, stacking order and append load at the selected tile', async ({ page }) => {
  await page.goto('/')
  const seed = await solidPng(page, 400, 200, '#4682b4')
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })

  await page.getByRole('button', { name: 'More' }).click()
  const exported = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Export settings JSON' }).click()
  const settings = JSON.parse(await readFile((await (await exported).path())!, 'utf8'))
  expect(settings).toMatchObject({ version: 1, scope: 'map-stitch-settings', provider: 'codex', concurrency: 1 })
  expect(settings.layerPrompts.include).toBe('buildings and trees')
  expect(JSON.stringify(settings)).not.toMatch(/token|apiKey/i)
  const edited = { ...settings, queuePrompt: 'Imported coastline', view: 'sideScroll', concurrency: 2, token: 'must-be-ignored' }
  await page.getByLabel('Import settings JSON').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(edited)) })
  await expect(page.getByText('Settings imported.')).toBeVisible()
  await expect(page.getByLabel('Map view')).toHaveValue('sideScroll')
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await expect(queue.getByLabel('地图提示词')).toHaveValue('Imported coastline')
  await expect(queue.locator('label', { hasText: 'Tiles at once' })).toHaveText(/Tiles at once\s*2/)
  await queue.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Hide all cards' }).click()
  await expect(page.locator('.map-stitch-stage')).toHaveClass(/map-stitch-cards-hidden/)
  await page.getByRole('button', { name: 'Show all cards' }).click()
  await expect(page.locator('.map-stitch-stage')).not.toHaveClass(/map-stitch-cards-hidden/)

  const centre = page.locator('[data-tile-key="0,0"]')
  await expect(centre).toHaveCSS('z-index', '1')
  await centre.click()
  await centre.getByRole('button', { name: 'Layer up' }).click()
  await page.locator('[data-tile-key="0.85,0"]').click()
  await expect(centre).toHaveCSS('z-index', '5')

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Batch JPG' }).click()
  const jpg = page.getByRole('dialog', { name: 'Convert layers to JPG' })
  await jpg.getByRole('button', { name: 'Start' }).click()
  await expect(jpg.getByText(/Converted 1 images/)).toBeVisible()
  await jpg.getByRole('button', { name: 'Close', exact: true }).click()
  const state = await savedState(page)
  const manifest = JSON.parse(await (await JSZip.loadAsync(state)).file('map_stitch_state.json')!.async('text'))
  expect(manifest.source.type).toBe('image/jpeg')
  expect(manifest.source.path).toMatch(/\.jpg$/)
  expect(manifest.tileOrder['0,0']).toBe(1)

  await expect(page.getByRole('button', { name: 'Append load' })).toBeVisible()
  await page.getByLabel('Append load').setInputFiles({ name: 'state.zip', mimeType: 'application/zip', buffer: state })
  await expect(page.getByText('Appended 1 images.')).toBeVisible()
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)
  await expect(page.locator('[data-tile-key="0.85,0"] img')).toHaveCount(1)
  await page.getByLabel('Append load').setInputFiles({ name: 'state.zip', mimeType: 'application/zip', buffer: state })
  await expect(page.getByText(/加载拼接状态失败.*0\.85,0/)).toBeVisible()
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)
})

test('auto expansion runs non-overlapping tiles at once with a style sheet and an extra request', async ({ page }) => {
  const bodies: string[] = []
  let releaseAll!: () => void
  const bothArrived = new Promise<void>(resolve => { releaseAll = resolve })
  await page.goto('/')
  const seed = await solidPng(page, 40, 20, '#8b4513')
  const tile = await solidPng(page, 40, 20, '#cd853f')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    bodies.push(route.request().postDataBuffer()!.toString('latin1'))
    if (bodies.length === 2) releaseAll()
    await bothArrived
    await route.fulfill({ contentType: 'image/png', body: tile })
  })
  await openMapStitch(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await connect(page, () => queue.getByRole('button', { name: '连接本地生成代理' }).click())
  await page.getByRole('button', { name: '自动扩图' }).click()
  await queue.getByLabel('安排图块').click()
  await page.locator('.ant-select-item-option[title="按指定位置生成"]').click()
  await queue.getByLabel('按生成顺序选择图块').click()
  await page.locator('.ant-select-item-option[title="上方 (0,-0.85)"]').click()
  await page.locator('.ant-select-item-option[title="下方 (0,0.85)"]').click()
  await queue.getByLabel('Tiles at once').click({ force: true })
  await page.locator('.ant-select-item-option[title="2"]').click()
  await queue.getByRole('button', { name: '原图' }).click()
  await expect(queue.getByText('Style references (1/3)')).toBeVisible()
  await queue.getByLabel('地图提示词').fill('Rocky shore')
  await queue.getByLabel('Extra request for this run (optional)').fill('Add a stone bridge')
  await queue.getByText('Prompt preview').click()
  await expect(queue.getByLabel('Prompt preview')).toHaveValue(/Add a stone bridge/)
  await expect(queue.getByLabel('Prompt preview')).toHaveValue(/sheet of finished tiles/)
  await queue.getByRole('button', { name: '开始生成 2 块' }).click()
  await expect(queue.getByRole('status')).toHaveText('已完成 2 块。')
  expect(bodies).toHaveLength(2)
  for (const body of bodies) {
    expect(body).toContain('filename="seed.png"')
    expect(body).toContain('filename="style_reference.jpg"')
    expect(body).toContain('overlap_template.png')
    expect(body).toContain('Add a stone bridge')
  }
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(2)
})
