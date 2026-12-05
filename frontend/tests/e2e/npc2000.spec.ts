import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'

test('Full Action 2000 validates references and exports the selected agent output intact', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Full Action 2000 (local)', { exact: true }).last().click()
  const generate = page.getByRole('button', { name: 'Generate Full Action 2000 sheet' })
  await generate.click()
  await expect(page.getByRole('alert')).toContainText('at least one reference')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 97
    canvas.height = 53
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const input = page.getByRole('button', { name: /Choose side-view reference/ }).locator('..').locator('input')
  await input.setInputFiles({ name: 'side.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('side.png', { exact: true })).toBeVisible()
  await page.getByLabel('Character and actions').fill('Roll and recover facing right')
  await page.getByLabel('Empty hands').check()
  await generate.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Reference 1: side view\.[\s\S]*Roll and recover facing right[\s\S]*#00FF00[\s\S]*hands empty/)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.toString('latin1')).toContain('name="provider"\r\n\r\nantigravity')
    expect(body.includes(png)).toBeTruthy()
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('npc2000-fixture-token-1234567890abcdef')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(page.getByText('97 × 53 px')).toBeVisible()
  await page.getByLabel('Atlas columns').fill('3')
  await page.getByLabel('Atlas rows').fill('2')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download result PNG' }).click()
  const file = await downloading
  expect(file.suggestedFilename()).toBe('result.png')
  expect(await readFile(await file.path())).toEqual(png)
})

test('imports a Full Action 2000 result with timed rectangles, retains opaque JSON and authors grid metadata', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Full Action 2000 (local)', { exact: true }).last().click()
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 37
    canvas.height = 21
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 37, 21)
    ctx.fillStyle = 'red'
    ctx.fillRect(11, 3, 9, 8)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByLabel('Open result PNG').setInputFiles({ name: 'result.png', mimeType: 'image/png', buffer: png })
  const clip = { name: 'special', label: '突進', fps: 8, loop: false, frames: [
    { x: 11, y: 3, width: 9, height: 8, duration: 0.25 },
    { x: 1, y: 2, width: 7, height: 6, duration: 0.625 },
  ] }
  const original = JSON.stringify({ version: 1, image: { width: 37, height: 21 }, pivot: { x: 4, y: 6 },
    animations: [clip], extra: { custom: true } }, null, 4) + '\n'
  const metadata = page.getByLabel('Import animation-data.json')
  const upload = (text: string) => metadata.setInputFiles({ name: 'animation-data.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await upload(original)
  await expect(page.getByRole('combobox', { name: 'Animation', exact: true })).toHaveValue('0')
  const preview = page.locator('svg:has(image)')
  await expect(preview).toHaveAttribute('viewBox', '11 3 9 8')
  await page.clock.install()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.clock.runFor(250)
  await expect(preview).toHaveAttribute('viewBox', '1 2 7 6')
  await page.clock.runFor(625)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Godot 4 project' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  expect(await zip.file('animation-data.json')!.async('string')).toBe(original)
  expect(await zip.file('character.png')!.async('nodebuffer')).toEqual(png)
  expect(await zip.file('character.tres')!.async('string')).toMatch(/"loop": false.*"duration": 2,.*"duration": 5,/)
  expect(await zip.file('preview.tscn')!.async('string')).toContain('offset = Vector2(-4, -6)')
  await page.getByText('Background removal', { exact: true }).click()
  await page.getByRole('button', { name: 'Preview cutout' }).click()
  await page.getByRole('button', { name: 'Use cutout' }).click()
  const source = page.getByRole('combobox', { name: 'Preview and export image' })
  await expect(source).toHaveValue('cutout')
  const processed = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Godot 4 project' }).click()
  const cutoutZip = await JSZip.loadAsync(await readFile(await (await processed).path()))
  expect(await cutoutZip.file('character.png')!.async('nodebuffer')).not.toEqual(png)
  expect(await cutoutZip.file('animation-data.json')!.async('string')).toBe(original)
  await source.selectOption('original')
  await expect(page.getByRole('combobox', { name: 'Animation', exact: true })).toHaveValue('0')
  const unknown = '{"anotherSchema": true}\n'
  await upload(unknown)
  await expect(page.getByText('Metadata cannot be played')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download Godot 4 project' })).toHaveCount(0)
  const rawDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download original metadata' }).click()
  expect(await readFile(await (await rawDownload).path(), 'utf8')).toBe(unknown)
  await page.getByRole('button', { name: 'Use manual grid' }).click()
  await page.getByLabel('Atlas columns').fill('2')
  await page.getByLabel('Atlas rows').fill('1')
  const authoredDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download animation-data.json', exact: true }).click()
  const authored = await readFile(await (await authoredDownload).path(), 'utf8')
  expect(JSON.parse(authored).animations[0].frames[1]).toEqual({ x: 18, y: 0, width: 19, height: 21, duration: 0.125 })
  await upload(authored)
  await expect(page.getByRole('combobox', { name: 'Animation', exact: true })).toHaveValue('0')
})
