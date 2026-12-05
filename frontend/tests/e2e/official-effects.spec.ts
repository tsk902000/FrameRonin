import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import gifenc from 'gifenc'

test('browse the publisher catalog and customize an exact public sample with a selected agent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  // Card thumbnails stay offline; the sample routes registered later take precedence.
  await page.route('https://frameronin.com/effects/*.gif', route => route.abort())
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  const library = page.getByRole('region', { name: 'Publisher effects' })
  await expect(library.getByRole('heading', { name: /87/ })).toBeVisible()
  await expect(library.getByRole('link', { name: 'Godot 4 preset (ZIP)' })).toHaveAttribute('href', 'https://frameronin.com/effects/a5cf9df57fd8-godot.zip')
  await library.getByLabel('Element', { exact: true }).selectOption('雷电')
  await expect(library.getByLabel('Effect (23)').locator('option')).toHaveCount(23)
  await library.getByLabel('Element', { exact: true }).selectOption('')
  await library.getByLabel('Use', { exact: true }).selectOption('爆发')
  await expect(library.getByLabel('Effect (41)').locator('option')).toHaveCount(41)
  await library.getByLabel('Use', { exact: true }).selectOption('')
  await library.getByRole('button', { name: 'Favorite', exact: true }).click()
  await library.getByLabel('Favorites', { exact: true }).check()
  await expect(library.getByLabel('Effect (1)').locator('option')).toHaveCount(1)
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 8
    const g = canvas.getContext('2d')!
    for (let i = 0; i < 6; i++) { g.fillStyle = ['red', 'blue', 'green'][i % 3]; g.fillRect(i * 8, 0, 8, 8) }
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const gif = gifenc.GIFEncoder()
  for (const delay of [30, 60, 90, 30, 60, 90]) gif.writeFrame(new Uint8Array(64), 8, 8, { palette: [[0,0,0],[255,255,255]], delay })
  gif.finish()
  await page.route('https://frameronin.com/effects/a5cf9df57fd8-sequence.png', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await page.route('https://frameronin.com/effects/a5cf9df57fd8.gif', route => route.fulfill({ contentType: 'image/gif', body: Buffer.from(gif.bytes()) }))
  await library.getByRole('button', { name: 'Load publisher sample' }).click()
  await expect(library.getByRole('heading', { name: 'Source sample · 8 × 8 · 6 frames' })).toBeVisible()
  await library.getByLabel('Color', { exact: true }).fill('amber')
  await library.getByLabel('Playback speed').selectOption('1.5')
  await library.getByLabel('火舌数量').fill('4')
  await page.route('**/api/image-agents/generate-with-reference', route => {
    const body = route.request().postDataBuffer()!
    expect(body.includes(sheet)).toBeTruthy()
    expect(body.toString('utf8')).toContain('Color: amber')
    expect(body.toString('utf8')).toContain('火舌数量: 4')
    expect(body.toString('latin1')).toContain('name="provider"\r\n\r\nantigravity')
    return route.fulfill({ contentType: 'image/png', body: sheet })
  })
  await library.getByRole('button', { name: 'Customize with image agent' }).click()
  const dialog = page.getByRole('dialog', { name: '火焰命中' })
  await expect(dialog.locator('textarea')).toHaveValue(/20, 40, 60/)
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('effect-fixture-token-123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image' }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(library.getByRole('heading', { name: 'Generated frames' })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await library.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile((await (await downloading).path())!))
  const timing = JSON.parse(await zip.file('sequence.json')!.async('string'))
  expect(timing.frames.map((f: {durationMs: number}) => f.durationMs)).toEqual([20, 40, 60, 20, 40, 60])
  expect(Object.keys(zip.files).filter(x => /^frame_/.test(x))).toHaveLength(6)
  const png = await zip.file('sequence.png')!.async('nodebuffer')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([48,8])
  expect([timing.columns, timing.rows]).toEqual([6, 1])
  await library.getByLabel('Output frames', { exact: true }).fill('9')
  await library.getByRole('button', { name: 'Customize with image agent' }).click()
  await expect(dialog.locator('textarea')).toHaveValue(/3 columns × 3 rows/)
  const nineFrames = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    canvas.getContext('2d')!.fillRect(0, 0, 24, 24)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: nineFrames }))
  await dialog.getByRole('button', { name: 'Generate image' }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(library.getByLabel('Export columns', { exact: true })).toHaveValue('3')
  const secondDownload = page.waitForEvent('download')
  await library.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const second = await JSZip.loadAsync(await readFile((await (await secondDownload).path())!))
  const secondTiming = JSON.parse(await second.file('sequence.json')!.async('string'))
  expect([secondTiming.columns, secondTiming.rows, secondTiming.frames.length]).toEqual([3, 3, 9])
  const secondPng = await second.file('sequence.png')!.async('nodebuffer')
  expect([secondPng.readUInt32BE(16), secondPng.readUInt32BE(20)]).toEqual([24, 24])
  await page.route('https://frameronin.com/effects/a5cf9df57fd8-sequence.png', route => route.abort())
  await library.getByRole('button', { name: 'Load publisher sample' }).click()
  await expect(library.getByRole('alert')).toContainText('Select the matching publisher PNG')
  await library.getByLabel('Import downloaded PNG and GIF').setInputFiles([
    { name: 'local-sheet.png', mimeType: 'image/png', buffer: sheet },
    { name: 'local-timing.gif', mimeType: 'image/gif', buffer: Buffer.from(gif.bytes()) },
  ])
  await expect(library.getByRole('alert')).toHaveCount(0)
  await library.getByLabel('Output frames', { exact: true }).fill('2')
  await library.getByRole('button', { name: 'Customize with image agent' }).click()
  await expect(dialog.locator('textarea')).toHaveValue(/2 columns × 1 rows, 8 × 8 pixels per frame and 2 active frames/)
  await expect(dialog.locator('textarea')).toHaveValue(/120, 120/)
  const adjusted = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16; canvas.height = 8
    canvas.getContext('2d')!.fillRect(0, 0, 16, 8)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents/generate-with-reference', route => {
    expect(route.request().postDataBuffer()!.includes(sheet)).toBeTruthy()
    return route.fulfill({ contentType: 'image/png', body: adjusted })
  })
  await dialog.getByRole('button', { name: 'Generate image' }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  const changedDownload = page.waitForEvent('download')
  await library.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const changed = await JSZip.loadAsync(await readFile((await (await changedDownload).path())!))
  const changedTiming = JSON.parse(await changed.file('sequence.json')!.async('string'))
  expect(changedTiming.frames.map((f: {durationMs: number}) => f.durationMs)).toEqual([120, 120])
  expect(Object.keys(changed.files).filter(x => /^frame_/.test(x))).toHaveLength(2)
  const changedPng = await changed.file('sequence.png')!.async('nodebuffer')
  expect([changedPng.readUInt32BE(16), changedPng.readUInt32BE(20)]).toEqual([16,8])
})
