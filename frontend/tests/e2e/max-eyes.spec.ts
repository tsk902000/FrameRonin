import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

type Rgba = number[]

/**
 * Synthetic Max+1 sheet (384 × 832, transparent): one hard-edged chibi per standard clip cell, shifted -3…3 px per
 * cell. Cell 1,0 also raises a thin sword above the head, cell 1,1 a thick hammer off to the side, and the lying
 * pose (倒地, cell 4,3) is a flat body with no neck. Returns the PNG and each figure's body x (cell-local).
 */
async function chibiSheet(page: Page): Promise<{ png: Buffer; bodies: Record<string, number> }> {
  const result = await page.evaluate(async () => {
    const path = '/src/lib/maxEyes.ts'
    const lib: typeof import('../../src/lib/maxEyes') = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    const bodies: Record<string, number> = {}
    const disc = (cx: number, cy: number, r: number) => {
      for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r - y * y)); ctx.fillRect(cx - half, cy + y, 2 * half + 1, 1) }
    }
    const stick = (x0: number, y0: number, x1: number, y1: number) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
      for (let i = 0; i <= steps; i++) ctx.fillRect(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps), 2, 1)
    }
    for (const clip of lib.maxEyeClips(384, 832)!) for (let i = 0; i < clip.count; i++) {
      const row = clip.row, column = clip.column + i, left = column * 64, top = row * 64
      const bx = left + 32 + ((row * 5 + column * 3) % 7) - 3
      bodies[`${row},${column}`] = bx - left
      if (row === 4 && column === 3) { ctx.fillStyle = '#5a6b8c'; ctx.fillRect(left + 10, top + 52, 44, 10); continue }
      ctx.fillStyle = '#5a6b8c'
      ctx.fillRect(bx - 7, top + 39, 15, 13)
      ctx.fillRect(bx - 6, top + 52, 4, 11)
      ctx.fillRect(bx + 3, top + 52, 4, 11)
      ctx.fillRect(bx - 10, top + 40, 3, 10)
      ctx.fillRect(bx + 8, top + 40, 3, 10)
      ctx.fillStyle = '#f1c27d'
      ctx.fillRect(bx - 2, top + 36, 5, 3)
      disc(bx, top + 25, 11)
      ctx.fillStyle = '#b8c0c8'
      if (row === 1 && column === 0) stick(bx + 9, top + 40, bx + 15, top + 1)
      if (row === 1 && column === 1) { stick(bx - 9, top + 40, bx - 24, top + 7); ctx.fillRect(bx - 29, top, 10, 8) }
    }
    return { png: canvas.toDataURL('image/png').split(',')[1], bodies }
  })
  return { png: Buffer.from(result.png, 'base64'), bodies: result.bodies }
}

test('eye anchors come from the action map facing and the topmost solid blob of each cell', async ({ page }) => {
  await page.goto('/')
  const { png, bodies } = await chibiSheet(page)
  const report = await page.evaluate(async encoded => {
    const path = '/src/lib/maxEyes.ts'
    const lib: typeof import('../../src/lib/maxEyes') = await import(path)
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const clips = lib.maxEyeClips(384, 832)!
    const heads = lib.detectMaxHeads(image, clips)
    const base = { style: lib.DEFAULT_EYE_STYLE, nudge: { dx: 0, dy: 0 }, facings: {}, cells: {} }
    const plans = lib.planEyes(clips, heads, base)
    const painted = lib.applyEyes(image, plans, base)
    const nudged = lib.applyEyes(image, lib.planEyes(clips, heads, { ...base, cells: { '10,1': { dx: 2, dy: 0 } } }), base)
    const lifted = lib.applyEyes(image, plans, { ...base, nudge: { dx: 0, dy: -25 } })
    const pixel = (data: ImageData, x: number, y: number) => Array.from(data.data.subarray((y * data.width + x) * 4, (y * data.width + x) * 4 + 4))
    const stamps = (key: string, cells = base.cells) => {
      const plan = lib.planEyes(clips, heads, { ...base, cells }).find(item => item.key === key)!
      return lib.eyeStamps(plan, base.style, base.nudge).map(stamp => [stamp.x, stamp.y])
    }
    // Row 12 is the walk-up (back) row: it must come out unchanged.
    const backRow = (data: ImageData) => data.data.subarray(12 * 64 * 384 * 4, 13 * 64 * 384 * 4)
    const originalBack = backRow(image), paintedBack = backRow(painted.image)
    return {
      heads: Object.fromEntries([...heads.entries()]),
      plans: plans.map(plan => ({ key: plan.key, facing: plan.facing, closed: plan.closed, enabled: plan.enabled })),
      paintedCount: painted.painted, liftedCount: lifted.painted,
      front: stamps('10,1').map(([x, y]) => ({ at: [x, y], before: pixel(image, x, y), after: pixel(painted.image, x, y) })),
      nudgedFront: stamps('10,1', { '10,1': { dx: 2, dy: 0 } }).map(([x, y]) => pixel(nudged.image, x, y)),
      side: stamps('11,0'), closed: stamps('2,2'), threeQuarter: stamps('5,0'),
      backUnchanged: originalBack.every((value, i) => value === paintedBack[i]),
    }
  }, png.toString('base64'))

  // Heads sit at the drawn disc (x ±11 around the body, rows 14–36) even under a raised sword or a hammer.
  for (const key of ['10,1', '1,0', '1,1', '2,2', '11,0']) {
    const head = report.heads[key]!
    const body = bodies[key]
    expect(head.confident, key).toBe(true)
    expect(Math.abs(head.left - (body - 11)), key).toBeLessThanOrEqual(2)
    expect(Math.abs(head.left + head.width - 1 - (body + 11)), key).toBeLessThanOrEqual(2)
    expect(Math.abs(head.top - 14), key).toBeLessThanOrEqual(2)
    expect(Math.abs(head.top + head.height - 1 - 36), key).toBeLessThanOrEqual(3)
  }
  expect(report.heads['4,3']!.confident).toBe(false)
  expect(report.heads['4,4']).toBeUndefined()
  const plan = (key: string) => report.plans.find(item => item.key === key)!
  expect(plan('10,1')).toMatchObject({ facing: 'front', enabled: true, closed: false })
  expect(plan('11,0')).toMatchObject({ facing: 'side', enabled: true })
  expect(plan('12,0')).toMatchObject({ facing: 'back', enabled: false })
  expect(plan('2,2')).toMatchObject({ facing: 'front', closed: true })
  expect(plan('5,0')).toMatchObject({ facing: 'threeQuarter', enabled: true })
  expect(plan('4,3')).toMatchObject({ enabled: false })

  // Front: two 1 × 2 eyes inside the head, painted in the eye colour; nudging the cell moves them 2 px right.
  expect(report.front).toHaveLength(4)
  for (const { at, before, after } of report.front) {
    expect(before).toEqual([0xf1, 0xc2, 0x7d, 255])
    expect(after).toEqual([0x1f, 0x1a, 0x2e, 255])
    expect(at[1] - 10 * 64).toBeGreaterThanOrEqual(22)
    expect(at[1] - 10 * 64).toBeLessThanOrEqual(30)
  }
  const xs = [...new Set(report.front.map(item => item.at[0] - 64))].sort((a, b) => a - b)
  expect(xs).toHaveLength(2)
  expect(xs[0]).toBeLessThan(bodies['10,1'])
  expect(xs[1]).toBeGreaterThan(bodies['10,1'])
  expect(report.nudgedFront.every(rgba => rgba.join() === '31,26,46,255')).toBe(true)
  // Profile: one eye on the left of the head; closed eyes: one 2-px line per eye; 3/4: two eyes shifted left.
  expect(report.side).toHaveLength(2)
  expect(report.side[0][0]).toBeLessThan(bodies['11,0'] - 3)
  expect(new Set(report.closed.map(([, y]) => y)).size).toBe(1)
  expect(report.closed).toHaveLength(4)
  const quarter = report.threeQuarter.map(([x]) => x - 0)
  expect((Math.min(...quarter) + Math.max(...quarter)) / 2).toBeLessThan(bodies['5,0'])
  expect(report.backUnchanged).toBe(true)
  // Eyes never land on transparent pixels: lifting every eye 25 px above the heads paints almost nothing.
  expect(report.liftedCount).toBeLessThan(report.paintedCount / 4)
})

test('a weapon head raised over the figure is not taken for the head', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const path = '/src/lib/maxEyes.ts'
    const lib: typeof import('../../src/lib/maxEyes') = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = 4 * 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const disc = (cx: number, cy: number, r: number) => {
      for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r - y * y)); ctx.fillRect(cx - half, cy + y, 2 * half + 1, 1) }
    }
    const stick = (x0: number, y0: number, x1: number, y1: number) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
      for (let i = 0; i <= steps; i++) ctx.fillRect(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps), 2, 1)
    }
    // Same chibi as the sheet above (head disc r 11 at row 25, body x 32), with a 2 px handle raised overhead.
    const figure = (cell: number, neck: number, weapon?: { tip: [number, number]; head: [number, number, number, number] }) => {
      const bx = cell * 64 + 32
      ctx.fillStyle = '#5a6b8c'
      ctx.fillRect(bx - 7, 39, 15, 13)
      ctx.fillRect(bx - 6, 52, 4, 11)
      ctx.fillRect(bx + 3, 52, 4, 11)
      ctx.fillRect(bx - 10, 40, 3, 10)
      ctx.fillRect(bx + 8, 40, 3, 10)
      ctx.fillStyle = '#f1c27d'
      ctx.fillRect(bx - Math.floor(neck / 2), 36, neck, 3)
      disc(bx, 25, 11)
      if (!weapon) return
      ctx.fillStyle = '#b8c0c8'
      stick(bx + 9, 40, bx + weapon.tip[0], weapon.tip[1])
      const [x, y, w, h] = weapon.head
      ctx.fillRect(bx + x, y, w, h)
    }
    figure(0, 5, { tip: [1, 6], head: [-6, 0, 14, 9] })
    figure(1, 5, { tip: [3, 4], head: [-1, 2, 9, 10] })
    figure(2, 5, { tip: [1, 8], head: [-9, 0, 19, 13] })
    figure(3, 3)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return [0, 1, 2, 3].map(cell => lib.detectHead(image, cell * 64, 0)!)
  })
  const [hammer, axe, giant, thinNeck] = report
  // The real head (x 21-43, rows 14-36) wins over a raised hammer or axe head; the cell is still unclear by default.
  for (const head of [hammer, axe]) {
    expect(Math.abs(head.left - 21)).toBeLessThanOrEqual(2)
    expect(Math.abs(head.left + head.width - 1 - 43)).toBeLessThanOrEqual(2)
    expect(Math.abs(head.top - 14)).toBeLessThanOrEqual(2)
    expect(Math.abs(head.top + head.height - 1 - 36)).toBeLessThanOrEqual(3)
    expect(head.confident).toBe(false)
  }
  // A weapon head big enough to pass for a head is never trusted.
  expect(giant.confident).toBe(false)
  // A head that the erosion cuts free from the torso (3 px neck) is still found with confidence.
  expect(thinNeck.confident).toBe(true)
  expect(Math.abs(thinNeck.left - 21)).toBeLessThanOrEqual(2)
  expect(Math.abs(thinNeck.top - 14)).toBeLessThanOrEqual(2)
  expect(Math.abs(thinNeck.top + thinNeck.height - 1 - 36)).toBeLessThanOrEqual(3)
})

async function decode(page: Page, png: Buffer, points: number[][]): Promise<Rgba[]> {
  return page.evaluate(async ([encoded, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return (list as number[][]).map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, [png.toString('base64'), points] as const)
}

test('Max viewer adds eyes with a per-cell nudge, saves them to the result and undoes them', async ({ page }) => {
  test.setTimeout(120000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const { png, bodies } = await chibiSheet(page)
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  await page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input').setInputFiles({ name: 'chibi.png', mimeType: 'image/png', buffer: png })
  const viewer = page.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · chibi.png')
  const panel = viewer.getByTestId('max-eyes-panel')
  await panel.getByText('Add eyes', { exact: true }).click()
  await expect(panel.getByText(/^Eyes in \d+ of \d+ cells · 1 unclear heads$/)).toBeVisible()

  // Pick the walk-down cell 10,1 on the canvas at 50 % zoom, then nudge its eyes 2 px right.
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('50%').click()
  const fold = page.locator('.image-stash-panel').getByRole('button', { name: 'Collapse' })
  if (await fold.isVisible()) await fold.click()
  await viewer.getByTestId('max-viewer-area').evaluate(element => { element.scrollTo(0, 0); element.scrollIntoView({ block: 'center' }) })
  const box = (await viewer.getByLabel('chibi.png', { exact: true }).boundingBox())!
  await page.mouse.click(box.x + (64 + 32) / 2, box.y + (10 * 64 + 20) / 2)
  const cell = panel.getByTestId('max-eyes-cell')
  await expect(cell.getByText('Cell 10,1 · 行走 · 朝下 · Front (two eyes)')).toBeVisible()
  await expect(cell.getByText('Head found')).toBeVisible()
  await cell.getByRole('button', { name: 'Move cell eyes right' }).click()
  await cell.getByRole('button', { name: 'Move cell eyes right' }).click()
  await expect(cell.getByText('2, 0')).toBeVisible()
  // Facing override per action: walk-up (back) gets no eyes until switched.
  await panel.getByText('Facing per action').click()
  await panel.getByLabel('Facing per action: 行走 · 朝下').selectOption('side')
  await panel.getByLabel('Facing per action: 行走 · 朝下').selectOption('front')

  const atlas = page.getByRole('link', { name: 'Download atlas PNG' })
  const before = await atlas.getAttribute('href')
  await panel.getByRole('button', { name: 'Apply eyes' }).click()
  await expect(panel.getByRole('status')).toHaveText(/^Eyes added: \d+ pixels$/)
  await expect(atlas).not.toHaveAttribute('href', before!)
  const saving = page.waitForEvent('download')
  await atlas.click()
  const edited = await readFile(await (await saving).path())
  // Expected eye columns from the same detector the viewer used, plus the 2 px nudge on cell 10,1.
  const expected = await page.evaluate(async ([encoded]) => {
    const path = '/src/lib/maxEyes.ts'
    const lib: typeof import('../../src/lib/maxEyes') = await import(path)
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const clips = lib.maxEyeClips(384, 832)!
    const plans = lib.planEyes(clips, lib.detectMaxHeads(image, clips), { style: lib.DEFAULT_EYE_STYLE, nudge: { dx: 0, dy: 0 }, facings: {}, cells: { '10,1': { dx: 2, dy: 0 } } })
    const stamps = (key: string) => lib.eyeStamps(plans.find(plan => plan.key === key)!, lib.DEFAULT_EYE_STYLE, { dx: 0, dy: 0 }).map(stamp => [stamp.x, stamp.y])
    return { nudged: stamps('10,1'), plain: stamps('10,2') }
  }, [png.toString('base64')] as const)
  const eye = [0x1f, 0x1a, 0x2e, 255]
  expect(await decode(page, edited, expected.nudged)).toEqual(expected.nudged.map(() => eye))
  expect(await decode(page, edited, expected.plain)).toEqual(expected.plain.map(() => eye))
  // The un-nudged position of cell 10,1 keeps skin where the nudge moved the eye away from.
  const vacated = expected.nudged.map(([x, y]) => [x - 2, y]).filter(([x, y]) => !expected.nudged.some(([nx, ny]) => nx === x && ny === y))
  expect(await decode(page, edited, vacated)).toEqual(vacated.map(() => [0xf1, 0xc2, 0x7d, 255]))
  expect(bodies['10,1']).toBeGreaterThan(0)

  const applied = await atlas.getAttribute('href')
  await panel.getByRole('button', { name: 'Undo (1)' }).click()
  await expect(atlas).not.toHaveAttribute('href', applied!)
  const undone = page.waitForEvent('download')
  await atlas.click()
  const restored = await readFile(await (await undone).path())
  expect(await decode(page, restored, expected.nudged)).toEqual(expected.nudged.map(() => [0xf1, 0xc2, 0x7d, 255]))
})
