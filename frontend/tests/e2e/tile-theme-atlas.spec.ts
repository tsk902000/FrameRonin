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

/**
 * The "restyled" agent result: the reference upscaled with red and blue swapped (a recolour that keeps the layout). The
 * padded 768 × 512 reference at 2× is Codex's 1536 × 1024 canvas.
 */
async function restyled(page: Page, reference: Buffer, scale = 2): Promise<Buffer> {
  const data = await page.evaluate(async ([b64, factor]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const small = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = small.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    for (let i = 0; i < pixels.data.length; i += 4) [pixels.data[i], pixels.data[i + 2]] = [pixels.data[i + 2], pixels.data[i]]
    ctx.putImageData(pixels, 0, 0)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width * factor
    canvas.height = bitmap.height * factor
    const big = canvas.getContext('2d')!
    big.imageSmoothingEnabled = false
    big.drawImage(small, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }, [reference.toString('base64'), scale] as const)
  return Buffer.from(data, 'base64')
}

/** Pixel size of a PNG from its IHDR chunk. */
const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)]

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
  // The 256 × 128 reference goes to the agent 3× larger, centred on a 768 × 512 (3:2) canvas between padding bands.
  const preview = lab.getByRole('img', { name: 'Layout reference' })
  await expect(preview).toHaveJSProperty('naturalWidth', 768)
  await expect(preview).toHaveJSProperty('naturalHeight', 512)
  await lab.getByLabel('Theme').fill('snowfield')
  await lab.getByLabel('Group 3 inside terrain').fill('Ice')
  await lab.getByLabel('Mountain top terrain').fill('Mesa')
  const reference = await download(page, 'Download reference')
  expect(pngSize(reference)).toEqual([768, 512])
  const result = await restyled(page, reference)
  expect(pngSize(result)).toEqual([1536, 1024])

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
  expect(prompt).toContain('The canvas is 768 × 512 pixels (3:2). The layout is the 768 × 384 band across its middle, on a 48-pixel grid (16 × 8 cells).')
  expect(prompt).toContain('keep them flat grey and keep the output at this 3:2 shape')
  expect(form.getAll('reference')).toHaveLength(1)
  expect(pngSize(Buffer.from(await (form.get('reference') as File).arrayBuffer()))).toEqual([768, 512])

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
  await expect(preview).toHaveJSProperty('naturalWidth', 768)
  await expect(preview).toHaveJSProperty('naturalHeight', 512)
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
    const frames = layouts.THEME_LAYOUT_IDS.map(id => atlas.themeFrame(id))
    return { masks, counts, nine, tile16, frames }
  })
  expect(result.masks).toEqual(Array.from({ length: 16 }, (_, i) => i))
  const flatRoles = ['flat', 'flat', 'flat', 'flat']
  expect(result.counts).toEqual([['nine', 128, 316, 316, 6, 8, 192, 192, flatRoles, 0], ['tile16', 144, 188, 188, 6, 8, 64, 64, flatRoles, 0]])
  expect(result.nine).toEqual([true, true, false, false, false])
  expect(result.tile16).toEqual([true, false, false])
  // Both references go out 3× on an exact 768 × 512 (3:2) canvas with whole-pixel padding above and below.
  expect(result.frames).toEqual([
    { width: 768, height: 512, scale: 3, inner: { x: 0, y: 64, width: 768, height: 384 } },
    { width: 768, height: 512, scale: 3, inner: { x: 0, y: 40, width: 768, height: 432 } },
  ])
})

test('a restyled image is located by shape: as is, inside the agent padding, inside letterbox bands or approximately', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/tileThemeFrame.ts'
    const frame: typeof import('../../src/lib/tileThemeFrame') = await import(path)
    const reference = { width: 256, height: 128 }
    const padded = frame.paddedFrame(reference)
    /** An image of `width` × `height`: white bands around a busy (never flat) block where the layout is. */
    const image = (width: number, height: number, block: { x: number; y: number; width: number; height: number }) => {
      const data = new ImageData(width, height)
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const inside = x >= block.x && y >= block.y && x < block.x + block.width && y < block.y + block.height
        data.data.set(inside ? [(x * 37 + y * 11) % 256, (x * 5 + y * 71) % 256, (x + y) % 2 ? 200 : 20, 255] : [255, 255, 255, 255], (y * width + x) * 4)
      }
      return data
    }
    const whole = (width: number, height: number) => image(width, height, { x: 0, y: 0, width, height })
    return {
      plain: frame.locateReference(whole(512, 256), reference, padded),
      codex: frame.locateReference(whole(1536, 1024), reference, padded),
      boxed: frame.locateReference(image(300, 300, { x: 0, y: 75, width: 300, height: 150 }), reference, null),
      boxedPadded: frame.locateReference(image(1536, 1536, { x: 0, y: 256, width: 1536, height: 1024 }), reference, padded),
      square: frame.locateReference(whole(1000, 1000), reference, padded),
      squarePlain: frame.locateReference(whole(1000, 1000), reference, null),
    }
  })
  expect(result.plain).toEqual({ rect: { x: 0, y: 0, width: 512, height: 256 }, fit: 'whole' })
  expect(result.codex).toEqual({ rect: { x: 0, y: 128, width: 1536, height: 768 }, fit: 'padding' })
  expect(result.boxed).toEqual({ rect: { x: 0, y: 75, width: 300, height: 150 }, fit: 'letterbox' })
  expect(result.boxedPadded).toEqual({ rect: { x: 0, y: 384, width: 1536, height: 768 }, fit: 'letterbox' })
  expect(result.square).toEqual({ rect: { x: 0, y: 125, width: 1000, height: 750 }, fit: 'approximate' })
  expect(result.squarePlain).toEqual({ rect: { x: 0, y: 0, width: 1000, height: 1000 }, fit: 'approximate' })
})

const NO_SETS = 'No terrain sets yet. Build Borders adds one to the tile set.'

/**
 * Load a restyled image as the lab's local result and check that the four flat nine-grid sets line up, then undo them.
 * `notice` is the message that must come with it.
 */
async function expectFlatSets(page: Page, image: Buffer, name: string, notice?: string) {
  await page.getByLabel('Restyled reference image').setInputFiles({ name, mimeType: 'image/png', buffer: image })
  if (notice) await expect(page.getByText(notice, { exact: false })).toBeVisible()
  await expect(page.getByText(NO_SETS)).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(192)
  await expect(page.getByRole('button', { name: /^Stamp prop / })).toHaveCount(0)
  await expect.poll(async () => near(await pixel(page, 8, 8), PATH)).toBe(true)
  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(relationRows(project)).toEqual(NINE_FLAT_RELATIONS)
  expect(project.props ?? []).toEqual([])
  await page.keyboard.press('Control+z')
  await expect(page.getByText(NO_SETS)).toBeVisible()
}

test('flat sets only on request; letterboxed, stretched and unpadded results are read back instead of refused', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  const lab = await openLab(page)
  const result = await restyled(page, await download(page, 'Download reference'))
  await lab.getByLabel(FLAT_ONLY).check()

  // A 1:1 canvas that letterboxes the 3:2 result between white bands: the bands are trimmed, then the padding cropped.
  await expectFlatSets(page, await reshaped(page, result, 1536, 1536, [0, 256, 1536, 1024]), 'square.png',
    'Flat bands around the 1536 × 1536 px image were trimmed before reading the layout.')
  // The same result stretched to 1:1 matches no shape: it is read from the same relative area, with a warning.
  await expectFlatSets(page, await reshaped(page, result, 1024, 1024, [0, 0, 1024, 1024]), 'stretched.png',
    "The image (1024 × 1024 px) has neither the reference's 256 × 128 shape nor the 3:2 canvas shape")

  // Without padding the plain 2:1 reference is shown and downloaded; a restyle within 1 % of its shape is read whole.
  await lab.getByLabel("Pad the reference to the agents' 3:2 canvas (the padding is cropped off the result)").uncheck()
  await expect(lab.getByRole('img', { name: 'Layout reference' })).toHaveJSProperty('naturalWidth', 256)
  const plain = await restyled(page, await download(page, 'Download reference'), 4)
  expect(pngSize(plain)).toEqual([1024, 512])
  await expectFlatSets(page, await reshaped(page, plain, 1034, 512, [0, 0, 1034, 512]), 'wide.png')
  // A 1:1 letterbox of the plain 2:1 restyle (refused before) is trimmed back to its shape.
  await expectFlatSets(page, await reshaped(page, plain, 1024, 1024, [0, 256, 1024, 512]), 'boxed.png',
    'Flat bands around the 1024 × 1024 px image were trimmed before reading the layout.')
})

test('generated cliff faces get the themed cave and uphill notches set into their runs automatically', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  const lab = await openLab(page)
  await page.getByLabel('Map columns').fill('12')
  const reference = await download(page, 'Download reference')
  await lab.getByLabel('Restyled reference image').setInputFiles({ name: 'restyled.png', mimeType: 'image/png', buffer: await restyled(page, reference) })
  await expect(page.getByText('Added 6 terrain sets and 8 props.')).toBeVisible()

  // A ten-cell plateau edge on its own layer at (1..10, 1).
  const canvas = page.getByLabel('Tile map canvas')
  await page.getByRole('button', { name: 'New layer' }).click()
  await page.locator('[data-relation]').nth(4).getByRole('button', { name: 'Paint Cliff top' }).click()
  await page.getByRole('button', { name: 'Rectangle' }).click()
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  for (let step = 0; step < 9; step++) await canvas.press('ArrowRight')
  await canvas.press('Space')
  await page.getByRole('button', { name: 'Rectangle' }).click()

  await page.getByRole('button', { name: 'Stamp prop Cliff face', exact: true }).click()
  await page.getByRole('button', { name: 'collapsed Cliff & wall faces', exact: true }).click()
  const faces = page.getByRole('region', { name: 'Cliff & wall faces' })
  // The cliff face prop brings its own two notches.
  await expect(faces.getByText('Cave notch', { exact: true })).toBeVisible()
  await expect(faces.getByText('Uphill notch', { exact: true })).toBeVisible()
  await faces.getByRole('button', { name: 'Generate faces' }).click()

  const project = JSON.parse((await download(page, 'Save project')).toString())
  const [face, cave, uphill] = project.props.slice(0, 3).map((prop: { tiles: number[] }) => prop.tiles)
  const facesLayer = project.layers[2]
  expect(facesLayer.name).toBe('Faces Layer 2 h2')
  const row = (y: number) => facesLayer.cells.slice(y * 12, y * 12 + 12)
  // Runs of ten get a notch at offsets 3 and 7: the cave notch, then the uphill notch (top tiles, then bottom tiles).
  expect(row(2)).toEqual([-1, face[0], face[1], face[1], cave[0], face[1], face[1], face[1], uphill[0], face[1], face[2], -1])
  expect(row(3)).toEqual([-1, face[6], face[7], face[7], cave[2], face[7], face[7], face[7], uphill[2], face[7], face[8], -1])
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
