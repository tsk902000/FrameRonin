import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Locator, type Page } from '@playwright/test'

/** Eight 8×8 frames in a 4×2 sheet; frame i is a solid colour from COLORS[i]. */
const COLORS = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255], [128, 64, 0], [64, 0, 128]]

async function enter(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
}

async function importSheet(page: Page, base64: string, name = 'sheet.png') {
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
  await expect(page.getByRole('checkbox', { name: 'Frame 8', exact: true })).toBeVisible()
}

function solidSheet(page: Page) {
  return page.evaluate(colors => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    colors.forEach(([r, g, b], i) => { ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fillRect((i % 4) * 8, Math.floor(i / 4) * 8, 8, 8) })
    return canvas.toDataURL('image/png').split(',')[1]
  }, COLORS)
}

async function download(page: Page, button: Locator) {
  const saving = page.waitForEvent('download')
  await button.click()
  const file = await saving
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

async function decode(page: Page, bytes: Buffer) {
  return page.evaluate(async b64 => {
    const blob = await (await fetch('data:image/png;base64,' + b64)).blob()
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: canvas.width, height: canvas.height, data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) }
  }, bytes.toString('base64'))
}

const pixel = (image: { width: number; data: number[] }, x: number, y: number) => image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)
/** Opens a collapsed result-adjustment panel (its header button is named "collapsed <title>"). */
const panel = (page: Page, name: string) => page.getByRole('button', { name: `collapsed ${name}`, exact: true }).click()

async function dragAcross(page: Page, names: string[]) {
  await page.getByRole('group', { name: 'Frame selection' }).scrollIntoViewIfNeeded()
  const boxes = await Promise.all(names.map(name => page.getByRole('checkbox', { name, exact: true }).boundingBox()))
  const center = (i: number) => ({ x: boxes[i]!.x + boxes[i]!.width / 2, y: boxes[i]!.y + boxes[i]!.height / 2 })
  await page.mouse.move(center(0).x, center(0).y)
  await page.mouse.down()
  for (let i = 1; i < boxes.length; i++) await page.mouse.move(center(i).x, center(i).y, { steps: 4 })
  await page.mouse.up()
}

test('drag-selects frames, samples the selection and exports only selected frames with rate, zoom and backdrop controls', async ({ page }) => {
  await enter(page)
  await importSheet(page, await solidSheet(page))
  const status = page.getByText(/frames selected$/)
  await expect(status).toHaveText('8 / 8 frames selected')
  await dragAcross(page, ['Frame 2', 'Frame 3', 'Frame 4'])
  for (const n of [2, 3, 4]) await expect(page.getByRole('checkbox', { name: `Frame ${n}`, exact: true })).toHaveAttribute('aria-checked', 'false')
  await expect(status).toHaveText('5 / 8 frames selected')
  await page.getByRole('checkbox', { name: 'Frame 3', exact: true }).click()
  await expect(status).toHaveText('6 / 8 frames selected')
  await page.getByRole('button', { name: 'Clear selection' }).click()
  await expect(page.getByText('Select at least one frame.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download sequence PNG' })).toBeDisabled()
  await page.getByRole('button', { name: 'Select all' }).click()
  await page.getByRole('button', { name: 'Sample frames' }).click()
  await expect(status).toHaveText('6 / 8 frames selected')
  for (const n of [3, 6]) await expect(page.getByRole('checkbox', { name: `Frame ${n}`, exact: true })).toHaveAttribute('aria-checked', 'false')

  await page.getByLabel('Export columns').fill('6')
  const zip = await JSZip.loadAsync((await download(page, page.getByRole('button', { name: 'Download frames and timing (ZIP)' }))).bytes)
  expect(JSON.parse(await zip.file('sequence.json')!.async('string')).frames).toHaveLength(6)
  const sheet = await decode(page, await zip.file('sequence.png')!.async('nodebuffer'))
  expect([sheet.width, sheet.height]).toEqual([48, 8])
  expect([0, 1, 2, 3, 4, 5].map(i => pixel(sheet, i * 8 + 4, 4).slice(0, 3))).toEqual([0, 1, 3, 4, 6, 7].map(i => COLORS[i]))

  await page.getByRole('combobox', { name: 'Preview zoom' }).click()
  await page.getByTitle('400%').click()
  const preview = page.getByTestId('sequence-preview').locator('canvas')
  await expect(preview).toHaveAttribute('data-zoom', '4')
  expect((await preview.boundingBox())!.width).toBeCloseTo(32, 0)
  await page.getByRole('combobox', { name: 'Playback rate' }).click()
  await page.getByTitle('2×').click()
  await page.getByText('Solid color', { exact: true }).click()
  await expect(page.getByTestId('sequence-preview')).toHaveAttribute('data-backdrop', 'solid')
  await expect(page.getByLabel('Choose preview background color')).toBeVisible()

  await page.getByRole('button', { name: 'Remove unselected frames' }).click()
  await expect(page.getByRole('checkbox', { name: /^Frame \d+$/ })).toHaveCount(6)
  await page.getByRole('button', { name: 'Undo last adjustment (1)' }).click()
  await expect(page.getByRole('checkbox', { name: /^Frame \d+$/ })).toHaveCount(8)
  await expect(status).toHaveText('6 / 8 frames selected')
})

test('undo steps back through delay and reorder edits made after an adjustment without dropping them', async ({ page }) => {
  await enter(page)
  await importSheet(page, await solidSheet(page))
  await panel(page, 'Hue adjustment')
  await page.getByRole('spinbutton', { name: 'Hue', exact: true }).fill('120')
  await page.getByRole('spinbutton', { name: 'Hue', exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Apply color adjustment' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  // Typing into one frame's duration is a single undo step.
  const delay = page.getByRole('spinbutton', { name: 'Duration (ms)' })
  await delay.fill('200')
  await delay.fill('250')
  await expect(page.getByRole('button', { name: 'Undo last adjustment (2)' })).toBeVisible()
  await page.getByRole('button', { name: 'Move later' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (3)' })).toBeVisible()

  await page.getByLabel('Export columns').fill('8')
  const zipButton = page.getByRole('button', { name: 'Download frames and timing (ZIP)' })
  async function exported() {
    const zip = await JSZip.loadAsync((await download(page, zipButton)).bytes)
    const sheet = await decode(page, await zip.file('sequence.png')!.async('nodebuffer'))
    const durations = JSON.parse(await zip.file('sequence.json')!.async('string')).frames.map((frame: { durationMs: number }) => frame.durationMs)
    return { durations: durations.slice(0, 3), colors: [0, 1].map(i => pixel(sheet, i * 8 + 4, 4).slice(0, 3)) }
  }
  const moved = await exported()
  expect(moved.durations).toEqual([100, 250, 100])
  const shifted = moved.colors[1]
  expect(shifted).not.toEqual(COLORS[0])

  await page.getByRole('button', { name: 'Undo last adjustment (3)' }).click()
  const reordered = await exported()
  expect(reordered.durations).toEqual([250, 100, 100])
  expect(reordered.colors[0]).toEqual(shifted)
  await page.getByRole('button', { name: 'Undo last adjustment (2)' }).click()
  const timed = await exported()
  expect(timed.durations).toEqual([100, 100, 100])
  expect(timed.colors[0]).toEqual(shifted)
  await page.getByRole('button', { name: 'Undo last adjustment (1)' }).click()
  expect((await exported()).colors).toEqual([COLORS[0], COLORS[1]])
  await expect(page.getByRole('button', { name: /^Undo last adjustment/ })).toHaveCount(0)
})

test('quantizes to a shared palette, shifts hue, resizes with a size preview and exports a named PNG + JSON', async ({ page }) => {
  await enter(page)
  const noisy = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(32, 16)
    for (let p = 0; p < 32 * 16; p++) image.data.set([(p * 37) % 256, (p * 91) % 256, (p * 13) % 256, p % 5 === 0 ? 90 : 255], p * 4)
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await importSheet(page, noisy)
  await panel(page, 'Quantize colors')
  await page.getByRole('spinbutton', { name: 'Colors' }).fill('8')
  await page.getByRole('checkbox', { name: 'Alpha binarization' }).check()
  await page.getByRole('button', { name: 'Apply quantization' }).click()
  await expect(page.getByText(/colors in the sequence now/)).toBeVisible()
  await page.getByLabel('Export columns').fill('4')
  const quantized = await decode(page, (await download(page, page.getByRole('button', { name: 'Download sequence PNG' }))).bytes)
  const visible = new Set<string>()
  const alphas = new Set<number>()
  for (let i = 0; i < quantized.data.length; i += 4) {
    alphas.add(quantized.data[i + 3])
    if (quantized.data[i + 3]) visible.add(quantized.data.slice(i, i + 3).join())
  }
  expect(visible.size).toBeLessThanOrEqual(8)
  expect([...alphas].sort((a, b) => a - b)).toEqual([0, 255])

  await importSheet(page, await solidSheet(page), 'solid.png')
  await panel(page, 'Hue adjustment')
  await page.getByRole('spinbutton', { name: 'Hue', exact: true }).fill('120')
  await page.getByRole('spinbutton', { name: 'Hue', exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Apply color adjustment' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  await panel(page, 'Resize')
  await expect(page.getByTestId('scale-readout')).toContainText('8 × 8 → 4 × 4 px')
  await expect(page.getByTestId('scale-readout')).toContainText('Sheet size: 16 × 8 px')
  await page.getByRole('button', { name: 'Apply resize' }).click()
  await expect(page.getByText('4 × 4 px', { exact: true })).toBeVisible()

  await panel(page, 'Named export')
  const actionName = page.getByRole('textbox', { name: 'Action name' })
  await actionName.fill('CON')
  await expect(page.getByRole('alert').filter({ hasText: 'reserved by Windows' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export PNG + JSON' })).toBeDisabled()
  await actionName.fill('walk_cycle')
  const files = new Map<string, Buffer>()
  const saved = new Promise<void>(resolve => {
    page.on('download', async item => {
      files.set(item.suggestedFilename(), await readFile(await item.path()))
      if (files.size === 2) resolve()
    })
  })
  await page.getByRole('button', { name: 'Export PNG + JSON' }).click()
  await saved
  const json = JSON.parse(files.get('walk_cycle.json')!.toString())
  expect(json).toMatchObject({ action: 'walk_cycle', image: 'walk_cycle.png', columns: 4, rows: 2, frameWidth: 4, frameHeight: 4 })
  expect(json.cells[5]).toEqual({ index: 5, x: 4, y: 4, w: 4, h: 4, durationMs: 100 })
  // TexturePacker / Aseprite hash schema read by engine importers.
  expect(Object.keys(json.frames)).toEqual(Array.from({ length: 8 }, (_, i) => `walk_cycle_00${i}`))
  expect(json.frames.walk_cycle_005).toEqual({ frame: { x: 4, y: 4, w: 4, h: 4 }, rotated: false, trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w: 4, h: 4 }, sourceSize: { w: 4, h: 4 }, duration: 100 })
  expect(json.meta).toEqual({ app: 'FrameRonin', version: '1.0', image: 'walk_cycle.png', format: 'RGBA8888', size: { w: 16, h: 8 }, scale: '1',
    frameTags: [{ name: 'walk_cycle', from: 0, to: 7, direction: 'forward' }] })
  const named = await decode(page, files.get('walk_cycle.png')!)
  expect([named.width, named.height]).toEqual([16, 8])
  expect(pixel(named, 1, 1)).toEqual([0, 255, 0, 255])
  expect(pixel(named, 5, 1)).toEqual([0, 0, 255, 255])
})

test('cleans fringe, faint residue and specks after a before/after compare', async ({ page }) => {
  await enter(page)
  const fringe = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 24
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < 8; i++) {
      const x = (i % 4) * 12, y = Math.floor(i / 4) * 12
      ctx.fillStyle = 'rgb(0,255,0)'
      ctx.fillRect(x + 3, y + 3, 6, 6)
      ctx.fillStyle = 'rgb(200,30,30)'
      ctx.fillRect(x + 4, y + 4, 4, 4)
      ctx.fillStyle = 'rgba(0,255,0,0.08)'
      ctx.fillRect(x + 2, y + 5, 1, 1)
      ctx.fillStyle = 'rgb(255,255,255)'
      ctx.fillRect(x, y, 1, 1)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await importSheet(page, fringe)
  await panel(page, 'Clean edge colors')
  await expect(page.getByLabel('Before', { exact: true })).toBeVisible()
  await expect(page.getByLabel('After', { exact: true })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Preview frame' }).fill('3')
  await page.getByRole('button', { name: 'Apply edge cleanup to all frames' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  await page.getByLabel('Export columns').fill('4')
  const cleaned = await decode(page, (await download(page, page.getByRole('button', { name: 'Download sequence PNG' }))).bytes)
  for (const [cx, cy] of [[0, 0], [12, 12], [36, 0]]) {
    expect(pixel(cleaned, cx, cy)[3], 'isolated speck removed').toBe(0)
    expect(pixel(cleaned, cx + 2, cy + 5)[3], 'faint residue removed').toBe(0)
    const ring = pixel(cleaned, cx + 3, cy + 5)
    expect(ring[3], 'silhouette kept').toBe(255)
    expect(ring[1], 'green spill removed').toBeLessThanOrEqual(Math.max(ring[0], ring[2]))
    expect(pixel(cleaned, cx + 5, cy + 5)).toEqual([200, 30, 30, 255])
  }
})

test('rebuilds frames with the translucent effect cutout and keeps edits in the archive', async ({ page }) => {
  await enter(page)
  const glow = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(0,0,0)'
    ctx.fillRect(0, 0, 64, 32)
    for (let i = 0; i < 8; i++) {
      const x = (i % 4) * 16, y = Math.floor(i / 4) * 16
      ctx.fillStyle = 'rgb(255,200,80)'
      ctx.fillRect(x + 6, y + 6, 4, 4)
      ctx.fillStyle = 'rgb(128,100,40)'
      ctx.fillRect(x + 4, y + 7, 2, 2)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await importSheet(page, glow, 'glow.png')
  await panel(page, 'Effect cutout')
  await expect(page.getByRole('button', { name: 'Black screen' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByText('Original background', { exact: true }).click()
  await page.getByText('Cutout', { exact: true }).click()
  await page.getByRole('button', { name: 'Apply effect cutout' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toBeVisible()
  await page.getByLabel('Export columns').fill('4')
  const png = page.getByRole('button', { name: 'Download sequence PNG' })
  const matted = await decode(page, (await download(page, png)).bytes)
  expect(pixel(matted, 1, 1)[3], 'black screen removed').toBe(0)
  expect(pixel(matted, 7, 7)[3], 'core opaque').toBe(255)
  const halo = pixel(matted, 4, 7)[3]
  expect(halo, 'halo stays translucent').toBeGreaterThan(60)
  expect(halo).toBeLessThan(200)

  await page.getByLabel('Archive name').fill('Glow cut')
  await page.getByRole('button', { name: 'Archive current result' }).click()
  await expect(page.getByRole('list', { name: 'Archived results' })).toContainText('Glow cut')
  await page.getByRole('button', { name: 'Undo last adjustment (1)' }).click()
  const undone = await decode(page, (await download(page, png)).bytes)
  expect(pixel(undone, 1, 1)[3]).toBe(255)
  await page.getByRole('button', { name: 'Open Glow cut' }).click()
  await expect(page.getByRole('button', { name: 'Undo last adjustment (1)' })).toHaveCount(0)
  const reopened = await decode(page, (await download(page, png)).bytes)
  expect(pixel(reopened, 1, 1)[3]).toBe(0)
  expect(pixel(reopened, 4, 7)[3]).toBe(halo)
})

test('hands the sheet to Sheet Pro (embedded, with its grid) and the stash', async ({ page }) => {
  await enter(page)
  await importSheet(page, await solidSheet(page), 'walk.png')
  await page.getByRole('button', { name: 'Send to stash' }).click()
  await expect(page.getByText('The sequence sheet was sent to the stash.')).toBeVisible()
  await page.getByRole('button', { name: 'Send to Sheet Pro' }).click()
  const drawer = page.getByRole('dialog', { name: 'Sheet Pro' })
  await expect(drawer.getByText('Sent with a 4 × 2 grid.')).toBeVisible()
  await expect(drawer.getByText('walk-sequence.png').first()).toBeVisible()
  await expect(drawer.getByLabel('Columns N')).toHaveValue('4')
  await expect(drawer.getByLabel('Rows M')).toHaveValue('2')
  // The free-sequence page stays open behind the drawer; the full page receives the same grid.
  await drawer.getByRole('button', { name: 'Open the full Sheet Pro page' }).click()
  await expect(page.getByText('walk-sequence.png').first()).toBeVisible()
  await expect(page.getByLabel('Columns N')).toHaveValue('4')
  await expect(page.getByLabel('Rows M')).toHaveValue('2')
})

// ---------- loop range + Godot example (set FRAMERONIN_GODOT to a Godot 4 console binary to run it) ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

test('sets a loop with markers and downloads a Godot example that replays it', async ({ page }, testInfo) => {
  test.setTimeout(300_000)
  await enter(page)
  await importSheet(page, await solidSheet(page))
  await panel(page, 'Loop frames')
  await page.getByRole('spinbutton', { name: 'Start frame' }).fill('2')
  await page.getByRole('spinbutton', { name: 'End frame' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Play count' }).fill('3')
  await page.getByRole('spinbutton', { name: 'Play count' }).press('Tab')
  await page.getByRole('button', { name: 'Apply loop' }).click()
  await expect(page.getByText('Frames 2–4, played 3 times')).toBeVisible()
  await page.getByRole('button', { name: 'Loop end frame' }).press('ArrowRight')
  await expect(page.getByText('Frames 2–5, played 3 times')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Frame 4', exact: true }).click()
  await expect(page.getByText('7 base frames; looping does not append images')).toBeVisible()

  const example = await download(page, page.getByRole('button', { name: 'Download Godot example' }))
  expect(example.name).toBe('sheet-godot.zip')
  const zip = await JSZip.loadAsync(example.bytes)
  expect(Object.keys(zip.files).sort()).toEqual(['loop_player.gd', 'main.tscn', 'project.godot', 'sequence.json', 'sequence.png', 'sequence.tres'])
  const meta = JSON.parse(await zip.file('sequence.json')!.async('string'))
  // Frames 2–5 minus the cleared frame 4 are export positions 1–3; played three times.
  expect(meta.loop).toEqual({ start: 1, end: 3, count: 3 })
  expect(meta.playlist).toEqual([0, 1, 2, 3, 1, 2, 3, 1, 2, 3, 4, 5, 6])
  expect(await zip.file('loop_player.gd')!.async('string')).toContain('const LOOP_COUNT := 3')
  expect(await zip.file('sequence.tres')!.async('string')).toContain('"name": &"sequence"')

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = testInfo.outputPath('godot-sequence')
  for (const file of Object.values(zip.files)) {
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/sequence_loop_smoke.gd', join(dir, 'sequence_loop_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://sequence_loop_smoke.gd'])
  expect(smoke.output).toContain('Sequence loop smoke: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})
