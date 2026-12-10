import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

type Rgb = [number, number, number]
interface Box { x: number; y: number; w: number; h: number; color: Rgb }
interface Picture { width: number; height: number; background?: Rgb; boxes: Box[] }

const GREEN: Rgb = [0, 255, 0]
const SOURCE: Rgb = [200, 40, 40]
const cellColor = (index: number): Rgb => [20 * (index + 1), 40, 120]

async function png(page: Page, picture: Picture): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height, background, boxes }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) {
      ctx.fillStyle = `rgb(${background.join(',')})`
      ctx.fillRect(0, 0, width, height)
    }
    for (const box of boxes) {
      ctx.fillStyle = `rgb(${box.color.join(',')})`
      ctx.fillRect(box.x, box.y, box.w, box.h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, picture)
  return Buffer.from(base64, 'base64')
}

/** A sheet of equal 8×8 cells on flat green; each listed cell holds a 4×6 figure standing on the cell floor. */
function sheet(columns: number, rows: number, filled: number[]): Picture {
  return {
    width: columns * 8, height: rows * 8, background: GREEN,
    boxes: filled.map(index => ({ x: (index % columns) * 8 + 2, y: Math.floor(index / columns) * 8 + 1, w: 4, h: 6, color: cellColor(index) })),
  }
}

async function pixels(page: Page, bytes: Buffer | Uint8Array, points: [number, number][]) {
  return page.evaluate(async ({ data, points }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, values: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]) }
  }, { data: [...bytes], points })
}

async function acceptGenerated(page: Page, batch = false) {
  const dialog = page.getByRole('dialog', { name: 'Character Turnaround' })
  await dialog.getByLabel('Local connection token').fill('directions-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  if (batch) {
    await expect(dialog.getByRole('button', { name: /^Generate image \(2\/2\)/ })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Close' }).click()
  } else {
    await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  }
  await expect(dialog).toBeHidden()
}

async function download(page: Page, name: string | RegExp) {
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const file = await event
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

/** The PNG bytes behind an image shown on the page. */
async function shownImage(page: Page, name: string): Promise<Buffer> {
  const image = page.getByRole('img', { name, exact: true })
  await expect(image).toHaveAttribute('src', /^blob:/)
  const bytes = await image.evaluate(async element => [...new Uint8Array(await (await fetch((element as HTMLImageElement).src)).arrayBuffer())])
  return Buffer.from(bytes)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
})

test('builds an eight-direction grid with the original in the centre and exports named PNGs', async ({ page }) => {
  const opaque = await png(page, { width: 8, height: 8, background: [255, 255, 255], boxes: [{ x: 2, y: 1, w: 4, h: 6, color: SOURCE }] })
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose character image' }).click()
  await (await chooser).setFiles({ name: 'opaque.png', mimeType: 'image/png', buffer: opaque })
  await expect(page.getByText(/top-left pixel is not transparent/)).toBeVisible()

  const source = await png(page, { width: 8, height: 8, boxes: [{ x: 2, y: 1, w: 4, h: 6, color: SOURCE }] })
  await page.getByLabel('Choose character image').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: source })
  await expect(page.getByText('hero.png', { exact: true })).toBeVisible()
  await expect(page.getByText(/top-left pixel is not transparent/)).toHaveCount(0)
  await page.getByLabel('Background color').fill('#00ff00')
  await page.getByLabel('60° top-down').check()

  const generated = await png(page, sheet(3, 3, [0, 1, 2, 3, 5, 6, 7, 8]))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.includes(source)).toBe(true)
    const text = body.toString('latin1')
    expect(text).toContain('filename="hero.png"')
    expect(text).toContain('Row 1, column 1: the character facing away from the viewer, turned 45 degrees toward screen-left.')
    expect(text).toContain('Row 2, column 2: leave empty, background only.')
    expect(text).toContain('about 60 degrees above the ground')
    expect(text).toContain('strict 90-degree profiles')
    expect(text).toContain('flat #00ff00')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  await acceptGenerated(page)

  const zip = await download(page, 'Download direction PNGs (ZIP)')
  expect(zip.name).toBe('perfect-directions.zip')
  const archive = await JSZip.loadAsync(zip.bytes, { checkCRC32: true })
  expect(Object.keys(archive.files).sort()).toEqual([
    'back.png', 'backLeft.png', 'backRight.png', 'front.png', 'frontLeft.png', 'frontRight.png', 'left.png', 'perfect-eight-directions.png', 'right.png',
  ])
  // 6 px figures plus 2 px padding give 10 px cells; every figure stands on the cell floor.
  const grid = await pixels(page, await archive.files['perfect-eight-directions.png'].async('uint8array'), [
    [15, 15], [0, 0], [5, 5], [25, 15], [15, 25], [12, 12],
  ])
  expect([grid.width, grid.height]).toEqual([30, 30])
  expect(grid.values).toEqual([[...SOURCE, 255], [0, 0, 0, 0], [...cellColor(0), 255], [...cellColor(5), 255], [...cellColor(7), 255], [0, 0, 0, 0]])
  const front = await pixels(page, await archive.files['front.png'].async('uint8array'), [[5, 5], [0, 0]])
  expect(front).toEqual({ width: 10, height: 10, values: [[...cellColor(7), 255], [0, 0, 0, 0]] })

  await page.getByRole('button', { name: 'Front ↓' }).click()
  await expect(page.getByText('Selected: Front ↓')).toBeVisible()
  const cell = await download(page, 'Download selected direction')
  expect(cell.name).toBe('front.png')
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Free Sequence' })).toBeVisible()
  await expect(page.getByText('direction-front.png', { exact: true })).toBeVisible()
})

test('combines two requests for a wide character and keeps records for follow-up tools', async ({ page }) => {
  const source = await png(page, { width: 16, height: 8, boxes: [{ x: 1, y: 2, w: 14, h: 6, color: SOURCE }] })
  await page.getByLabel('Choose character image').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: source })
  await expect(page.getByText(/two requests are made/)).toBeVisible()
  await page.getByLabel('4 directions').check()
  const parts = [await png(page, sheet(2, 1, [0, 1])), await png(page, sheet(2, 1, [0, 1]))]
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const text = route.request().postDataBuffer()!.toString('latin1')
    prompts.push(text)
    await route.fulfill({ contentType: 'image/png', body: parts[prompts.length - 1] })
  })
  await page.getByRole('button', { name: 'Generate directions (2 requests)' }).click()
  // A copied prompt is one desktop request, so it lists both parts in import order.
  await expect(page.getByRole('dialog', { name: 'Character Turnaround' }).getByLabel('Image description'))
    .toHaveValue(/^Generate the following 2 images in this order[\s\S]*Image 1 of 2:\n.*\(part 1 of 2\)[\s\S]*Image 2 of 2:\n.*\(part 2 of 2\)/)
  await acceptGenerated(page, true)
  expect(prompts).toHaveLength(2)
  expect(prompts[0]).toContain('(part 1 of 2)')
  expect(prompts[0]).toContain('Row 1, column 1: the character facing directly away from the viewer.')
  expect(prompts[0]).toContain('Row 1, column 2: the character facing screen-left.')
  expect(prompts[1]).toContain('(part 2 of 2)')
  expect(prompts[1]).toContain('Row 1, column 2: the character facing the viewer head-on.')

  await expect(page.getByRole('button', { name: 'Back-left ↖' })).toHaveCount(0)
  const grid = await download(page, 'Download grid PNG')
  expect(grid.name).toBe('perfect-four-directions.png')
  // Back, left, right and front sit around the original; the diagonal corners stay empty.
  const cellSide = (await pixels(page, grid.bytes, [])).width / 3
  const decoded = await pixels(page, grid.bytes, [[cellSide / 2, cellSide * 2 - 3], [cellSide * 1.5, cellSide - 3], [cellSide / 2, cellSide - 3]])
  expect(decoded.values).toEqual([[...cellColor(1), 255], [...cellColor(0), 255], [0, 0, 0, 0]])

  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByRole('listitem').first()).toContainText('4 directions')
  await page.getByRole('button', { name: 'View', exact: true }).first().click()
  await page.getByRole('button', { name: 'Left ←' }).click()
  await page.getByRole('button', { name: 'Add weapon' }).click()
  await expect(page.getByRole('img', { name: 'direction-left.png' })).toBeVisible()
  // The floating stash panel overlaps Sprite Equipment's back button at this viewport.
  await page.getByRole('button', { name: 'Back', exact: true }).dispatchEvent('click')
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  await page.getByRole('tab', { name: 'History' }).click()
  await page.getByRole('button', { name: 'View', exact: true }).first().click()
  await page.getByRole('button', { name: 'Fine processing' }).click()
  await expect(page.getByTestId('fine-replace-strip')).toContainText('perfect-four-directions.png')
})

test('finished style generates from text alone and draws a new random character each time', async ({ page }) => {
  await page.getByText('Finished style', { exact: true }).click()
  await expect(page.getByText(/house style/)).toBeVisible()
  const generate = page.getByRole('button', { name: 'Generate directions (1 request)' })
  await expect(generate).toBeEnabled()
  await page.getByText('New random character each draw').click()
  const finished = await png(page, sheet(3, 3, [0, 1, 2, 3, 4, 5, 6, 7, 8]))
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const raw = route.request().postDataBuffer()!.toString('utf8')
    expect(raw).toContain('direction-guide-3x3.png')
    const promptMatch = raw.match(/name="prompt"\r\n\r\n([\s\S]*?)\r\n--/)
    prompts.push(promptMatch?.[1] ?? raw)
    await route.fulfill({ contentType: 'image/png', body: finished })
  })
  const description = page.getByLabel('Character description (optional)')
  const briefs: string[] = []
  for (let draw = 0; draw < 2; draw++) {
    await generate.click()
    await expect(page.getByRole('dialog', { name: 'Character Turnaround' })).toBeVisible()
    briefs.push(await description.inputValue())
    await acceptGenerated(page)
  }
  expect(briefs[0]).not.toBe('')
  expect(briefs[1]).not.toBe('')
  expect(briefs[0]).not.toBe(briefs[1])
  briefs.forEach((brief, index) => {
    expect(prompts[index]).toContain('House style:')
    expect(prompts[index]).toContain(`Character: ${brief}`)
    expect(prompts[index]).toContain('Row 2, column 2: the character facing the viewer in a relaxed front three-quarter pose.')
  })
  const grid = await download(page, 'Download grid PNG')
  expect((await pixels(page, grid.bytes, [[15, 15]])).values).toEqual([[...cellColor(4), 255]])
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('listitem').first()).toContainText(briefs[1])
})

test('complex mode keeps the supplied views and fills only the selected diagonals', async ({ page }) => {
  await page.getByText('Complex mode (fill 45° diagonals only)').click()
  const view = (color: Rgb, height = 12) => png(page, { width: 16, height: 16, boxes: [{ x: 5, y: 16 - height, w: 6, h: height, color }] })
  await page.getByLabel('Front ↓').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: await view([10, 10, 200]) })
  await page.getByLabel('Back ↑').setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: await view([10, 200, 10], 15) })
  await page.getByLabel('Left ←').setInputFiles({ name: 'left.png', mimeType: 'image/png', buffer: await view([200, 200, 10]) })
  await expect(page.getByText(/other side is missing/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate directions (1 request)' })).toBeDisabled()
  await page.getByRole('button', { name: 'Preview alignment' }).click()
  await expect(page.getByText(/differ by more than 10%/)).toBeVisible()
  await page.getByLabel('Back ↑').setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: await view([10, 200, 10]) })
  await page.getByLabel('Back-right ↗').click()
  await expect(page.getByLabel('Back-right ↗')).not.toBeChecked()
  await page.getByRole('button', { name: 'Preview alignment' }).click()
  await expect(page.getByText(/^Each cell is 16×16\./)).toBeVisible()
  await expect(page.getByText(/differ by more than 10%/)).toHaveCount(0)

  const diagonals = await png(page, sheet(2, 2, [0, 2, 3]))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const text = route.request().postDataBuffer()!.toString('latin1')
    expect(text).toContain('filename="existing-views.png"')
    expect(text).toContain('Create a separate 2 by 2 sheet containing only the missing 45-degree views')
    expect(text).toContain('Row 1, column 2: leave empty, background only.')
    expect(text).toContain('Supplied views: front, back, left.')
    await route.fulfill({ contentType: 'image/png', body: diagonals })
  })
  await page.getByRole('button', { name: 'Generate directions (1 request)' }).click()
  await acceptGenerated(page)

  // Without the right side and the back-right diagonal only the diagonal exports are offered.
  await expect(page.getByRole('button', { name: 'Download complete grid' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Download grid PNG' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Download direction PNGs (ZIP)' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Fine processing' })).toBeDisabled()
  const zip = await download(page, 'Download individual PNGs (ZIP)')
  expect(zip.name).toBe('diagonal-directions.zip')
  const archive = await JSZip.loadAsync(zip.bytes, { checkCRC32: true })
  expect(Object.keys(archive.files).sort()).toEqual(['backLeft.png', 'diagonal-directions.png', 'frontLeft.png', 'frontRight.png'])
  // Generated 6 px figures are scaled ×2 to the supplied 12 px height; supplied views keep their pixels.
  const full = await shownImage(page, 'Direction grid')
  const cell = (await pixels(page, full, [])).width / 3
  const values = await pixels(page, full, [[cell * 1.5, cell * 3 - 4], [cell / 2, cell * 2 - 4], [cell * 2.5, cell * 2 - 4], [cell / 2, cell - 4]])
  expect(values.values).toEqual([[10, 10, 200, 255], [200, 200, 10, 255], [0, 0, 0, 0], [...cellColor(0), 255]])
})

test('a fixed 128 px cell and an attached weapon with its own reference image', async ({ page }) => {
  const source = await png(page, { width: 8, height: 8, boxes: [{ x: 2, y: 1, w: 4, h: 6, color: SOURCE }] })
  await page.getByLabel('Choose character image').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: source })
  await expect(page.getByText('hero.png', { exact: true })).toBeVisible()
  // Auto stays the default; 128 px fixes the cell side.
  await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked()
  await page.getByText('128 px', { exact: true }).click()
  await expect(page.getByRole('radio', { name: '128 px' })).toBeChecked()
  await expect(page.getByText(/same square cell/)).toBeVisible()

  await page.getByLabel('Attach a weapon').check()
  await page.getByLabel('Weapon description').fill('a short bronze sword')
  await page.getByLabel('Choose weapon image (optional)').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not an image') })
  await expect(page.getByText('Could not read the weapon image.', { exact: false })).toBeVisible()
  const weapon = await png(page, { width: 6, height: 12, boxes: [{ x: 2, y: 0, w: 2, h: 12, color: [180, 120, 40] }] })
  await page.getByLabel('Choose weapon image (optional)').setInputFiles({ name: 'sword.png', mimeType: 'image/png', buffer: weapon })
  await expect(page.getByRole('img', { name: 'Attach a weapon' })).toBeVisible()
  await expect(page.getByText('Could not read the weapon image.', { exact: false })).toHaveCount(0)

  const generated = await png(page, sheet(3, 3, [0, 1, 2, 3, 5, 6, 7, 8]))
  let text = ''
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.includes(source)).toBe(true)
    expect(body.includes(weapon)).toBe(true)
    text = body.toString('latin1')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  await acceptGenerated(page)
  expect(text).toContain('filename="hero.png"')
  expect(text).toContain('filename="sword.png"')
  expect(text).toContain('Attached weapon: in every view the character carries a short bronze sword, in the same hand with the same grip, size and colours.')
  expect(text).toContain('Reference 2 shows only the weapon')
  expect(text).toContain('partly hidden behind the body in the back views')

  // Three 128 px cells; 6 px figures keep their pixels and stand on the cell floor above the 8 px padding.
  const grid = await download(page, 'Download grid PNG')
  const decoded = await pixels(page, grid.bytes, [[192, 128 + 128 - 8 - 3], [64, 128 - 8 - 3], [64, 128 - 8 + 1], [0, 0]])
  expect([decoded.width, decoded.height]).toEqual([384, 384])
  expect(decoded.values).toEqual([[...SOURCE, 255], [...cellColor(0), 255], [0, 0, 0, 0], [0, 0, 0, 0]])

  // Unticking the weapon sends neither the weapon lines nor its image.
  await page.getByLabel('Attach a weapon').uncheck()
  let plain = ''
  await page.unroute('**/api/image-agents/generate-with-reference')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.includes(weapon)).toBe(false)
    plain = body.toString('latin1')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  await acceptGenerated(page)
  expect(plain).not.toContain('Attached weapon')
})

test('fixed cells scale oversized views down together and set the complex-mode preview cell', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/lib/perfectDirections.ts'
    const directions: typeof import('../../src/lib/perfectDirections') = await import(path)
    const block = (width: number, height: number) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#c82828'
      ctx.fillRect(0, 0, width, height)
      return canvas
    }
    const pieces = [{ slot: 'front' as const, canvas: block(100, 300), group: 0, fixed: true }, { slot: 'back' as const, canvas: block(50, 150), group: 0, fixed: true }]
    const layout = directions.GRID_SLOTS
    const fixed = directions.assembleGrid(pieces, layout, 3, { pixel: true, cellSide: 128 })
    const auto = directions.assembleGrid(pieces, layout, 3, { pixel: true })
    const small = directions.assembleGrid([{ slot: 'front' as const, canvas: block(10, 20), group: 0, fixed: true }], layout, 3, { pixel: true, cellSide: 256 })
    const bounds = (canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let top = canvas.height, bottom = -1
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) if (data[(y * canvas.width + x) * 4 + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y) }
      return bottom - top + 1
    }
    return {
      fixed: [fixed.cellSide, fixed.canvas.width], auto: auto.cellSide, height: bounds(directions.directionCell(fixed, 'front')!),
      smallHeight: bounds(directions.directionCell(small, 'front')!), smallSide: small.cellSide,
    }
  })
  // 128 px cells keep 8 px padding, so the 300 px view is scaled to 112 px; automatic cells grow to 336 px instead.
  expect(result).toEqual({ fixed: [128, 384], auto: 336, height: 112, smallHeight: 20, smallSide: 256 })

  await page.getByText('Complex mode (fill 45° diagonals only)').click()
  const view = (color: Rgb) => png(page, { width: 16, height: 16, boxes: [{ x: 5, y: 4, w: 6, h: 12, color }] })
  await page.getByLabel('Front ↓').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: await view([10, 10, 200]) })
  await page.getByLabel('Back ↑').setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: await view([10, 200, 10]) })
  await page.getByLabel('Left ←').setInputFiles({ name: 'left.png', mimeType: 'image/png', buffer: await view([200, 200, 10]) })
  await expect(page.getByLabel('Attach a weapon')).toHaveCount(0)
  await page.getByText('256 px', { exact: true }).click()
  await page.getByRole('button', { name: 'Preview alignment' }).click()
  await expect(page.getByText(/^Each cell is 256×256\./)).toBeVisible()
})

test('the eight-direction pose guides draw their diagonal slots turned halfway, not as a leaning side or back view', async ({ page }) => {
  await page.goto('/')
  // A diagonal slot was drawn as the profile or the back view pushed a little forward, so nothing in the guide said "turned".
  const guides = await page.evaluate(async () => {
    const paths = ['/src/lib/perfectDirections.ts', '/src/lib/maxPoseGuide.ts']
    const [{ planPasses, renderDirectionPoseGuide }, { renderHd2dGridPoseGuide }] = await Promise.all(paths.map(path => import(path)))
    const size = 128
    /** What one cell of a guide shows: its eye pixels, how far the head reaches to the left more than to the right, the face at each edge of the head, and how far the feet pass the shins on each side. */
    const cells = async (file: File) => {
      const bitmap = await createImageBitmap(file)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      return (column: number, row: number) => {
        const { data } = ctx.getImageData(column * size, row * size, size, size)
        let eyes = 0, left = size, right = -1, faceLeft = 0, faceRight = 0
        const feet = { left: size, right: -1 }, shins = { left: size, right: -1 }
        const widen = (span: { left: number; right: number }, x: number) => { span.left = Math.min(span.left, x); span.right = Math.max(span.right, x) }
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4
          if (data[i + 3]! < 128) continue
          if (data[i]! <= 30 && data[i + 1]! <= 20) eyes++
          // The feet stand on a line 92% of the way down the cell.
          if (y >= size * 0.87) widen(feet, x)
          if (y >= size * 0.74 && y < size * 0.82) widen(shins, x)
          if (y >= size * 0.37) continue
          left = Math.min(left, x); right = Math.max(right, x)
          // The face is the mannequin's light gold; the back of a head is its darker gold. The shoulders start lower down.
          if (y >= size * 0.33) continue
          if (data[i]! > 220 && x < size * 0.38) faceLeft++
          if (data[i]! > 220 && x >= size * 0.62) faceRight++
        }
        return { eyes, nose: (size / 2 - left) - (right + 1 - size / 2), faceLeft, faceRight, toesLeft: shins.left - feet.left, toesRight: feet.right - shins.right }
      }
    }
    const [pass] = planPasses(8, false, false)
    const turnaround = await cells(await renderDirectionPoseGuide(pass))
    const slots = Object.fromEntries((pass.slots as (string | null)[]).flatMap((slot, index) => slot ? [[slot, turnaround(index % 3, Math.floor(index / 3))]] : []))
    // HD-2D sheets number their rows 0 = south, then clockwise through south-west, west, north-west, north and on to south-east.
    const names = ['front', 'frontLeft', 'left', 'backLeft', 'back', 'backRight', 'right', 'frontRight']
    const sheet = await cells(await renderHd2dGridPoseGuide(names.map((_, direction) => ({ action: 'idle', direction })), 2))
    // An attack was the row a diagonal changed most: it was the profile's swing with the body pushed forward.
    const attack = await cells(await renderHd2dGridPoseGuide([{ action: 'attack', direction: 1 }, { action: 'attack', direction: 2 }, { action: 'attack', direction: 7 }], 4))
    return {
      guides: { turnaround: slots, sheet: Object.fromEntries(names.map((name, row) => [name, sheet(0, row)])) },
      attackEyes: [0, 1, 2].map(row => attack(0, row).eyes),
    }
  })
  expect(guides.attackEyes[1]).toBeGreaterThan(0)
  expect(guides.attackEyes).toEqual([guides.attackEyes[1]! * 2, guides.attackEyes[1], guides.attackEyes[1]! * 2])
  for (const [name, guide] of Object.entries(guides.guides)) {
    // Toward the viewer: both eyes, as from the front, and a nose on the side the head is turned to.
    expect(guide.front!.eyes, name).toBeGreaterThan(0)
    expect(guide.left!.eyes, name).toBe(guide.front!.eyes / 2)
    expect(guide.frontLeft!.eyes, name).toBe(guide.front!.eyes)
    expect(guide.frontRight!.eyes, name).toBe(guide.front!.eyes)
    expect(guide.frontLeft!.nose, name).toBeGreaterThanOrEqual(4)
    expect(guide.frontRight!.nose, name).toBeLessThanOrEqual(-4)
    for (const straight of ['front', 'left', 'right', 'back']) expect(Math.abs(guide[straight]!.nose), `${name} ${straight}`).toBeLessThanOrEqual(1)
    // Away from the viewer: no eye, and a sliver of face at the edge of the head on the side it is turned to.
    for (const away of ['back', 'backLeft', 'backRight']) expect(guide[away]!.eyes, `${name} ${away}`).toBe(0)
    expect([guide.back!.faceLeft, guide.back!.faceRight], name).toEqual([0, 0])
    expect(guide.backLeft!.faceLeft, name).toBeGreaterThan(20)
    expect(guide.backLeft!.faceRight, name).toBe(0)
    expect(guide.backRight!.faceRight, name).toBeGreaterThan(20)
    expect(guide.backRight!.faceLeft, name).toBe(0)
    // The toes of a turned figure pass its shins on the side it faces, and only there; a straight view shows no toes.
    for (const turned of ['frontLeft', 'backLeft']) expect([guide[turned]!.toesLeft >= 6, guide[turned]!.toesRight <= 1], `${name} ${turned}`).toEqual([true, true])
    for (const turned of ['frontRight', 'backRight']) expect([guide[turned]!.toesRight >= 6, guide[turned]!.toesLeft <= 1], `${name} ${turned}`).toEqual([true, true])
    for (const straight of ['front', 'left', 'right', 'back']) expect(Math.max(Math.abs(guide[straight]!.toesLeft), Math.abs(guide[straight]!.toesRight)), `${name} ${straight}`).toBeLessThanOrEqual(1)
  }
})

test('a generated sheet is cut out cleanly: the fringe and the pockets of a coloured screen go, white details stay', async ({ page }) => {
  await page.goto('/')
  // Real sheets came back with a one-pixel blend of outline and backdrop around every figure, and with backdrop
  // showing between the legs and behind a strap; the border flood alone left both in the result.
  const cut = await page.evaluate(async () => {
    const path = '/src/lib/perfectDirections.ts'
    const { passPieces, planPasses } = await import(path)
    const CELL = 96, OUTLINE = [38, 26, 14], BODY = [180, 60, 60]
    const fill = (ctx: CanvasRenderingContext2D, colour: number[], alpha = 1) => { ctx.fillStyle = `rgb(${colour.join(' ')} / ${alpha})` }
    /** A 3×3 sheet: each cell holds an outlined figure with a blended fringe, a patch of backdrop inside it and a small white highlight. */
    const sheet = (backdrop: number[] | null, soft: boolean) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = CELL * 3
      const ctx = canvas.getContext('2d')!
      if (backdrop) { fill(ctx, backdrop); ctx.fillRect(0, 0, canvas.width, canvas.height) }
      const rim = (share: number) => (backdrop ?? OUTLINE).map((channel, index) => Math.round(channel * (1 - share) + OUTLINE[index]! * share))
      for (let index = 0; index < 9; index++) {
        const x = (index % 3) * CELL, y = Math.floor(index / 3) * CELL
        // The rim an anti-aliased outline leaves: half backdrop along the sides, mostly backdrop at the corners.
        fill(ctx, rim(0.25)); ctx.fillRect(x + 30, y + 14, 36, 72)
        fill(ctx, rim(0.5)); ctx.fillRect(x + 30, y + 15, 36, 70); ctx.fillRect(x + 31, y + 14, 34, 72)
        fill(ctx, OUTLINE); ctx.fillRect(x + 31, y + 15, 34, 70)
        fill(ctx, BODY); ctx.fillRect(x + 32, y + 16, 32, 68)
        if (backdrop) { fill(ctx, backdrop); ctx.fillRect(x + 44, y + 60, 6, 12) }
        fill(ctx, [255, 255, 255]); ctx.fillRect(x + 40, y + 30, 3, 3)
        // Soft light shading with no outline, as painted artwork has: it fades into the backdrop five levels a pixel.
        if (soft) for (let step = 0; step < 20; step++) { fill(ctx, [250 - step * 5, 250 - step * 5, 250 - step * 5]); ctx.fillRect(x + 10 + step, y + 20, 1, 6) }
        if (backdrop) continue
        // One soft pixel, as a sheet that came back cut out may hold.
        ctx.clearRect(x + 50, y + 40, 1, 1)
        fill(ctx, BODY, 0.4); ctx.fillRect(x + 50, y + 40, 1, 1)
      }
      return canvas
    }
    const measure = (backdrop: number[] | null, nonPixel = false) => {
      const pieces = passPieces(sheet(backdrop, nonPixel), planPasses(8, false, true)[0], 0, { keepBackground: false, nonPixel }) as { canvas: HTMLCanvasElement }[]
      const data = pieces.map(piece => piece.canvas.getContext('2d')!.getImageData(0, 0, CELL, CELL).data)
      const alpha = (x: number, y: number) => data.map(pixels => pixels[(y * CELL + x) * 4 + 3])
      const count = (test: (r: number, g: number, b: number) => boolean) => data.reduce((sum, pixels) => {
        let found = 0
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3]! > 0 && test(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)) found++
        return sum + found
      }, 0)
      return {
        pieces: pieces.length, fringe: [...new Set(alpha(30, 50))], corner: [...new Set(alpha(30, 14))], outline: [...new Set(alpha(31, 50))], body: [...new Set(alpha(36, 50))],
        pocket: [...new Set(alpha(46, 66))], highlight: [...new Set(alpha(41, 31))], soft: [...new Set(alpha(50, 40))],
        shading: [...new Set(alpha(20, 22))],
        green: count((r, g, b) => g > r + 40 && g > b + 40), pale: count((r, g, b) => Math.min(r, g, b) > 120 && Math.min(r, g, b) < 250),
      }
    }
    return {
      green: measure([0, 250, 5]), white: measure([255, 255, 255]), clear: measure(null),
      paintedGreen: measure([0, 250, 5], true), paintedWhite: measure([255, 255, 255], true),
    }
  })
  // On a green screen nothing of the screen is left: not the fringe, not the patch enclosed by the figure.
  expect(cut.green).toMatchObject({ pieces: 9, fringe: [0], corner: [0], outline: [255], body: [255], pocket: [0], highlight: [255], green: 0 })
  // On white the fringe goes as well, while a white highlight inside the figure stays: there a small enclosed patch
  // is as likely a detail of the drawing as a gap in it.
  expect(cut.white).toMatchObject({ pieces: 9, fringe: [0], corner: [0], outline: [255], body: [255], highlight: [255], pale: 0 })
  // A sheet that came back already cut out keeps every pixel as it is, soft ones included.
  expect(cut.clear).toMatchObject({ pieces: 9, fringe: [255], corner: [255], outline: [255], soft: [102] })
  // Artwork that is not pixel art loses a green screen the same way, shading untouched. On white it keeps the plain
  // cut-out: the cleaner follows soft light shading from a white backdrop well into a figure.
  expect(cut.paintedGreen).toMatchObject({ pieces: 9, fringe: [0], corner: [0], body: [255], pocket: [0], shading: [255], green: 0 })
  expect(cut.paintedWhite).toMatchObject({ pieces: 9, body: [255], shading: [255] })
})

test('a new finished-style turnaround asks for a green screen and for the proportions its mannequin guide shows', async ({ page }) => {
  await page.goto('/')
  const asked = await page.evaluate(async () => {
    const path = '/src/lib/perfectDirections.ts'
    const { DEFAULT_DIRECTION_OPTIONS, directionPrompt, planPasses } = await import(path)
    const pass = planPasses(8, false, true)[0]
    return { colour: DEFAULT_DIRECTION_OPTIONS.backgroundColor as string, prompt: directionPrompt({ options: { ...DEFAULT_DIRECTION_OPTIONS, finishedStyle: true }, pass, hasReference: false }) as string }
  })
  // A green screen is a colour the cut-out can tell from the character, pockets inside the figure included.
  expect(asked.colour).toBe('#00ff00')
  expect(asked.prompt).toContain('Fill the whole background with flat #00ff00, with no gradient, floor, shadow, texture or scenery.')
  // The text used to ask for four heads while the attached guide shows the suite's 2.8-head chibi; drawn sheets then
  // followed one or the other. The text now states the guide's proportions, in the words the other studios use.
  expect(asked.prompt).not.toContain('four heads')
  expect(asked.prompt).toContain('House style: a compact game character, full body, relaxed standing pose')
  expect(asked.prompt).toContain('~2.8-head heroic chibi RPG proportions')
  expect(asked.prompt).toContain('crisp 1×2px dark RPG pixel eyes')
})

test('the backdrop starts on a green screen and says what a coloured screen is for', async ({ page }) => {
  await expect(page.getByLabel('Background color')).toHaveValue('#00ff00')
  const hint = page.getByText('Pick a colour the character does not wear. On a coloured screen such as green, gaps inside the figure are cut out too; on white, grey or black, small ones stay.')
  await expect(hint).toBeVisible()
  // With the background kept nothing is cut out; the colour then fills the grid around the user's own image.
  await page.getByText('Keep background (no cutout)').click()
  await expect(hint).toHaveCount(0)
  await expect(page.getByText('Nothing is cut out: the sheet is drawn on this colour and the grid is filled with it. With your own image in the centre, match it to that image’s background.')).toBeVisible()
})
