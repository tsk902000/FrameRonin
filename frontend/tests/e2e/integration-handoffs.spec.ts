import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

interface Box { x: number; y: number; w: number; h: number; color: string }

async function png(page: Page, width: number, height: number, boxes: Box[]): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height, boxes }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    for (const box of boxes) { ctx.fillStyle = box.color; ctx.fillRect(box.x, box.y, box.w, box.h) }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, boxes })
  return Buffer.from(base64, 'base64')
}

async function home(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function chooseLayout(page: Page, label: string) {
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText(label, { exact: true }).last().click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('HD-2D Max and Full Action 2000 results open in Quick Reskin as local sources', async ({ page }) => {
  await home(page)
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await chooseLayout(page, 'Max+2 (640×896)')
  const max2 = await png(page, 640, 896, [{ x: 20, y: 10, w: 24, h: 50, color: '#336699' }])
  await page.getByRole('button', { name: 'Import completed Max+2 PNG' }).locator('..').locator('input')
    .setInputFiles({ name: 'hero-max2.png', mimeType: 'image/png', buffer: max2 })
  await page.getByRole('button', { name: 'Reskin this sheet' }).click()
  await expect(page.getByText('Use a local result as the source')).toBeVisible()
  await expect(page.getByText(/10 × 14 · 64 × 64 px · 140 frames/)).toBeVisible()
  await expect(page.getByLabel('Local result type')).toHaveValue('max2')

  await home(page)
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await chooseLayout(page, 'Full Action 2000 (local)')
  const npc = await png(page, 32, 16, [{ x: 2, y: 2, w: 4, h: 5, color: '#aa3300' }, { x: 26, y: 10, w: 4, h: 5, color: '#aa3300' }])
  await page.getByLabel('Open result PNG').setInputFiles({ name: 'result.png', mimeType: 'image/png', buffer: npc })
  await expect(page.getByRole('button', { name: 'Reskin this sheet' })).toHaveCount(0)
  await page.getByLabel('Atlas columns').fill('4')
  await page.getByLabel('Atlas rows').fill('2')
  await page.getByRole('button', { name: 'Reskin this sheet' }).click()
  await expect(page.getByText(/4 × 2 · 8 × 8 px · 8 frames/)).toBeVisible()
  await expect(page.getByLabel('Local result type')).toHaveValue('grid')
})

test('a recovered hosted Perfect Directions sheet opens in Character Turnaround for slicing', async ({ page }) => {
  await home(page)
  // A 3 × 3 hosted sheet of 10 px cells: the original in the centre, front below it, no diagonals.
  const cells: Record<string, [number, number, string]> = { back: [1, 0, '#204080'], left: [0, 1, '#208040'], centre: [1, 1, '#c83228'],
    right: [2, 1, '#806020'], front: [1, 2, '#602080'] }
  const sheet = await png(page, 30, 30, Object.values(cells).map(([col, row, color]) => ({ x: col * 10 + 3, y: row * 10 + 2, w: 4, h: 6, color })))
  await page.route('**/api/studio/hosted-results/directions/job42/recover', route => route.fulfill({ json: {
    id: 'job42', status: 'completed', files: ['directions.png', 'direction-front.png'] } }))
  await page.route('**/api/studio/hosted-results/directions/job42/download/directions.png', route => route.fulfill({ contentType: 'image/png', body: sheet }))

  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByText('Recover a hosted job').click()
  await history.getByLabel('Job type').selectOption('directions')
  await history.getByLabel('Hosted job ID').fill('job42')
  await history.getByLabel('FrameRonin recharge key').fill('fixture-hosted-key')
  await history.getByLabel('Local connection token').fill('fixture-local-token')
  await history.getByRole('button', { name: 'Recover files' }).click()
  const files = history.getByRole('status')
  await expect(files).toContainText('direction-front.png')
  // Only the full sheet can be sliced; single direction files are download-only.
  await expect(files.getByRole('button', { name: 'Open in Perfect Directions' })).toHaveCount(1)
  await files.getByRole('button', { name: 'Open in Perfect Directions' }).click()
  await expect(history).toBeHidden()

  await expect(page.getByRole('heading', { name: 'Character Turnaround' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back-left ↖' })).toHaveCount(0)
  const zipped = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download direction PNGs (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await zipped).path()))
  expect(Object.keys(zip.files).sort()).toEqual(['back.png', 'front.png', 'left.png', 'perfect-four-directions.png', 'right.png'])
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)

  // The recovered sheet is a one-shot hand-off: taking a direction through Sprite Equipment and on
  // to Character Turnaround opens the equipped character, not a second copy of the old sheet.
  await page.getByRole('tab', { name: 'Result' }).click()
  await page.getByRole('button', { name: 'Left ←' }).click()
  await page.getByRole('button', { name: 'Add weapon' }).click()
  await expect(page.getByRole('img', { name: 'direction-left.png' })).toBeVisible()
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, claude: true, antigravity: true } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await page.getByLabel('Item image').setInputFiles({ name: 'prop.png', mimeType: 'image/png', buffer: sheet })
  await page.getByRole('textbox', { name: 'Local connection token' }).fill('fixture-token')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await page.getByRole('button', { name: 'Generate variations' }).click()
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  await expect(page.getByText('direction-left-equipped-1.png', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download direction PNGs (ZIP)' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('fanAIworld has its own address, so a reload reopens it', async ({ page }) => {
  await page.goto('/tool/fanAIWorld')
  await expect(page.getByRole('button', { name: 'Open Scene Playground' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open Scene Playground' })).toBeVisible()
  await page.getByRole('button', { name: 'Open Scene Playground' }).click()
  await expect(page).toHaveURL(/\/tool\/scenePlayground$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/tool\/fanAIWorld$/)
  await expect(page.getByRole('button', { name: 'Open Scene Playground' })).toBeVisible()
})
