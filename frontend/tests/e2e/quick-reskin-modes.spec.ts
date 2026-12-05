import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

type Rect = { x: number; y: number; w: number; h: number; color: string }

/** Encode a PNG of the given size with the listed filled rectangles. */
async function png(page: Page, width: number, height: number, rects: Rect[]): Promise<Buffer> {
  return Buffer.from(await page.evaluate(([w, h, list]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    for (const r of list) { ctx.fillStyle = r.color; ctx.fillRect(r.x, r.y, r.w, r.h) }
    return canvas.toDataURL().split(',')[1]
  }, [width, height, rects] as const), 'base64')
}

async function pixels(page: Page, data: Buffer, points: [number, number][]): Promise<number[][]> {
  return page.evaluate(async ([encoded, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return list.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, [data.toString('base64'), points] as const)
}

async function openReskin(page: Page) {
  await page.goto('/')
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
}

async function downloadZip(page: Page, click: () => Promise<void>) {
  const event = page.waitForEvent('download')
  await click()
  return JSZip.loadAsync(await readFile(await (await event).path()))
}

async function connect(page: Page) {
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('weapon subject drives the prompt, three synchronized draws become tabs with edge cleanup, and history restores the run', async ({ page }) => {
  test.setTimeout(120000)
  await openReskin(page)
  await page.getByLabel('Columns', { exact: true }).fill('2')
  await page.getByLabel('Rows', { exact: true }).fill('1')
  await page.getByLabel('Rows', { exact: true }).press('Tab')
  const source = await png(page, 8, 4, [{ x: 1, y: 1, w: 2, h: 2, color: '#ffff00' }, { x: 5, y: 1, w: 2, h: 2, color: '#ffff00' }])
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'blade.png', mimeType: 'image/png', buffer: source })
  await expect(page.getByText(/2 × 1 · 4 × 4 px · 2 frames/)).toBeVisible()
  await expect(page.getByRole('status', { name: 'Input checks' })).toHaveCount(0)

  await expect(page.getByLabel('Empty hands in every frame')).toBeVisible()
  await page.getByLabel('Reskin subject').selectOption('weapon')
  await expect(page.getByLabel('Empty hands in every frame')).toHaveCount(0)
  await expect(page.getByLabel('Replacement appearance')).toHaveAttribute('placeholder', /obsidian/)
  await page.getByLabel('Replacement appearance').fill('Obsidian blade')
  await page.getByLabel('Synchronized draws').selectOption('3')

  // Each draw is 2× the packed size; draw 2 adds a soft halo pixel and an isolated speck for edge cleanup.
  const colors = ['#ff0000', '#00ff00', '#0000ff']
  const outputs = await Promise.all(colors.map((color, i) => png(page, 16, 8, [
    { x: 2, y: 2, w: 4, h: 4, color }, { x: 10, y: 2, w: 4, h: 4, color },
    ...(i === 1 ? [{ x: 14, y: 0, w: 2, h: 2, color: '#ffffff' }, { x: 8, y: 2, w: 2, h: 2, color: 'rgba(0, 255, 0, 0.4)' }] : []),
  ])))
  await connect(page)
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
    prompts.push(String(form.get('prompt')))
    await route.fulfill({ contentType: 'image/png', body: outputs[prompts.length - 1] })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Quick Reskin' })
  await expect(dialog.locator('textarea')).toHaveValue(/Subject: a weapon or held-item sequence[\s\S]+Obsidian blade/)
  await expect(dialog.locator('textarea')).not.toHaveValue(/empty hands|Preserve equipment intent/)
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(page.getByText('Completed 3/3')).toBeAttached()
  expect(prompts).toHaveLength(3)
  expect(prompts[0]).toContain('Do not add a character, hands or a wielder.')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  await expect(page.getByRole('tab')).toHaveCount(3)
  await page.getByRole('tab', { name: 'Draw 2' }).click()
  const panel = page.getByRole('tabpanel')
  const drawZip = () => downloadZip(page, () => panel.getByRole('button', { name: 'Download this draw (ZIP)' }).click())
  const frame2 = async () => pixels(page, await (await drawZip()).file('01-blade/frame_0002.png')!.async('nodebuffer'), [[3, 0], [0, 1], [1, 1]])
  const before = await frame2()
  expect(before[0]).toEqual([255, 255, 255, 255])
  expect(before[1][3]).toBeGreaterThan(80)
  expect(before[1][3]).toBeLessThan(128)
  expect(before[2]).toEqual([0, 255, 0, 255])
  await panel.getByRole('button', { name: 'Edge cleanup' }).click()
  expect(await frame2()).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [0, 255, 0, 255]])
  await panel.getByRole('button', { name: 'Restore before cleanup' }).click()
  expect((await frame2())[0]).toEqual([255, 255, 255, 255])

  const all = await downloadZip(page, () => page.getByRole('button', { name: 'Download all draws (ZIP)' }).click())
  for (const [i, rgb] of [[255, 0, 0], [0, 255, 0], [0, 0, 255]].entries()) {
    const folder = `draw-0${i + 1}/`
    expect(JSON.parse(await all.file(folder + '01-blade/sequence.json')!.async('text'))).toMatchObject({ columns: 2, rows: 1 })
    expect(all.file(folder + 'original-1.png')).not.toBeNull()
    expect((await pixels(page, await all.file(folder + '01-blade/frame_0001.png')!.async('nodebuffer'), [[1, 1]]))[0]).toEqual([...rgb, 255])
  }

  await page.getByText('Quick Reskin history (1)').click()
  await expect(page.getByText(/Obsidian blade · 1 sources · 3 draws/)).toBeVisible()
  await openReskin(page)
  await page.getByText('Quick Reskin history (1)').click()
  await page.getByRole('button', { name: 'Open run' }).click()
  await expect(page.getByText('Run restored from history.')).toBeVisible()
  await expect(page.getByLabel('Reskin subject')).toHaveValue('weapon')
  await expect(page.getByLabel('Replacement appearance')).toHaveValue('Obsidian blade')
  await expect(page.getByRole('tab')).toHaveCount(3)
  await page.getByRole('tab', { name: 'Draw 3' }).click()
  const restored = await downloadZip(page, () => page.getByRole('tabpanel').getByRole('button', { name: 'Download this draw (ZIP)' }).click())
  expect((await pixels(page, await restored.file('01-blade/frame_0002.png')!.async('nodebuffer'), [[1, 1]]))[0]).toEqual([0, 0, 255, 255])
})

test('local results feed Complex → HD, which pages tall sheets, scales frames and applies AA', async ({ page }) => {
  test.setTimeout(120000)
  await openReskin(page)
  await page.getByText('Use a local result as the source').click()
  await page.getByLabel('Local result PNG').setInputFiles({ name: 'wrong.png', mimeType: 'image/png', buffer: await png(page, 10, 10, []) })
  await expect(page.getByRole('alert')).toContainText('expected 384 × 832 px')
  const max1 = await png(page, 384, 832, [{ x: 20, y: 10, w: 20, h: 40, color: '#336699' }])
  await page.getByLabel('Local result PNG').setInputFiles({ name: 'max1.png', mimeType: 'image/png', buffer: max1 })
  await expect(page.getByText(/6 × 13 · 64 × 64 px · 78 frames/)).toBeVisible()
  await page.getByRole('button', { name: 'Remove reference' }).first().click()

  const cells: Rect[] = Array.from({ length: 12 }, (_, i) => ({ x: (i % 2) * 80 + 20, y: Math.floor(i / 2) * 130 + 30, w: 40, h: 70, color: '#888888' }))
  const npc = await png(page, 160, 780, cells)
  await page.getByLabel('Local result type').selectOption('grid')
  await page.getByLabel('Local grid columns').fill('2')
  await page.getByLabel('Local grid rows').fill('6')
  await page.getByLabel('Local grid rows').press('Tab')
  await page.getByLabel('Local result PNG').setInputFiles({ name: 'npc.png', mimeType: 'image/png', buffer: npc })
  await expect(page.getByRole('alert')).toContainText('80 × 130')
  await expect(page.getByRole('alert')).toContainText('Complex → HD')

  await page.getByLabel('Reskin mode').selectOption('complex')
  await page.getByLabel('Output scale').selectOption('2')
  await page.getByLabel('AA', { exact: true }).selectOption('direct-aa')
  await page.getByLabel('Local result PNG').setInputFiles({ name: 'npc.png', mimeType: 'image/png', buffer: npc })
  await expect(page.getByText(/2 × 6 · 80 × 130 px · 12 frames/)).toBeVisible()
  await expect(page.getByRole('status', { name: 'Input checks' })).toContainText('Frames are wider or taller than 128 px')
  await expect(page.getByText(/2 pages · one request per page/)).toBeVisible()
  await expect(page.getByLabel('Synchronized draws')).toHaveCount(0)
  await page.getByLabel('Replacement appearance').fill('Jade armour')

  // Output cells are 160 × 260; each page holds three rows (320 × 780).
  const pageImage = (color: string) => png(page, 320, 780, Array.from({ length: 6 }, (_, i) =>
    ({ x: (i % 2) * 160 + 40, y: Math.floor(i / 2) * 260 + 60, w: 80, h: 140, color })))
  const outputs = [await pageImage('#ff0000'), await pageImage('#0000ff')]
  await connect(page)
  let calls = 0
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: outputs[calls++] }))
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  let dialog = page.getByRole('dialog', { name: 'Quick Reskin · 1/2' })
  await expect(dialog.locator('textarea')).toHaveValue(/Subject: a character[\s\S]+3 rows of 80 × 130 px cells, containing 6 frames[\s\S]+2× the source cell size[\s\S]+page 1 of 2[\s\S]+at exactly 320 × 780 pixels/)
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(page.getByText('Pages received: 1/2')).toBeVisible()
  await page.getByRole('button', { name: 'Generate page 2 of 2' }).click()
  dialog = page.getByRole('dialog', { name: 'Quick Reskin · 2/2' })
  await expect(dialog.locator('textarea')).toHaveValue(/page 2 of 2/)
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Page 2 original' })).toBeVisible()

  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'npc.png', exact: true }) }).last()
  const zip = await downloadZip(page, () => section.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click())
  expect(JSON.parse(await zip.file('sequence.json')!.async('text'))).toMatchObject({ columns: 2, rows: 6 })
  const atlas = await zip.file('sequence.png')!.async('nodebuffer')
  expect([atlas.readUInt32BE(16), atlas.readUInt32BE(20)]).toEqual([320, 1560])
  const first = await zip.file('frame_0001.png')!.async('nodebuffer')
  const last = await zip.file('frame_0012.png')!.async('nodebuffer')
  expect([first.readUInt32BE(16), first.readUInt32BE(20)]).toEqual([160, 260])
  const [center, corner, outside] = await pixels(page, first, [[80, 130], [40, 60], [39, 60]])
  expect(center).toEqual([255, 0, 0, 255])
  expect(corner[3]).toBe(191)
  expect(outside[3]).toBe(0)
  expect((await pixels(page, last, [[80, 130]]))[0]).toEqual([0, 0, 255, 255])
})

test('big pixel snaps blocks to a clean grid, connected removal keeps enclosed colour, and checks flag soft or unremoved backgrounds', async ({ page }) => {
  await openReskin(page)
  await page.getByLabel('Big pixel', { exact: true }).check()
  await expect(page.getByLabel('Reskin mode')).toBeDisabled()
  await expect(page.getByLabel('Big-pixel tier')).toHaveValue('auto')
  const result = await page.evaluate(async () => {
    const runPath = '/src/lib/reskinRun.ts', reskinPath = '/src/lib/reskin.ts', optionsPath = '/src/lib/reskinOptions.ts', qualityPath = '/src/lib/reskinQuality.ts'
    const run: typeof import('../../src/lib/reskinRun') = await import(runPath)
    const rs: typeof import('../../src/lib/reskin') = await import(reskinPath)
    const options: typeof import('../../src/lib/reskinOptions') = await import(optionsPath)
    const quality: typeof import('../../src/lib/reskinQuality') = await import(qualityPath)
    async function encode(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, name = 'image.png') {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      paint(canvas.getContext('2d')!)
      return new File([await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))], name, { type: 'image/png' })
    }
    const read = (canvas: HTMLCanvasElement) => Array.from(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data)

    const source = await rs.prepareReskinSource(await encode(4, 4, ctx => ctx.fillRect(1, 1, 2, 2), 'tiny.png'), 1, 1, 10)
    const settings = { ...options.defaultReskinSettings, bigPixel: 'X2' as const }
    const prepared = await run.prepareReskin({ sources: [source], settings, appearance: 'Jade', references: [], color: 'transparent' })
    // 8 × 8 logical grid drawn as 8 px blocks with one noisy pixel per block and soft alpha in the right half.
    const generated = await encode(64, 64, ctx => {
      for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) {
        ctx.fillStyle = bx < 4 ? `rgb(${bx * 40}, ${by * 30}, 100)` : 'rgba(10, 20, 30, 0.8)'
        if (bx < 4 || by < 4) ctx.fillRect(bx * 8, by * 8, 8, 8)
        ctx.fillStyle = '#ff00ff'
        ctx.fillRect(bx * 8 + 3, by * 8 + 5, 1, 1)
      }
    })
    const draw = await run.processDraw([generated], prepared, {}, 'resized')
    const frame = draw.results[0].frames[0].canvas
    const pixels = read(frame)

    const ring = await encode(5, 5, ctx => {
      ctx.fillStyle = '#00ff00'; ctx.fillRect(0, 0, 5, 5)
      ctx.fillStyle = '#ff0000'; ctx.fillRect(1, 1, 3, 3)
      ctx.fillStyle = '#00ff00'; ctx.fillRect(2, 2, 1, 1)
    })
    const ringSource = await rs.prepareReskinSource(ring, 1, 1, 10)
    const ringPlan = { factor: 1, smooth: false, exactAspect: true, aa: 'none' as const, bigPixel: false }
    const page = rs.singlePage([ringSource], 5, 5)
    const cutAlpha = async (kind: 'exact' | 'connected') => {
      const { results } = await rs.unpackReskinPages([ring], [page], [ringSource], ringPlan, { cutout: { kind, color: 'green' } })
      return read(results[0].frames[0].canvas).filter((_, i) => i % 4 === 3)
    }
    const soft = await rs.prepareReskinSource(await encode(8, 8, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(1, 1, 6, 6) }, 'soft.png'), 1, 1, 10)
    const opaque = await rs.prepareReskinSource(await encode(8, 8, ctx => ctx.fillRect(0, 0, 8, 8), 'opaque.png'), 1, 1, 10)
    return {
      prompt: prepared.prompts[0], block: prepared.pages[0].block, size: [frame.width, frame.height],
      first: pixels.slice(0, 4), row3: pixels.slice((3 * 8 + 3) * 4, (3 * 8 + 3) * 4 + 4),
      softBlock: pixels.slice((1 * 8 + 5) * 4, (1 * 8 + 5) * 4 + 4), empty: pixels.slice((6 * 8 + 6) * 4, (6 * 8 + 6) * 4 + 4),
      alphas: new Set(pixels.filter((_, i) => i % 4 === 3)).size,
      exact: await cutAlpha('exact'), connected: await cutAlpha('connected'),
      warnings: (await quality.inspectReskinSources([soft, opaque], true)).map(w => w.source + ':' + w.kind),
    }
  })
  expect(result.prompt).toContain('solid 8 × 8 square block')
  expect(result.prompt).toContain('at exactly 64 × 64 pixels')
  expect(result.block).toBe(8)
  expect(result.size).toEqual([8, 8])
  expect(result.first).toEqual([0, 0, 100, 255])
  expect(result.row3).toEqual([120, 90, 100, 255])
  expect(result.softBlock).toEqual([10, 20, 30, 255])
  expect(result.empty).toEqual([0, 0, 0, 0])
  expect(result.alphas).toBe(2)
  expect(result.exact[12]).toBe(0)
  expect(result.connected[12]).toBe(255)
  expect(result.connected[0]).toBe(0)
  expect(result.connected[6]).toBe(255)
  expect(result.warnings).toEqual(['soft.png:blur', 'opaque.png:background'])
})

test('history keeps JPEG and WebP sheet types, and per-source output sheets are capped before any request', async ({ page }) => {
  await openReskin(page)
  const result = await page.evaluate(async () => {
    const historyPath = '/src/lib/reskinHistory.ts', reskinPath = '/src/lib/reskin.ts', runPath = '/src/lib/reskinRun.ts', optionsPath = '/src/lib/reskinOptions.ts'
    const history: typeof import('../../src/lib/reskinHistory') = await import(historyPath)
    const rs: typeof import('../../src/lib/reskin') = await import(reskinPath)
    const run: typeof import('../../src/lib/reskinRun') = await import(runPath)
    const options: typeof import('../../src/lib/reskinOptions') = await import(optionsPath)
    async function encode(width: number, height: number, type: string) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#204080'
      ctx.fillRect(1, 1, width - 2, height - 2)
      return new File([await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), type))], 'still', { type })
    }
    const restored = []
    for (const type of ['image/jpeg', 'image/webp']) {
      const source = await rs.prepareReskinSource(await encode(8, 4, type), 2, 1, 10)
      const back = history.restoreSource(history.historySource(source))
      // Automatic backdrop selection decodes the restored sheet against its declared type.
      restored.push({ type: back.sheet.type, name: back.sheet.name, file: back.file.type, color: typeof await rs.chooseReskinColor([back.sheet]) })
    }
    // Pixel → HD renders 64 px frames at 4×: 16 × 32 frames would rebuild one 4096 × 8192 px (33.5 MP) sheet.
    const big = { ...await rs.prepareReskinSource(await encode(64, 64, 'image/png'), 1, 1, 10), columns: 16, rows: 32 }
    const hd = { ...options.defaultReskinSettings, mode: 'realistic' as const }
    let oversized = ''
    try { run.previewPages([big], hd) } catch (cause) { oversized = String(cause) }
    return { restored, oversized, fits: run.previewPages([{ ...big, rows: 16 }], hd).length }
  })
  expect(result.restored).toEqual([
    { type: 'image/jpeg', name: 'still.jpg', file: 'image/jpeg', color: 'string' },
    { type: 'image/webp', name: 'still.webp', file: 'image/webp', color: 'string' },
  ])
  expect(result.oversized).toContain('4096 × 8192 px')
  expect(result.oversized).toContain('per-source limit')
  expect(result.fits).toBe(4)
})
