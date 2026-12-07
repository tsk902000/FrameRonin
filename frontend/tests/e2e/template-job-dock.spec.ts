import { expect, test, type Locator, type Page } from '@playwright/test'

const token = 'fixture-spritebook-e2e-dock-token'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 2 } }))
})

async function sheet(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 64, 64)
    ctx.fillStyle = '#000000'
    ctx.fillRect(16, 16, 32, 32)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(data, 'base64')
}

async function openTemplate(page: Page, name: string): Promise<Locator> {
  await page.goto('/api-image')
  await page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog', { name, exact: true })
  await dialog.getByLabel('Layout reference').selectOption('none')
  await dialog.getByLabel('Local connection token').fill(token)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  return dialog
}

function savedHistory(page: Page) {
  return page.evaluate(async () => {
    const modulePath = '/src/agentImage/templateHistory.ts'
    const history: typeof import('../../src/agentImage/templateHistory') = await import(modulePath)
    return (await history.listTemplateHistory()).map(entry => ({ templateId: entry.templateId, processed: entry.processed.map(asset => asset.name) }))
  })
}

test('background template jobs are saved to history and run one-click processing on their dock cards', async ({ page }) => {
  await page.goto('/')
  const png = await sheet(page)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: png }))
  const dialog = await openTemplate(page, 'V2.3OT')
  await dialog.getByLabel('Count').fill('2')
  await dialog.getByRole('button', { name: 'Run in background (2)' }).click()
  await expect(dialog).toBeHidden()

  const dock = page.getByRole('region', { name: 'Background image jobs' })
  const job = (n: number) => dock.getByRole('group', { name: `#${n} V2.3OT` })
  await expect(job(1)).toHaveAttribute('data-job-status', 'done')
  await expect(job(2)).toContainText('Saved to template history')
  await expect.poll(async () => (await savedHistory(page)).length).toBe(2)

  const process = job(1).getByRole('button', { name: 'One-click process: V2.3OT one-click (256 connected matte)' })
  await process.click()
  const output = job(1).getByRole('img', { name: /^Processed: character-v2-3ot_.*_256x256_connected-matte\.png$/ })
  await expect(output).toBeVisible()
  const size = await output.evaluate(async (img: HTMLImageElement) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
    return [bitmap.width, bitmap.height]
  })
  expect(size).toEqual([256, 256])
  await expect(job(1).getByRole('link', { name: 'Download' }).last()).toHaveAttribute('download', /_256x256_connected-matte\.png$/)
  await job(1).getByRole('button', { name: 'Stash' }).last().click()
  await expect(page.getByText('Added to the stash').first()).toBeVisible()
  await expect(job(1).getByRole('button', { name: 'Re-run processing' })).toBeVisible()
  await expect.poll(async () => (await savedHistory(page)).filter(entry => entry.processed.length === 1).length).toBe(1)
  await job(1).getByRole('button', { name: 'Re-run processing' }).click()
  await expect(job(1).locator('[data-job-workflow="done"]')).toBeVisible()
  await expect(job(1).locator('[data-job-output]')).toHaveCount(1)
})

test('auto-processing failures are shown on the dock card and can be run again', async ({ page }) => {
  await page.goto('/')
  const png = await sheet(page)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: png }))
  await page.route('**/bpset/rpgN.json', route => route.fulfill({ status: 500, body: 'offline' }))
  const dialog = await openTemplate(page, 'RPG N')
  await expect(dialog.getByRole('checkbox', { name: 'Auto-process after generation' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Run in background (1)' }).click()
  const job = page.getByRole('region', { name: 'Background image jobs' }).getByRole('group', { name: '#1 RPG N' })
  await expect(job.getByRole('alert')).toContainText('Processing failed: The processing preset could not be loaded (500).')
  await expect(job.getByRole('button', { name: 'One-click process: RPG N' })).toBeEnabled()
  await expect.poll(async () => (await savedHistory(page)).map(entry => entry.templateId)).toEqual(['rpg-n'])
})

test('hand edits of the template request survive setting changes without remounting the generator', async ({ page }) => {
  await page.goto('/')
  const png = await sheet(page)
  await page.goto('/api-image')
  await page.getByRole('button', { name: 'Eight directions + idle', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Eight directions + idle', exact: true })
  const request = dialog.getByLabel('Image description')
  await expect(request).toHaveValue(/Template: Eight directions \+ idle/)
  await request.fill('My own request text')
  await dialog.getByLabel('Character description').fill('Knight')
  await dialog.getByLabel('Aspect ratio').selectOption('16:9')
  await expect(request).toHaveValue('My own request text')
  await expect(dialog.getByText('You edited the request text, so setting changes no longer replace it.')).toBeVisible()
  await dialog.getByRole('checkbox', { name: 'New random character for each draw' }).check()
  await expect(dialog.getByText(/every draw builds its own request, so your edits are not used/)).toBeVisible()
  await dialog.getByRole('checkbox', { name: 'New random character for each draw' }).uncheck()
  await dialog.getByRole('button', { name: 'Use template text' }).click()
  await expect(request).toHaveValue(/Character: Knight\.[\s\S]*aspect ratio 16:9/)

  await dialog.getByRole('tab', { name: /desktop/i }).click()
  await dialog.locator('input[type=file][hidden]').setInputFiles({ name: 'kept.png', mimeType: 'image/png', buffer: png })
  await expect(dialog.getByRole('button', { name: 'Use in this tool' })).toBeVisible()
  await dialog.getByLabel('Count').fill('3')
  await dialog.getByLabel('Character description').fill('Knight in blue')
  await expect(dialog.getByRole('button', { name: 'Use in this tool' })).toBeVisible()
  await expect(request).toHaveValue(/Character: Knight in blue\./)
})
