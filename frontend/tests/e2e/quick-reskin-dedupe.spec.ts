import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Route } from '@playwright/test'
import JSZip from 'jszip'

type Rect = { x: number; y: number; w: number; h: number; color: string }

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

async function formOf(route: Route): Promise<FormData> {
  const request = route.request()
  return new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
}

/** Frame 1 is asymmetric (red left half, blue top-right pixel); frame 2 mirrors it; frame 3 repeats it. */
const FRAME: Rect[] = [{ x: 0, y: 0, w: 2, h: 4, color: '#ff0000' }, { x: 3, y: 0, w: 1, h: 1, color: '#0000ff' }]
const MIRROR: Rect[] = [{ x: 2, y: 0, w: 2, h: 4, color: '#ff0000' }, { x: 0, y: 0, w: 1, h: 1, color: '#0000ff' }]
const shift = (rects: Rect[], dx: number) => rects.map(rect => ({ ...rect, x: rect.x + dx }))

async function openWithSheet(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
  await page.getByLabel('Columns', { exact: true }).fill('3')
  await page.getByLabel('Rows', { exact: true }).fill('1')
  await page.getByLabel('Rows', { exact: true }).press('Tab')
  const sheet = await png(page, 12, 4, [...FRAME, ...shift(MIRROR, 4), ...shift(FRAME, 8)])
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'pattern.png', mimeType: 'image/png', buffer: sheet })
  await expect(page.getByText(/3 × 1 · 4 × 4 px · 3 frames/)).toBeVisible()
  await page.getByLabel('Replacement appearance').fill('Green knight')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
}

test('repeated and mirrored frames are sent blank and rebuilt from the generated frame, flipped where needed', async ({ page }) => {
  await openWithSheet(page)
  await page.getByLabel('Reuse repeated and mirrored frames').check()
  // The agent recolours frame 1 (green body, yellow marker) and scribbles magenta into the cells it should leave empty.
  const output = await png(page, 12, 4, [{ x: 0, y: 0, w: 2, h: 4, color: '#00ff00' }, { x: 3, y: 0, w: 1, h: 1, color: '#ffff00' },
    { x: 4, y: 0, w: 8, h: 4, color: '#ff00ff' }])
  let reference: number[][] = []
  let prompt = ''
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const form = await formOf(route)
    prompt = String(form.get('prompt'))
    const sent = Buffer.from(await (form.get('reference') as File).arrayBuffer())
    reference = await pixels(page, sent, [[0, 0], [3, 0], [6, 1], [8, 1]])
    await route.fulfill({ contentType: 'image/png', body: output })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await expect(page.getByRole('status').filter({ hasText: '2 repeated or mirrored frames were sent blank' })).toBeVisible()
  const dialog = page.getByRole('dialog', { name: 'Quick Reskin' })
  await expect(dialog.locator('textarea')).toHaveValue(/intentionally empty because they repeat other frames/)
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  expect(prompt).toContain('intentionally empty')
  // Frame 1 is sent as drawn; frames 2 and 3 arrive blank.
  expect(reference).toEqual([[255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0], [0, 0, 0, 0]])

  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'pattern.png', exact: true }) }).last()
  const download = page.waitForEvent('download')
  await section.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  const frame = (n: number) => zip.file(`frame_000${n}.png`)!.async('nodebuffer')
  const row: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [1, 3]]
  const green = [0, 255, 0, 255], yellow = [255, 255, 0, 255], clear = [0, 0, 0, 0]
  expect(await pixels(page, await frame(1), row)).toEqual([green, green, clear, yellow, green])
  // Mirrored: the yellow marker moves to the left edge and the body to the right half.
  expect(await pixels(page, await frame(2), row)).toEqual([yellow, clear, green, green, clear])
  expect(await pixels(page, await frame(3), row)).toEqual([green, green, clear, yellow, green])
})

test('a browser that refuses pixel reads sends the full sheet and says so', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.getImageData
    CanvasRenderingContext2D.prototype.getImageData = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof original>) {
      if ((window as unknown as { denyPixels?: boolean }).denyPixels) throw new DOMException('Pixel access denied', 'SecurityError')
      return original.apply(this, args)
    }
  })
  await openWithSheet(page)
  await page.getByLabel('Reuse repeated and mirrored frames').check()
  let reference: number[][] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const form = await formOf(route)
    reference = await pixels(page, Buffer.from(await (form.get('reference') as File).arrayBuffer()), [[6, 1], [8, 1]])
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(await (form.get('reference') as File).arrayBuffer()) })
  })
  await page.evaluate(() => { (window as unknown as { denyPixels?: boolean }).denyPixels = true })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'could not read the frame pixels to look for repeats' })).toBeVisible()
  await page.evaluate(() => { (window as unknown as { denyPixels?: boolean }).denyPixels = false })
  const dialog = page.getByRole('dialog', { name: 'Quick Reskin' })
  await expect(dialog.locator('textarea')).not.toHaveValue(/intentionally empty/)
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Download original result' })).toBeVisible()
  // Nothing was blanked: the mirrored and repeated cells were sent with their pixels.
  expect(reference).toEqual([[255, 0, 0, 255], [255, 0, 0, 255]])
})
