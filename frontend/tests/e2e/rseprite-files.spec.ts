import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Rseprite', exact: true }).click()
})

test('imports pixel art, restores editable cels and exports visible animation frames', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 1, 1)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Open PNG', { exact: true }).setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByText('hero.png', { exact: true })).toBeVisible()

  async function download(name: string) {
    const waiting = page.waitForEvent('download')
    await page.getByRole('button', { name, exact: true }).click()
    return readFile((await (await waiting).path())!)
  }
  const initial = await download('Save project')
  const headerSize = initial.readUInt32LE(0)
  const hdr = JSON.parse(initial.subarray(4, 4 + headerSize).toString())
  expect([hdr.width, hdr.height]).toEqual([2, 1])
  expect(hdr.layers[0].name).toEqual('hero.png')
  expect([...initial.subarray(4 + headerSize, 12 + headerSize)]).toEqual([255,0,0,255, 0,0,0,0])

  hdr.layers[1].name = 'hidden details'
  hdr.layers[1].visible = false
  hdr.layers[1].locked = true
  hdr.frames[0].durationMs = 70
  hdr.frames.push({ id: 'second', durationMs: 230 })
  const metadata = Buffer.from(JSON.stringify(hdr))
  const length = Buffer.alloc(4)
  length.writeUInt32LE(metadata.length)
  const frames = Buffer.from([
    255,0,0,255, 0,0,0,0, 255,255,255,255, 1,2,3,0,
    0,0,0,0, 0,255,0,255, 255,255,255,255, 4,5,6,0,
  ])
  const project = Buffer.concat([length, metadata, frames])
  const load = (buffer: Buffer) => page.getByLabel('Open project', { exact: true }).setInputFiles({
    name: 'animation.rseprite', mimeType: 'application/octet-stream', buffer,
  })
  await load(project)
  await expect(page.getByText('hidden details', { exact: true })).toBeVisible()
  expect(await download('Save project')).toEqual(project)
  await load(project.subarray(0, -4))
  await expect(page.getByRole('alert')).toContainText('Could not read')
  expect(await download('Save project')).toEqual(project)

  const duration = page.getByRole('spinbutton').filter({ visible: true }).first()
  await duration.fill('170')
  await duration.press('Enter')
  page.once('dialog', dialog => dialog.dismiss())
  await load(initial)
  await expect(duration).toHaveValue('170')
  await expect(page.getByText('hidden details', { exact: true })).toBeVisible()

  async function pixels(bytes: Buffer) {
    return page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return [canvas.width, canvas.height, ...ctx.getImageData(0, 0, canvas.width, canvas.height).data]
    }, bytes.toString('base64'))
  }
  expect(await pixels(await download('Export frame PNG'))).toEqual([2,1, 255,0,0,255, 0,0,0,0])
  expect(await pixels(await download('Export animation sheet'))).toEqual([4,1, 255,0,0,255, 0,0,0,0, 0,0,0,0, 0,255,0,255])
  const archive = await JSZip.loadAsync(await download('Export PNG sequence'))
  const manifest = JSON.parse(await archive.file('animation.json')!.async('string'))
  expect(manifest).toEqual({ width: 2, height: 1, frames: [
    { file: 'frame-1.png', durationMs: 170 }, { file: 'frame-2.png', durationMs: 230 },
  ] })
  expect(await pixels(await archive.file('frame-1.png')!.async('nodebuffer'))).toEqual([2,1, 255,0,0,255, 0,0,0,0])
  expect(await pixels(await archive.file('frame-2.png')!.async('nodebuffer'))).toEqual([2,1, 0,0,0,0, 0,255,0,255])
})

test('rejects a tiny-pixel project exceeding the cel count before creating individual cels', async ({ page }) => {
  const layers = Array.from({ length: 65 }, (_, id) => ({ id: 'l' + id, name: 'L', visible: true, locked: false }))
  const frames = Array.from({ length: 64 }, (_, id) => ({ id: 'f' + id, durationMs: 100 }))
  const header = Buffer.from(JSON.stringify({ format: 'FrameRonin.Rseprite', version: 1, width: 1, height: 1, layers, frames }))
  const length = Buffer.alloc(4)
  length.writeUInt32LE(header.length)
  await page.getByLabel('Open project', { exact: true }).setInputFiles({
    name: 'too-many-cels.rseprite', mimeType: 'application/octet-stream',
    buffer: Buffer.concat([length, header, Buffer.alloc(layers.length * frames.length * 4)]),
  })
  await expect(page.getByRole('alert')).toContainText('4,096 cels')
  await expect(page.getByText('Layer 1', { exact: true })).toBeVisible()
})

test('a 2048-square PNG stays savable and interactive at the cel-pixel limit', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 2048
    const data = canvas.toDataURL().split(',')[1]
    // Count checkerboard draws on the visible canvas, excluding other rendering.
    document.body.dataset.checkerDraws = '0'
    const original = CanvasRenderingContext2D.prototype.fillRect
    let draws = 0
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.fillStyle === '#3a3a42' || this.fillStyle === '#323238') {
        if (++draws % 1000 === 0) document.body.dataset.checkerDraws = String(draws)
      }
      original.apply(this, args)
    }
    return data
  })
  await page.getByLabel('Open PNG', { exact: true }).setInputFiles({
    name: 'large.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByText('large.png', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('8,388,608 total pixels')
  await expect(page.getByRole('button', { name: 'Duplicate current frame' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Generate layer' })).toBeDisabled()
  expect(Number(await page.locator('body').getAttribute('data-checker-draws'))).toBeLessThan(200000)
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project', exact: true }).click()
  const saved = await readFile((await (await waiting).path())!)
  expect(saved.length - 4 - saved.readUInt32LE(0)).toBe(2048 * 2048 * 2 * 4)
})
