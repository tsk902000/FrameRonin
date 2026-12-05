import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { parseGIF, decompressFrames } from 'gifuct-js'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})

test('layers preserve source timing and transparency across an offset overlay', async ({ page }) => {
  await page.keyboard.press('c')
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await page.getByRole('tab', { name: 'Layered GIF' }).click()
  const { sheet, dot } = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 2
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = 'blue'
    ctx.fillRect(2, 0, 1, 1)
    const sheet = c.toDataURL().split(',')[1]
    c.width = c.height = 1
    ctx.fillStyle = 'lime'
    ctx.fillRect(0, 0, 1, 1)
    return { sheet, dot: c.toDataURL().split(',')[1] }
  })
  const choose = async (name: string) => {
    await page.getByRole('combobox', { name: 'Layer source' }).click()
    await page.getByTitle(name, { exact: true }).click()
  }
  await choose('Sprite sheet')
  await page.getByRole('spinbutton', { name: 'Columns' }).fill('2')
  await page
    .getByLabel('Add layer')
    .setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') })
  await expect(page.getByText('2 frames · 0.20 s')).toBeVisible()
  await choose('Image sequence')
  await page
    .getByLabel('Add layer')
    .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from(dot, 'base64') })
  // A new layer is added on top and selected; its settings drive the X / Start fields.
  await expect(page.getByRole('textbox', { name: 'Layer name' })).toHaveValue('dot.png')
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('1')
  await page.getByRole('spinbutton', { name: 'Start (ms)' }).fill('100')
  await page.getByRole('button', { name: 'Export layered GIF' }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download GIF' }).click()
  const file = await readFile(await (await downloaded).path())
  const frames = decompressFrames(parseGIF(Uint8Array.from(file).buffer), true)
  expect(frames.map((frame) => frame.delay)).toEqual([100, 100])
  expect([...frames[0].patch.slice(0, 8)]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
  expect([...frames[1].patch.slice(0, 8)]).toEqual([0, 0, 255, 255, 0, 255, 0, 255])
})

test('tile adjustment rotates rectangular cells and exports compact atlas and mask rules', async ({ page }) => {
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await page.getByRole('button', { name: 'Tile Adjustment Pro' }).click()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 8
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 8, 8)
    return c.toDataURL().split(',')[1]
  })
  await page
    .getByLabel('Import tile atlas')
    .setInputFiles({ name: 'atlas.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('button', { name: /Rotate 90/ }).click()
  await page.getByRole('checkbox', { name: 'E', exact: true }).check()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Compact atlas + rules ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  expect(JSON.parse(await zip.file('rules.json')!.async('text'))).toMatchObject({
    tileWidth: 16,
    tileHeight: 8,
    columns: 1,
    tiles: [{ index: 0, source: 0, mask: 2 }],
  })
  const pixels = await page.evaluate(
    async (base64) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + base64
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      return [ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(0, 7, 1, 1).data[3]]
    },
    await zip.file('atlas.png')!.async('base64'),
  )
  expect(pixels).toEqual([255, 0])
})
