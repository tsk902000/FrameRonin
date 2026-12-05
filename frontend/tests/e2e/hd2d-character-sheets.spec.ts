import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
})

test('generates and exports an HD-2D character sheet with ordered front, side and back references', async ({ page }) => {
  const preview = page.getByRole('table', { name: 'Layout preview' })
  await expect(preview.getByRole('rowheader')).toHaveText(['South', 'West', 'East', 'North'])

  const select = async (label: string, option: string) => {
    await page.getByLabel(label, { exact: true }).click()
    await page.getByText(option, { exact: true }).last().click()
  }
  await select('Layout', '8 directions')
  await select('Animation', 'Attack')
  await page.getByLabel('Frames per row').fill('3')
  await expect(preview.getByRole('rowheader')).toHaveText([
    'South', 'Southwest', 'West', 'Northwest', 'North', 'Northeast', 'East', 'Southeast',
  ])

  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#d51291'
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 3; column++) ctx.fillRect(column * 8 + 2, row * 8 + 2, 4, 4)
    }
    return canvas.toDataURL().split(',')[1]
  })
  const png = Buffer.from(base64, 'base64')
  const chooseFile = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await chooseFile).setFiles({ name: 'hero-reference.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('hero-reference.png', { exact: true })).toBeVisible()

  for (const view of ['back', 'side']) {
    const picker = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: new RegExp(`Choose ${view}-view reference`) }).click()
    await (await picker).setFiles({ name: `hero-${view}.png`, mimeType: 'image/png', buffer: png })
  }

  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ json: { codex: true, antigravity: true, claude: true } }),
  )
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/)
    const body = request.postDataBuffer()!.toString('latin1')
    expect(body).toMatch(/name="provider"\r\n\r\nantigravity/)
    const filenames = Array.from(body.matchAll(/name="reference"; filename="([^"]+)"/g), match => match[1])
    expect(filenames).toEqual(['hero-reference.png', 'hero-side.png', 'hero-back.png'])
    expect(body).toContain('Reference 1: front view. Reference 2: side view. Reference 3: back view.')
    expect(body).toContain('exactly 3 columns and 8 rows')
    expect(body).toContain('Row 8: Southeast (down-right).')
    await route.fulfill({ contentType: 'image/png', body: png })
  })

  await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Generate sheet' })
  await expect(dialog.getByText(/Reference image: hero-reference.png/)).toBeVisible()
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Attack: wind-up, strike, and recovery/)
  await select('Agent', 'Antigravity')
  await dialog.getByLabel('Local connection token').fill('hd2d-fixture-token-1234567890abcdef')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Antigravity detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(dialog.getByRole('img', { name: 'Generated image preview' })).toHaveJSProperty('naturalWidth', 24)
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('spinbutton', { name: 'Godot FPS' }).fill('12')
  const godotDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Godot 4 project' }).click()
  const project = await JSZip.loadAsync(await readFile(await (await godotDownload).path()), { checkCRC32: true })
  expect(await project.file('character.png')!.async('nodebuffer')).toEqual(png)
  const frames = await project.file('character.tres')!.async('string')
  expect(frames.match(/type="AtlasTexture"/g)).toHaveLength(24)
  expect(frames).toContain('region = Rect2(16, 56, 8, 8)')
  expect(frames).toMatch(/"name": &"attack_southeast", "speed": 12\.0/)
  expect(await project.file('project.godot')!.async('string')).toContain('run/main_scene="res://preview.tscn"')

  await page.getByText('Godot animation ranges', { exact: true }).click()
  await page.getByLabel(/Enter one animation name/).fill('turn 2-4,7\nidle 1')
  const editedDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Godot 4 project' }).click()
  const edited = await JSZip.loadAsync(await readFile(await (await editedDownload).path()))
  const editedFrames = await edited.file('character.tres')!.async('string')
  expect(editedFrames.match(/type="AtlasTexture"/g)).toHaveLength(5)
  expect(editedFrames).toMatch(/"name": &"turn".*Atlas_1.*Atlas_2.*Atlas_3.*Atlas_6/)
  expect(await edited.file('preview.tscn')!.async('string')).toContain('autoplay = "turn"')

  const split = page.getByRole('tabpanel', { name: 'Split' })
  await expect(split.getByRole('spinbutton').nth(0)).toHaveValue('3')
  await expect(split.getByRole('spinbutton').nth(1)).toHaveValue('8')
  await split.getByRole('button', { name: 'Split', exact: true }).click()
  await expect(split.getByRole('img', { name: /^Frame \d+$/ })).toHaveCount(24)
  const downloaded = page.waitForEvent('download')
  await split.getByRole('button', { name: /Download Frames \(ZIP\)/ }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloaded).path()), { checkCRC32: true })
  expect(Object.keys(zip.files).sort()).toEqual(
    Array.from({ length: 24 }, (_, i) => 'frame_' + String(i).padStart(3, '0') + '.png'),
  )

  await select('Layout', 'Multiple actions')
  await select('Facing', 'East')
  await expect(preview.getByRole('rowheader')).toHaveText(['Idle', 'Walk', 'Run', 'Attack'])
  await expect(split.getByRole('spinbutton').nth(1)).toHaveValue('8')
  await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
  const prompt = await dialog.getByLabel('Image description').inputValue()
  expect(prompt).toContain('exactly 3 columns and 4 rows')
  expect(prompt).toContain('every frame facing East (right)')
  expect(prompt).toContain('Row 4: Attack')
  await expect(dialog.getByText('Antigravity detected locally.')).toBeVisible()
})

test('preserves the back view on invalid replacement and numbers the sole attachment correctly', async ({ page }) => {
  const pickerButton = page.getByRole('button', { name: /Choose back-view reference/ })
  const upload = async (name: string, mimeType: string, buffer: Buffer) => {
    const picker = page.waitForEvent('filechooser')
    await pickerButton.click()
    await (await picker).setFiles({ name, mimeType, buffer })
  }
  await upload('original.png', 'image/png', Buffer.from('fixture'))
  await upload('invalid.txt', 'text/plain', Buffer.from('invalid'))
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByText('original.png', { exact: true })).toBeVisible()
  const front = page.getByRole('button', { name: /Choose reference image/ })
  await front.locator('..').locator('input[type=file]').evaluate((input: HTMLInputElement) => {
    const files = new DataTransfer()
    files.items.add(new File([new Uint8Array(20 * 1024 * 1024)], 'front.png', { type: 'image/png' }))
    input.files = files.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByRole('alert')).toContainText(/20 MiB/)
  await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Generate sheet' })
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Reference 1: back view\./)
  await expect(dialog.getByText(/Reference image: original.png/)).toBeVisible()
})

test('opens editable draft prompts for both extended atlas grids', async ({ page }) => {
  const preview = page.getByRole('table', { name: 'Layout preview' })
  const dialog = page.getByRole('dialog', { name: 'Generate sheet' })
  for (const [columns, rows] of [[6, 13], [10, 14]]) {
    await page.getByLabel('Layout', { exact: true }).click()
    await page.getByText(`Extended atlas (${columns}×${rows})`, { exact: true }).last().click()
    await expect(preview.getByRole('columnheader')).toHaveCount(columns)
    await expect(preview.getByRole('rowheader')).toHaveCount(rows)
    await expect(page.getByText(/This is a local draft atlas/)).toBeVisible()
    await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
    await expect(dialog.getByLabel('Image description')).toHaveValue(
      new RegExp(`exactly ${columns} columns and ${rows} rows`),
    )
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
})
