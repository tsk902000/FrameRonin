import { expect, test, type Page } from '@playwright/test'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

/** A transparent PNG of the given size, drawn in the page. */
async function blankPng(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
  }, { width, height })
  return Buffer.from(base64, 'base64')
}

/**
 * Opens Map Stitch with a fixture bridge whose first `failures` generations fail (three by default) and whose others
 * answer `tile`. Returns the request counter.
 */
async function openWithAgent(page: Page, { failures = 3, tile = png }: { failures?: number; tile?: Buffer } = {}) {
  let count = 0
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    count += 1
    if (count <= failures) await route.fulfill({ status: 503, json: { detail: 'fixture outage' } })
    else await route.fulfill({ contentType: 'image/png', body: tile })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  return () => count
}

async function connect(page: Page) {
  await page.getByRole('button', { name: '自动扩图' }).click()
  await page.getByRole('button', { name: '连接本地生成代理' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-map-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: '自动扩图' }).click()
  await dialog.getByLabel('地图提示词').fill('A mossy road')
  return dialog
}

test('auto expansion skips a tile after three failed attempts and keeps generating the rest', async ({ page }) => {
  const requests = await openWithAgent(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: png })
  const dialog = await connect(page)
  await dialog.getByRole('button', { name: '开始生成 2 块' }).click()
  await expect(dialog.getByRole('status')).toHaveText('已完成 1 块。 1 tile(s) skipped after 3 failed attempts.')
  expect(requests()).toBe(4)
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)
})

test('the memory guard pauses dispatch above its limit and the chip shows the limit', async ({ page }) => {
  const requests = await openWithAgent(page)
  // About 128.3 MB of decoded RGBA, just above the smallest limit (128 MB).
  const large = await blankPng(page, 5800, 5800)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer: large })
  await expect(page.getByTestId('map-stitch-memory')).toHaveText('1 images · 128.3 MB')
  const dialog = await connect(page)
  await dialog.getByRole('checkbox', { name: 'Memory guard (off by default)' }).check()
  const limit = dialog.getByRole('spinbutton', { name: 'Memory limit (MB)' })
  await expect(limit).toHaveValue('2048')
  await limit.fill('100')
  await limit.blur()
  await expect(limit).toHaveValue('128')
  await expect(page.getByTestId('map-stitch-memory')).toHaveText('1 images · 128.3 MB / 128.0 MB')
  await expect(page.getByTestId('map-stitch-memory')).toHaveClass(/map-stitch-memory-over/)
  await dialog.getByRole('button', { name: /开始生成/ }).click()
  await expect(dialog.getByRole('status')).toHaveText('Memory guard paused auto expansion: 128.3 MB / limit 128.0 MB. 0 tiles done.')
  expect(requests()).toBe(0)

  await dialog.getByRole('checkbox', { name: 'Memory guard (off by default)' }).uncheck()
  await expect(page.getByTestId('map-stitch-memory')).not.toHaveClass(/map-stitch-memory-over/)
})

test('the memory guard counts a tile the moment it finishes, before the page re-renders', async ({ page }) => {
  // Each generated tile decodes to about 64.1 MB: the first stays under the 128 MB limit, the second takes the page over it.
  const tile = await blankPng(page, 4100, 4100)
  const requests = await openWithAgent(page, { failures: 0, tile })
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: png })
  const dialog = await connect(page)
  await dialog.getByRole('spinbutton', { name: '沿方向块数' }).fill('3')
  await dialog.getByRole('checkbox', { name: 'Memory guard (off by default)' }).check()
  const limit = dialog.getByRole('spinbutton', { name: 'Memory limit (MB)' })
  await limit.fill('128')
  await limit.blur()
  await dialog.getByRole('button', { name: '开始生成 3 块' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Memory guard paused auto expansion: 128.3 MB / limit 128.0 MB. 2 tiles done.')
  // The third tile is never sent: the guard saw the second tile before the page had rendered it.
  expect(requests()).toBe(2)
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(2)
  await expect(page.getByTestId('map-stitch-memory')).toHaveText('3 images · 128.3 MB / 128.0 MB')
})

test('settings JSON carries the memory guard; version 1 files import with it switched off', async ({ page }) => {
  await openWithAgent(page)
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: png })
  const v2 = { version: 2, scope: 'map-stitch-settings', queuePrompt: 'Guarded', memoryGuard: true, memoryLimitMb: 1000 }
  await page.getByLabel('Import settings JSON').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v2)) })
  await expect(page.getByText('Settings imported.')).toBeVisible()
  await page.getByRole('button', { name: '自动扩图' }).click()
  const dialog = page.getByRole('dialog', { name: '自动扩图' })
  await expect(dialog.getByRole('checkbox', { name: 'Memory guard (off by default)' })).toBeChecked()
  await expect(dialog.getByRole('spinbutton', { name: 'Memory limit (MB)' })).toHaveValue('1024')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  const v1 = { version: 1, scope: 'map-stitch-settings', queuePrompt: 'Old file', memoryGuard: true }
  await page.getByLabel('Import settings JSON').setInputFiles({ name: 's1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1)) })
  await page.getByRole('button', { name: '自动扩图' }).click()
  await expect(dialog.getByLabel('地图提示词')).toHaveValue('Old file')
  await expect(dialog.getByRole('checkbox', { name: 'Memory guard (off by default)' })).not.toBeChecked()
})
