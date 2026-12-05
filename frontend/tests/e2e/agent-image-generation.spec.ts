import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

const testToken = 'fixture-frameronin-e2e-valid-token'
const tokenHeader = 'X-FrameRonin-Image-Agent-Token'
const description = 'An oak chest sprite sheet with four 16×16 pixel art frames in one row on a transparent background.'
const spriteSheetPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('AI image generation', { exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Local agent' })).toBeVisible()
})

test('generates a sprite sheet and exports its frames from the stash', async ({ page }) => {
  await page.route('**/api/image-agents', async (route) => {
    expect(route.request().method()).toBe('GET')
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    await route.fulfill({ json: { codex: true, antigravity: true, claude: false } })
  })
  await page.route('**/api/image-agents/generate', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    expect(route.request().postDataJSON()).toEqual({ provider: 'antigravity', prompt: description })
    await route.fulfill({ contentType: 'image/png', body: spriteSheetPng })
  })

  const generate = page.getByRole('button', { name: 'Generate image' })
  await expect(generate).toBeDisabled()
  await page.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).click()
  await page.getByLabel('Image description').fill(`  ${description}  `)
  await page.getByLabel('Local connection token').fill(testToken)
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Antigravity detected locally.')
  await generate.click()

  const preview = page.getByRole('img', { name: 'Generated image preview' })
  await expect(preview).toBeVisible()
  await expect(preview).toHaveJSProperty('naturalWidth', 64)
  await expect(preview).toHaveJSProperty('naturalHeight', 16)

  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('frameronin-antigravity.png')
  expect(await readFile(await download.path())).toEqual(spriteSheetPng)

  const stashItem = page.locator('.image-stash-item[draggable="true"]')
  const stashImage = stashItem.locator('img').first()
  await expect(stashImage).toHaveCount(0)
  await page.getByRole('button', { name: 'Add to stash' }).click()
  await expect(stashImage).toHaveAttribute('src', `data:image/png;base64,${spriteSheetPng.toString('base64')}`)

  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByText('Sprite Sheet', { exact: true }).click()
  await stashItem.dragTo(page.getByText('Click or drag sprite sheet (PNG)', { exact: true }))

  const splitPanel = page.getByRole('tabpanel', { name: 'Split' })
  const gridInputs = splitPanel.getByRole('spinbutton')
  await gridInputs.nth(0).fill('4')
  await gridInputs.nth(1).fill('1')
  await splitPanel.getByRole('button', { name: 'Split', exact: true }).click()
  const frames = splitPanel.getByRole('img', { name: /^Frame \d+$/ })
  await expect(frames).toHaveCount(4)
  for (const frame of await frames.all()) {
    await expect(frame).toHaveJSProperty('naturalWidth', 16)
    await expect(frame).toHaveJSProperty('naturalHeight', 16)
  }

  const zipEvent = page.waitForEvent('download')
  await splitPanel.getByRole('button', { name: 'Download Frames (ZIP)' }).click()
  const zipDownload = await zipEvent
  const archive = await JSZip.loadAsync(await readFile(await zipDownload.path()), { checkCRC32: true })
  expect(Object.keys(archive.files).sort()).toEqual([
    'frame_000.png',
    'frame_001.png',
    'frame_002.png',
    'frame_003.png',
  ])
})

test('keeps generation disabled when the bridge rejects the token', async ({ page }) => {
  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Invalid local connection token.' } }),
  )
  await page.getByLabel('Image description').fill(description)
  await page.getByLabel('Local connection token').fill('fixture-frameronin-e2e-invalid-token')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Invalid local connection token.')
  await expect(page.getByRole('button', { name: 'Generate image' })).toBeDisabled()
})
