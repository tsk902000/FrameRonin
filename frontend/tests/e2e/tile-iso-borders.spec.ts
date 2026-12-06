import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const GREEN = [0, 255, 0, 255]
const BROWN = [128, 64, 0, 255]

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

async function newIsoProject(page: Page, size: string) {
  await page.getByRole('button', { name: 'New isometric project' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'OK' }).click()
  await expect(page.getByText('Isometric', { exact: true })).toBeVisible()
  await page.getByLabel('Tile size').click()
  await page.locator('.ant-select-item-option').filter({ hasText: size }).click()
  await page.getByLabel('Map columns').fill('3')
  await page.getByLabel('Map rows').fill('3')
}

/** PNG of solid diamonds (transparent corners), one per colour, each `w` × `h`. */
async function diamonds(page: Page, w: number, h: number, colours: string[]): Promise<Buffer> {
  const data = await page.evaluate(([tw, th, fills]) => {
    const canvas = document.createElement('canvas')
    canvas.width = tw * fills.length
    canvas.height = th
    const ctx = canvas.getContext('2d')!
    fills.forEach((fill, i) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(i * tw + tw / 2, 0); ctx.lineTo(i * tw + tw, th / 2); ctx.lineTo(i * tw + tw / 2, th); ctx.lineTo(i * tw, th / 2)
      ctx.closePath()
      ctx.fill()
    })
    return canvas.toDataURL().split(',')[1]
  }, [w, h, colours] as const)
  return Buffer.from(data, 'base64')
}

async function solid(page: Page, colour: string): Promise<Buffer> {
  const data = await page.evaluate(fill => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, 32, 32)
    return canvas.toDataURL().split(',')[1]
  }, colour)
  return Buffer.from(data, 'base64')
}

const pixel = (page: Page, x: number, y: number) => page.getByLabel('Tile map canvas').evaluate((element, [px, py]) =>
  Array.from((element as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data), [x, y])

async function save(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  return JSON.parse((await readFile(await (await pending).path())).toString())
}

async function openBorders(page: Page, kind: 'Blob 47' | 'Wang 16 (corners)') {
  await page.getByText('Two-terrain borders').click()
  await page.locator('.ant-segmented').getByText(kind).click()
  await page.getByLabel('Base terrain name').fill('Grass')
  await page.getByLabel('Border terrain name').fill('Dirt')
  if (await page.getByLabel('Dark outline').isChecked()) await page.getByLabel('Dark outline').uncheck()
}

test('diamond projection works at any allowed ratio, matches the 2:1 path and un-projects back to the square', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/tileIsometric.ts'
    const iso: typeof import('../../src/lib/tileIsometric') = await import(path)
    const side = 16
    const square = new ImageData(side * 2, side)
    for (let i = 0; i < square.data.length; i += 4) {
      const x = (i / 4) % (side * 2), y = Math.floor(i / 4 / (side * 2))
      square.data.set([(x * 37 + y * 11) % 256, (x * 5 + y * 71) % 256, x < side ? 200 : 40, 255], i)
    }
    // 4 × 4 px blocks: nearest projection keeps every block, so a round trip can be checked pixel for pixel.
    const blocks = new ImageData(side * 2, side)
    for (let i = 0; i < blocks.data.length; i += 4) {
      const bx = Math.floor((i / 4) % (side * 2) / 4), by = Math.floor(i / 4 / (side * 2) / 4)
      blocks.data.set([bx * 60 % 256, by * 80 % 256, (bx + by) % 2 ? 220 : 30, 255], i)
    }
    const general = iso.projectSquaresToIso(square, side, { tileWidth: 32, tileHeight: 16 })
    const legacy = iso.projectAtlasToIso(square, side)
    const sameAsLegacy = general.data.every((value, index) => value === legacy.data[index])
    const shapes = [2, 3, 4].map(k => {
      const size = { tileWidth: side * k, tileHeight: side }
      const projected = iso.projectSquaresToIso(blocks, side, size)
      const at = (x: number, y: number) => projected.data[(y * projected.width + x) * 4 + 3]
      // Round trip of the first tile: un-project its diamond and compare with the source square.
      const tile = new ImageData(size.tileWidth, side)
      for (let y = 0; y < side; y++) tile.data.set(projected.data.subarray(y * projected.width * 4, (y * projected.width + size.tileWidth) * 4), y * size.tileWidth * 4)
      const back = iso.unprojectIsoTile(tile, side)
      let same = 0
      const sourceColours = new Set<string>()
      for (let i = 0; i < tile.data.length; i += 4) sourceColours.add(tile.data.slice(i, i + 4).join())
      let newColours = 0
      for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
        const a = (v * side + u) * 4, b = (v * side * 2 + u) * 4
        if ([0, 1, 2, 3].every(c => back.data[a + c] === blocks.data[b + c])) same++
        if (!sourceColours.has(back.data.slice(a, a + 4).join())) newColours++
      }
      return {
        size: [projected.width, projected.height],
        corners: [at(0, 0), at(size.tileWidth - 1, 0), at(0, side - 1)],
        centre: at(size.tileWidth / 2, side / 2),
        roundTrip: same / (side * side),
        newColours,
      }
    })
    // A one-pixel anti-diagonal line on a 3:1 diamond: one nearest sample per texel kept 2 of its 16 pixels and drew 14
    // stray ones; the inverse of the projection keeps the line exactly.
    const lined = new ImageData(side, side)
    for (let i = 0; i < lined.data.length; i += 4) lined.data.set([40, 40, 40, 255], i)
    for (let u = 0; u < side; u++) lined.data.set([250, 250, 0, 255], (u * side + side - 1 - u) * 4)
    const back = iso.unprojectIsoTile(iso.projectSquaresToIso(lined, side, { tileWidth: side * 3, tileHeight: side }), side)
    const line = { kept: 0, stray: 0 }
    for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
      if (back.data[(v * side + u) * 4] !== 250) continue
      if (u + v === side - 1) line.kept++
      else line.stray++
    }
    let refused = ''
    try { iso.projectSquaresToIso(square, side, { tileWidth: 40, tileHeight: 16 }) } catch (error) { refused = String(error) }
    return { sameAsLegacy, shapes, refused, line }
  })
  expect(result.sameAsLegacy).toBe(true)
  expect(result.shapes.map(shape => shape.size)).toEqual([[64, 16], [96, 16], [128, 16]])
  for (const shape of result.shapes) {
    expect(shape.corners).toEqual([0, 0, 0])
    expect(shape.centre).toBe(255)
    // Each texel takes the majority colour of the diamond pixels it owns (or, when the projection skipped it, of its
    // neighbours), so every block pixel survives a round trip (one nearest sample kept 81-91%) and no colour is blended.
    expect(shape.roundTrip).toBe(1)
    expect(shape.newColours).toBe(0)
  }
  expect(result.line).toEqual({ kept: 16, stray: 0 })
  expect(result.refused).toContain('isoGrid')
})

test('builds Blob borders from two diamonds already in a 3:1 isometric tile set', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await newIsoProject(page, '48 × 16')
  await page.locator('input[accept=".png,image/png"]').first()
    .setInputFiles({ name: 'iso.png', mimeType: 'image/png', buffer: await diamonds(page, 48, 16, ['#00ff00', '#804000']) })
  const palette = page.getByRole('group', { name: 'Tile palette' })
  await expect(palette.getByRole('button')).toHaveCount(2)
  await openBorders(page, 'Blob 47')
  await palette.getByRole('button', { name: 'Tile 1', exact: true }).click()
  await page.locator('[data-terrain-slot="base"]').getByRole('button', { name: 'Use selected tile' }).click()
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await page.locator('[data-terrain-slot="border"]').getByRole('button', { name: 'Use selected tile' }).click()
  await expect(page.getByRole('img', { name: 'Border tile' })).toBeVisible()
  // The un-projected diamond fills the whole square texture.
  const texture = await page.getByRole('img', { name: 'Border tile' }).evaluate(async element => {
    const image = element as HTMLImageElement
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return [canvas.width, canvas.height, Array.from(ctx.getImageData(0, 0, 1, 1).data), Array.from(ctx.getImageData(15, 15, 1, 1).data)]
  })
  expect(texture).toEqual([16, 16, BROWN, BROWN])
  await page.getByRole('button', { name: 'Build Borders (Blob)' }).click()
  await expect(page.getByText('Relation: Grass over Dirt (Blob 47)')).toBeVisible()
  await expect(palette.getByRole('button')).toHaveCount(50)

  // The new map starts as dirt; painting grass in the middle cell gives a grass diamond there.
  const middle = { x: 2 * 24 + 24, y: 2 * 8 + 8 }
  await expect.poll(() => pixel(page, middle.x, middle.y)).toEqual(BROWN)
  await page.getByRole('group', { name: 'Terrain sets' }).getByRole('button', { name: 'Paint Grass' }).click()
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(() => pixel(page, middle.x, middle.y)).toEqual(GREEN)
  const project = await save(page)
  expect(project).toMatchObject({ shape: 'isometric', tileWidth: 48, tileHeight: 16 })
  expect(project.relations.map((relation: { kind: string; offset: number }) => [relation.kind, relation.offset])).toEqual([['blob', 2]])
})

test('builds Wang borders from uploaded square textures for 4:1 isometric tiles', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await newIsoProject(page, '64 × 16')
  await openBorders(page, 'Wang 16 (corners)')
  await page.getByLabel('Upload: Base tile').setInputFiles({ name: 'base.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00') })
  await page.getByLabel('Upload: Border tile').setInputFiles({ name: 'border.png', mimeType: 'image/png', buffer: await solid(page, '#804000') })
  await expect(page.getByRole('img', { name: 'Border tile' })).toBeVisible()
  await page.getByRole('button', { name: 'Build Borders (Wang)' }).click()
  await expect(page.getByText('Relation: Grass over Dirt (Wang 16)')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Tile palette' }).getByRole('button')).toHaveCount(16)
  const middle = { x: 2 * 32 + 32, y: 2 * 8 + 8 }
  await expect.poll(() => pixel(page, middle.x, middle.y)).toEqual(BROWN)
  // A 4:1 diamond: its left and right tips are 32 px from its centre, its top and bottom only 8 px.
  expect(await pixel(page, middle.x - 28, middle.y)).toEqual(BROWN)
  await page.getByRole('group', { name: 'Terrain sets' }).getByRole('button', { name: 'Paint Grass' }).click()
  const canvas = page.getByLabel('Tile map canvas')
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)
  await expect.poll(() => pixel(page, middle.x, middle.y)).toEqual(GREEN)
  const project = await save(page)
  expect(project).toMatchObject({ shape: 'isometric', tileWidth: 64, tileHeight: 16 })
  expect(project.relations.map((relation: { kind: string }) => relation.kind)).toEqual(['wang'])
})
