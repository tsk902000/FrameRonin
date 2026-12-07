import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

test('Max post-processing: connectivity, enclosed areas, edge clean, outline purification and smart gradients', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/hd2dCutout.ts'
    const { applyHd2dCutout } = await import(path)
    const base = { background: '#00ff00', autoColor: false, tolerance: 8, connected: true, protectEyes: false, speckArea: 0 }
    const image = (w: number, h: number, paint: (x: number, y: number) => number[]) => {
      const data = new ImageData(w, h)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.data.set(paint(x, y), (y * w + x) * 4)
      return data
    }
    const alpha = (img: ImageData, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]
    // Diamond of dark pixels: blocks a 4-way flood but leaks diagonally for 8-way.
    const diamond = () => image(7, 7, (x, y) => Math.abs(x - 3) + Math.abs(y - 3) === 2 ? [30, 30, 30, 255] : [0, 255, 0, 255])
    const four = diamond(), eight = diamond(), enclosed = diamond(), small = diamond()
    applyHd2dCutout(four, { ...base, connectivity: 4 })
    applyHd2dCutout(eight, { ...base, connectivity: 8 })
    applyHd2dCutout(enclosed, { ...base, interiorSize: 5 })
    applyHd2dCutout(small, { ...base, interiorSize: 6 })
    // Dark block with a near-green ring: the edge clean peels the ring when strong enough.
    const ringed = () => image(9, 9, (x, y) => x >= 2 && x <= 6 && y >= 2 && y <= 6
      ? (x === 2 || x === 6 || y === 2 || y === 6 ? [20, 235, 20, 255] : [30, 30, 30, 255]) : [0, 255, 0, 255])
    const strong = ringed(), weak = ringed()
    applyHd2dCutout(strong, { ...base, edgeStrength: 3, edgeDepth: 1, edgeColorDistance: 48 })
    applyHd2dCutout(weak, { ...base, edgeStrength: 1, edgeDepth: 1, edgeColorDistance: 48 })
    // Outline purification: faint and strong edge alpha, plus a one-pixel spur.
    const outlined = () => image(9, 9, (x, y) => {
      if (x === 2 && y === 4) return [30, 30, 30, 100]
      if (x === 6 && y === 4) return [30, 30, 30, 200]
      if (x === 4 && y === 1) return [30, 30, 30, 255]
      return x >= 3 && x <= 5 && y >= 2 && y <= 6 ? [30, 30, 30, 255] : [0, 255, 0, 255]
    })
    const level1 = outlined(), level2 = outlined()
    applyHd2dCutout(level1, { ...base, outline: 1 })
    applyHd2dCutout(level2, { ...base, outline: 2 })
    // Horizontal green gradient: only smart detection (gradient adaptation) clears it all with a tight tolerance.
    const gradient = () => image(24, 6, (x, y) => (x >= 10 && x <= 13 && y >= 2 && y <= 3) ? [30, 30, 30, 255] : [0, 150 + x * 4, 0, 255])
    const plain = gradient(), smart = gradient()
    applyHd2dCutout(plain, { ...base, autoColor: true })
    applyHd2dCutout(smart, { ...base, smart: true })
    const cleared = (img: ImageData) => { let n = 0; for (let i = 3; i < img.data.length; i += 4) if (!img.data[i]) n++; return n }
    return {
      fourInterior: alpha(four, 3, 3), eightInterior: alpha(eight, 3, 3), diamondKept: alpha(eight, 3, 1),
      enclosed: alpha(enclosed, 3, 3), small: alpha(small, 3, 3),
      strongRing: alpha(strong, 2, 4), weakRing: alpha(weak, 2, 4), strongCore: alpha(strong, 4, 4),
      faint: alpha(level1, 2, 4), firm: alpha(level1, 6, 4), spurLevel1: alpha(level1, 4, 1), spurLevel2: alpha(level2, 4, 1), coreLevel2: alpha(level2, 4, 4),
      plainCleared: cleared(plain), smartCleared: cleared(smart), smartCore: alpha(smart, 11, 2),
    }
  })
  expect(result).toMatchObject({
    fourInterior: 255, eightInterior: 0, diamondKept: 255, enclosed: 0, small: 255,
    strongRing: 0, weakRing: 255, strongCore: 255,
    faint: 0, firm: 255, spurLevel1: 255, spurLevel2: 0, coreLevel2: 255,
    smartCore: 255,
  })
  expect(result.smartCleared).toBe(24 * 6 - 8)
  expect(result.plainCleared).toBeLessThan(result.smartCleared)
})

/** Max+1 sheet on a green screen: a red 10×10 block in cell (0, 0), a dark block with an enclosed green hole, and an idle row. */
async function maxSheet(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(0,255,0)'
    ctx.fillRect(0, 0, 384, 832)
    ctx.fillStyle = 'rgb(220,20,20)'
    ctx.fillRect(10, 10, 10, 10)
    ctx.fillStyle = 'rgb(30,30,30)'
    for (let column = 0; column < 6; column++) ctx.fillRect(column * 64 + 10 + column * 6, 5 * 64 + 20, 12, 30)
    ctx.fillRect(100, 100, 20, 20)
    ctx.fillStyle = 'rgb(0,255,0)'
    ctx.fillRect(106, 106, 8, 8)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
}

async function openMax(page: Page) {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
}

async function decodeAlpha(page: Page, bytes: Buffer, points: number[][]) {
  return page.evaluate(async ([b64, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return (list as number[][]).map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  }, [bytes.toString('base64'), points] as const)
}

/** Scrolls the viewer area to its top-left corner and into the middle of the page, so canvas points near (0, 0) are clickable. */
async function clickPixel(page: Page, viewer: ReturnType<Page['getByTestId']>, canvasName: string, x: number, y: number) {
  // The floating image stash panel overlaps the left of the page; fold it so the canvas corner is reachable.
  const fold = page.locator('.image-stash-panel').getByRole('button', { name: 'Collapse' })
  if (await fold.isVisible()) await fold.click()
  await viewer.getByTestId('max-viewer-area').evaluate(element => {
    element.scrollTo(0, 0)
    element.scrollIntoView({ block: 'center', inline: 'center' })
  })
  const box = (await viewer.getByLabel(canvasName, { exact: true }).boundingBox())!
  await page.mouse.click(box.x + x + 0.5, box.y + y + 0.5)
}

async function downloadLink(page: Page, name: string) {
  const saving = page.waitForEvent('download')
  await page.getByRole('link', { name }).click()
  return readFile(await (await saving).path())
}

test('Max result: post-processing panel, viewer zoom and background, action playback and super eraser with undo', async ({ page }) => {
  await openMax(page)
  await page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await maxSheet(page) })
  const viewer = page.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero.png')

  await page.getByText('Background removal', { exact: true }).click()
  await page.getByText('Sample background color from edges', { exact: true }).click()
  await page.getByText('Post-processing settings', { exact: true }).click()
  await page.getByRole('radio', { name: '8-way · more thorough' }).check()
  await page.getByRole('spinbutton', { name: 'Remove enclosed background from (px, 0 = off)' }).fill('20')
  await page.getByRole('button', { name: 'Preview cutout' }).click()
  const cutout = await downloadLink(page, 'Download processed PNG')
  // Background gone, enclosed 8×8 green hole (64 px ≥ 20) removed, subject kept.
  expect(await decodeAlpha(page, cutout, [[1, 1], [110, 110], [101, 101], [15, 15]])).toEqual([0, 0, 255, 255])
  await page.getByRole('button', { name: 'Reset to defaults' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Remove enclosed background from (px, 0 = off)' })).toHaveValue('0')

  const canvas = viewer.getByLabel('hero.png', { exact: true })
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('200%').click()
  await expect(canvas).toHaveAttribute('data-zoom', '2')
  expect((await canvas.boundingBox())!.width).toBeCloseTo(768, 0)
  await viewer.getByRole('button', { name: 'Zoom in' }).click()
  await expect(canvas).toHaveAttribute('data-zoom', '3')
  await viewer.getByTestId('max-viewer-area').hover()
  await page.mouse.wheel(0, 200)
  await expect(canvas).toHaveAttribute('data-zoom', '2')
  await viewer.getByRole('button', { name: 'Preview background #22c55e' }).click()
  await expect(viewer.getByTestId('max-viewer-area')).toHaveCSS('background-color', 'rgb(34, 197, 94)')
  expect(await page.evaluate(() => localStorage.getItem('spritebook-max-viewer-background'))).toBe('#22c55e')

  const player = viewer.getByLabel('Sequence preview', { exact: true })
  await viewer.getByRole('combobox', { name: 'Action' }).click()
  await page.getByTitle('1. 待机').click()
  await viewer.getByRole('combobox', { name: 'Frame rate' }).click()
  await page.getByTitle('16 fps').click()
  const frames = new Set<string>()
  for (let i = 0; i < 12; i++) { frames.add(await player.getAttribute('data-frame') ?? ''); await page.waitForTimeout(70) }
  expect([...frames].every(frame => frame.endsWith(',320'))).toBe(true)
  expect(frames.size).toBeGreaterThan(2)

  await viewer.getByText('Super eraser', { exact: true }).click()
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('100%').last().click()
  await clickPixel(page, viewer, 'hero.png', 15, 15)
  await expect(viewer.getByText('Erased 100 pixels')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Restore before cutout' })).toBeVisible()
  const atlas = page.getByRole('link', { name: 'Download atlas PNG' })
  expect(await decodeAlpha(page, await downloadLink(page, 'Download atlas PNG'), [[15, 15], [101, 101]])).toEqual([0, 255])
  const erasedUrl = await atlas.getAttribute('href')
  await viewer.getByRole('button', { name: 'Undo erase (1)' }).click()
  await expect(viewer.getByRole('button', { name: 'Undo erase (0)' })).toBeDisabled()
  await expect(atlas).not.toHaveAttribute('href', erasedUrl!)
  expect(await decodeAlpha(page, await downloadLink(page, 'Download atlas PNG'), [[15, 15]])).toEqual([255])

  // An outside change of the sheet (restore) drops the erase history instead of letting Undo write over it.
  const undoneUrl = await atlas.getAttribute('href')
  await clickPixel(page, viewer, 'hero.png', 15, 15)
  await expect(atlas).not.toHaveAttribute('href', undoneUrl!)
  await expect(viewer.getByRole('button', { name: 'Undo erase (1)' })).toBeEnabled()
  await page.getByRole('button', { name: 'Restore before cutout' }).click()
  await expect(page.getByRole('button', { name: 'Restore before cutout' })).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: 'Undo erase (0)' })).toBeDisabled()
  await expect(viewer.getByText(/^Erased \d+ pixels$/)).toHaveCount(0)
  expect(await decodeAlpha(page, await downloadLink(page, 'Download atlas PNG'), [[15, 15]])).toEqual([255])
})

/**
 * Alpha of every job's stored file at the red square (erased in these tests) and the dark square (kept),
 * read back from the persisted batch plan. The green background is already gone after the automatic clean.
 */
function storedAlpha(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/lib/hd2dMaxBatch.ts'
    const { batchCheckpoint } = await import(path)
    const plan = await batchCheckpoint()
    return Promise.all(plan.jobs.map(async (job: { file?: File }) => {
      if (!job.file) return null
      const bitmap = await createImageBitmap(job.file)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      return [ctx.getImageData(15, 15, 1, 1).data[3], ctx.getImageData(101, 101, 1, 1).data[3]]
    }))
  })
}

test('Max batch results: retrying an earlier failed job shifts the list without moving erase history onto it', async ({ page }) => {
  await openMax(page)
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const sheet = await maxSheet(page)
  let calls = 0
  await page.route('**/api/image-agents/generate-with-reference', route => ++calls === 1
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Agent offline' }) })
    : route.fulfill({ contentType: 'image/png', body: sheet }))
  await panel.getByLabel('Named characters').fill('Scout | green cloak\nSmith | black apron')
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  await expect(panel.getByText('Scout · Max+1 · Failed')).toBeVisible()
  await panel.getByRole('button', { name: 'Run pending jobs' }).click()
  const viewer = panel.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · 002-Smith-max1.png')
  await viewer.getByText('Super eraser', { exact: true }).click()
  await viewer.getByText('Whole image same colour', { exact: true }).click()
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('100%').last().click()
  await clickPixel(page, viewer, '002-Smith-max1.png', 12, 12)
  await expect(viewer.getByRole('button', { name: 'Undo erase (1)' })).toBeEnabled()
  await expect.poll(() => storedAlpha(page)).toEqual([null, [0, 255]])

  await panel.getByRole('button', { name: 'Retry this job' }).click()
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 2 · 001-Scout-max1.png')
  // Smith's undo snapshot must not be offered (and written) for Scout, which now sits at the same position.
  await expect(viewer.getByRole('button', { name: 'Undo erase (0)' })).toBeDisabled()
  expect(await storedAlpha(page)).toEqual([[255, 255], [0, 255]])
  await viewer.getByRole('button', { name: 'Next image' }).click()
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('2 / 2 · 002-Smith-max1.png')
  await expect(viewer.getByRole('button', { name: 'Undo erase (0)' })).toBeDisabled()
})

test('Max batch results: viewer pages through finished sheets, erases into the saved plan and post-processes a ZIP', async ({ page }) => {
  await openMax(page)
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const sheet = await maxSheet(page)
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await panel.getByLabel('Named characters').fill('Scout | green cloak\nSmith | black apron')
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  const viewer = panel.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 2 · 001-Scout-max1.png')
  await expect(panel.getByText('Smith · Max+1 · Completed')).toBeVisible()
  await viewer.getByRole('button', { name: 'Next image' }).click()
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('2 / 2 · 002-Smith-max1.png')
  await viewer.getByText('Super eraser', { exact: true }).click()
  await viewer.getByText('Whole image same colour', { exact: true }).click()
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('100%').last().click()
  await clickPixel(page, viewer, '002-Smith-max1.png', 12, 12)
  await expect(viewer.getByText(/^Erased \d+ pixels$/)).toBeVisible()
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/lib/hd2dMaxBatch.ts'
    const { batchCheckpoint } = await import(path)
    const plan = await batchCheckpoint()
    const bitmap = await createImageBitmap(plan.jobs[1].file as File)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [ctx.getImageData(15, 15, 1, 1).data[3], ctx.getImageData(101, 101, 1, 1).data[3]]
  })).toEqual([0, 255])

  await panel.getByText('Post-process completed sheets', { exact: true }).click()
  const saving = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download post-processed ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await saving).path()))
  expect(Object.keys(zip.files).sort()).toEqual(['001-Scout-max1-cutout.png', '002-Smith-max1-cutout.png'])
  const scout = await zip.file('001-Scout-max1-cutout.png')!.async('nodebuffer')
  expect(await decodeAlpha(page, scout, [[1, 1], [15, 15]])).toEqual([0, 255])
})
