import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

/**
 * "Load Godot" restores a map from a hosted Map Stitch 2 Godot export (`<name>_godot.json`, version 3) as a ZIP, as an
 * unzipped folder chosen after the manifest, or from loose FrameRonin manifest + image files. Fixtures are synthetic.
 */

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

function solidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgba).flat())])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const ROOT = 'PixelworkMapStitch/demo'
const RIGHT = '0.85,0'

function circle(cx: number, cy: number, r: number, count: number): Array<{ x: number; y: number }> {
  return Array.from({ length: count }, (_, i) => ({ x: cx + Math.cos((i / count) * Math.PI * 2) * r, y: cy + Math.sin((i / count) * Math.PI * 2) * r }))
}

/** Image files (relative to the resource root) and the hosted v3 manifest that references them. */
function hostedExport(): { images: Record<string, Buffer>; manifest: Record<string, unknown> } {
  const images: Record<string, Buffer> = {
    'images/overall/source.png': solidPng(200, 100, [60, 140, 60, 255]),
    'images/overall/tile_0_85_0.png': solidPng(200, 100, [70, 120, 180, 255]),
    'images/surface/source.png': solidPng(200, 100, [150, 120, 70, 255]),
    'images/object/tile_0_85_0.png': solidPng(200, 100, [255, 255, 255, 128]),
    'images/mask/source.png': solidPng(200, 100, [255, 255, 255, 255]),
  }
  const tile = (key: string, layer: string, image: string, x: number) => ({ key, layer, image, tile: { x, y: 0, w: 1, h: 1 }, feather: { top: 0, right: 0, bottom: 0, left: 20 } })
  const manifest = {
    version: 3, format: 'godot', resource_root: ROOT, image_effects_baked: true, tile_stack_order: [RIGHT, '0,0'],
    overlap: { horizontal_percent: 15, vertical_percent: 12 },
    layers: [
      { id: 'overall', tiles: [tile('0,0', 'overall', 'images/overall/source.png', 0), tile(RIGHT, 'overall', 'images/overall/tile_0_85_0.png', 0.85)] },
      { id: 'surface', tiles: [tile('0,0', 'surface', 'images/surface/source.png', 0)] },
      { id: 'object', tiles: [tile(RIGHT, 'object', 'images/object/tile_0_85_0.png', 0.85)] },
      { id: 'mask', tiles: [tile('0,0', 'mask', 'images/mask/source.png', 0)] },
    ],
    annotations: {
      version: 1,
      layers: [
        { id: 'collision', shapes: [{ tile_key: '0,0', layer: 'collision', mode: 'rectangle', local_points: [{ x: 10, y: 10 }, { x: 60, y: 40 }] }] },
        { id: 'adjust', shapes: [{ tile_key: RIGHT, layer: 'adjust', mode: 'polygon', local_points: [{ x: 20, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 80 }, { x: 20, y: 80 }] }] },
        { id: 'occlusion', shapes: [
          { tile_key: '0,0', layer: 'occlusion', mode: 'free', local_points: circle(140, 50, 30, 120) },
          { tile_key: '0,0', layer: 'bogus', mode: 'polygon', local_points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }] },
          { tile_key: '0,0', layer: 'top', mode: 'rectangle', local_bounds: { x: 150, y: -20, width: 80, height: 60 } },
        ] },
      ],
    },
  }
  return { images, manifest }
}

async function hostedZip(extra?: (zip: JSZip) => void): Promise<Buffer> {
  const { images, manifest } = hostedExport()
  const zip = new JSZip()
  for (const [path, bytes] of Object.entries(images)) zip.file(`${ROOT}/${path}`, bytes)
  zip.file(`${ROOT}/demo_godot.json`, JSON.stringify(manifest))
  zip.file(`${ROOT}/demo_annotations.json`, JSON.stringify(manifest.annotations))
  extra?.(zip)
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function openMapStitch(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
}

async function regionCount(page: Page, key: string): Promise<number> {
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await page.locator(`[data-tile-key="${key}"]`).click()
  const draw = panel.getByRole('button', { name: 'Draw regions' })
  if (await draw.isVisible()) await draw.click()
  return page.getByLabel(`Regions ${key}`).locator('polygon[data-region-kind]').count()
}

test('the Godot reader maps hosted layers, stack order, baked feathers and annotation shapes', async ({ page }) => {
  await page.goto('/')
  const zip = (await hostedZip(z => z.file('../evil.png', solidPng(2, 2, [0, 0, 0, 255])))).toString('base64')
  const traversal = JSON.stringify({ ...hostedExport().manifest, layers: [{ id: 'overall', tiles: [{ key: '0,0', image: '../outside.png', tile: { x: 0, y: 0, w: 1, h: 1 } }] }] })
  const result = await page.evaluate(async ({ zip, traversal }) => {
    const path = '/src/lib/mapStitchGodotImport.ts'
    const lib: typeof import('../../src/lib/mapStitchGodotImport') = await import(path)
    const bytes = Uint8Array.from(atob(zip), c => c.charCodeAt(0))
    const restored = await lib.readGodotStitch([new File([bytes], 'demo.zip', { type: 'application/zip' })])
    const { snapshot } = restored
    const regions = Object.fromEntries(Object.entries(snapshot.regions).map(([key, list]) => [key, list!.map(region => ({ kind: region.kind, points: region.points }))]))
    let rejected = ''
    try {
      await lib.readGodotStitch([new File([traversal], 'demo_godot.json', { type: 'application/json' })])
    } catch (error) {
      rejected = String(error)
    }
    return {
      source: [snapshot.source.width, snapshot.source.height], tiles: snapshot.tiles, uploads: Object.keys(snapshot.uploads),
      layers: Object.fromEntries(Object.entries(snapshot.layers).map(([key, value]) => [key, Object.keys(value ?? {}).sort()])),
      order: snapshot.order, feathers: snapshot.feathers, regions, overlap: restored.overlap, rejected,
    }
  }, { zip, traversal })
  expect(result.source).toEqual([200, 100])
  expect(result.tiles).toEqual({ [RIGHT]: { x: 0.85, y: 0, w: 1, h: 1 } })
  expect(result.uploads).toEqual([RIGHT])
  expect(result.layers).toEqual({ '0,0': ['mask', 'surface'], [RIGHT]: ['object'] })
  expect(result.order).toEqual({ [RIGHT]: 0, '0,0': 1 })
  expect(result.feathers[RIGHT]).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
  expect(result.overlap).toEqual({ horizontal: 15, vertical: 12 })
  const centre = result.regions['0,0']
  expect(centre.map(region => region.kind)).toEqual(['collision', 'occlusion', 'top'])
  expect(centre[0].points).toEqual([[10, 10], [60, 10], [60, 40], [10, 40]])
  expect(centre[1].points.length).toBeGreaterThanOrEqual(3)
  expect(centre[1].points.length).toBeLessThanOrEqual(64)
  expect(centre[2].points).toEqual([[150, 0], [200, 0], [200, 40], [150, 40]])
  expect(result.regions[RIGHT]).toEqual([{ kind: 'adjust', points: [[20, 20], [120, 20], [120, 80], [20, 80]] }])
  expect(result.rejected).toContain('图片路径无效')
})

test('Load Godot restores a hosted Map Stitch 2 ZIP with its tiles and regions', async ({ page }) => {
  await openMapStitch(page)
  await page.getByLabel('Load Godot').setInputFiles({ name: 'demo_godot.zip', mimeType: 'application/zip', buffer: await hostedZip() })
  await expect(page.getByText('Godot project restored.')).toBeVisible()
  await expect(page.locator(`[data-tile-key="${RIGHT}"]`)).toBeVisible()
  expect(await regionCount(page, '0,0')).toBe(3)
})

test('a hosted manifest picked alone asks for the export folder and then restores the map', async ({ page }) => {
  const { images, manifest } = hostedExport()
  const folder = test.info().outputPath('demo')
  for (const [path, bytes] of Object.entries(images)) {
    await mkdir(dirname(join(folder, path)), { recursive: true })
    await writeFile(join(folder, path), bytes)
  }
  await writeFile(join(folder, 'demo_godot.json'), JSON.stringify(manifest))
  await openMapStitch(page)
  await page.getByLabel('Load Godot').setInputFiles({ name: 'demo_godot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(manifest)) })
  const prompt = page.getByRole('dialog', { name: 'Images still needed' })
  await expect(prompt).toContainText('5 images are still missing')
  const chooser = page.waitForEvent('filechooser')
  await prompt.getByRole('button', { name: 'Choose folder' }).click()
  await (await chooser).setFiles(folder)
  await expect(page.getByText('Godot project restored.')).toBeVisible()
  expect(await regionCount(page, RIGHT)).toBe(1)
})

test('the Godot image loader stops at the import pixel budget before decoding', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async ([wide, small]) => {
    const path = '/src/lib/mapStitchGodotFiles.ts'
    const lib: typeof import('../../src/lib/mapStitchGodotFiles') = await import(path)
    const source = (name: string, base64: string) => ({
      path: `images/${name}`,
      read: async () => new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'image/png' }),
    })
    const outcome = (task: Promise<unknown>) => task.then(() => 'loaded', (error: Error) => error.message)
    const tight = new lib.GodotImageLoader(150)
    const shared = new lib.GodotImageLoader(250)
    return {
      tooBig: await outcome(tight.load(source('wide.png', wide))),
      first: await outcome(shared.load(source('wide.png', wide))),
      second: await outcome(shared.load(source('small.png', small))),
    }
  }, [solidPng(20, 10, [0, 0, 0, 255]).toString('base64'), solidPng(10, 10, [0, 0, 0, 255]).toString('base64')] as const)
  expect(result.tooBig).toContain('20 × 10')
  expect(result.first).toBe('loaded')
  expect(result.second).toContain('10 × 10')
})

test('loose FrameRonin manifest and image files restore without a ZIP', async ({ page }) => {
  const manifest = {
    version: 1, format: 'frameronin-map-stitch-godot', view: 'topdown', overlap: { horizontal_percent: 10, vertical_percent: 10 }, expand_split: 4,
    tiles: [
      { key: '0,0', image: 'images/source_overall.png', raw: 'images/source_overall.png', layers: {}, feather: {}, order: 0, regions: [{ kind: 'collision', points: [[0, 0], [40, 0], [40, 30], [0, 30]] }] },
      { key: '0.9,0', tile: { x: 0.9, y: 0, w: 1, h: 1 }, image: 'images/tile_0p9_0_overall.png', raw: 'images/tile_0p9_0_overall.png', layers: {}, feather: {}, order: 0, regions: [] },
    ],
  }
  await openMapStitch(page)
  await page.getByLabel('Load Godot').setInputFiles([
    { name: 'map_stitch_godot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(manifest)) },
    { name: 'source_overall.png', mimeType: 'image/png', buffer: solidPng(120, 80, [60, 140, 60, 255]) },
    { name: 'tile_0p9_0_overall.png', mimeType: 'image/png', buffer: solidPng(120, 80, [70, 120, 180, 255]) },
  ])
  await expect(page.getByText('Godot project restored.')).toBeVisible()
  await expect(page.locator('[data-tile-key="0.9,0"]')).toBeVisible()
  expect(await regionCount(page, '0,0')).toBe(1)
})
