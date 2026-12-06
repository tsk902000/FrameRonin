import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** Solid-colour 40×20 PNGs drawn in the page, as base64. */
async function solids(page: Page, colors: string[]): Promise<string[]> {
  return page.evaluate(list => list.map(color => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 40, 20)
    return canvas.toDataURL('image/png').split(',')[1]
  }), colors)
}

async function tilePixel(page: Page, key: string, x: number, y: number): Promise<number[]> {
  return page.evaluate(async ({ selector, px, py }) => {
    const img = document.querySelector<HTMLImageElement>(`${selector} img`)!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(px, py, 1, 1).data)
  }, { selector: `[data-tile-key="${key}"]`, px: x, py: y })
}

async function pngPixels(page: Page, png: Buffer, points: Array<[number, number]>): Promise<number[][]> {
  return page.evaluate(async ({ data, samples }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return samples.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, { data: png.toString('base64'), samples: points })
}

async function download(page: Page, label: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: label }).click()
  return readFile((await (await pending).path())!)
}

const circle = Array.from({ length: 90 }, (_, i) => ({ x: 20 + 8 * Math.cos((i * Math.PI) / 45), y: 10 + 8 * Math.sin((i * Math.PI) / 45) }))

/** A state ZIP as saved by the hosted Map Stitch 2: per-layer uploads, drawn shapes and a stack order, no local keys. */
async function hostedZip(page: Page): Promise<Buffer> {
  const [source, tile, surface, terrain, object, mask] = await solids(page, ['#00c800', '#0000ff', '#808080', '#a05000', '#ff00ff', '#ffffff'])
  const zip = new JSZip()
  const image = (name: string, data: string) => {
    zip.file(`images/${name}`, data, { base64: true })
    return { fileName: name, type: 'image/png', size: data.length, width: 40, height: 20, path: `images/${name}` }
  }
  zip.file('map_stitch_state.json', JSON.stringify({
    version: 2, format: 'pixelwork-map-stitch-state', savedAt: '2026-01-01T00:00:00.000Z',
    source: image('map.png', source),
    tiles: { '0.75,0': { x: 0.75, y: 0, w: 1, h: 1 } },
    tileUploads: { '0.75,0': image('tile.png', tile) },
    tileLayerUploads: { surface: { '0,0': image('surface.png', surface) }, object: { '0.75,0': image('object.png', object) }, mask: { '0,0': image('mask.png', mask) }, black: {}, white: {} },
    tileTerrainUploads: { '0.75,0': image('terrain.png', terrain) },
    tileFeathers: {},
    tileStackOrder: ['0.75,0', '0,0'],
    activeMapLayer: 'overall',
    hiddenPreviewTiles: {},
    drawShapes: [
      { id: 'a', tileKey: '0,0', mapLayer: 'overall', layer: 'collision', mode: 'rectangle', points: [{ x: 2, y: 2 }, { x: 12, y: 10 }] },
      { id: 'b', tileKey: '0,0', mapLayer: 'object', layer: 'occlusion', mode: 'polygon', points: [{ x: 20, y: 2 }, { x: 30, y: 2 }, { x: 30, y: 12 }, { x: -5, y: 12 }] },
      { id: 'c', tileKey: '0.75,0', mapLayer: 'overall', layer: 'top', mode: 'free', points: circle },
      { id: 'd', tileKey: '0,0', mapLayer: 'overall', layer: 'unknown', mode: 'rectangle', points: [{ x: 1, y: 1 }, { x: 5, y: 5 }] },
      { id: 'e', tileKey: '9,9', mapLayer: 'overall', layer: 'collision', mode: 'rectangle', points: [{ x: 1, y: 1 }, { x: 5, y: 5 }] },
      { id: 'f', tileKey: '0,0', mapLayer: 'overall', layer: 'adjust', mode: 'rectangle', points: [{ x: 3, y: 3 }, { x: 3, y: 9 }] },
    ],
  }))
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('loads a hosted Map Stitch 2 state with its layer uploads, drawn shapes and stack order', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[accept*="application/zip"]').setInputFiles({ name: 'hosted.zip', mimeType: 'application/zip', buffer: await hostedZip(page) })
  await expect(page.getByText('拼接状态已加载')).toBeVisible()

  // tileStackOrder puts the expansion tile under the main image, so the overlap keeps the main image's pixels.
  const zIndex = (key: string) => page.locator(`[data-tile-key="${key}"]`).evaluate(el => Number(getComputedStyle(el).zIndex))
  expect(await zIndex('0.75,0')).toBeLessThan(await zIndex('0,0'))
  expect(await pngPixels(page, await download(page, 'Download Overall PNG'), [[35, 10], [60, 10]])).toEqual([[0, 200, 0, 255], [0, 0, 255, 255]])

  const panel = page.getByRole('complementary', { name: 'Layers' })
  await panel.getByText('Surface', { exact: true }).click()
  expect(await tilePixel(page, '0,0', 5, 5)).toEqual([128, 128, 128, 255])
  // The legacy terrain upload fills the surface layer of the tile that has none.
  expect(await tilePixel(page, '0.75,0', 5, 5)).toEqual([160, 80, 0, 255])
  await panel.getByText('Objects', { exact: true }).click()
  expect(await tilePixel(page, '0.75,0', 5, 5)).toEqual([255, 0, 255, 255])
  await panel.getByText('Mask', { exact: true }).click()
  expect(await tilePixel(page, '0,0', 5, 5)).toEqual([255, 255, 255, 255])
  await panel.getByText('Overall', { exact: true }).click()

  // Shapes become regions: rectangles get four corners, off-tile points are clamped, freehand is simplified,
  // and unknown kinds, unknown tiles and zero-area shapes are dropped.
  await page.locator('[data-tile-key="0,0"]').click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  await expect(panel.getByText('2 regions')).toBeVisible()
  const centre = page.getByLabel('Regions 0,0').locator('polygon[data-region-kind]')
  expect(await centre.evaluateAll(list => list.map(el => el.getAttribute('data-region-kind')))).toEqual(['collision', 'occlusion'])
  const tileRegions = page.getByLabel('Regions 0.75,0').locator('polygon[data-region-kind]')
  await expect(tileRegions).toHaveCount(1)
  const vertexCount = (await tileRegions.first().getAttribute('points'))!.trim().split(/\s+/).length
  expect(vertexCount).toBeGreaterThanOrEqual(3)
  expect(vertexCount).toBeLessThanOrEqual(64)
  await panel.getByRole('button', { name: 'Finish drawing' }).click()

  // Saving writes everything back under this editor's own keys.
  const saved = await JSZip.loadAsync(await download(page, '保存拼接状态'))
  const state = JSON.parse(await saved.file('map_stitch_state.json')!.async('text'))
  expect(Object.keys(state.tileLayers['0,0']).sort()).toEqual(['mask', 'surface'])
  expect(Object.keys(state.tileLayers['0.75,0']).sort()).toEqual(['object', 'surface'])
  expect(state.tileRegions['0,0']).toHaveLength(2)
  expect(state.tileRegions['0,0'][0].points).toEqual([[2, 2], [12, 2], [12, 10], [2, 10]])
  expect(state.tileRegions['0,0'][1].points).toEqual([[20, 2], [30, 2], [30, 12], [0, 12]])
  expect(state.tileOrder).toEqual({ '0.75,0': -2, '0,0': -1 })
})
