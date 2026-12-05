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
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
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
  await page.route('**/api/image-agents/generate', async route => {
    prompts.push(route.request().postDataJSON().prompt)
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
