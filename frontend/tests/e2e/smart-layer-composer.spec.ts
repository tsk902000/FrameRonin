import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test, type Download, type Locator, type Page } from '@playwright/test'
import JSZip from 'jszip'

type Rgba = [number, number, number, number]
const RED: Rgba = [255, 0, 0, 255]
const GREEN: Rgba = [0, 255, 0, 255]
const BLUE: Rgba = [0, 0, 255, 255]
const YELLOW: Rgba = [255, 255, 0, 255]
const MAGENTA: Rgba = [255, 0, 255, 255]
const CLEAR: Rgba = [0, 0, 0, 0]

/** A PNG made of solid cells: `cells[i]` fills the i-th w×h cell of a cols-wide grid. */
async function png(page: Page, cols: number, w: number, h: number, cells: string[]): Promise<Buffer> {
  const base64 = await page.evaluate(({ cols, w, h, cells }) => {
    const canvas = document.createElement('canvas')
    canvas.width = cols * w
    canvas.height = Math.ceil(cells.length / cols) * h
    const ctx = canvas.getContext('2d')!
    cells.forEach((color, i) => { ctx.fillStyle = color; ctx.fillRect((i % cols) * w, Math.floor(i / cols) * h, w, h) })
    return canvas.toDataURL('image/png').split(',')[1]
  }, { cols, w, h, cells })
  return Buffer.from(base64, 'base64')
}

/** RGBA of PNG pixels at the given points. */
async function pixels(page: Page, file: Buffer, points: [number, number][]): Promise<Rgba[]> {
  return page.evaluate(async ({ base64, points }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data) as [number, number, number, number])
  }, { base64: file.toString('base64'), points })
}

async function downloadZip(page: Page, button: string): Promise<{ zip: JSZip; download: Download }> {
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  const download = await downloading
  return { zip: await JSZip.loadAsync(await readFile(await download.path())), download }
}

async function openComposer(page: Page, init = true) {
  if (init) await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Smart Layer Composer/ }).click()
  await expect(page.getByRole('heading', { name: 'Smart Layer Composer' })).toBeVisible()
}

const region = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true })

/** Character: two 4×4 frames (red, green). Weapon: 2×2 blue. Effect: two 1×1 frames (yellow, magenta). */
async function loadFixtures(page: Page) {
  await region(page, 'Character sheet').locator('input[type=file]').first()
    .setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await png(page, 2, 4, 4, ['#ff0000', '#00ff00']) })
  await page.getByRole('spinbutton', { name: 'Columns', exact: true }).fill('2')
  await expect(page.getByText('Frame 4 × 4px · 2 frames')).toBeVisible()
  await region(page, 'Weapon sheet / single frame').locator('input[type=file]').first()
    .setInputFiles({ name: 'blade.png', mimeType: 'image/png', buffer: await png(page, 1, 2, 2, ['#0000ff']) })
  await region(page, 'Effect sheet').locator('input[type=file]').first()
    .setInputFiles({ name: 'fx.png', mimeType: 'image/png', buffer: await png(page, 2, 1, 1, ['#ffff00', '#ff00ff']) })
  await page.getByRole('spinbutton', { name: 'fx columns' }).fill('2')
}

/** Weapon at (1,1) on every frame, a 2×2 occlusion region on frame 1, the whole weapon behind on frame 2, effect at (4,0). */
async function placeLayers(page: Page) {
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('1')
  await page.getByRole('spinbutton', { name: 'Y', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Weapon settings to all frames' }).click()
  await page.getByRole('button', { name: 'Add region' }).click()
  await page.getByRole('spinbutton', { name: 'Region 1 w' }).fill('2')
  await page.getByRole('spinbutton', { name: 'Region 1 h' }).fill('2')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await page.getByRole('checkbox', { name: 'Whole weapon behind the character on this frame' }).check()
  await page.getByRole('button', { name: 'Adjust effect' }).click()
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('4')
  await page.getByRole('button', { name: 'Effect settings to all frames' }).click()
  await page.getByRole('button', { name: 'Adjust weapon' }).click()
}

test('composes weapon, effect and occlusion layers per frame and exports decodable layer sheets', async ({ page }) => {
  await openComposer(page)
  await loadFixtures(page)
  await placeLayers(page)
  const { zip } = await downloadZip(page, 'Export layer ZIP')
  const doc = JSON.parse(await zip.file('layer_composer.json')!.async('text'))
  const { originX, originY } = doc.output.viewport
  expect(doc.format).toBe('frameronin-layer-composer')
  expect(doc.frames).toHaveLength(2)
  expect(doc.frames[0]).toMatchObject({ weapon: { visible: true, assetId: 'weapon_blade', x: 1, y: 1, pivot: { x: 1, y: 1 }, rotationDeg: 0, scale: 1 },
    effect: { visible: true, x: 4, y: 0, frame: 1, opacity: 1 }, occlusionBehind: false, occlusionRects: [{ x: 0, y: 0, w: 2, h: 2 }] })
  expect(doc.frames[1]).toMatchObject({ occlusionBehind: true, effect: { frame: 2 } })
  const at = (x: number, y: number): [number, number] => [x - originX, y - originY]
  const frame = async (layer: string, n: number) => zip.file(`frames/${layer}/${layer}_000${n}.png`)!.async('nodebuffer')
  // Frame 1: the occluded corner (1,1) shows the character, the rest of the weapon stays in front.
  expect(await pixels(page, await frame('composite', 1), [at(0, 0), at(1, 1), at(2, 2), at(2, 1), at(4, 0), at(5, 5)]))
    .toEqual([RED, RED, BLUE, BLUE, YELLOW, CLEAR])
  // Frame 2: the whole weapon is behind the character; the effect advances to its second frame.
  expect(await pixels(page, await frame('composite', 2), [at(1, 1), at(2, 2), at(4, 0)])).toEqual([GREEN, GREEN, MAGENTA])
  expect(await pixels(page, await frame('weapon', 2), [at(1, 1), at(0, 0)])).toEqual([BLUE, CLEAR])
  expect(await pixels(page, await frame('occlusion', 1), [at(1, 1), at(2, 2)])).toEqual([RED, CLEAR])
  const sheet = await zip.file('occlusion_layer_sheet.png')!.async('nodebuffer')
  const width = doc.output.frameWidth
  expect(await pixels(page, sheet, [[width + 2 - originX, 2 - originY]])).toEqual([GREEN])
  for (const name of ['character_layer_sheet.png', 'weapon_layer_sheet.png', 'effect_layer_sheet.png', 'composite_layer_sheet.png', 'project/character.png', 'project/weapons/weapon_blade.png', 'project/effects/effect_fx.png']) {
    expect(zip.file(name), name).not.toBeNull()
  }
})

test('reloads an exported project ZIP with placements, occlusion and assets intact', async ({ page }, testInfo) => {
  await openComposer(page)
  await loadFixtures(page)
  await placeLayers(page)
  const { zip, download } = await downloadZip(page, 'Export composite ZIP')
  const original = JSON.parse(await zip.file('layer_composer.json')!.async('text'))
  const saved = testInfo.outputPath('project.zip')
  await download.saveAs(saved)
  await openComposer(page, false)
  await page.locator('input[accept=".zip,application/zip,application/x-zip-compressed"]').setInputFiles(saved)
  await expect(page.getByText('Project loaded. You can keep editing.')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'Region 1 w' })).toHaveValue('2')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await expect(page.getByRole('checkbox', { name: 'Whole weapon behind the character on this frame' })).toBeChecked()
  const json = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON' }).click()
  const reloaded = JSON.parse(await readFile(await (await json).path(), 'utf8'))
  const strip = (doc: { frames: unknown[]; weapons: unknown[]; effects: unknown[]; output: unknown }) => ({ frames: doc.frames, weapons: doc.weapons, effects: doc.effects, output: doc.output })
  expect(strip(reloaded)).toEqual(strip(original))
})

test('drags, sets the pivot from the context menu, rotates, zooms and undoes on the preview', async ({ page }) => {
  await openComposer(page)
  await loadFixtures(page)
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('1')
  const json = async () => {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download JSON' }).click()
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  const { originX, originY } = (await json()).output.viewport
  const canvas = page.locator('canvas[aria-label="Layer preview"]')
  /** Screen position of a character-frame pixel centre, measured after scrolling the preview into view. */
  const screen = async (x: number, y: number) => {
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.evaluate((element: HTMLCanvasElement) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left, top: rect.top, scale: rect.width / element.width }
    })
    return { x: box.left + (x - originX + 0.5) * box.scale, y: box.top + (y - originY + 0.5) * box.scale, scale: box.scale }
  }
  const start = await screen(2, 1)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 2 * start.scale, start.y + start.scale, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('3')
  await expect(page.getByRole('spinbutton', { name: 'Y', exact: true })).toHaveValue('1')
  await page.getByRole('button', { name: 'Undo step' }).click()
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('1')
  // Pivot at the weapon's top-left pixel: the pivot moves, the drawn weapon does not.
  const corner = await screen(1, 0)
  await page.mouse.click(corner.x, corner.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Set pivot here' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Pivot X' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'Pivot Y' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('1')
  await page.getByRole('button', { name: 'Rotate right 15°' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Rotation (°)' })).toHaveValue('15')
  const doc = await json()
  expect(doc.frames[0].weapon).toMatchObject({ x: 1, y: 0, pivot: { x: 0, y: 0 }, rotationDeg: 15 })
  const middle = await screen(2, 2)
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.wheel(0, -100)
  await expect(page.getByText('Zoom 110%')).toBeVisible()
  await page.getByRole('button', { name: 'View 100%' }).click()
  await expect(page.getByText('Zoom 100%')).toBeVisible()
  // Occlusion brush: one stroke across the character, then undo it.
  await page.getByRole('button', { name: 'Paint occlusion' }).click()
  const from = await screen(0, 3)
  const to = await screen(3, 3)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up()
  const painted = (await json()).frames[0].occlusionBrushStrokes
  expect(painted).toHaveLength(1)
  expect(painted[0].size).toBe(8)
  expect(painted[0].points[0]).toEqual({ x: 0, y: 3 })
  expect(painted[0].points.at(-1)).toEqual({ x: 3, y: 3 })
  await page.getByRole('button', { name: 'Undo stroke' }).click()
  expect((await json()).frames[0].occlusionBrushStrokes).toEqual([])
})

test('applies per-frame transforms from a weapon placement JSON', async ({ page }) => {
  await openComposer(page)
  await loadFixtures(page)
  await region(page, 'Weapon sheet / single frame').locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'placements.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ frames: [{ weapon: { x: 5, y: 2, rotationDeg: 30, scalePercent: 150 } }, { weapon: { visible: false } }] })),
  })
  await expect(page.getByText('Weapon placements loaded for 2 frames.')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'X', exact: true })).toHaveValue('5')
  await expect(page.getByRole('spinbutton', { name: 'Rotation (°)' })).toHaveValue('30')
  await expect(page.getByRole('spinbutton', { name: 'Scale %' })).toHaveValue('150')
  await page.getByRole('spinbutton', { name: 'Frame', exact: true }).fill('2')
  await expect(page.getByText('Frame 2 / 2 · weapon frame None · effect frame 2')).toBeVisible()
})

test('selects actions from character JSON, exports a weapon library and merges weapon.json files', async ({ page }) => {
  await openComposer(page)
  await loadFixtures(page)
  await region(page, 'Character sheet').locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'hero.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ columns: 2, rows: 1, fps: 6, animations: { idle: [0], attack: { frames: [1, 0], loop: false } } })),
  })
  await expect(page.getByText('Action attack: 2 frames')).toBeVisible()
  const { zip } = await downloadZip(page, 'Export weapon library')
  const weapon = JSON.parse(await zip.file('blade/weapon.json')!.async('text'))
  expect(zip.file('blade/weapon.png')).not.toBeNull()
  expect(zip.file('blade/effects.json')).not.toBeNull()
  expect(weapon.type).toBe('ronin_one_image_weapon')
  expect(Object.keys(weapon.weapon.actions)).toEqual(['attack'])
  expect(weapon.weapon.actions.attack).toMatchObject({ fps: 6, loop: false })
  expect(weapon.weapon.actions.attack.frames.map((f: { characterSourceRect: { x: number } }) => f.characterSourceRect.x)).toEqual([4, 0])
  const second = { ...weapon, weapon: { ...weapon.weapon, actions: { attack: { ...weapon.weapon.actions.attack, fps: 12 }, idle: weapon.weapon.actions.attack } } }
  const merged = page.waitForEvent('download')
  await page.getByLabel('Merge weapon JSON').setInputFiles([
    { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(weapon)) },
    { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(second)) },
  ])
  const result = JSON.parse(await readFile(await (await merged).path(), 'utf8'))
  expect(Object.keys(result.weapon.actions).sort()).toEqual(['attack', 'idle'])
  expect(result.weapon.actions.attack.fps).toBe(12)
  await expect(page.getByText('Merged 2 weapon actions; later files replaced: attack.')).toBeVisible()
  await page.getByRole('combobox', { name: 'Action', exact: true }).click()
  await page.getByTitle('idle (1)').click()
  await expect(page.getByText('Action idle: 1 frames')).toBeVisible()
})

test('home tile 27 opens the smart composer with the PSD composer as a second tab, and publisher weapons load on demand', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  const body = await png(page, 1, 3, 3, ['#123456'])
  const requests: string[] = []
  await page.route('https://frameronin.com/weapon-presets/**', route => {
    requests.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'image/png', body })
  })
  await page.getByText('Layer Composer', { exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Smart Layer Composer' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('input[id$="-width"]').first()).toBeAttached()
  await page.getByText('Publisher weapon silhouettes (177)').click()
  await page.getByLabel('Search weapon number').fill('6510')
  await page.getByRole('button', { name: 'Weapon 6510' }).click()
  await expect(page.getByRole('button', { name: 'Remove weapon-6510' })).toBeVisible()
  expect(requests).toContain('https://frameronin.com/weapon-presets/weapon-6510.png?v=light-gray')
  await page.getByRole('tab', { name: 'PSD / raster composer' }).click()
  await expect(page.getByText('Choose or drop images', { exact: true })).toBeVisible()
})

// ---------- Godot export (set FRAMERONIN_GODOT to a Godot 4 console binary for the headless run) ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

test('exports a Godot project with one SpriteFrames per layer, a synced combined scene and a weapon scene', async ({ page }, testInfo) => {
  test.setTimeout(4 * GODOT_TIMEOUT_MS)
  await openComposer(page)
  await loadFixtures(page)
  await placeLayers(page)
  const { zip } = await downloadZip(page, 'Export Godot project')
  for (const layer of ['character', 'weapon', 'effect', 'occlusion']) {
    expect(await zip.file(`layers/${layer}.tres`)!.async('text')).toContain('[gd_resource type="SpriteFrames"')
    expect(zip.file(`layers/${layer}.png`), layer).not.toBeNull()
  }
  const scene = await zip.file('LayerComposite.tscn')!.async('text')
  expect(scene.match(/type="AnimatedSprite2D"/g)).toHaveLength(4)
  expect(await zip.file('weapon/WeaponComposite.tscn')!.async('text')).toContain('position = Vector2(2, 2)')
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = testInfo.outputPath('godot')
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/layer_composite_smoke.gd', join(dir, 'layer_composite_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://layer_composite_smoke.gd'])
  expect(smoke.output).toContain('LAYER COMPOSITE SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})
