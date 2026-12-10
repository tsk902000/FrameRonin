import { expect, test, type Page } from '@playwright/test'

/** Frames per row in the Max+2 layout. */
const MAX2_ROWS = [9, 8, 10, 8, 8, 6, 3, 6, 6, 6, 6, 6, 6, 6]

interface SheetOptions { width: number; height: number; rows: number[]; checker?: boolean; grid?: boolean; transparent?: boolean }

/** A synthetic 10×14 model output: one outlined sprite per frame, coloured by source row, on white, a checkerboard or nothing. */
function drawSheet(page: Page, options: SheetOptions): Promise<string> {
  return page.evaluate(({ width, height, rows, checker, grid, transparent }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const cellW = width / 10, cellH = height / 14
    if (!transparent) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#cbcbcb'
      if (checker) for (let y = 0; y < height; y += 25) for (let x = ((y / 25) % 2) * 25; x < width; x += 50) ctx.fillRect(x, y, 25, 25)
    }
    if (grid) {
      ctx.fillStyle = '#444444'
      for (let k = 1; k < 10; k++) ctx.fillRect(Math.round(k * cellW) - 1, 0, 2, height)
      for (let k = 1; k < 14; k++) ctx.fillRect(0, Math.round(k * cellH) - 1, width, 2)
    }
    rows.forEach((count, row) => {
      for (let column = 0; column < count; column++) {
        const x = Math.round(column * cellW + cellW * 0.36), y = Math.round(row * cellH + cellH * 0.12)
        const w = Math.round(cellW * 0.28), h = Math.round(cellH * 0.76)
        ctx.fillStyle = '#141414'
        ctx.fillRect(x, y, w, h)
        ctx.fillStyle = `hsl(${row * 26}, 70%, 50%)`
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]!
  }, options)
}

/** Cleans a sheet in the page; returns drawn cells per row, the colour inside each row's first sprite and the report. */
function cleanSheet(page: Page, b64: string) {
  return page.evaluate(async (b64) => {
    const path = '/src/lib/maxSheetClean.ts'
    const { cleanMaxSheet } = await import(path)
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const read = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = read.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const source = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const { image, report } = await cleanMaxSheet(source, 10, 14)
    const alpha = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3]
    const drawn = (row: number, column: number) => {
      for (let y = row * 64; y < row * 64 + 64; y++) for (let x = column * 64; x < column * 64 + 64; x++) if (alpha(x, y)) return true
      return false
    }
    const filled = Array.from({ length: 14 }, (_, row) => Array.from({ length: 10 }, (_, column) => drawn(row, column)).filter(Boolean).length)
    const centre = Array.from({ length: 14 }, (_, row) => {
      const i = ((row * 64 + 35) * image.width + 32) * 4
      return image.data[i + 3] ? [image.data[i], image.data[i + 1], image.data[i + 2]] : null
    })
    const same = image.width === source.width && image.height === source.height && image.data.every((v: number, i: number) => v === source.data[i])
    return { filled, centre, report, corner: alpha(0, 0), same }
  }, b64)
}

/** RGB of the sprite fill drawn for each source row. */
function rowColours(page: Page): Promise<number[][]> {
  return page.evaluate(() => Array.from({ length: 14 }, (_, row) => {
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!
    ctx.fillStyle = `hsl(${row * 26}, 70%, 50%)`
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
  }))
}

test('auto clean removes a white background and puts pose rows back after the model skips a row', async ({ page }) => {
  await page.goto('/')
  // The model left row 3 empty, drew every later action one row lower and dropped the last 6-frame row.
  const shifted = [9, 8, 0, 10, 8, 8, 6, 3, 6, 6, 6, 6, 6, 6]
  const result = await cleanSheet(page, await drawSheet(page, { width: 1000, height: 1400, rows: shifted }))
  expect(result.report.background).toEqual(['#ffffff'])
  expect(result.corner).toBe(0)
  expect(result.filled).toEqual([9, 8, 10, 8, 8, 6, 3, 0, 6, 6, 6, 6, 6, 6])
  expect(result.report.movedRows).toBe(5)
  expect(result.report.missing).toEqual([{ name: '弓箭准备', row: 8 }])
  // Each layout row now holds the sprites drawn on this source row (null: nothing placed).
  const source = [0, 1, 3, 4, 5, 6, 7, null, 8, 9, 10, 11, 12, 13]
  const colours = await rowColours(page)
  source.forEach((from, row) => {
    if (from === null) expect(result.centre[row]).toBeNull()
    else result.centre[row]!.forEach((value, channel) => expect(Math.abs(value - colours[from]![channel]!)).toBeLessThanOrEqual(12))
  })
})

test('auto clean removes a checkerboard and drawn grid lines and leaves a correct layout in place', async ({ page }) => {
  await page.goto('/')
  const result = await cleanSheet(page, await drawSheet(page, { width: 1000, height: 1400, rows: MAX2_ROWS, checker: true, grid: true }))
  expect(result.report.background).toHaveLength(2)
  expect(result.report.movedRows).toBe(0)
  expect(result.report.missing).toEqual([])
  expect(result.report.short).toEqual([])
  // Cells past each row's last frame stay empty: no grid line or checker square survives.
  expect(result.filled).toEqual(MAX2_ROWS)
})

test('auto clean keeps a correct 640×896 transparent sheet pixel for pixel', async ({ page }) => {
  await page.goto('/')
  const result = await cleanSheet(page, await drawSheet(page, { width: 640, height: 896, rows: MAX2_ROWS, transparent: true }))
  expect(result.report.background).toBe('alpha')
  expect(result.same).toBe(true)
})

test('the animation preview skips empty cells and leaves out clips with no frame', async ({ page }) => {
  await page.goto('/')
  const clips = await page.evaluate(async () => {
    const path = '/src/components/maxViewer/maxViewerUtils.ts'
    const { withoutBlankFrames } = await import(path)
    const image = new ImageData(192, 64)
    for (let y = 20; y < 40; y++) for (let x = 20; x < 30; x++) image.data.set([200, 40, 40, 255], (y * 192 + x) * 4)
    // A flat white cell counts as empty too.
    for (let y = 0; y < 64; y++) for (let x = 128; x < 192; x++) image.data.set([255, 255, 255, 255], (y * 192 + x) * 4)
    const cell = (column: number) => ({ x: column * 64, y: 0, width: 64, height: 64 })
    return withoutBlankFrames([{ label: 'walk', frames: [cell(0), cell(1), cell(2)] }, { label: 'idle', frames: [cell(1), cell(2)] }], image)
  })
  expect(clips).toEqual([{ label: 'walk', frames: [{ x: 0, y: 0, width: 64, height: 64 }] }])
})

test('a generated Max+2 sheet is cleaned on use and the page says what moved and what is missing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/')
  const shifted = Buffer.from(await drawSheet(page, { width: 1000, height: 1400, rows: [9, 8, 0, 10, 8, 8, 6, 3, 6, 6, 6, 6, 6, 6] }), 'base64')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate**', route => route.fulfill({ contentType: 'image/png', body: shifted }))
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+2 (640×896)', { exact: true }).last().click()
  await expect(page.getByLabel(/Auto clean generated sheets/)).toBeChecked()
  await page.getByLabel('Character description').fill('Fire mage')
  await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Generate sheet' })
  await dialog.getByLabel('Local connection token').fill('fixture-max-clean-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(dialog).toBeHidden()
  const summary = page.locator('[data-max-clean]')
  await expect(summary).toContainText('Removed the background (#ffffff).')
  await expect(summary).toContainText('Moved 5 pose rows back to the layout row.')
  await expect(summary).toContainText('Not drawn by the model: 弓箭准备 (row 8).')
})

test('a JPEG green-screen sheet loses its drawn grid lines and green fringe, and every frame keeps its size', async ({ page }) => {
  await page.goto('/')
  // Like an Antigravity batch: 4×3 cells of 200 px on #00ff00, black grid lines that JPEG turns dark green, and a
  // light green fringe around each sprite. Line 1 holds a 4-frame action, lines 2 and 3 one 6-frame action.
  const frames = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 800, 600)
    ctx.fillStyle = '#000000'
    for (let k = 1; k < 4; k++) ctx.fillRect(k * 200 - 1, 0, 3, 600)
    for (let k = 1; k < 3; k++) ctx.fillRect(0, k * 200 - 1, 800, 3)
    const counts = [4, 4, 2]
    counts.forEach((count, line) => {
      for (let column = 0; column < count; column++) {
        const x = column * 200 + 70, y = line * 200 + 30
        ctx.fillStyle = '#88e060'
        ctx.fillRect(x - 3, y - 3, 66, 156)
        ctx.fillStyle = '#1a1a2e'
        ctx.fillRect(x, y, 60, 150)
        ctx.fillStyle = '#2b4bb0'
        ctx.fillRect(x + 3, y + 3, 54, 144)
      }
    })
    const jpeg = await (await fetch(canvas.toDataURL('image/jpeg', 0.85))).blob()
    const bitmap = await createImageBitmap(jpeg)
    const read = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = read.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const source = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const path = '/src/lib/maxSheetClean.ts'
    const { cleanSpriteGrid } = await import(path)
    const { image } = await cleanSpriteGrid(source, {
      columns: 4, cell: 96, scale: 'cells', lines: counts,
      rows: [{ lines: [0], expected: 4, packed: true, clips: ['channel'] }, { lines: [1, 2], expected: 6, packed: true, clips: ['charge'] }],
    })
    const cells = []
    for (let row = 0; row < 2; row++) for (let column = 0; column < 6; column++) {
      let x0 = 96, y0 = 96, x1 = -1, y1 = -1, green = 0
      for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
        const i = ((row * 96 + y) * image.width + column * 96 + x) * 4
        if (!image.data[i + 3]) continue
        const [r, g, b] = [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!]
        if (g > r + 40 && g > b + 40) green++
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      }
      cells.push(x1 < 0 ? null : { width: x1 - x0 + 1, height: y1 - y0 + 1, green })
    }
    return cells
  })
  const drawn = frames.filter(Boolean)
  expect(drawn).toHaveLength(10)
  expect(frames.slice(4, 6)).toEqual([null, null])
  // 60×150 sprites at the 0.48 cell scale: about 29×72 px. A grid line left in a cell would stretch its box to the
  // cell edge, and a frame shrunk to fit a line would come out shorter than the others.
  for (const frame of drawn) {
    expect(frame!.width).toBeLessThanOrEqual(32)
    expect(frame!.height).toBeGreaterThanOrEqual(70)
    expect(frame!.height).toBeLessThanOrEqual(75)
    expect(frame!.green).toBe(0)
  }
})

/**
 * Cleans one line of four equal sprites of the given height in a 200-pixel cell and returns the top and bottom row of
 * each frame's body in its 96-pixel cell. The frame numbered `dust` has a puff of dust drawn under its feet.
 */
function cleanLifted(page: Page, height: number, lifts: number[], dust = -1) {
  return page.evaluate(async ({ height, lifts, dust }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 200
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 800, 200)
    for (let column = 0; column < 4; column++) {
      ctx.fillStyle = '#1a1a2e'
      ctx.fillRect(column * 200 + 70, 190 - height, 60, height)
      if (column === dust) ctx.fillRect(column * 200 + 70, 193, 20, 6)
    }
    const path = '/src/lib/maxSheetClean.ts'
    const { cleanSpriteGrid } = await import(path)
    const { image } = await cleanSpriteGrid(ctx.getImageData(0, 0, 800, 200), {
      columns: 4, cell: 96, scale: 'cells', lines: [4], rows: [{ lines: [0], expected: 4, packed: true, clips: ['jump'], lifts }],
    })
    return Array.from({ length: 4 }, (_, column) => {
      const filled = Array.from({ length: 96 }, (_, y) => y).filter(y => image.data[(y * image.width + column * 96 + 48) * 4 + 3])
      return { top: filled[0]!, bottom: filled[filled.length - 1]! }
    })
  }, { height, lifts, dust })
}

test('a row can say how far each frame is above the ground: a jump keeps its height instead of standing on the baseline', async ({ page }) => {
  await page.goto('/')
  // Sprites 150 px tall in a 200 px cell come out 72 px tall, with room above them.
  const grounded = await cleanLifted(page, 150, [])
  expect(grounded.map(frame => frame.bottom)).toEqual([92, 92, 92, 92])
  const jump = await cleanLifted(page, 150, [0, 3, 12, 0])
  expect(jump.map(frame => frame.bottom)).toEqual([92, 89, 80, 92])
  expect(jump.map(frame => frame.bottom - frame.top)).toEqual(grounded.map(frame => frame.bottom - frame.top))
})

test('a row too tall to lift in full is lowered as a whole: its frames keep their steps and none is cut off at the top', async ({ page }) => {
  await page.goto('/')
  // Sprites 180 px tall come out about 86 px tall: seven pixels of room, and the hover asks for up to twelve.
  const grounded = await cleanLifted(page, 180, [])
  const hover = await cleanLifted(page, 180, [8, 12, 10, 12])
  expect(Math.min(...hover.map(frame => frame.top))).toBe(0)
  expect(hover.map(frame => frame.bottom - frame.top)).toEqual(grounded.map(frame => frame.bottom - frame.top))
  expect(hover.map(frame => hover[0]!.bottom - frame.bottom)).toEqual([0, 4, 2, 4])
  expect(hover[0]!.bottom).toBeLessThan(grounded[0]!.bottom)
  // Lowered by five pixels, a frame that asked for two stands on the ground and no lower.
  const low = await cleanLifted(page, 180, [2, 12, 10, 12])
  expect(low.map(frame => grounded[0]!.bottom - frame.bottom)).toEqual([0, 7, 5, 7])
})

test('dust under the feet of a frame in the air takes no room from its lift', async ({ page }) => {
  await page.goto('/')
  // The body is 72 pixels tall and has room to rise twenty; measured with the dust under it, it would seem too tall.
  const jump = await cleanLifted(page, 150, [0, 20, 0, 0], 1)
  expect(jump.map(frame => frame.bottom)).toEqual([92, 72, 92, 92])
})

/**
 * Cleans one line of four sprites, each with a small hole of the background colour (like the gap between a staff and
 * the body); returns per frame the clear pixels inside the sprite's box and the opaque pixels of the hole colour.
 */
function cleanHoles(page: Page, background: string, hole = 12, fill = background) {
  return page.evaluate(async ({ background, hole, fill }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 200
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = background
    ctx.fillRect(0, 0, 800, 200)
    for (let column = 0; column < 4; column++) {
      const x = column * 200 + 70, y = 30
      ctx.fillStyle = '#1a1a2e'
      ctx.fillRect(x, y, 60, 150)
      ctx.fillStyle = '#2b4bb0'
      ctx.fillRect(x + 3, y + 3, 54, 144)
      ctx.fillStyle = fill
      ctx.fillRect(x + 24, y + 40, hole, hole)
    }
    const read = canvas.getContext('2d')!.getImageData(0, 0, 800, 200)
    const path = '/src/lib/maxSheetClean.ts'
    const { cleanSpriteGrid } = await import(path)
    const { image } = await cleanSpriteGrid(read, {
      columns: 4, cell: 96, scale: 'cells', lines: [4], rows: [{ lines: [0], expected: 4, packed: true, clips: ['idle'] }],
    })
    const key = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16))
    return Array.from({ length: 4 }, (_, column) => {
      let x0 = 96, y0 = 96, x1 = -1, y1 = -1
      const alpha = (x: number, y: number) => image.data[(y * image.width + column * 96 + x) * 4 + 3]!
      for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (alpha(x, y)) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      }
      let clear = 0, keyed = 0
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = (y * image.width + column * 96 + x) * 4
        const [r, g, b] = [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!]
        if (!image.data[i + 3]) clear++
        else if (key.every((value, channel) => Math.abs(image.data[i + channel]! - value) <= 40) ||
          (background === '#00ff00' && g > r + 60 && g > b + 60)) keyed++
      }
      return { clear, keyed }
    })
  }, { background, hole, fill })
}

test('a small hole of a green-screen colour inside a sprite is cleared, while a white hole on white stays', async ({ page }) => {
  await page.goto('/')
  // On a coloured screen the colour never belongs to the character, so even a hole far under 2% of the cell goes.
  for (const frame of await cleanHoles(page, '#00ff00')) {
    expect(frame.clear).toBeGreaterThanOrEqual(16)
    expect(frame.keyed).toBe(0)
  }
  // On white, a small white area inside a sprite is more likely an eye or a highlight, so it is kept.
  for (const frame of await cleanHoles(page, '#ffffff')) expect(frame.clear).toBe(0)
})

test('a tiny JPEG-blurred gap of green screen is cleared, a larger area of that green stays', async ({ page }) => {
  await page.goto('/')
  // Like the gap between a hand and a sword grip in an Antigravity JPEG: a few pixels JPEG pulled away from the exact
  // screen colour (#28dc28 is about 66 away from #00ff00). No green may survive.
  for (const frame of await cleanHoles(page, '#00ff00', 4, '#28dc28')) expect(frame.keyed).toBe(0)
  // The same colour over a larger area is more likely an effect drawn in green; it keeps its body.
  for (const frame of await cleanHoles(page, '#00ff00', 30, '#28dc28')) expect(frame.clear).toBeLessThan(20)
})
