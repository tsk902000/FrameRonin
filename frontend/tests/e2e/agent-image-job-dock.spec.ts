import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function openFreeImage(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
}

async function png(page: Page, color: string): Promise<Buffer> {
  return Buffer.from(await page.evaluate(fill => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 6
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, 6, 6)
    return canvas.toDataURL().split(',')[1]
  }, color), 'base64')
}

async function connect(page: Page, limit: number) {
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true } }))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit } }))
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-dock-token-not-saved')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('detected locally')
  return dialog
}

test('background jobs respect the bridge limit, retry busy answers and keep the app usable', async ({ page }) => {
  await openFreeImage(page)
  const image = await png(page, '#2288ff')
  const canvas = page.getByRole('region', { name: 'Free Image Canvas' })
  let calls = 0, inFlight = 0, maxInFlight = 0
  const held: (() => void)[] = []
  await page.route('**/api/image-agents/generate', async route => {
    const call = ++calls
    inFlight++
    maxInFlight = Math.max(maxInFlight, inFlight)
    if (call <= 2) await new Promise<void>(resolve => held.push(resolve))
    inFlight--
    if (call === 3) return route.fulfill({ status: 409, json: { detail: 'The local image agents are busy.' } })
    if (call === 5) return route.fulfill({ status: 502, json: { detail: 'Fixture renderer offline' } })
    await route.fulfill({ contentType: 'image/png', body: image })
  })
  await canvas.getByLabel('Image description').fill('Forest shrine')
  await canvas.getByLabel('Image count').selectOption('3')
  await canvas.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = await connect(page, 2)
  await dialog.getByRole('button', { name: 'Run in background (3)' }).click()
  await expect(dialog).toBeHidden()

  const dock = page.getByRole('region', { name: 'Background image jobs' })
  const job = (n: number) => dock.getByRole('group', { name: `#${n} Free Image Canvas` })
  await expect.poll(() => calls).toBe(2)
  await expect(job(3)).toHaveAttribute('data-job-status', 'queued')
  await expect(dock.getByTestId('job-dock-summary')).toContainText('Parallel limit 2')
  await canvas.getByLabel('Image description').fill('still editable while jobs run')
  held.shift()!()
  await expect(job(1)).toHaveAttribute('data-job-status', 'done')
  await expect(job(1)).toContainText('Added to the tool')
  await expect(job(3)).toHaveAttribute('data-job-status', 'done', { timeout: 10_000 })
  expect(calls).toBe(4)
  held.shift()!()
  await expect(job(2)).toHaveAttribute('data-job-status', 'done')
  const cards = canvas.getByRole('article')
  await expect(cards).toHaveCount(3)
  expect(maxInFlight).toBe(2)
  await expect(cards.first().getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + image.toString('base64'))
  await expect(cards.first()).toContainText('Forest shrine')

  await canvas.getByLabel('Image count').selectOption('1')
  await canvas.getByRole('button', { name: 'Generate in background (1)' }).click()
  await expect(job(4)).toHaveAttribute('data-job-status', 'failed')
  await expect(job(4)).toContainText('Fixture renderer offline')
  await expect(canvas.getByRole('button', { name: 'Delete failed records (1)' })).toBeEnabled()
  await job(4).getByRole('button', { name: 'Retry' }).click()
  await expect(job(4)).toHaveAttribute('data-job-status', 'done')
  await expect(cards).toHaveCount(4)

  const saving = page.waitForEvent('download')
  await job(4).getByRole('link', { name: 'Download' }).click()
  expect(await readFile(await (await saving).path())).toEqual(image)
  const result = job(1).getByRole('img', { name: '#1 result' })
  await job(1).getByRole('button', { name: 'Collapse #1' }).click()
  await expect(result).toHaveCount(0)
  await job(1).getByRole('button', { name: 'Expand #1' }).click()
  await expect(result).toBeVisible()
  await job(1).getByRole('button', { name: 'Close #1' }).click()
  await expect(job(1)).toHaveCount(0)
  await dock.getByRole('button', { name: 'Clear finished' }).click()
  await expect(dock).toHaveCount(0)
})

test('results finished while the canvas is closed can be added after reopening it', async ({ page }) => {
  await openFreeImage(page)
  const image = await png(page, '#ff8800')
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/image-agents/generate', async route => {
    await waiting
    await route.fulfill({ contentType: 'image/png', body: image })
  })
  await page.getByLabel('Image description').fill('Desert outpost')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = await connect(page, 1)
  await dialog.getByRole('button', { name: 'Run in background' }).click()
  await page.getByRole('button', { name: 'Back to home' }).click()
  release()
  const job = page.getByRole('region', { name: 'Background image jobs' }).getByRole('group', { name: '#1 Free Image Canvas' })
  await expect(job).toHaveAttribute('data-job-status', 'done')
  await expect(job).toContainText('Open Free Image Canvas to add this result')
  await page.keyboard.press('z')
  await job.getByRole('button', { name: 'Add to tool' }).click()
  await expect(job).toContainText('Added to the tool')
  await expect(page.getByRole('article')).toHaveCount(1)
})

test('generators opened by tools without a background sink do not offer background runs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Open image generator' }).first().click()
  const dialog = await connect(page, 1)
  await expect(dialog.getByRole('button', { name: 'Export engine settings' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Run in background/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Background image jobs' })).toHaveCount(0)
})

test('template submissions close the dialog and save background results to template history', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/api-image')
  const image = await png(page, '#33aa77')
  const prompts: string[] = []
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 1 } }))
  await page.route('**/api/image-agents/generate', route => {
    prompts.push(route.request().postDataJSON().prompt)
    return route.fulfill({ contentType: 'image/png', body: image })
  })
  await page.getByRole('button', { name: 'Sandbox cross-section scene', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Sandbox cross-section scene', exact: true })
  await dialog.getByLabel('Scene prompt').fill('a crystal cave under a lake')
  await dialog.getByLabel('Local connection token').fill('fixture-template-dock-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Run in background/ }).click()
  await expect(dialog).toBeHidden()
  const job = page.getByRole('region', { name: 'Background image jobs' }).getByRole('group', { name: '#1 Sandbox cross-section scene' })
  await expect(job).toHaveAttribute('data-job-status', 'done')
  await expect(job).toContainText('Saved to template history')
  expect(prompts[0]).toContain('Scene: a crystal cave under a lake')
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByRole('tab', { name: 'Template results' }).click()
  await expect(history.locator('li[data-template-history]')).toHaveCount(1)
})

test('the image engine choice persists and imports or exports without the token', async ({ page }) => {
  await openFreeImage(page)
  await page.getByLabel('Image description').fill('Engine settings')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  let dialog = await connect(page, 1)
  await dialog.getByRole('combobox', { name: 'Agent', exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await expect(dialog.getByTitle('Antigravity', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('status')).toContainText('Antigravity detected locally')
  const exporting = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export engine settings' }).click()
  const exported = (await readFile(await (await exporting).path())).toString()
  expect(JSON.parse(exported)).toEqual({ format: 'frameronin-image-engine/1', provider: 'antigravity' })
  expect(exported).not.toContain('fixture-dock-token')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('fixture-dock-token')

  // The tool route survives a reload, so Free Image Canvas reopens directly.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Free Image Canvas' })).toBeVisible()
  await page.getByLabel('Image description').fill('After reload')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByTitle('Antigravity', { exact: true })).toBeVisible()
  await expect(dialog.getByLabel('Local connection token')).toHaveValue('')

  const importing = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Import engine settings' }).click()
  await (await importing).setFiles({ name: 'engine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'frameronin-image-engine/1', provider: 'claude' })) })
  await expect(page.getByText('Image engine settings imported.')).toBeVisible()
  await expect(dialog.getByTitle('Claude Code', { exact: true })).toBeVisible()
  const invalid = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Import engine settings' }).click()
  await (await invalid).setFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"frameronin-image-engine/1","provider":"remote-api"}') })
  await expect(page.getByText('This is not a FrameRonin image engine settings file.')).toBeVisible()
  await expect(dialog.getByTitle('Claude Code', { exact: true })).toBeVisible()
})
