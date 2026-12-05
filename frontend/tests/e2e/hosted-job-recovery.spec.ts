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
