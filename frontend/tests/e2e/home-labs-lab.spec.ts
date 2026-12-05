import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

type Box = [x: number, y: number, w: number, h: number, color: string]

/** Draw a PNG in the page and return its bytes. */
async function png(page: Page, width: number, height: number, boxes: Box[], background = ''): Promise<Buffer> {
  const data = await page.evaluate(({ width, height, boxes, background }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height) }
    for (const [x, y, w, h, color] of boxes) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h) }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, boxes, background })
  return Buffer.from(data, 'base64')
}

async function download(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await click()
  return readFile(await (await pending).path())
}

async function decode(page: Page, bytes: Buffer, points: [number, number][]): Promise<{ width: number; height: number; pixels: number[][] }> {
  return page.evaluate(async ({ data, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, pixels: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, { data: bytes.toString('base64'), points })
}

async function extract(zip: JSZip, dir: string): Promise<void> {
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

test('camera view draws centre target presets and a sprite on the centre plane', async ({ page }) => {
  await page.goto('/tool/cameraView')
  const canvas = page.locator('canvas[aria-label="Camera orbit preview"]')
  const count = (rgb: [number, number, number], tolerance = 40) => canvas.evaluate((element, { rgb, tolerance }) => {
    const c = element as HTMLCanvasElement
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - rgb[0]) + Math.abs(data[i + 1] - rgb[1]) + Math.abs(data[i + 2] - rgb[2]) < tolerance) n++
    return n
  }, { rgb, tolerance })
  const targets = page.getByRole('group', { name: 'Centre target' })
  expect(await count([255, 228, 173], 12)).toBeGreaterThan(50)
  await targets.getByRole('button', { name: 'Red cube 1×1' }).click()
  await expect(targets.getByRole('button', { name: 'Red cube 1×1' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => count([229, 56, 59], 60)).toBeGreaterThan(400)
  expect(await count([255, 228, 173], 12)).toBe(0)
  await targets.getByRole('button', { name: 'Blue pillar 1×5×1' }).click()
  const pillar = await count([47, 111, 224], 70)
  await targets.getByRole('button', { name: 'Green cube 2×2' }).click()
  await expect.poll(() => count([47, 191, 113], 70)).toBeGreaterThan(pillar / 3)
  await targets.getByRole('button', { name: 'Clear' }).click()
  await expect.poll(() => count([47, 191, 113], 70)).toBe(0)

  const sprite = await png(page, 8, 16, [[0, 0, 8, 16, '#ff00ff']])
  await page.getByLabel('Choose sprite').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: sprite })
  await expect.poll(() => count([255, 0, 255], 10)).toBeGreaterThan(400)
  const before = await count([255, 0, 255], 10)
  await page.getByLabel('Plane height').fill('4')
  await expect.poll(() => count([255, 0, 255], 10)).toBeGreaterThan(before * 1.5)
  await page.getByRole('button', { name: 'Remove sprite' }).click()
  await expect.poll(() => count([255, 0, 255], 10)).toBe(0)

  await page.locator('section[aria-label="Reference sprite on the centre plane"] > div').first().evaluate((zone, data) => {
    const transfer = new DataTransfer()
    transfer.setData('application/x-frameronin-stash-url', 'data:image/png;base64,' + data)
    transfer.setData('application/x-frameronin-stash-name', 'stash-hero.png')
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, sprite.toString('base64'))
  await expect.poll(() => count([255, 0, 255], 10)).toBeGreaterThan(400)
})

test('Wawaji ornament extraction patches the base and writes the slice data and Godot pins', async ({ page }) => {
  await page.goto('/tool/wawaji')
  const frame = await png(page, 96, 64, [[40, 0, 16, 12, '#ff0000'], [80, 26, 12, 12, '#ffff00']], '#2040c0')
  await page.getByLabel('Source image').setInputFiles({ name: 'frame.png', mimeType: 'image/png', buffer: frame })
  await page.getByText('Ornament extraction', { exact: true }).click()
  const picker = page.locator('canvas[aria-label="Ornament selection"]')
  const box = (await picker.boundingBox())!
  await page.mouse.move(box.x + box.width * 10 / 96, box.y + box.height * 40 / 64)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 20 / 96, box.y + box.height * 50 / 64)
  await page.mouse.up()
  const lines = page.getByLabel('Ornament rectangles')
  await expect(lines).toHaveValue(/^ornament_1, \d+, \d+, \d+, \d+$/)
  await lines.fill('crest, 40, 0, 16, 12\ngem, 80, 26, 12, 12\nbad line')
  await page.getByRole('button', { name: 'Download ornament package (ZIP)' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Check line 3' })).toBeVisible()
  await lines.fill('crest, 40, 0, 16, 12\ngem, 80, 26, 12, 12')
  const bytes = await download(page, () => page.getByRole('button', { name: 'Download ornament package (ZIP)' }).click())
  const zip = await JSZip.loadAsync(bytes)
  const slice = JSON.parse(await zip.file('frame.slice.json')!.async('string'))
  expect(slice.ornaments.map((o: { name: string; pin: object }) => [o.name, o.pin])).toEqual([['crest', { h: 'center', v: 'top' }], ['gem', { h: 'right', v: 'center' }]])
  const base = await decode(page, await zip.file('frame_base.png')!.async('nodebuffer'), [[48, 4], [86, 32]])
  expect(base.pixels).toEqual([[32, 64, 192, 255], [32, 64, 192, 255]])
  const crest = await decode(page, await zip.file('ornaments/crest.png')!.async('nodebuffer'), [[8, 6]])
  expect([crest.width, crest.height, ...crest.pixels[0]]).toEqual([16, 12, 255, 0, 0, 255])
  expect(await zip.file('frame_frame.tscn')!.async('string')).toContain('path="res://ui/frame/ornaments/gem.png"')
  expect(await zip.file('repin_ornaments.gd')!.async('string')).toContain('const SLICE_PATH := "res://ui/frame/frame.slice.json"')
})

test('Wawaji Godot export writes AnimationPlayer, SpriteFrames, merged copies and NPC.json that load in Godot', async ({ page }, testInfo) => {
  test.setTimeout(5 * GODOT_TIMEOUT_MS)
  await page.goto('/tool/wawaji')
  await page.getByRole('button', { name: 'Try sample' }).click()
  await page.getByText('Godot / NPC export', { exact: true }).click()
  const sheet = page.locator('[data-godot-sheet="1"]')
  await sheet.getByLabel('Columns').fill('2')
  await sheet.getByLabel('Rows').fill('1')
  const action = page.locator('[data-godot-action="0"]')
  await action.getByLabel('Frames (e.g. 1-4, 6) 1').fill('1')
  const picker = page.locator('canvas[aria-label="Frame picker"]')
  const box = (await picker.boundingBox())!
  await picker.click({ position: { x: box.width * 0.75, y: box.height / 2 } })
  await expect(action.getByLabel('Frames (e.g. 1-4, 6) 1')).toHaveValue('1, 2')
  await page.getByRole('button', { name: 'Add action' }).click()
  await page.locator('[data-godot-action="1"]').getByLabel('Frames (e.g. 1-4, 6) 2').fill('9')
  await page.getByRole('button', { name: 'Download AnimationPlayer scene (ZIP)' }).click()
  await expect(page.getByRole('alert')).toContainText('Frames: use numbers')
  await page.locator('[data-godot-action="1"]').getByRole('button', { name: 'Remove' }).click()

  const player = await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download AnimationPlayer scene (ZIP)' }).click()))
  const scene = await player.file('npc/npc_animation.tscn')!.async('string')
  expect(scene).toContain('path="res://npc/sheet_1.png"')
  expect(scene).toContain('"values": [0, 1]')
  const frames = await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download SpriteFrames resource (ZIP)' }).click()))
  expect(await frames.file('npc/npc_sprite_frames.tres')!.async('string')).toContain('region = Rect2(16, 0, 16, 16)')
  const npc = await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download NPC.json (ZIP)' }).click()))
  const npcJson = JSON.parse(await npc.file('npc/npc.json')!.async('string'))
  expect(npcJson).toMatchObject({ format: 'frameronin-npc-sheets', targetHeightMetres: 1.7, sheets: [{ columns: 2, rows: 1, frameWidth: 16 }],
    actions: [{ name: 'row_1', frames: [0, 1], loop: true }] })
  expect(npcJson.pixelsPerMetre).toBeCloseTo(16 / 1.7, 3)

  const host = '[gd_scene load_steps=2 format=3]\n\n[sub_resource type="RectangleShape2D" id="RectangleShape2D_a"]\nsize = Vector2(8, 8)\n\n[node name="Host" type="Node2D"]\n\n[node name="Body" type="Area2D" parent="."]\n\n[node name="Shape" type="CollisionShape2D" parent="Body"]\nshape = SubResource("RectangleShape2D_a")\n'
  const hostFrames = '[gd_resource type="SpriteFrames" load_steps=2 format=3]\n\n[ext_resource type="Texture2D" path="res://npc/sheet_1.png" id="1_old"]\n\n[resource]\nanimations = [{\n"frames": [{\n"duration": 1.0,\n"texture": ExtResource("1_old")\n}],\n"loop": true,\n"name": &"idle",\n"speed": 5.0\n}]\n'
  const merge = page.getByLabel('Write into a copy of my .tscn / .tres')
  const mergedScene = await JSZip.loadAsync(await download(page, () => merge.setInputFiles({ name: 'host.tscn', mimeType: 'text/plain', buffer: Buffer.from(host) })))
  const mergedText = await mergedScene.file('npc/host.tscn')!.async('string')
  expect(mergedText).toContain('[node name="FrameRoninSprite" type="Sprite2D" parent="."]')
  expect(mergedText).toContain('shape = SubResource("RectangleShape2D_a")')
  const mergedFrames = await JSZip.loadAsync(await download(page, () => merge.setInputFiles({ name: 'host_frames.tres', mimeType: 'text/plain', buffer: Buffer.from(hostFrames) })))
  const mergedFramesText = await mergedFrames.file('npc/host_frames.tres')!.async('string')
  expect(mergedFramesText).toMatch(/&"idle"[\s\S]*&"row_1"/)
  await merge.setInputFiles({ name: 'broken.tscn', mimeType: 'text/plain', buffer: Buffer.from('not a scene') })
  await expect(page.getByRole('alert')).toContainText('Godot 4 text scene')

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const project = testInfo.outputPath('godot-wawaji-npc')
  await mkdir(project, { recursive: true })
  await writeFile(join(project, 'project.godot'), 'config_version=5\n\n[application]\n\nconfig/name="Wawaji smoke"\n')
  for (const zip of [player, frames, mergedScene, mergedFrames]) await extract(zip, project)
  await page.goto('/tool/wawaji')
  const frameBytes = await png(page, 96, 64, [[40, 0, 16, 12, '#ff0000'], [80, 26, 12, 12, '#ffff00']], '#2040c0')
  await page.getByLabel('Source image').setInputFiles({ name: 'frame.png', mimeType: 'image/png', buffer: frameBytes })
  await page.getByText('Ornament extraction', { exact: true }).click()
  await page.getByLabel('Ornament rectangles').fill('crest, 40, 0, 16, 12\ngem, 80, 26, 12, 12')
  await extract(await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download ornament package (ZIP)' }).click())), join(project, 'ui/frame'))
  await copyFile('tests/fixtures/godot/wawaji_smoke.gd', join(project, 'wawaji_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', project, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', project, '--script', 'res://wawaji_smoke.gd'])
  expect(smoke.output, smoke.output).toContain('WAWAJI SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})

test('Wawaji map layers segment by alpha, closed outlines and a painted label mask', async ({ page }) => {
  await page.goto('/tool/wawaji')
  const map = await png(page, 40, 30, [[2, 2, 6, 6, '#aa3300'], [20, 10, 10, 12, '#00aa33'], [36, 26, 1, 1, '#ffffff']])
  await page.getByLabel('Source image').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: map })
  await page.getByText('Map layers', { exact: true }).click()
  await page.getByLabel('Minimum region (px)').fill('4')
  await page.getByLabel('Tile size').fill('8')
  await page.getByRole('button', { name: 'Find regions' }).click()
  await expect(page.locator('output').filter({ hasText: 'regions' })).toHaveText('2 regions')
  const zip = await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download map layers (ZIP)' }).click()))
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'))
  expect(manifest.regions.map((r: { x: number; y: number; width: number; height: number; tiles: object }) => [r.x, r.y, r.width, r.height, r.tiles]))
    .toEqual([[2, 2, 6, 6, { x: 0, y: 0, width: 1, height: 1 }], [20, 10, 10, 12, { x: 2, y: 1, width: 2, height: 2 }]])
  const obstacle = await decode(page, await zip.file('obstacles/obstacle_002.png')!.async('nodebuffer'), [[0, 0]])
  expect([obstacle.width, obstacle.height, ...obstacle.pixels[0]]).toEqual([10, 12, 0, 170, 51, 255])
  const mask = await decode(page, await zip.file('mask.png')!.async('nodebuffer'), [[3, 3], [15, 15]])
  expect(mask.pixels).toEqual([[255, 255, 255, 255], [0, 0, 0, 255]])

  const outlined = await png(page, 40, 30, [[4, 4, 12, 12, '#000000'], [5, 5, 10, 10, '#55aaff'], [22, 6, 14, 14, '#000000'], [23, 7, 12, 12, '#ffcc00']], '#ffffff')
  await page.getByLabel('Source image').setInputFiles({ name: 'outlined.png', mimeType: 'image/png', buffer: outlined })
  await page.getByText('Closed outlines', { exact: true }).click()
  await page.getByLabel('Minimum region (px)').fill('4')
  await page.getByRole('button', { name: 'Find regions' }).click()
  await expect(page.locator('output').filter({ hasText: 'regions' })).toHaveText('2 regions')
  await page.getByText('Fill-marker colour', { exact: true }).click()
  const filled = await JSZip.loadAsync(await download(page, () => page.getByRole('button', { name: 'Download map layers (ZIP)' }).click()))
  const background = await decode(page, await filled.file('background.png')!.async('nodebuffer'), [[10, 10], [1, 1]])
  expect(background.pixels).toEqual([[255, 0, 255, 255], [255, 255, 255, 255]])

  await page.getByText('Label mask', { exact: true }).click()
  const painter = page.locator('canvas[aria-label="Label mask painter"]')
  const box = (await painter.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 6 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Find regions' }).click()
  await expect(page.locator('output').filter({ hasText: 'regions' })).toHaveText('1 regions')
})
