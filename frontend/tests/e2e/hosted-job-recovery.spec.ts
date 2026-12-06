import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['http:', 'https:'].includes(url.protocol) && url.hostname !== '127.0.0.1') return route.abort()
    return route.continue()
  })
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})

async function png(page: Page, width: number, height: number) {
  return Buffer.from(await page.evaluate(([w, h]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ad3742'
    ctx.fillRect(0, 0, w, h)
    return canvas.toDataURL().split(',')[1]
  }, [width, height]), 'base64')
}

async function recover(page: Page, kind: string, result: Record<string, unknown>, image: Buffer, metadata?: string) {
  const id = 'e2e-hosted'
  const base = '/api/studio/hosted-results/' + kind + '/' + id
  const files = metadata ? ['sheet.png', 'animation-data.json'] : ['sheet.png']
  const requests: string[] = []
  await page.route('**/api/studio/hosted-results/**', async route => {
    const req = route.request()
    expect(req.headers()['x-frameronin-hosted-key']).toBe('fixture-hosted-key')
    expect(req.headers()['x-frameronin-image-agent-token']).toBe('fixture-local-token')
    const path = new URL(req.url()).pathname
    requests.push(req.method() + ' ' + path)
    if (path === base) return route.fulfill({ json: { id, status: 'queued', queueAhead: 3 } })
    if (path === base + '/recover') return route.fulfill({ json: { id, status: 'completed', files, ...result } })
    if (path === base + '/download/sheet.png') return route.fulfill({ contentType: 'image/png', body: image })
    if (metadata && path === base + '/download/animation-data.json') return route.fulfill({ contentType: 'application/json', body: metadata })
    throw Error('Unexpected recovery request ' + path)
  })
  const summary = page.getByText('Recover a hosted job', { exact: true }).filter({ visible: true })
  await summary.click()
  const form = summary.locator('..')
  await form.getByLabel('Hosted job ID').fill(id)
  await form.getByLabel('FrameRonin recharge key').fill('fixture-hosted-key')
  await form.getByLabel('Local connection token').fill('fixture-local-token')
  await page.getByRole('button', { name: 'Check status' }).click()
  await expect(page.getByText(/Jobs ahead 3/)).toBeVisible()
  await page.getByRole('button', { name: 'Recover files' }).click()
  await page.getByRole('button', { name: 'Open in this editor' }).click()
  await expect.poll(() => requests).toEqual(['GET ' + base, 'POST ' + base + '/recover',
    ...files.map(name => 'GET ' + base + '/download/' + name)])
}

async function layout(page: Page, name: string) {
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText(name, { exact: true }).last().click()
}

test('Free Sequence exports recovered sheet pixels with hosted frame count and delays', async ({ page }) => {
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  await recover(page, 'sequence', { layout: { columns: 2, rows: 2, frames: 3, frameWidth: 8, frameHeight: 6,
    durationsMs: [120, 270, 400] } }, await png(page, 16, 12))
  await expect(page.getByRole('spinbutton', { name: 'Duration (ms)' })).toHaveValue('120')
  await page.getByRole('button', { name: 'Rebuild frames from original with current settings' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Duration (ms)' })).toHaveValue('120')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  const sequence = JSON.parse(await zip.file('sequence.json')!.async('string'))
  expect(sequence.frames.map((frame: { durationMs: number }) => frame.durationMs)).toEqual([120, 270, 400])
  const frame = await zip.file('frame_0001.png')!.async('base64')
  const sample = await page.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ...ctx.getImageData(0, 0, 1, 1).data]
  }, frame)
  expect(sample).toEqual([8, 6, 173, 55, 66, 255])
})

test('Max switches layouts to match the recovered template', async ({ page }) => {
  await layout(page, 'Max+2 (640×896)')
  await recover(page, 'max', { template: 'yitu-pro' }, await png(page, 384, 832))
  await expect(page.getByRole('button', { name: 'Convert Max+1 to Max+2' })).toBeEnabled()
})

test('Full Action 2000 opens the recovered sheet and companion animation geometry', async ({ page }) => {
  await layout(page, 'Full Action 2000 (local)')
  const metadata = JSON.stringify({ version: 1, image: { width: 37, height: 21 }, pivot: { x: 0, y: 0 }, animations: [
    { name: 'dash', label: 'Dash', fps: 8, loop: false, frames: [{ x: 11, y: 3, width: 9, height: 8, duration: 0.25 }] },
  ] })
  await recover(page, 'npc2000', {}, await png(page, 37, 21), metadata)
  await expect(page.locator('svg:has(image)')).toHaveAttribute('viewBox', '11 3 9 8')
})

test('Quick Reskin applies a recovered atlas to the loaded GIF and retains it after a mismatched recovery', async ({ page }) => {
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
  await expect(page.getByText(/add the original motion sources in the same order/i)).toBeVisible()
  const valid = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#681eaa'
    ctx.fillRect(0, 0, 4, 4)
    ctx.fillStyle = '#d86630'
    ctx.fillRect(4, 0, 4, 4)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  let image = valid
  const base = '/api/studio/hosted-results/reskin/e2e-reskin'
  await page.route('**' + base + '/recover', route => route.fulfill({
    json: { id: 'e2e-reskin', status: 'completed', files: ['atlas.png'] },
  }))
  await page.route('**' + base + '/download/atlas.png', route => route.fulfill({ contentType: 'image/png', body: image }))
  await page.getByText('Recover a hosted job', { exact: true }).click()
  await page.getByLabel('Hosted job ID').fill('e2e-reskin')
  await page.getByLabel('FrameRonin recharge key').fill('fixture-hosted-key')
  await page.getByLabel('Local connection token').fill('fixture-local-token')
  await page.getByRole('button', { name: 'Recover files' }).click()
  const open = page.getByRole('button', { name: 'Open in this editor' })
  const download = async (button: string) => {
    const event = page.waitForEvent('download')
    await page.getByRole('button', { name: button, exact: true }).click()
    return readFile(await (await event).path())
  }
  expect(await download('Download')).toEqual(valid)
  await expect(open).toHaveCount(0)
  const gif = Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7', 'base64')
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'walk.gif', mimeType: 'image/gif', buffer: gif })
  const front = page.locator('label').filter({ hasText: /· Front/ })
  await front.locator('input').setInputFiles({ name: 'appearance.png', mimeType: 'image/png', buffer: valid })
  await front.getByRole('button', { name: 'Remove reference', exact: true }).click()
  await page.getByLabel('Backdrop').selectOption('auto')
  await open.click()
  const zipName = 'Download frames and timing (ZIP)'
  const exported = await JSZip.loadAsync(await download(zipName))
  const timing = await exported.file('sequence.json')!.async('string')
  expect(JSON.parse(timing)).toMatchObject({ columns: 2, rows: 1, frames: [{ durationMs: 80 }, { durationMs: 190 }] })
  const atlas = await exported.file('sequence.png')!.async('base64')
  const pixels = await page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return [0, 4].map(x => [...ctx.getImageData(x, 0, 1, 1).data])
  }, atlas)
  expect(pixels).toEqual([[104, 30, 170, 255], [216, 102, 48, 255]])

  image = await png(page, 8, 8)
  await open.click()
  await expect(page.getByRole('alert')).toContainText('Aspect ratio')
  await expect(page.getByText(/2 × 1 · 4 × 4 px · 2 frames/)).toBeVisible()
  const retained = await JSZip.loadAsync(await download(zipName))
  expect(await retained.file('sequence.json')!.async('string')).toBe(timing)
  expect(await retained.file('sequence.png')!.async('base64')).toBe(atlas)
  expect(await download('Download original result')).toEqual(valid)
  expect(await download('Download')).toEqual(image)
})

test('loads only advertised hosted tokens and replaces a selected token in the action prompt', async ({ page }) => {
  await page.route('**/api/studio/hosted-paid/sequence/presets', route => {
    expect(route.request().headers()['x-frameronin-hosted-key']).toBe('fixture-hosted')
    return route.fulfill({ json: { tokens: ['##T01', '##自转多向'] } })
  })
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const summary = page.getByText('Recover a hosted job', { exact: true }).filter({ visible: true })
  await summary.click()
  const form = summary.locator('..')
  await form.getByLabel('FrameRonin recharge key').fill('fixture-hosted')
  await form.getByLabel('Local connection token').fill('fixture-local')
  await form.getByText('Paid hosted sequence', { exact: true }).click()
  await form.getByRole('button', { name: 'Load hosted presets' }).click()
  const preset = form.getByRole('combobox', { name: 'Hosted preset', exact: true })
  await expect(preset.locator('option')).toHaveCount(3)
  await form.getByLabel('Action prompt').fill('Keep the red scarf.')
  await preset.selectOption('##T01')
  await preset.selectOption('##自转多向')
  await expect(form.getByLabel('Action prompt')).toHaveValue('##自转多向\nKeep the red scarf.')
})

test('Paid sequence requires a separate approval and hands its hosted ID to recovery', async ({ page }) => {
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const summary = page.getByText('Recover a hosted job', { exact: true }).filter({ visible: true })
  await summary.click()
  const form = summary.locator('..')
  await form.getByLabel('FrameRonin recharge key').fill('fixture-hosted-key')
  await form.getByLabel('Local connection token').fill('fixture-local-token')
  await form.getByText('Paid hosted sequence', { exact: true }).click()
  const calls: string[] = []
  let finishSubmit!: () => void
  const submitGate = new Promise<void>(resolve => { finishSubmit = resolve })
  await page.route('**/api/studio/hosted-paid/sequence/**', async route => {
    const req = route.request()
    expect(req.headers()['x-frameronin-hosted-key']).toBe('fixture-hosted-key')
    const action = new URL(req.url()).pathname.split('/').pop()!
    calls.push(action)
    if (action === 'history') return route.fulfill({json: {jobs: [{id: 'retained-task', status: 'succeeded'}]}})
    if (action === 'quote') return route.fulfill({ json: { ticket: 'quote-1', uses: 9 } })
    if (action === 'jobs') return route.fulfill({ json: { ids: ['prior-task'] } })
    expect(action).toBe('submit')
    expect(req.postDataJSON()).toEqual({ ticket: 'quote-1', approvedUses: 9 })
    await submitGate
    return route.fulfill({ json: { id: 'new-task', historySaved: false } })
  })
  await form.getByRole('button', { name: /last 100 paid jobs/ }).click()
  await form.getByRole('button', { name: 'prior-task' }).click()
  await expect(form.getByLabel('Hosted job ID')).toHaveValue('prior-task')
  await form.getByLabel('Action prompt', { exact: true }).fill('Walk left')
  await form.getByLabel('Reference PNG (white background)').setInputFiles({
    name: 'actor.png', mimeType: 'image/png', buffer: await png(page, 9, 7),
  })
  await form.getByRole('button', { name: 'Get quote' }).click()
  const approve = form.getByRole('button', { name: 'Approve and submit · 9 uses' })
  await expect(approve).toBeEnabled()
  expect(calls).toEqual(['jobs', 'quote'])
  await approve.click()
  await expect(form.getByLabel('FrameRonin recharge key')).toBeDisabled()
  await expect(form.getByRole('button', { name: 'prior-task' })).toBeDisabled()
  finishSubmit()
  await expect(form.getByLabel('Hosted job ID')).toHaveValue('new-task')
  await expect(form.getByText(/Local history could not be saved/)).toBeVisible()
  await expect(form.getByRole('button', { name: 'new-task', exact: true })).toHaveCount(0)
  expect(calls).toEqual(['jobs', 'quote', 'submit'])
  let finishCheck!: () => void
  const checkGate = new Promise<void>(resolve => { finishCheck = resolve })
  await page.route('**/api/studio/hosted-results/sequence/new-task', async route => {
    await checkGate
    return route.fulfill({ json: { id: 'new-task', status: 'queued' } })
  })
  await form.getByRole('button', { name: 'Check status' }).click()
  await expect(form.getByRole('button', { name: 'prior-task' })).toBeDisabled()
  finishCheck()
  await expect(form.getByText('new-task · queued')).toBeVisible()
  await page.route('**/api/studio/hosted-paid/account/balance', route => {
    expect(route.request().method()).toBe('POST')
    return route.fulfill({json: {credits: 7.5}})
  })
  await form.getByRole('button', {name: /Check credit balance/}).click()
  await expect(form.getByText('Credits remaining · 7.5')).toBeVisible()
  await form.getByRole('button', {name: 'Load hosted paid tasks'}).click()
  await form.getByRole('button', {name: 'retained-task · succeeded'}).click()
  await expect(form.getByLabel('Hosted job ID')).toHaveValue('retained-task')
  await page.route('**/api/studio/hosted-results/sequence/retained-task?retained=true',
    route => route.fulfill({json: {id: 'retained-task', status: 'succeeded'}}))
  await form.getByRole('button', {name: 'Check status'}).click()
  await expect(form.getByRole('status').filter({hasText: 'retained-task · succeeded'})).toBeVisible()
})

test('Recharge Free Image requires one-image authorization and recovers the same Banana task into a canvas card', async ({ page }) => {
  await page.keyboard.press('z')
  const canvas = page.getByRole('region', {name: 'Free Image Canvas'})
  const image = await png(page, 16, 8)
  const calls: string[] = []
  await page.route('**/api/studio/recharge-image**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    calls.push(path)
    expect(req.headers()['x-grsai-key']).toBe('fixture-provider-key')
    expect(req.headers()['x-frameronin-image-agent-token']).toBe('fixture-bridge-token')
    if (path.endsWith('/job-7')) {
      expect(req.postDataJSON()).toEqual({route: 'domestic'})
      return route.fulfill({json: {id: 'job-7', status: 'succeeded', image: 'data:image/png;base64,' + image.toString('base64')}})
    }
    const body = req.postDataJSON()
    expect(body.model).toBe('nano-banana-pro')
    expect(body.prompt).toContain('paint a house')
    expect(body.authorizedOnePaidImage).toBe(true)
    expect(body.requestId).toMatch(/^[a-f\d-]{36}$/)
    return route.fulfill({json: {id: 'job-7', status: 'pending'}})
  })
  await canvas.locator('textarea').first().fill('paint a house')
  await canvas.getByText('Free Image with recharge credits', {exact: true}).click()
  const panel = canvas.locator('details').filter({has: page.getByLabel('GrsAI recharge key')})
  await panel.getByLabel('GrsAI recharge key').fill('fixture-provider-key')
  await panel.getByLabel('Local connection token').fill('fixture-bridge-token')
  await panel.getByLabel('Image model').selectOption('nano-banana-pro')
  await expect(panel.getByRole('button', {name: 'Submit one paid image'})).toBeDisabled()
  await panel.getByRole('checkbox').check()
  await panel.getByRole('button', {name: 'Submit one paid image'}).click()
  await expect(panel.getByLabel('GrsAI task ID')).toHaveValue('job-7')
  await panel.getByRole('button', {name: 'Check existing task'}).click()
  await expect(panel.getByText('Saved to the canvas.')).toBeVisible()
  await expect(canvas.getByText('recharge-job-7.png', {exact: true}).first()).toBeVisible()
  const initialCards = await canvas.locator('img[alt="recharge-job-7.png"]').count()
  expect(initialCards).toBeGreaterThan(0)
  await panel.getByRole('button', {name: 'Check existing task'}).click()
  await expect(panel.getByText('Saved to the canvas.')).toBeVisible()
  await expect(canvas.locator('img[alt="recharge-job-7.png"]')).toHaveCount(initialCards)
  expect(calls).toEqual(['/api/studio/recharge-image', '/api/studio/recharge-image/job-7', '/api/studio/recharge-image/job-7'])
})
