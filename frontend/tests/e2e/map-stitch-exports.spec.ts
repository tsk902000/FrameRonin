import JSZip from 'jszip'
import { getLayerImageData, getLayerMaskImageData, initializeCanvas, readPsd, type Layer } from 'ag-psd'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// Node has no canvas: decode PSD pixels into plain RGBA arrays.
initializeCanvas(() => { throw new Error('canvas unavailable in node') },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as unknown as ImageData)

interface Paint { w: number; h: number; fill?: string; rects?: Array<[number, number, number, number, string]> }

/** PNGs drawn in the page, returned as base64 strings in the same order. */
async function paint(page: Page, specs: Paint[]): Promise<string[]> {
  return page.evaluate(list => list.map(spec => {
    const canvas = document.createElement('canvas')
    canvas.width = spec.w
    canvas.height = spec.h
    const ctx = canvas.getContext('2d')!
    if (spec.fill) {
      ctx.fillStyle = spec.fill
      ctx.fillRect(0, 0, spec.w, spec.h)
    }
    for (const [x, y, w, h, color] of spec.rects ?? []) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }), specs)
}

async function pixelsAt(page: Page, png: Buffer, points: Array<[number, number]>) {
  return page.evaluate(async ({ data, samples }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return { width: image.width, height: image.height, samples: samples.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, { data: png.toString('base64'), samples: points })
}

async function download(page: Page, label: string, exact = false): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: label, exact }).click()
  return readFile((await (await pending).path())!)
}

/** A 40×20 green map, a blue tile at (0.75, 0) feathered 20% on its left, objects on both tiles and a surface on the centre. */
async function stateZip(page: Page): Promise<Buffer> {
  const [source, tile, objectCenter, objectTile, surface] = await paint(page, [
    { w: 40, h: 20, fill: '#00c800' },
    { w: 40, h: 20, fill: '#0000ff' },
    { w: 40, h: 20, rects: [[5, 5, 10, 10, '#ff0000']] },
    { w: 40, h: 20, rects: [[25, 5, 10, 10, '#ff00ff']] },
    { w: 40, h: 20, fill: '#808080' },
  ])
  const zip = new JSZip()
  const image = (name: string, data: string) => {
    zip.file(`images/${name}`, data, { base64: true })
    return { fileName: name, type: 'image/png', path: `images/${name}` }
  }
  zip.file('map_stitch_state.json', JSON.stringify({
    version: 3, format: 'pixelwork-map-stitch-state', view: 'topdown',
    source: image('map.png', source),
    tiles: { '0.75,0': { x: 0.75, y: 0, w: 1, h: 1 } },
    tileUploads: { '0.75,0': image('tile.png', tile) },
    tileLayers: { '0,0': { object: image('object_c.png', objectCenter), surface: image('surface_c.png', surface) }, '0.75,0': { object: image('object_t.png', objectTile) } },
    tileFeathers: { '0.75,0': { top: 0, right: 0, bottom: 0, left: 20 } },
  }))
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('downloads the active layer as a stitched PNG, every layer as a ZIP and a grouped, masked, RLE PSD', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[accept*="application/zip"]').setInputFiles({ name: 'state.zip', mimeType: 'application/zip', buffer: await stateZip(page) })
  await expect(page.getByText('拼接状态已加载')).toBeVisible()

  const overall = await pixelsAt(page, await download(page, 'Download Overall PNG'), [[5, 10], [31, 10], [45, 10], [65, 10]])
  expect([overall.width, overall.height]).toEqual([70, 20])
  // The tile's feathered left edge lets the map show through; past the feather the tile covers it.
  expect(overall.samples).toEqual([[0, 200, 0, 255], [0, 200, 0, 255], [0, 0, 255, 255], [0, 0, 255, 255]])

  const panel = page.getByRole('complementary', { name: 'Layers' })
  await panel.getByText('Objects', { exact: true }).click()
  const objects = await pixelsAt(page, await download(page, 'Download Objects PNG'), [[10, 10], [60, 10], [45, 10]])
  expect([objects.width, objects.height]).toEqual([70, 20])
  expect(objects.samples).toEqual([[255, 0, 0, 255], [255, 0, 255, 255], [0, 0, 0, 0]])

  const archive = await JSZip.loadAsync(await download(page, 'All layers PNG (ZIP)'))
  expect(Object.keys(archive.files).sort()).toEqual(['map_stitched_object.png', 'map_stitched_overall.png', 'map_stitched_surface.png'])
  const surface = await pixelsAt(page, await archive.file('map_stitched_surface.png')!.async('nodebuffer'), [[10, 10], [60, 10]])
  expect([surface.width, surface.height]).toEqual([70, 20])
  expect(surface.samples).toEqual([[128, 128, 128, 255], [0, 0, 0, 0]])

  const psd = readPsd(await download(page, '下载PSD'), { useRawData: true })
  expect([psd.width, psd.height]).toEqual([70, 20])
  const groups = psd.children!
  expect(groups.map(group => [group.name, Boolean(group.hidden)])).toEqual([['Surface', true], ['Objects', false], ['Overall', true]])
  const overallGroup = groups.find(group => group.name === 'Overall')!
  expect(overallGroup.children!.map(layer => layer.name)).toEqual(['source', 'tile_0.75_0'])
  expect(groups.find(group => group.name === 'Objects')!.children!.map(layer => layer.name)).toEqual(['source_object', 'tile_0.75_0_object'])
  const tileLayer = overallGroup.children![1] as Layer
  expect([tileLayer.left, tileLayer.top, tileLayer.right, tileLayer.bottom]).toEqual([30, 0, 70, 20])
  for (const layer of overallGroup.children!) {
    for (const channel of layer.rawData!.channels) expect(channel.compression).toBe(1)
  }
  // Feathering stays editable: the pixels are unfeathered and a grey layer mask carries the ramp.
  const pixels = getLayerImageData(tileLayer)!
  expect(Array.from(pixels.data.slice(0, 4))).toEqual([0, 0, 255, 255])
  const mask = getLayerMaskImageData(tileLayer)!
  expect([mask.width, mask.height]).toEqual([40, 20])
  const maskAt = (x: number) => mask.data[(10 * 40 + x) * 4]
  expect(maskAt(0)).toBe(0)
  expect(maskAt(30)).toBe(255)
  expect(overallGroup.children![0].mask).toBeUndefined()
})
