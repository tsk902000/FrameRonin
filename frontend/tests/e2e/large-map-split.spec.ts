import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { getLayerImageData, initializeCanvas, readPsd } from 'ag-psd'
import { mapSplitRects } from '../../src/lib/largeMapSplit'
import { readFile } from 'node:fs/promises'

// Node has no canvas: decode the RLE layer pixels of exported PSDs into plain RGBA arrays.
initializeCanvas(() => { throw new Error('canvas unavailable in node') },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as unknown as ImageData)

async function download(page: Page, label: string) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: label }).click()
  const file = await pending
  return readFile((await file.path())!)
}

async function pixels(page: Page, png: Buffer) {
  return page.evaluate(async encoded => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + encoded
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return { width: image.width, height: image.height, data: [...ctx.getImageData(0, 0, image.width, image.height).data] }
  }, png.toString('base64'))
}

test('split overlapping tiles retain the original pixels through loading and saving a Map Stitch project', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Large Map Split', { exact: true }).click()
  const base64 = await page.evaluate(async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="37" height="23"><path fill="#ac3256" fill-opacity=".5" d="M0 0h37v23H0z"/><path fill="#29bb84" d="M3 2l32 17H0z"/></svg>'
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 37
    canvas.height = 23
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  })
  const original = Buffer.from(base64, 'base64')
  await page.locator('input[type=file]').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: original })
  await page.getByLabel('Columns', { exact: true }).fill('3')
  await page.getByLabel('Overlap (%)', { exact: true }).fill('35')
  await page.getByLabel('Overlap (%)', { exact: true }).press('Tab')
  const archive = await download(page, 'Download Map Stitch project')
  const zip = await JSZip.loadAsync(archive)
  const state = JSON.parse(await zip.file('map_stitch_state.json')!.async('string'))
  expect(Object.keys(state.tileUploads)).toHaveLength(5)
  const expected = await pixels(page, original)
  for (const [key, descriptor] of Object.entries(state.tileUploads) as [string, { path: string }][]) {
    const rect = state.tiles[key]
    const tile = await pixels(page, await zip.file(descriptor.path)!.async('nodebuffer'))
    for (let y = 0; y < tile.height; y++) {
      const i = 4 * ((Math.round(rect.y * state.source.height) + y) * expected.width + Math.round(rect.x * state.source.width))
      expect(tile.data.slice(y * tile.width * 4, (y + 1) * tile.width * 4)).toEqual(expected.data.slice(i, i + tile.width * 4))
    }
  }
  await page.keyboard.press('b')
  await page.getByText('Map Stitch', { exact: true }).click()
  const upload = page.locator('input[accept*="application/zip"]')
  await upload.setInputFiles({ name: 'map.zip', mimeType: 'application/zip', buffer: archive })
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(5)
  expect(await pixels(page, await download(page, 'Download Overall PNG'))).toEqual(expected)
  await expect(page.locator('.map-stitch-source-frame img')).toHaveCSS('mask-image', /data:image\/svg/)
  const godot = await JSZip.loadAsync(await download(page, 'godot打包下载'))
  const manifest = JSON.parse(await godot.file('map_stitch_godot.json')!.async('string'))
  const psd = readPsd(await download(page, '下载PSD'), { useRawData: true, skipCompositeImageData: true })
  const overallGroup = psd.children!.find(group => group.name === 'Overall')!
  expect(overallGroup.children).toHaveLength(6)
  for (const format of ['godot', 'psd']) {
    const composed = Array(expected.data.length).fill(0)
    for (const tile of manifest.tiles) {
      const layer = overallGroup.children!.find(layer => layer.name === tile.name)!
      const width = layer.right! - layer.left!
      const height = layer.bottom! - layer.top!
      const data = Array.from(getLayerImageData(layer)!.data)
      const raster = format === 'godot' ? await pixels(page, await godot.file(tile.image)!.async('nodebuffer')) : { width, height, data }
      for (let y = 0; y < raster.height; y++) {
        for (let x = 0; x < raster.width; x++) {
          const from = 4 * (y * raster.width + x)
          if (!raster.data[from + 3]) continue
          const to = 4 * ((tile.pixel.y + y) * expected.width + tile.pixel.x + x)
          expect(composed[to + 3]).toBe(0)
          for (let i = 0; i < 4; i++) composed[to + i] = raster.data[from + i]
        }
      }
    }
    expect(composed).toEqual(expected.data)
  }
  const saved = await JSZip.loadAsync(await download(page, '保存拼接状态'))
  expect(JSON.parse(await saved.file('map_stitch_state.json')!.async('string')).replacePixelTiles).toEqual(state.replacePixelTiles)
})

test('single-pixel map opens as a one-tile project and rejects an oversized header', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Large Map Split', { exact: true }).click()
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    canvas.getContext('2d')!.fillRect(0, 0, 1, 1)
    return canvas.toDataURL().split(',')[1]
  })
  const png = Buffer.from(data, 'base64')
  const oversized = Buffer.from(png)
  oversized.writeUInt32BE(50_000, 16)
  oversized.writeUInt32BE(50_000, 20)
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: oversized })
  await expect(page.getByRole('alert')).toContainText('8192')
  await input.setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png })
  const archive = await download(page, 'Download Map Stitch project')
  await page.keyboard.press('b')
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[accept*="application/zip"]').setInputFiles({ name: 'pixel.zip', mimeType: 'application/zip', buffer: archive })
  expect(await pixels(page, await download(page, 'Download Overall PNG'))).toEqual(await pixels(page, png))
})

test('fractional boundaries cover every source pixel exactly at zero overlap and leave no gaps with overlap', () => {
  const input = Array.from({ length: 13 }, (_, i) => i * 17 + 3)
  const joined = mapSplitRects(13, 1, 1, 12, 0).flatMap(rect => input.slice(rect.x, rect.x + rect.width))
  expect(joined).toEqual(input)
  for (let width = 1; width <= 50; width++) {
    for (let columns = 1; columns <= Math.min(width, 16); columns++) {
      for (const overlap of [0, 1, 15, 35, 49, 50]) {
        const rects = mapSplitRects(width, 1, 1, columns, overlap)
        const covers = rects.every((rect, i) => rect.width > 0 && (
          i === 0 ? rect.x === 0 : rect.x > rects[i - 1].x && rect.x <= rects[i - 1].x + rects[i - 1].width
        )) && rects.at(-1)!.x + rects.at(-1)!.width === width
        if (!covers) throw new Error(`Gap at width=${width}, columns=${columns}, overlap=${overlap}`)
      }
    }
  }
})