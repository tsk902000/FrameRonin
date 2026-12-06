import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

test('browse an original character, export its actions and split a selected sheet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free characters', exact: true }).click()
  await page.getByRole('button', { name: 'Moon Owl' }).click()
  await page.getByRole('button', { name: 'Hop', exact: true }).click()
  const preview = page.getByRole('img', { name: 'Moon Owl · Hop', exact: true })
  await expect(preview).toHaveCSS('animation-play-state', 'running')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(preview).toHaveCSS('animation-play-state', 'paused')
  const pngDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download action PNG' }).click()
  const png = await readFile((await (await pngDownload).path())!)
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 32])
  const packDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download character ZIP' }).click()
  const pack = await JSZip.loadAsync(await readFile((await (await packDownload).path())!))
  const meta = JSON.parse(await pack.file('character.json')!.async('string'))
  expect(meta.actions.map((a: { name: string }) => a.name)).toEqual(['idle', 'walk', 'hop'])
  expect(await pack.file('moon-owl-hop.png')!.async('nodebuffer')).toEqual(png)
  await expect(page.getByRole('link', { name: 'Official character catalogue' })).toHaveAttribute('href', /frameronin.com\/free-character-library/)
  await page.getByRole('button', { name: 'Open in sheet editor' }).click()
  await expect(page.getByText('moon-owl-hop.png', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  await expect(page.getByText('Split 6 frames', { exact: true })).toBeVisible()
})

test('imports catalogue-format sheets locally and exports the selected action row', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free characters', exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#e44c22'
    ctx.fillRect(0, 512, 384, 64)
    return canvas.toDataURL().split(',')[1]
  })
  const pack = new JSZip()
  pack.file('002-sample-frames64.png', Buffer.from(png, 'base64'))
  pack.file('003-sample-frames64.png', Buffer.from(png, 'base64'))
  const sheetBytes = Buffer.from(png, 'base64')
  for (let id = 4; id <= 2001; id++) pack.file(id + '-sample-frames64.png', sheetBytes)
  pack.file('main.gd', 'example')
  const panel = page.locator('.character-import')
  const bytes = await pack.generateAsync({ type: 'nodebuffer' })
  await panel.getByLabel('Choose a pack or sheet').setInputFiles({ name: 'characters.zip', mimeType: 'application/zip', buffer: bytes })
  await expect(panel.getByLabel('Character file').locator('option')).toHaveCount(2000)
  await panel.getByLabel('Character file').selectOption('1999')
  await expect(panel.getByRole('img', { name: '2001-sample-frames64-row-8.png' })).toBeVisible()
  await panel.getByLabel('Character file').selectOption('1')
  await panel.getByLabel('Action row').selectOption('8')
  const preview = panel.getByRole('img', { name: '003-sample-frames64-row-9.png' })
  await expect(preview).toBeVisible()
  const action = panel.getByRole('link', { name: 'Download action PNG' })
  expect(await action.evaluate(async el => {
    const img = await createImageBitmap(await (await fetch((el as HTMLAnchorElement).href)).blob())
    const c = document.createElement('canvas').getContext('2d')!
    c.drawImage(img, 0, 0)
    return [img.width, img.height, ...c.getImageData(0, 0, 1, 1).data]
  })).toEqual([384, 64, 228, 76, 34, 255])
  const official = 'https://frameronin.com/free-character-library/free-character-pack.zip'
  await page.route(official, route => route.fulfill({ contentType: 'application/zip', body: bytes }))
  await panel.getByRole('button', { name: 'Load official free pack' }).click()
  await expect(panel.getByRole('img', { name: '002-sample-frames64-row-8.png' })).toBeVisible()
  await panel.getByLabel('Choose a pack or sheet').setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await expect(panel.getByRole('alert')).toBeVisible()
  await expect(panel.locator('.character-stage')).toHaveCount(0)
  await expect(panel.getByRole('link', { name: 'Download action PNG' })).toHaveCount(0)
})

test('official pack download enforces size and can be cancelled', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('frameronin_lang', 'en')
    const original = window.fetch
    let attempts = 0
    window.fetch = (input, init) => {
      if (String(input) !== 'https://frameronin.com/free-character-library/free-character-pack.zip') return original(input, init)
      attempts++
      if (attempts === 1) {
        return Promise.resolve(new Response('too large', { headers: { 'Content-Length': String(65 * 1024 * 1024) } }))
      }
      if (attempts === 2) {
        const buffer = new Uint8Array(1024 * 1024)
        return Promise.resolve(new Response(new ReadableStream({
          pull: controller => controller.enqueue(buffer),
          cancel: () => { document.body.dataset.streamCancelled = 'yes' },
        })))
      }
      return new Promise<Response>((_, reject) => init!.signal!.addEventListener('abort', () => {
        document.body.dataset.requestAborted = 'yes'
        reject(new DOMException('aborted', 'AbortError'))
      }))
    }
  })
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free characters', exact: true }).click()
  const panel = page.locator('.character-import')
  const load = panel.getByRole('button', { name: 'Load official free pack' })
  await load.click()
  await expect(panel.getByRole('alert')).toBeVisible()
  await load.click()
  await expect(page.locator('body')).toHaveAttribute('data-stream-cancelled', 'yes')
  await load.click()
  await panel.getByRole('button', { name: 'Cancel download' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-request-aborted', 'yes')
  await expect(panel.getByLabel('Choose a pack or sheet')).toBeEnabled()
  await expect(panel.getByRole('alert')).toHaveCount(0)
})

test('plays the selected catalogue action strip in Control Test while moving the player', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free characters', exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384; canvas.height = 832
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = `rgb(${201 + i}, 7, 214)`
      ctx.fillRect(i * 64, 8 * 64, 64, 64)
    }
    return canvas.toDataURL().split(',')[1]
  })
  const panel = page.locator('.character-import')
  await panel.getByLabel('Choose a pack or sheet').setInputFiles({ name: 'runner.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await panel.getByLabel('Action row').selectOption('8')
  await panel.getByRole('button', { name: 'Open in Control Test' }).click()
  await expect(page.getByText('runner-row-9.png', { exact: true })).toBeVisible()
  const scan = () => page.locator('canvas').evaluate(element => {
    const c = element as HTMLCanvasElement
    const pixels = c.getContext('2d')!.getImageData(0, 275, c.width, 1).data
    const first = pixels.findIndex((value, i) => i % 4 === 0 && value >= 201 && value <= 206 && pixels[i+1] === 7 && pixels[i+2] === 214)
    return { x: first / 4, frame: pixels[first] }
  })
  await expect.poll(async () => (await scan()).x).toBeGreaterThan(0)
  const before = await scan()
  await expect.poll(async () => (await scan()).frame).not.toBe(before.frame)
  await page.keyboard.down('d')
  try { await expect.poll(async () => (await scan()).x).toBeGreaterThan(before.x + 8) }
  finally { await page.keyboard.up('d') }
})
