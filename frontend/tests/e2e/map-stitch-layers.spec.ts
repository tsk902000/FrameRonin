import { expect, test } from '@playwright/test'
import { gunzipSync } from 'node:zlib'
import { writeFile } from 'node:fs/promises'
import JSZip from 'jszip'

test('composites masks, reopens and appends maps, and produces engine packages', async ({ page }, info) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const lib = '/src/lib/mapRegionLayers.ts'
    const m: typeof import('../../src/lib/mapRegionLayers') = await import(lib)
    const unityPath = '/src/lib/mapRegionUnity.ts'
    const u: typeof import('../../src/lib/mapRegionUnity') = await import(unityPath)
    async function image(color: string, n: number) {
      const c = m.mapCanvas(2, 1),
        ctx = c.getContext('2d')!
      ctx.fillStyle = color
      ctx.fillRect(0, 0, n, 1)
      return new File([await m.canvasPng(c)], 'layer.png', { type: 'image/png' })
    }
    const r = m.newRegion(0, 0)
    r.files.ground = await image('red', 2)
    r.files.foreground = await image('blue', 2)
    r.files.black = await image('black', 2)
    r.files.white = await image('white', 1)
    const map = { width: 2, height: 1, regions: [r] }
    const engine = await m.godotRegionMap(map)
    const opened = await m.openRegionMap(new File([engine], 'map.zip'))
    const joined = m.appendRegionMap(map, opened, 1, 0)
    const pixels = [
      ...(await m.renderRegion(joined, joined.regions[1])).getContext('2d')!.getImageData(0, 0, 2, 1).data,
    ]
    let rejected = false
    try {
      m.appendRegionMap(map, opened, 0, 0)
    } catch {
      rejected = true
    }
    async function bytes(blob: Blob) {
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    }
    return {
      pixels,
      rejected,
      coords: joined.regions.map((r) => r.x),
      godot: await bytes(engine),
      unity: await bytes(await u.unityRegionMap(joined)),
    }
  })
  expect(result.pixels).toEqual([0, 0, 255, 255, 255, 0, 0, 255])
  expect(result.coords).toEqual([0, 1])
  expect(result.rejected).toBe(true)
  const zip = await JSZip.loadAsync(Buffer.from(result.godot), { checkCRC32: true })
  expect(await zip.file('project.godot')!.async('text')).toContain('res://Map.tscn')
  const scene = await zip.file('Map.tscn')!.async('text')
  expect(scene).toContain('z_index = 1')
  const tar = gunzipSync(Buffer.from(result.unity))
  const entries = new Map<string, Buffer>()
  for (let i = 0; i < tar.length && tar[i]; ) {
    const header = tar.subarray(i, i + 512)
    const name = header.subarray(0, 100).toString().replace(/\0.*$/, '')
    const size = parseInt(header.subarray(124, 136).toString(), 8)
    const checksum = parseInt(header.subarray(148, 156).toString(), 8)
    expect(header.reduce((sum, v, index) => sum + (index >= 148 && index < 156 ? 32 : v), 0)).toBe(checksum)
    entries.set(name, tar.subarray(i + 512, i + 512 + size))
    i += 512 + Math.ceil(size / 512) * 512
  }
  const prefab = [...entries.entries()].find(
    ([name, value]) => name.endsWith('/pathname') && value.toString().endsWith('.prefab'),
  )!
  const yaml = entries.get(prefab[0].replace('/pathname', '/asset'))!.toString()
  const spriteIds = [...yaml.matchAll(/fileID: 21300000, guid: (\w+)/g)].map((x) => x[1])
  expect(spriteIds).toHaveLength(4)
  for (const id of spriteIds) {
    expect(entries.get(id + '/asset.meta')!.toString()).toContain('spriteMode: 1')
    expect(
      entries
        .get(id + '/asset')!
        .subarray(1, 4)
        .toString(),
    ).toBe('PNG')
  }
  await writeFile(info.outputPath('map-godot.zip'), Buffer.from(result.godot))
  await writeFile(info.outputPath('Map.unitypackage'), Buffer.from(result.unity))
})

test('opens the layered map from home, imports legacy Godot tiles and prepares neighbor references', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Map layer editor', { exact: true }).first().click()
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 4, 2)
    return canvas.toDataURL().split(',')[1]
  })
  const zip = new JSZip()
  zip.file('images/source.png', Buffer.from(image, 'base64'))
  zip.file(
    'map_stitch_godot.json',
    JSON.stringify({
      version: 1,
      coordinate_system: 'top_left_origin_y_down_pixels',
      canvas: { width: 4, height: 2 },
      source: { width: 4, height: 2 },
      tiles: [{ image: 'images/source.png', pixel: { x: 0, y: 0, width: 4, height: 2 } }],
    }),
  )
  await page.getByLabel('Open project or FrameRonin Godot ZIP').setInputFiles({
    name: 'legacy.zip',
    mimeType: 'application/zip',
    buffer: await zip.generateAsync({ type: 'nodebuffer' }),
  })
  await expect(page.getByText('4 × 2 px')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Unload preview' }).check()
  await page.getByRole('checkbox', { name: 'Hide region' }).check()
  await page.getByRole('checkbox', { name: 'Hide region' }).uncheck()
  await page.getByRole('button', { name: 'Generate adjacent layer' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/region-0-0\.png/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const full = new JSZip()
  full.file('sources/source.png', Buffer.from(image, 'base64'))
  full.file(
    'frameronin-map.json',
    JSON.stringify({
      version: 1,
      width: 4,
      height: 2,
      regions: [
        [0, 0],
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ].map(([x, y]) => ({ x, y, files: { ground: 'sources/source.png' } })),
    }),
  )
  await page
    .getByLabel('Open project or FrameRonin Godot ZIP')
    .setInputFiles({
      name: 'neighbors.zip',
      mimeType: 'application/zip',
      buffer: await full.generateAsync({ type: 'nodebuffer' }),
    })
  await page.getByLabel('Layer', { exact: true }).selectOption('foreground')
  await page.getByRole('button', { name: 'Generate layer', exact: true }).click()
  await expect(dialog.getByText(/Selected reference|Reference image/i).filter({ hasText: /\.png/ })).toHaveCount(3)
})
