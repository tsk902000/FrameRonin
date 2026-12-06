import JSZip from 'jszip'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

async function solidPng(page: Page, width: number, height: number, colour: string): Promise<Buffer> {
  const data = await page.evaluate(([w, h, fill]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    return canvas.toDataURL('image/png').split(',')[1]
  }, [width, height, colour] as const)
  return Buffer.from(data, 'base64')
}

/** 24×12 tile with a 6×4 block at (8, 4) on a background colour. */
async function blockPng(page: Page, background: string, block: string): Promise<Buffer> {
  const data = await page.evaluate(([bg, fg]) => {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 12
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 24, 12)
    ctx.fillStyle = fg
    ctx.fillRect(8, 4, 6, 4)
    return canvas.toDataURL('image/png').split(',')[1]
  }, [background, block] as const)
  return Buffer.from(data, 'base64')
}

/** A textured 1024 px image, optionally with a Gemini-style mark blended into the corner (as the pipeline spec does). */
async function texturedPng(page: Page, marked: boolean): Promise<Buffer> {
  const data = await page.evaluate(async withMark => {
    const paths = ['/src/lib/geminiWatermark.ts', '/src/lib/geminiWatermarkDetect.ts']
    const wm: typeof import('../../src/lib/geminiWatermark') = await import(paths[0])
    const detect: typeof import('../../src/lib/geminiWatermarkDetect') = await import(paths[1])
    const size = 1024
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    for (let y = 0; y < size; y += 8) for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = `rgb(${60 + (x * 7 + y * 3) % 90}, ${70 + (x * 3 + y * 5) % 80}, ${90 + (x + y) % 60})`
      ctx.fillRect(x, y, 8, 8)
    }
    if (withMark) {
      const base = await wm.getEmbeddedAlphaMask(48)
      const logo = 96, margin = 64, x0 = size - margin - logo, y0 = size - margin - logo
      const alpha = detect.resizeAlpha(base.alpha, 48, logo)
      const image = ctx.getImageData(x0, y0, logo, logo)
      for (let i = 0; i < alpha.length; i++) {
        const a = Math.min(alpha[i]!, 0.99) * 0.85
        for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.round(a * 255 + (1 - a) * image.data[i * 4 + c]!)
      }
      ctx.putImageData(image, x0, y0)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, marked)
  return Buffer.from(data, 'base64')
}

async function start(page: Page, path = '/tool/mapStitch2') {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto(path)
}

async function uploadSource(page: Page, buffer: Buffer) {
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer })
  await expect(page.locator('[data-tile-key="0,0"] img')).toHaveAttribute('src', /^blob:/)
}

async function connect(page: Page, opener: () => Promise<void>) {
  await opener()
  const generator = page.getByRole('dialog', { name: 'Generate with an agent' })
  await generator.getByLabel('Local connection token').fill('fixture-ms2-token')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(generator.getByText('Codex detected locally.')).toBeVisible()
  await generator.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(generator).toBeHidden()
}

async function tilePixels(page: Page, key: string, points: Array<[number, number]>): Promise<number[][]> {
  return page.evaluate(async ({ tile, samples }) => {
    const img = document.querySelector<HTMLImageElement>(`[data-tile-key="${tile}"] img`)!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return samples.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, { tile: key, samples: points })
}

async function pngSize(page: Page, buffer: Buffer): Promise<number[]> {
  return page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  }, buffer.toString('base64'))
}

function shellState(page: Page) {
  return page.locator('.map-stitch-stage-shell').evaluate(el => ({ width: (el as HTMLElement).style.width, transform: (el as HTMLElement).style.transform }))
}

function translate(transform: string): [number, number] {
  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(transform)
  return match ? [Number(match[1]), Number(match[2])] : [Number.NaN, Number.NaN]
}

test('custom generation needs a description, sends the layout as a reference and offers portrait and 4:3 frames', async ({ page }) => {
  const requests: Array<{ url: string; body: string }> = []
  await start(page)
  const portrait = await solidPng(page, 36, 64, '#8a6d3b')
  await page.route('**/api/image-agents/generate*', async route => {
    requests.push({ url: route.request().url(), body: route.request().postDataBuffer()?.toString('latin1') ?? '' })
    await route.fulfill({ contentType: 'image/png', body: portrait })
  })
  await page.getByRole('button', { name: 'Custom generation' }).click()
  const wizard = page.getByRole('dialog', { name: 'Custom map generation' })
  await connect(page, () => wizard.getByRole('button', { name: 'Connect local image agent' }).click())
  const generate = wizard.getByRole('button', { name: 'Generate map' })
  await expect(generate).toBeDisabled()
  await expect(wizard.getByText('1 · Map type')).toHaveCount(0)
  await wizard.getByLabel('Map description (required)').fill('A desert canyon outpost beside a dry river bed, warm ochre palette')
  await wizard.getByText('Portrait 9:16', { exact: true }).click()
  const preview = wizard.getByLabel('Prompt preview')
  await expect(preview).toHaveValue(/Brief from the user: A desert canyon outpost beside a dry river bed/)
  await expect(preview).toHaveValue(/Portrait 9:16 composition at 4K resolution \(2160 × 3840\)/)
  await expect(preview).not.toHaveValue(/layout plan/)

  const layoutInput = wizard.getByLabel('Layout image (optional)')
  await layoutInput.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('roads') })
  await expect(wizard.getByText('The layout must be an image file.')).toBeVisible()
  await layoutInput.setInputFiles({ name: 'layout.png', mimeType: 'image/png', buffer: await solidPng(page, 36, 64, '#ffffff') })
  await expect(wizard.getByRole('img', { name: 'Layout preview' })).toBeVisible()
  await expect(preview).toHaveValue(/rough layout plan/)
  await generate.click()
  await expect(wizard.getByRole('img', { name: 'Generated map preview' })).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(requests[0].url).toContain('/generate-with-reference')
  expect(requests[0].body).toContain('filename="layout.png"')
  expect(requests[0].body).toContain('Brief from the user: A desert canyon outpost')
  await wizard.getByRole('button', { name: 'Use this map' }).click()
  await expect(wizard).toBeHidden()
  await expect.poll(() => page.locator('[data-tile-key="0,0"] img').evaluate(img => [(img as HTMLImageElement).naturalWidth, (img as HTMLImageElement).naturalHeight])).toEqual([36, 64])

  // The beginner wizard offers the same five frames and starts from the one used last.
  await page.getByRole('button', { name: 'Beginner map' }).first().click()
  const beginner = page.getByRole('dialog', { name: 'Beginner map generator' })
  for (const label of ['Landscape 16:9', 'Square 1:1', 'Portrait 9:16', 'Landscape 4:3', 'Portrait 3:4']) await expect(beginner.getByText(label, { exact: true })).toBeVisible()
  await expect(beginner.getByRole('radio', { name: 'Portrait 9:16' })).toBeChecked()
  await beginner.getByText('Village', { exact: true }).click()
  await beginner.getByText('Classic fantasy', { exact: true }).click()
  await beginner.getByText('Portrait 3:4', { exact: true }).click()
  await expect(beginner.getByLabel('Prompt preview')).toHaveValue(/2880 × 3840/)
  await beginner.getByText('Landscape 4:3', { exact: true }).click()
  await expect(beginner.getByLabel('Prompt preview')).toHaveValue(/Landscape 4:3 composition at 4K resolution \(3840 × 2880\)/)
  await beginner.getByRole('button', { name: 'Close', exact: true }).click()

  // Settings files keep the new frames; unknown ones fall back.
  const aspects = await page.evaluate(async () => {
    const path = '/src/lib/mapStitchSettings.ts'
    const lib: typeof import('../../src/lib/mapStitchSettings') = await import(path)
    const base = { provider: 'codex' as const, queuePrompt: '', styleId: '', view: 'topdown' as const, aspect: '16:9' as const,
      layerPrompts: { include: '', exclude: '', blackExtra: '', surfaceExtra: '' }, concurrency: 1, expandSplit: 4 as const,
      horizontalOverlapPercent: 15, verticalOverlapPercent: 15, memoryGuard: false, memoryLimitMb: 2048 }
    const json = (aspect: string) => JSON.stringify({ ...JSON.parse(lib.settingsJson(base)), aspect })
    return ['3:4', '9:16', '4:3', '21:9'].map(aspect => lib.parseSettingsJson(json(aspect), base).aspect)
  })
  expect(aspects).toEqual(['3:4', '9:16', '4:3', '16:9'])
})

test('Fit map, middle-button drag, per-tile layer download and detect-first watermark removal', async ({ page }) => {
  test.setTimeout(90_000)
  await start(page)
  await uploadSource(page, await solidPng(page, 400, 200, '#4682b4'))
  const fitted = await shellState(page)
  const box = (await page.locator('.map-stitch-workspace').boundingBox())!
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => (await shellState(page)).width).not.toBe(fitted.width)
  const zoomed = translate((await shellState(page)).transform)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(cx + 60, cy + 30, { steps: 5 })
  await page.mouse.up({ button: 'middle' })
  const dragged = translate((await shellState(page)).transform)
  expect(Math.round(dragged[0] - zoomed[0])).toBe(60)
  expect(Math.round(dragged[1] - zoomed[1])).toBe(30)
  await page.getByRole('button', { name: 'Fit map' }).click()
  await expect.poll(() => shellState(page)).toEqual({ width: fitted.width, transform: 'translate(0px, 0px)' })

  const panel = page.getByRole('complementary', { name: 'Layers' })
  const centre = page.locator('[data-tile-key="0,0"]')
  await centre.click()
  await panel.getByText('Objects', { exact: true }).click()
  const objects = await solidPng(page, 400, 200, '#4682b4')
  const chooser = page.waitForEvent('filechooser')
  await centre.getByRole('button', { name: 'Upload Objects' }).click()
  await (await chooser).setFiles({ name: 'objects.png', mimeType: 'image/png', buffer: objects })
  const objectDownload = page.waitForEvent('download')
  await centre.getByRole('button', { name: 'Download Objects' }).click()
  expect((await objectDownload).suggestedFilename()).toBe('source_object.png')
  expect(Buffer.compare(await readFile((await (await objectDownload).path())!), objects)).toBe(0)
  await panel.getByRole('button', { name: 'Build all masks' }).click()
  await expect(panel.getByRole('status')).toHaveText('Mask: 1 tiles done.')
  await panel.getByText('Mask', { exact: true }).click()
  const maskDownload = page.waitForEvent('download')
  await centre.getByRole('button', { name: 'Download Mask' }).click()
  expect((await maskDownload).suggestedFilename()).toBe('source_mask.png')
  expect(await pngSize(page, await readFile((await (await maskDownload).path())!))).toEqual([400, 200])

  // Watermark removal only edits a tile when the Gemini mark is actually found.
  await panel.getByText('Overall', { exact: true }).click()
  const neighbour = page.locator('[data-tile-key="0.85,0"]')
  // Zoom in on the neighbour so its whole action card fits inside the tile.
  const tileBox = (await neighbour.boundingBox())!
  await page.mouse.move(tileBox.x + tileBox.width / 2, tileBox.y + tileBox.height / 2)
  await page.mouse.wheel(0, -700)
  await expect.poll(async () => (await neighbour.boundingBox())!.width).toBeGreaterThan(tileBox.width * 2)
  for (const [marked, expected] of [[true, /Watermark removed \(\d+ px mark\)\./], [false, /No Gemini watermark was found, so the image is unchanged\./]] as const) {
    await neighbour.click()
    const tileChooser = page.waitForEvent('filechooser')
    await neighbour.getByRole('button', { name: /上传$/ }).click()
    await (await tileChooser).setFiles({ name: marked ? 'marked.png' : 'clean.png', mimeType: 'image/png', buffer: await texturedPng(page, marked) })
    await expect(neighbour.locator('img')).toHaveAttribute('src', /^blob:/)
    const before = (await neighbour.locator('img').getAttribute('src'))!
    await neighbour.getByRole('button', { name: '去水印' }).click()
    await expect(page.getByText(expected)).toBeVisible()
    if (marked) await expect(neighbour.locator('img')).not.toHaveAttribute('src', before)
    else await expect(neighbour.locator('img')).toHaveAttribute('src', before)
  }
})

test('the object layer keeps the matte outline but takes its colours from the overall tile', async ({ page }) => {
  await start(page)
  // The agent repaints the building orange on black and white; the overall tile has it red.
  const seed = await blockPng(page, '#00c800', '#ff0000')
  const black = await blockPng(page, '#000000', '#ff8000')
  const white = await blockPng(page, '#ffffff', '#ff8000')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    const answer = body.includes('#000000') ? black : body.includes('#FFFFFF') ? white : null
    if (!answer) return route.fulfill({ status: 400, json: { detail: 'unexpected prompt' } })
    await route.fulfill({ contentType: 'image/png', body: answer })
  })
  await uploadSource(page, seed)
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await connect(page, () => panel.getByRole('button', { name: 'Connect local image agent' }).click())
  await panel.getByRole('button', { name: 'Generate all objects' }).click()
  await expect(panel.getByRole('status')).toHaveText('Objects: 1 tiles done.')
  await panel.getByText('Objects', { exact: true }).click()
  const [inside, outside] = await tilePixels(page, '0,0', [[10, 5], [2, 2]])
  expect(inside).toEqual([255, 0, 0, 255])
  expect(outside[3]).toBe(0)
  await panel.getByRole('button', { name: 'Build all masks' }).click()
  await expect(panel.getByRole('status')).toHaveText('Mask: 1 tiles done.')
  await panel.getByText('Mask', { exact: true }).click()
  expect(await tilePixels(page, '0,0', [[10, 5], [2, 2]])).toEqual([[255, 255, 255, 255], [0, 0, 0, 255]])

  const recoloured = await page.evaluate(async () => {
    const path = '/src/lib/mapTileLayers.ts'
    const lib: typeof import('../../src/lib/mapTileLayers') = await import(path)
    const matte = new Uint8ClampedArray([255, 128, 0, 128, 9, 9, 9, 0, 0, 0, 0, 255])
    const overall = new Uint8ClampedArray([200, 100, 50, 255, 1, 2, 3, 255, 40, 50, 60, 128])
    return Array.from(lib.recolourFromOverall(matte, overall))
  })
  expect(recoloured).toEqual([200, 100, 50, 128, 1, 2, 3, 0, 40, 50, 60, 128])
})

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function extractZip(zip: JSZip, dir: string): Promise<void> {
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

async function exportGodot(page: Page, scaled: boolean): Promise<JSZip> {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Godot export options' }).click()
  const modal = page.getByRole('dialog', { name: 'Godot export' })
  if (scaled) {
    await modal.getByRole('checkbox', { name: 'Scaled export' }).check()
    await modal.getByRole('slider').focus()
    await page.keyboard.press('End')
    await expect(modal.getByText('Scale 200%')).toBeVisible()
    await expect(modal.getByText(/Above 100% the map is enlarged with nearest-neighbour pixels/)).toBeVisible()
  }
  const download = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'Export Godot' }).click()
  const zip = await JSZip.loadAsync(await readFile((await (await download).path())!))
  await expect(modal.getByText(/Godot package downloaded/)).toBeVisible()
  await modal.getByRole('button', { name: 'Close', exact: true }).click()
  return zip
}

interface ManifestTile { key: string; pixel: { width: number; height: number }; regions: Array<{ kind: string; points: number[][] }> }

test('the Godot export enlarges the map up to 200% with its regions, and Godot 4 opens the project', async ({ page }, info) => {
  test.setTimeout(4 * GODOT_TIMEOUT_MS)
  await start(page)
  await uploadSource(page, await solidPng(page, 200, 100, '#3c8d3c'))
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await page.locator('[data-tile-key="0,0"]').click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  const overlay = page.getByLabel('Regions 0,0')
  const box = (await overlay.boundingBox())!
  await page.mouse.click(box.x + 0.1 * box.width, box.y + 0.1 * box.height)
  await page.mouse.click(box.x + 0.4 * box.width, box.y + 0.5 * box.height)
  await expect(panel.getByText('1 regions')).toBeVisible()
  await panel.getByRole('button', { name: 'Finish drawing' }).click()

  const centreOf = async (zip: JSZip): Promise<{ scale: number; tile: ManifestTile }> => {
    const manifest = JSON.parse(await zip.file('map_stitch_godot.json')!.async('text'))
    return { scale: manifest.export_scale, tile: manifest.tiles.find((tile: ManifestTile) => tile.key === '0,0') }
  }
  const normal = await centreOf(await exportGodot(page, false))
  const enlargedZip = await exportGodot(page, true)
  const enlarged = await centreOf(enlargedZip)
  expect(normal.scale).toBe(1)
  expect(enlarged.scale).toBe(2)
  expect(enlarged.tile.pixel).toMatchObject({ width: 400, height: 200 })
  const points = (tile: ManifestTile) => tile.regions.find(region => region.kind === 'collision')!.points
  const doubled = points(normal.tile).map(([x, y]) => [x * 2, y * 2])
  points(enlarged.tile).forEach(([x, y], i) => {
    expect(Math.abs(x - doubled[i][0])).toBeLessThanOrEqual(1)
    expect(Math.abs(y - doubled[i][1])).toBeLessThanOrEqual(1)
  })
  const renderPath = Object.keys(enlargedZip.files).find(path => /source.*overall\.png$/.test(path))!
  expect(await pngSize(page, await enlargedZip.file(renderPath)!.async('nodebuffer'))).toEqual([400, 200])

  if (!GODOT || !existsSync(GODOT)) {
    info.annotations.push({ type: 'godot', description: 'Set FRAMERONIN_GODOT to open the 200% export in Godot' })
    return
  }
  const dir = info.outputPath('godot-200')
  await extractZip(enlargedZip, dir)
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '60'])
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(run.code, run.output).toBe(0)
})
