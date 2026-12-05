import JSZip from 'jszip'
import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function seedPng(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 100
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3c8d3c'
    ctx.fillRect(0, 0, 200, 100)
    ctx.fillStyle = '#7a4a2a'
    ctx.fillRect(130, 10, 50, 40)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(data, 'base64')
}

function clicker(page: Page, overlay: Locator) {
  return async (fx: number, fy: number) => {
    const box = (await overlay.boundingBox())!
    await page.mouse.click(box.x + fx * box.width, box.y + fy * box.height)
  }
}

async function drag(page: Page, overlay: Locator, path: Array<[number, number]>) {
  const box = (await overlay.boundingBox())!
  const [first, ...rest] = path
  await page.mouse.move(box.x + first[0] * box.width, box.y + first[1] * box.height)
  await page.mouse.down()
  for (const [fx, fy] of rest) await page.mouse.move(box.x + fx * box.width, box.y + fy * box.height, { steps: 6 })
  await page.mouse.up()
}

async function exportGodot(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download')
  await page.getByRole('dialog', { name: 'Godot export' }).getByRole('button', { name: 'Export Godot' }).click()
  return readFile((await (await download).path())!)
}

async function drawAllKinds(page: Page, panel: Locator, overlay: Locator) {
  const at = clicker(page, overlay)
  await at(0.02, 0.02)
  await at(0.3, 0.4)
  await expect(panel.getByText('1 regions')).toBeVisible()
  await panel.getByText('Adjust (sorting)', { exact: true }).click()
  await panel.getByText('Polygon', { exact: true }).click()
  for (const [fx, fy] of [[0.65, 0.1], [0.9, 0.1], [0.9, 0.5], [0.65, 0.5]] as const) await at(fx, fy)
  await page.keyboard.press('c')
  await expect(panel.getByText('2 regions')).toBeVisible()
  await panel.getByText('Topmost', { exact: true }).click()
  await panel.getByText('Freehand', { exact: true }).click()
  await drag(page, overlay, [[0.1, 0.7], [0.3, 0.7], [0.3, 0.95]])
  await expect(panel.getByText('3 regions')).toBeVisible()
  await panel.getByText('Occlusion', { exact: true }).click()
  await panel.getByText('Rectangle', { exact: true }).click()
  await at(0.6, 0.65)
  await page.keyboard.press('Escape')
  await at(0.6, 0.65)
  await at(0.8, 0.9)
  await expect(panel.getByText('4 regions')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(panel.getByText('3 regions')).toBeVisible()
  await at(0.6, 0.65)
  await at(0.8, 0.9)
  await panel.getByRole('button', { name: 'Delete mode' }).click()
  await expect(panel.getByText(/click any drawn region to remove it/)).toBeVisible()
  await at(0.15, 0.2)
  await expect(panel.getByText('3 regions')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('button', { name: 'Delete mode' })).toBeVisible()
  await panel.getByText('Collision', { exact: true }).click()
  await at(0.02, 0.02)
  await at(0.3, 0.4)
  await expect(panel.getByText('4 regions')).toBeVisible()
}

test('draws every region kind on the canvas, exports a playable Godot project with recovery, and restores it', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const seed = await seedPng(page)
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await page.locator('[data-tile-key="0,0"]').click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  const overlay = page.getByLabel('Regions 0,0')
  await drawAllKinds(page, panel, overlay)
  const kinds = await overlay.locator('polygon[data-region-kind]').evaluateAll(list => list.map(el => el.getAttribute('data-region-kind')))
  expect(kinds).toEqual(['adjust', 'top', 'occlusion', 'collision'])

  // Typing in a text field while drawing keeps C, Enter and Ctrl+Z out of the region editor.
  await panel.getByText('Layer prompts').click()
  const exclude = panel.getByLabel('Do not extract')
  await exclude.fill('rocks')
  await exclude.press('c')
  await exclude.press('Enter')
  await exclude.press('Control+z')
  await expect(panel.getByText('4 regions')).toBeVisible()
  await panel.getByText('Layer prompts').click()

  await page.route('**/characters/moon-owl-idle.png', route => route.fulfill({ status: 500, body: 'unavailable' }))
  await page.getByRole('button', { name: 'godot打包下载' }).click()
  const modal = page.getByRole('dialog', { name: 'Godot export' })
  await expect(modal.getByText(/The export failed: .*500/)).toBeVisible()
  const forced = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'Force export at original size' }).click()
  const zip = await JSZip.loadAsync(await readFile((await (await forced).path())!))
  await expect(modal.getByText(/Godot package downloaded/)).toBeVisible()
  expect(zip.file('characters/ember-fox-walk.png')).not.toBeNull()
  expect(zip.file('characters/moon-owl-idle.png')).toBeNull()
  const scene = await zip.file('Map.tscn')!.async('text')
  expect(scene).toContain('[node name="Player" type="CharacterBody2D" parent="Sorted"]')
  expect(scene).toContain('y_sort_enabled = true')
  expect(scene).toContain('[node name="Shape" type="CollisionPolygon2D" parent="Collision/collision_source_3"]')
  expect(scene).toContain('[node name="occlusion_source_2_area" type="Area2D" parent="OcclusionAreas"]')
  expect(scene).toContain('[node name="top_source_1" type="Sprite2D" parent="Top"]')
  expect(scene).toContain('[node name="adjust_source_0" type="Sprite2D" parent="Sorted"]')
  expect(await zip.file('project.godot')!.async('text')).toContain('run/main_scene="res://Map.tscn"')
  expect(await zip.file('scripts/player.gd')!.async('text')).toContain('KEY_Q')
  const manifest = JSON.parse(await zip.file('map_stitch_godot.json')!.async('text'))
  expect(manifest.format).toBe('frameronin-map-stitch-godot')
  expect(manifest.export_mode).toBe('lean')
  const spawn = manifest.spawn as { x: number; y: number }
  const centre = manifest.tiles.find((tile: { key: string }) => tile.key === '0,0')
  const [collision] = centre.regions.filter((region: { kind: string }) => region.kind === 'collision')
  const xs = collision.points.map((p: number[]) => p[0] + centre.pixel.x), ys = collision.points.map((p: number[]) => p[1] + centre.pixel.y)
  expect(spawn.x < Math.min(...xs) || spawn.x > Math.max(...xs) || spawn.y < Math.min(...ys) || spawn.y > Math.max(...ys)).toBe(true)
  const adjust = await zip.file('regions/adjust_source_0.png')!.async('base64')
  const size = await page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    return [image.width, image.height]
  }, adjust)
  expect(Math.abs(size[0] - 50)).toBeLessThanOrEqual(2)
  expect(Math.abs(size[1] - 40)).toBeLessThanOrEqual(2)
  const godotZip = await zip.generateAsync({ type: 'nodebuffer' })
  await writeFile(info.outputPath('map-stitch-godot.zip'), godotZip)

  await page.unroute('**/characters/moon-owl-idle.png')
  await modal.getByLabel('Scaled export').check()
  const scaledZip = await exportGodot(page)
  await writeFile(info.outputPath('map-stitch-godot-scaled.zip'), scaledZip)
  const scaled = await JSZip.loadAsync(scaledZip)
  const scaledManifest = JSON.parse(await scaled.file('map_stitch_godot.json')!.async('text'))
  expect(scaledManifest.export_scale).toBe(0.5)
  expect(scaledManifest.export_mode).toBe('full')
  expect(scaledManifest.tiles[0].pixel.width).toBe(100)
  expect(scaled.file('characters/moon-owl-idle.png')).not.toBeNull()
  await modal.getByRole('button', { name: 'Close', exact: true }).click()

  await panel.getByRole('button', { name: 'Finish drawing' }).click()
  await page.getByLabel('Load Godot').setInputFiles({ name: 'map.zip', mimeType: 'application/zip', buffer: godotZip })
  await expect(page.getByText('Godot project restored.')).toBeVisible()
  await page.locator('[data-tile-key="0,0"]').click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  await expect(panel.getByText('4 regions')).toBeVisible()
  expect(await page.getByLabel('Regions 0,0').locator('polygon[data-region-kind]').count()).toBe(4)
})

test('spawn search avoids collisions and reports when the map has no walkable ground', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/mapStitchGodot.ts'
    const lib: typeof import('../../src/lib/mapStitchGodot') = await import(path)
    const tile = (points: Array<[number, number]>) => [{
      key: '0,0', name: 'source', tile: { x: 0, y: 0, w: 1, h: 1 }, feather: { top: 0, right: 0, bottom: 0, left: 0 }, order: 0,
      pixel: { x: 0, y: 0, width: 100, height: 100 }, render: new Blob(), layers: {}, regions: [{ kind: 'collision' as const, points }],
    }]
    const rect = { x: 0, y: 0, width: 100, height: 100 }
    return {
      blocked: lib.findSpawnPoint(tile([[0, 0], [100, 0], [100, 100], [0, 100]]), rect, 8),
      offCentre: lib.findSpawnPoint(tile([[30, 30], [70, 30], [70, 70], [30, 70]]), rect, 8),
    }
  })
  expect(result.blocked).toBeNull()
  expect(result.offCentre).not.toBeNull()
  const { x, y } = result.offCentre!
  expect(x <= 22 || x >= 78 || y <= 22 || y >= 78).toBe(true)
})
