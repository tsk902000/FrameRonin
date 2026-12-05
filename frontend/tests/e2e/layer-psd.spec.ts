import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { readPsd, writePsdBuffer, type Layer } from 'ag-psd'

const imageData = { width: 1, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255]) }
function fixture(layers: Layer[]) {
  return writePsdBuffer({ width: 3, height: 3, children: layers }, { noBackground: true })
}

test('opens raster PSD, edits layers, round trips fields and retains original bytes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Layer Composer', { exact: true }).click()
  await page.getByRole('tab', { name: 'PSD / raster composer' }).click()
  const picker = page.locator('input[accept=".psd"]')
  await picker.setInputFiles({ name: 'group.psd', mimeType: 'application/octet-stream',
    buffer: fixture([{ name: 'group', children: [{ name: 'nested', imageData }] }]) })
  await expect(page.getByText(/Use an 8-bit RGB PSD/)).toBeVisible()
  const source = fixture([{ name: 'base', imageData, left: 1, top: 1 },
    { name: 'shine', imageData, left: -1, top: 2, hidden: true, blendMode: 'screen', opacity: 0.4 }])
  await picker.setInputFiles({ name: 'original.psd', mimeType: 'application/octet-stream', buffer: source })
  await expect(page.getByLabel('Layer name')).toHaveValue('shine')
  await expect(page.getByLabel('Blend mode')).toHaveValue('screen')
  await expect(page.getByLabel('X position')).toHaveValue('-1')
  await expect(page.getByRole('img', { name: 'Composition preview' }).evaluate((canvas: HTMLCanvasElement) =>
    Array.from(canvas.getContext('2d')!.getImageData(1, 1, 1, 1).data))).resolves.toEqual([255, 0, 0, 255])
  await page.getByLabel('Layer name').fill('renamed')
  await page.getByLabel('Blend mode').selectOption('multiply')
  const originalDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download original PSD' }).click()
  expect(await readFile((await (await originalDownload).path())!)).toEqual(source)
  const editedDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export layered PSD' }).click()
  const edited = readPsd(await readFile((await (await editedDownload).path())!),
    { skipCompositeImageData: true, skipLayerImageData: true })
  expect(edited.width).toBe(3)
  expect(edited.children?.map(layer => layer.name)).toEqual(['base', 'renamed'])
  expect(edited.children?.[1]).toMatchObject({ top: 2, left: -1, hidden: true, opacity: 0.4, blendMode: 'multiply' })
})

test('rejects saved-selection and spot channels while preserving the working canvas', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Layer Composer', { exact: true }).click()
  await page.getByRole('tab', { name: 'PSD / raster composer' }).click()
  await page.getByLabel('Canvas width').fill('64')
  const picker = page.locator('input[accept=".psd"]')
  const doc = { width: 1, height: 1, imageData: { ...imageData, data: new Uint8ClampedArray([255, 0, 0, 128]) },
    children: [{ name: 'kept', imageData }] }
  const rgba = writePsdBuffer(doc, { noBackground: true })
  // Ant Design pauses message dismissal while the pointer hovers over the toast.
  await page.mouse.move(1, 700)
  const unnamed = Buffer.from(rgba)
  // Change the signed layer count from -1 to +1 to designate the fourth plane as an extra channel.
  const resourcesOffset = 30 + unnamed.readUInt32BE(26)
  const countOffset = resourcesOffset + 4 + unnamed.readUInt32BE(resourcesOffset) + 8
  expect(unnamed.readInt16BE(countOffset)).toBe(-1)
  unnamed.writeInt16BE(1, countOffset)
  const unsupported = [
    unnamed,
    writePsdBuffer({ ...doc, imageResources: { alphaChannelNames: ['Saved selection'] } }),
    writePsdBuffer({ ...doc, imageResources: { alphaIdentifiers: [42] } }),
    writePsdBuffer({ ...doc, imageResources: { alphaChannelDisplayInfo: [{ color: { r: 1, g: 2, b: 3 },
      opacity: 100, kind: 'spot' }] } }),
  ]
  for (const [index, buffer] of unsupported.entries()) {
    await picker.setInputFiles({ name: `channel-${index}.psd`, mimeType: 'application/octet-stream', buffer })
    const notice = page.getByText(/Use an 8-bit RGB PSD/)
    await expect(notice).toBeVisible()
    await expect(page.getByLabel('Canvas width')).toHaveValue('64')
    await expect(page.getByRole('button', { name: 'Export layered PSD' })).toBeDisabled()
    await expect(notice).toHaveCount(0, { timeout: 15_000 })
  }
  await picker.setInputFiles({ name: 'rgba.psd', mimeType: 'application/octet-stream', buffer: rgba })
  await expect(page.getByLabel('Layer name')).toHaveValue('kept')
  await expect(page.getByRole('button', { name: 'Open layered PSD' })).toBeDisabled()
})

test('reopens a layered export larger than 20 MiB', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/lib/layerPsd.ts'
    const { exportPsd, importPsd } = await import(modulePath) as typeof import('../../src/lib/layerPsd')
    const preview = document.createElement('canvas')
    preview.width = preview.height = 2048
    const ctx = preview.getContext('2d')!
    const pixels = ctx.createImageData(2048, 2048)
    let seed = 123
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      pixels.data[i] = seed >>> 24
      pixels.data[i + 1] = (seed >>> 16) & 255
      pixels.data[i + 2] = (seed >>> 8) & 255
      pixels.data[i + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
    const image = await createImageBitmap(preview)
    const blob = await exportPsd(preview, [{ name: 'Noise', image, x: 0, y: 0, scale: 100,
      opacity: 100, visible: true, blend: 'normal' }])
    image.close()
    const restored = await importPsd(new File([blob], 'large.psd'))
    const dimensions = restored.layers.map(layer => [layer.image.width, layer.image.height])
    restored.layers.forEach(layer => layer.image.close())
    return { size: blob.size, dimensions }
  })
  expect(result.size).toBeGreaterThan(20 * 1024 * 1024)
  expect(result.dimensions).toEqual([[2048, 2048]])
})
