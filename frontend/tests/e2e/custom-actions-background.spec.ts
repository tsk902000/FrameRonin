import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 2 } }))
})

/** A generated action sheet: flat green with one body per cell. */
async function sheet(page: Page, columns: number, rows: number, cell = 100): Promise<Buffer> {
  return Buffer.from(await page.evaluate(({ columns, rows, cell }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = rows * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#a03030'
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) ctx.fillRect(c * cell + 30, r * cell + 25, 40, 65)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, rows, cell }), 'base64')
}

async function maxSheet(page: Page): Promise<Buffer> {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 384, 832)
    ctx.fillStyle = '#3050a0'
    for (let y = 0; y < 13; y++) for (let x = 0; x < 6; x++) ctx.fillRect(x * 64 + 24, y * 64 + 16, 16, 44)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
}

test('sheets keep generating after leaving One Image Custom and the result opens on return', async ({ page }) => {
  await page.goto('/api-image/custom')
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    const [, columns, rows] = body.match(/exactly (\d+) columns and (\d+) rows/)!
    await held
    await route.fulfill({ contentType: 'image/png', body: await sheet(page, Number(columns), Number(rows)) })
  })
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  await page.getByRole('button', { name: 'Idle · down', exact: true }).click()
  await page.locator('.ant-drawer').filter({ hasText: 'Action selection' }).getByRole('button', { name: 'Close' }).click()
  await page.getByLabel('Character description').fill('Courier')
  await expect(page.getByText('Generation keeps running if you leave this page; come back to see its progress.')).toBeVisible()
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate 1 action' }).click()
  await expect(page.locator('.ca-job[data-job="1"]')).toHaveAttribute('data-status', 'running')
  const job = page.getByRole('region', { name: 'Background image jobs' }).getByRole('group', { name: /^#1 Sheet 1 · 1 rows × \d+ columns$/ })
  await expect(job).toHaveAttribute('data-job-status', 'running')

  await page.getByRole('button', { name: 'API generation', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'API generation' })).toBeVisible()
  release()
  await expect(job).toHaveAttribute('data-job-status', 'done')
  await expect(job).toContainText('Added to the tool')

  await page.getByRole('button', { name: 'Character Studio', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Result · Courier' })).toBeVisible()
  await expect(page.locator('.ca-job[data-job="1"]')).toHaveAttribute('data-status', 'done')
  await expect(page.locator('[data-recent]').filter({ hasText: 'Courier' })).toHaveCount(1)

  await page.getByRole('button', { name: 'Edit image' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit generated result' })
  await expect(editor.getByTestId('fine-editor-canvas')).toBeVisible()
  await editor.getByRole('button', { name: 'Save to result' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByText('Composite edited')).toBeVisible()
  await page.getByRole('button', { name: 'Discard edit' }).click()
  await expect(page.getByText('Composite edited')).toHaveCount(0)
})

test('One Image Max+1 can be generated alone, edited in the page and reopened from recent results', async ({ page }) => {
  await page.goto('/api-image/custom')
  const max = await maxSheet(page)
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', route => {
    const raw = route.request().postDataBuffer()!.toString('utf8')
    const match = raw.match(/name="prompt"\r\n\r\n([\s\S]*?)\r\n--/)
    prompts.push(match?.[1] ?? raw)
    return route.fulfill({ contentType: 'image/png', body: max })
  })
  await page.getByLabel('Include One Image Max+1 (384×832 basic set)').check()
  await page.getByLabel('Character description').fill('Max hero')
  await expect(page.getByText('Select at least one action.')).toHaveCount(0)
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate One Image Max+1' }).click()
  await expect(page.getByRole('heading', { name: 'Result · Max hero' })).toBeVisible()
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('exactly 6 columns and 13 rows (384×832)')
  await expect(page.getByText('This result holds the One Image Max+1 sheet only.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download Godot composite project' })).toHaveCount(0)
  await page.getByLabel('Action', { exact: true }).click()
  await expect(page.locator('.ant-select-item-option[title="Max+1 · 待机"]')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Edit image' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit generated result' })
  await expect(editor.getByText('Edits replace the One Image Max+1 sheet of this result.')).toBeVisible()
  await expect(editor.getByTestId('fine-editor-canvas')).toBeVisible()
  await editor.getByRole('button', { name: 'Save to result' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByText('Edit saved to the result')).toBeVisible()

  await page.reload()
  const recent = page.locator('[data-recent]').filter({ hasText: 'Max hero' })
  await expect(recent).toHaveCount(1)
  await recent.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('heading', { name: 'Result · Max hero' })).toBeVisible()
})
