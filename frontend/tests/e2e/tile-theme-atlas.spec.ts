import { expect, test, type Page, type Request } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/** RGB within a tolerance (the reference carries a little texture), fully opaque. */
const near = (actual: number[], expected: number[], tolerance = 40) =>
  actual[3] === 255 && expected.every((value, index) => Math.abs(actual[index] - value) <= tolerance)

/** Placeholder colours of the reference with red and blue swapped, as the fixture "restyle" does. */
const PATH = [0x6a, 0xa3, 0xc9]
const GRASS = [0x3a, 0x9e, 0x4f]
const WATER_EDGE = [0xc8, 0x78, 0x3c]
const ROCK = [0x86, 0x8a, 0x8a]
const CLIFF_FACE = [0x48, 0x5a, 0x6e]
const PROP_NAMES = ['Cliff face', 'Cave notch', 'Uphill notch', 'Wall face', 'Decoration 1', 'Decoration 2', 'Decoration 3', 'Decoration 4']

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}

/** The "restyled" agent result: the reference upscaled 4× with red and blue swapped (a recolour that keeps the layout). */
async function restyled(page: Page, reference: Buffer): Promise<Buffer> {
  const data = await page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const small = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = small.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    for (let i = 0; i < pixels.data.length; i += 4) [pixels.data[i], pixels.data[i + 2]] = [pixels.data[i + 2], pixels.data[i]]
    ctx.putImageData(pixels, 0, 0)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width * 4
    canvas.height = bitmap.height * 4
    const big = canvas.getContext('2d')!
    big.imageSmoothingEnabled = false
    big.drawImage(small, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }, reference.toString('base64'))
  return Buffer.from(data, 'base64')
}

/** Redraw a PNG onto a `width` × `height` canvas (white behind it) at `place`: a letterbox or a stretch, as some agents return. */
async function reshaped(page: Page, image: Buffer, width: number, height: number, place: [number, number, number, number]): Promise<Buffer> {
  const data = await page.evaluate(async ([b64, w, h, [x, y, dw, dh]]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bitmap, x, y, dw, dh)
    return canvas.toDataURL().split(',')[1]
  }, [image.toString('base64'), width, height, place] as const)
  return Buffer.from(data, 'base64')
}

const FLAT_ONLY = 'Flat sets only (skip the mountain, wall and decorations)'
const NINE_FLAT_RELATIONS = [['blob', 'Grass', 'Path', 0], ['blob', 'Grass', 'Water', 48], ['blob', 'Stone', 'Grass', 96], ['blob', 'Sand', 'Water', 144]]
const relationRows = (project: { relations: { kind: string; base: string; border: string; offset: number }[] }) =>
  project.relations.map(relation => [relation.kind, relation.base, relation.border, relation.offset])

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

async function openLab(page: Page) {
  await page.getByLabel('Map columns').fill('6')
  await page.getByLabel('Map rows').fill('4')
  await page.getByText('Themed terrain atlas (lab)').click()
  return page.getByRole('group', { name: 'Themed terrain atlas (lab)' })
}

test('one agent run restyles the nine-grid reference into terrain sets, mountain, wall, notches and decorations', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  const lab = await openLab(page)
  const preview = lab.getByRole('img', { name: 'Layout reference' })
  await expect(preview).toHaveJSProperty('naturalWidth', 256)
  await expect(preview).toHaveJSProperty('naturalHeight', 128)
  await lab.getByLabel('Theme').fill('snowfield')
  await lab.getByLabel('Group 3 inside terrain').fill('Ice')
  await lab.getByLabel('Mountain top terrain').fill('Mesa')
  const reference = await download(page, 'Download reference')
  const result = await restyled(page, reference)

  let sent: Request | undefined
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate*', route => {
    sent = route.request()
    return route.fulfill({ contentType: 'image/png', body: result })
  })
  await lab.getByRole('button', { name: 'Generate themed atlas' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('test-theme-local-connection')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(page.getByText('Added 6 terrain sets and 8 props.')).toBeVisible()
  const form = await new Response(sent!.postDataBuffer(), { headers: { 'Content-Type': sent!.headers()['content-type'] } }).formData()
  const prompt = String(form.get('prompt'))
  expect(prompt).toContain('snowfield')
  expect(prompt).toContain('Group 3 (bottom-left): Ice inside, Grass around it.')
  expect(prompt).toContain('a raised plateau of Mesa and a wall whose top is Wall top')
  expect(prompt).toContain('a stairway notch climbing up')
  expect(form.getAll('reference')).toHaveLength(1)

  // 316 tiles; the palette shows whole rows of the 8-wide tile set.
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(320)
  for (const name of PROP_NAMES) await expect(page.getByRole('button', { name: `Stamp prop ${name}`, exact: true })).toBeVisible()
  // The map starts in the first set's surrounding terrain (path, recoloured).
  await expect.poll(async () => near(await pixel(page, 8, 8), PATH)).toBe(true)
  // Paint the second set's inside terrain: a lone grass cell surrounded by its own border band.
  const second = page.locator('[data-relation]').nth(1)
  await second.getByRole('button', { name: 'Paint Grass' }).click()
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(async () => near(await pixel(page, 40, 24), GRASS)).toBe(true)
  expect(near(await pixel(page, 33, 17), WATER_EDGE)).toBe(true)

  // A decoration stands on group 1's grass: stamping it on the path grows a grass ring around it.
  await page.getByRole('button', { name: 'Stamp prop Decoration 1', exact: true }).click()
  for (const key of ['ArrowUp', 'Space']) await canvas.press(key)
  await expect.poll(async () => near(await pixel(page, 40, 8), ROCK)).toBe(true)
  expect(near(await pixel(page, 24, 8), GRASS)).toBe(true)
  expect(near(await pixel(page, 88, 56), PATH)).toBe(true)

  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project.relations.map((relation: { base: string; border: string; offset: number; kind: string }) => [relation.kind, relation.base, relation.border, relation.offset]))
    .toEqual([['blob', 'Grass', 'Path', 0], ['blob', 'Grass', 'Water', 48], ['blob', 'Ice', 'Grass', 96], ['blob', 'Sand', 'Water', 144],
      ['blob', 'Mesa', 'Grass', 192], ['blob', 'Wall top', 'Grass', 240]])
  expect(project.props.map((prop: { name: string; columns: number; rows: number; tiles: number[]; background?: number }) =>
    [prop.name, prop.columns, prop.rows, prop.tiles[0], prop.background])).toEqual([
    ['Cliff face', 3, 3, 288, undefined], ['Cave notch', 1, 3, 297, undefined], ['Uphill notch', 1, 3, 300, undefined], ['Wall face', 3, 3, 303, undefined],
    ['Decoration 1', 1, 1, 312, 46], ['Decoration 2', 1, 1, 313, 46], ['Decoration 3', 1, 1, 314, 46], ['Decoration 4', 1, 1, 315, 46],
  ])
  expect(project.layers[0].placements).toEqual([{ prop: project.props[4].id, x: 2, y: 0 }])

  for (let step = 0; step < 3; step++) await page.keyboard.press('Control+z')
  await expect(page.getByText('No terrain sets yet. Build Borders adds one to the tile set.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Stamp prop / })).toHaveCount(0)

  // The saved project, with its feature sets, props and placement, opens again.
  await page.getByLabel('Load project', { exact: true }).setInputFiles({ name: 'themed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByRole('button', { name: 'Stamp prop Decoration 1', exact: true })).toBeVisible()
  await expect(page.getByText('This file is not a valid Tile Map Editor project.')).toHaveCount(0)
  await expect.poll(async () => near(await pixel(page, 40, 8), ROCK)).toBe(true)
})

test('the Tile16 reference becomes Wang 16 sets, and a themed cliff face prop drives the faces tool', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  const lab = await openLab(page)
  await lab.getByText('Tile16, 144 cells (Wang sets)').click()
  const preview = lab.getByRole('img', { name: 'Layout reference' })
  await expect(preview).toHaveJSProperty('naturalWidth', 256)
  await expect(preview).toHaveJSProperty('naturalHeight', 144)
  const reference = await download(page, 'Download reference')
  await lab.getByLabel('Restyled reference image').setInputFiles({ name: 'restyled.png', mimeType: 'image/png', buffer: await restyled(page, reference) })
  await expect(page.getByText('Added 6 terrain sets and 8 props.')).toBeVisible()
  // 188 tiles; the palette shows whole rows of the 8-wide tile set.
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(192)

  // Wang tile 0 (all corners outside) fills the new map with path; painting group 1's grass gives an all-grass tile.
  await expect.poll(async () => near(await pixel(page, 8, 8), PATH)).toBe(true)
  const canvas = page.getByLabel('Tile map canvas')
  await page.locator('[data-relation]').nth(0).getByRole('button', { name: 'Paint Grass' }).click()
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(async () => near(await pixel(page, 24, 24), GRASS)).toBe(true)
  // On a layer of its own, raise one mesa cell at (4, 1), then lay a 2-tile cliff face below it from the themed face prop.
  await page.getByRole('button', { name: 'New layer' }).click()
  await page.locator('[data-relation]').nth(4).getByRole('button', { name: 'Paint Cliff top' }).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Space']) await canvas.press(key)
  await page.getByRole('button', { name: 'Stamp prop Cliff face', exact: true }).click()
  await page.getByRole('button', { name: 'collapsed Cliff & wall faces', exact: true }).click()
  const faces = page.getByRole('region', { name: 'Cliff & wall faces' })
  await expect(faces.getByText('Select exactly 3 × 3 palette tiles as the face piece.')).toHaveCount(0)
  await faces.getByRole('button', { name: 'Generate faces' }).click()
  await expect.poll(async () => near(await pixel(page, 72, 40), CLIFF_FACE)).toBe(true)

  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project.relations.map((relation: { kind: string; offset: number; fill: number; full: number }) => [relation.kind, relation.offset, relation.fill, relation.full]))
    .toEqual([['wang', 0, 0, 15], ['wang', 16, 16, 31], ['wang', 32, 32, 47], ['wang', 48, 48, 63], ['blob', 64, 111, 110], ['blob', 112, 159, 158]])
  expect(project.props.map((prop: { name: string; tiles: number[]; background?: number }) => [prop.name, prop.tiles[0], prop.background]))
    .toEqual([['Cliff face', 160, undefined], ['Cave notch', 169, undefined], ['Uphill notch', 172, undefined], ['Wall face', 175, undefined],
      ['Decoration 1', 184, 15], ['Decoration 2', 185, 15], ['Decoration 3', 186, 15], ['Decoration 4', 187, 15]])
  // The face under the mesa uses the cliff face piece's top-middle tile, then its bottom-middle tile, and nothing else.
  expect(project.layers.map((layer: { name: string }) => layer.name)).toEqual(['Layer 1', 'Layer 2', 'Faces Layer 2 h2'])
  expect(project.layers[2].cells.flatMap((cell: number, index: number) => cell < 0 ? [] : [[index, cell]])).toEqual([[16, 161], [22, 167]])
})

test('Wang pictures of the Tile16 reference hold every corner mask once and the plan counts match the sheet', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const paths = ['/src/lib/tileThemeLayouts.ts', '/src/lib/tileThemeAtlas.ts']
    const layouts: typeof import('../../src/lib/tileThemeLayouts') = await import(paths[0])
    const atlas: typeof import('../../src/lib/tileThemeAtlas') = await import(paths[1])
    const masks = Array.from({ length: 16 }, (_, i) => layouts.wangPictureMask(i % 4, Math.floor(i / 4))).sort((a, b) => a - b)
    const names = { groups: [{ base: 'A', border: 'B' }, { base: 'C', border: 'D' }, { base: 'E', border: 'F' }, { base: 'G', border: 'H' }], cliff: 'K', wall: 'L' }
    const counts = layouts.THEME_LAYOUT_IDS.map(id => {
      const size = layouts.themeReferenceSize(id)
      const plan = atlas.themePlan(id, names, (kind, index) => `${kind}${index}`)
      const tiles = atlas.themeTiles(new ImageData(size.width, size.height), id)
      const flat = atlas.themePlan(id, names, (kind, index) => `${kind}${index}`, 'flat')
      const flatTiles = atlas.themeTiles(new ImageData(size.width, size.height), id, 'flat')
      return [id, size.width / 16 * size.height / 16, plan.tiles, tiles.length, plan.sets.length, plan.props.length,
        flat.tiles, flatTiles.length, flat.sets.map(set => set.role), flat.props.length]
    })
    // Any scale of the reference's shape passes; fixed 1:1, 3:2 or 7:4 agent outputs of the 2:1 nine-grid do not.
    const nine = [[1024, 512], [1034, 512], [1024, 1024], [1536, 1024], [1792, 1024]].map(([width, height]) => atlas.themeAspectFits({ width, height }, 'nine'))
    const tile16 = [[1024, 576], [1024, 1024], [1536, 1024]].map(([width, height]) => atlas.themeAspectFits({ width, height }, 'tile16'))
    return { masks, counts, nine, tile16 }
  })
  expect(result.masks).toEqual(Array.from({ length: 16 }, (_, i) => i))
  const flatRoles = ['flat', 'flat', 'flat', 'flat']
  expect(result.counts).toEqual([['nine', 128, 316, 316, 6, 8, 192, 192, flatRoles, 0], ['tile16', 144, 188, 188, 6, 8, 64, 64, flatRoles, 0]])
  expect(result.nine).toEqual([true, true, false, false, false])
  expect(result.tile16).toEqual([true, false, false])
})

test('flat sets only on request, and a result that lost the reference shape is refused', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  const lab = await openLab(page)
  const reference = await download(page, 'Download reference')
  const result = await restyled(page, reference)
  await lab.getByLabel(FLAT_ONLY).check()
  const local = lab.getByLabel('Restyled reference image')

  // A fixed 1:1 agent output that letterboxes the 2:1 layout would cut every tile off the grid: nothing is added.
  await local.setInputFiles({ name: 'square.png', mimeType: 'image/png', buffer: await reshaped(page, result, 1024, 1024, [0, 256, 1024, 512]) })
  await expect(page.getByText("The image (1024 × 1024 px) does not keep the reference's 256 × 128 shape", { exact: false })).toBeVisible()
  await expect(page.getByText('No terrain sets yet. Build Borders adds one to the tile set.')).toBeVisible()

  // A stretch of about 1 % is within tolerance; only the four flat sets (the old 192-tile sheet) are added.
  await local.setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await reshaped(page, result, 1034, 512, [0, 0, 1034, 512]) })
  await expect(page.getByText('Added 4 terrain sets.', { exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(192)
  await expect(page.getByRole('button', { name: /^Stamp prop / })).toHaveCount(0)
  await expect.poll(async () => near(await pixel(page, 8, 8), PATH)).toBe(true)
  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(relationRows(project)).toEqual(NINE_FLAT_RELATIONS)
  expect(project.props ?? []).toEqual([])
})

/** Where the full nine-grid sheet (316 tiles) is over the image limits, the lab falls back to its four flat sets (192 tiles). */
async function expectFlatFallback(page: Page) {
  const lab = await openLab(page)
  await expect(lab.getByText('Only the four flat terrain sets (192 tiles) will be added; the full atlas does not fit.', { exact: false })).toBeVisible()
  await expect(lab.getByLabel(FLAT_ONLY)).toBeChecked()
  await expect(lab.getByLabel(FLAT_ONLY)).toBeDisabled()
  await expect(lab.getByRole('button', { name: 'Generate themed atlas' })).toBeEnabled()
  const reference = await download(page, 'Download reference')
  await lab.getByLabel('Restyled reference image').setInputFiles({ name: 'restyled.png', mimeType: 'image/png', buffer: await restyled(page, reference) })
  await expect(page.getByText('Added 4 terrain sets.', { exact: true })).toBeVisible()
  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(relationRows(project)).toEqual(NINE_FLAT_RELATIONS)
  expect(project.props ?? []).toEqual([])
}

test('200 px tiles still get the four flat nine-grid sets when the full atlas is over the image limits', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  const fields = page.getByRole('region', { name: 'Tileset, relations & layers' })
  for (const label of ['Tile width', 'Tile height']) {
    await fields.getByLabel(label).fill('200')
    await fields.getByLabel(label).blur()
  }
  await expectFlatFallback(page)
  await expect.poll(async () => near(await pixel(page, 100, 100), PATH)).toBe(true)
})

test('256 × 128 isometric tiles still get the four flat nine-grid sets when the full atlas is over the image limits', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await page.getByRole('button', { name: 'New isometric project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await expect(page.getByText('Isometric', { exact: true })).toBeVisible()
  await page.getByLabel('Tile size').click()
  // The size list is virtual: scroll to its end, where the largest sizes are.
  await page.locator('.ant-select-dropdown .rc-virtual-list-holder').hover()
  await page.mouse.wheel(0, 2000)
  await page.locator('.ant-select-item-option').filter({ hasText: '256 × 128' }).click()
  await expectFlatFallback(page)
})
