import { expect, test, type Page } from '@playwright/test'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

/** Opens Map Stitch with a fixture bridge whose first three generations fail. Returns the request counter. */
async function openWithAgent(page: Page) {
  let count = 0
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    count += 1
    if (count <= 3) await route.fulfill({ status: 503, json: { detail: 'fixture outage' } })
    else await route.fulfill({ contentType: 'image/png', body: png })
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
  const large = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 5800
    canvas.height = 5800
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
  })
  await page.locator('input[type=file]').first().setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer: Buffer.from(large, 'base64') })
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
