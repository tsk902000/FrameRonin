import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** A 24×12 map tile: green ground with a red 6×4 "building", plus the agent responses for each derived layer. */
async function fixtures(page: Page) {
  return page.evaluate(() => {
    const draw = (background: string, block: string | null) => {
      const canvas = document.createElement('canvas')
      canvas.width = 24
      canvas.height = 12
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = background
      ctx.fillRect(0, 0, 24, 12)
      if (block) {
        ctx.fillStyle = block
        ctx.fillRect(8, 4, 6, 4)
      }
      return canvas.toDataURL('image/png').split(',')[1]
    }
    return { seed: draw('#00c800', '#ff0000'), black: draw('#000000', '#ff0000'), white: draw('#ffffff', '#ff0000'), surface: draw('#00c800', null) }
  })
}

async function connectAgent(page: Page) {
  await page.getByRole('button', { name: 'Connect local image agent' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-layer-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Connect local image agent' })).toHaveCount(0)
}

async function centerPixels(page: Page, points: Array<[number, number]>) {
  return page.evaluate(async (samples) => {
    const img = document.querySelector<HTMLImageElement>('[data-tile-key="0,0"] img')!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return samples.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, points)
}

test('decomposes a tile into black, white, object, surface and mask layers and keeps them in the saved state', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  const requests: string[] = []
  let blackFails = false
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto('/')
  const png = await fixtures(page)
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    requests.push(body)
    expect(await route.request().headerValue('X-FrameRonin-Image-Agent-Token')).toBe('fixture-layer-token')
    const kind = body.includes('#000000') ? 'black' : body.includes('#FFFFFF') ? 'white' : body.includes('Remove these objects') ? 'surface' : null
    if (!kind) return route.fulfill({ status: 400, json: { detail: 'unexpected prompt' } })
    if (kind === 'black' && blackFails) return route.fulfill({ status: 502, json: { detail: 'agent offline' } })
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(png[kind], 'base64') })
  })
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: Buffer.from(png.seed, 'base64') })
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await expect(panel).toBeVisible()
  await connectAgent(page)

  await panel.getByText('Layer prompts').click()
  await expect(panel.getByLabel('Extract', { exact: true })).toHaveValue('buildings and trees')
  await panel.getByLabel('Do not extract').fill('grass, roads')
  await panel.getByRole('button', { name: 'Generate all objects' }).click()
  await expect(panel.getByRole('status')).toHaveText('Objects: 1 tiles done.')
  expect(requests).toHaveLength(2)
  expect(requests[0]).toContain('filename="seed.png"')
  expect(requests[0]).toContain('Isolate only these objects: buildings and trees')
  expect(requests[0]).toContain('Do not keep any of the following: grass, roads.')
  expect(requests[1]).toContain('filename="black_0_0.png"')

  await panel.getByText('Objects', { exact: true }).click()
  const object = await centerPixels(page, [[10, 5], [2, 2]])
  expect(object[0]).toEqual([255, 0, 0, 255])
  expect(object[1][3]).toBe(0)

  await panel.getByRole('button', { name: 'Build all masks' }).click()
  await expect(panel.getByRole('status')).toHaveText('Mask: 1 tiles done.')
  await panel.getByText('Mask', { exact: true }).click()
  await expect(panel.getByText(/cannot be uploaded, generated or drawn on/)).toBeVisible()
  const mask = await centerPixels(page, [[10, 5], [2, 2]])
  expect(mask[0]).toEqual([255, 255, 255, 255])
  expect(mask[1]).toEqual([0, 0, 0, 255])

  await panel.getByRole('button', { name: 'Generate all surfaces' }).click()
  await expect(panel.getByRole('status')).toHaveText('Surface: 1 tiles done.')
  expect(requests).toHaveLength(3)
  expect(requests[2]).toContain('Remove these objects: buildings and trees')
  await panel.getByText('Surface', { exact: true }).click()
  expect((await centerPixels(page, [[10, 5]]))[0]).toEqual([0, 200, 0, 255])

  // A failed rebuild keeps the existing object chain; a successful one swaps it in and rebuilds the mask.
  await page.locator('[data-tile-key="0,0"]').click()
  blackFails = true
  await panel.getByRole('button', { name: 'Regenerate objects' }).click()
  await expect(panel.getByRole('status')).toHaveText('Objects failed at 0,0: agent offline')
  blackFails = false
  await panel.getByText('Objects', { exact: true }).click()
  expect((await centerPixels(page, [[10, 5]]))[0]).toEqual([255, 0, 0, 255])
  await panel.getByRole('button', { name: 'Regenerate objects' }).click()
  await expect(panel.getByRole('status')).toHaveText('Objects: 1 tiles done.')
  expect(requests).toHaveLength(6)
  await panel.getByText('Mask', { exact: true }).click()
  expect(await centerPixels(page, [[10, 5], [2, 2]])).toEqual([[255, 255, 255, 255], [0, 0, 0, 255]])

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '保存拼接状态' }).click()
  const saved = await readFile((await (await download).path())!)
  const zip = await JSZip.loadAsync(saved)
  const state = JSON.parse(await zip.file('map_stitch_state.json')!.async('text'))
  expect(state.version).toBe(3)
  expect(Object.keys(state.tileLayers['0,0']).sort()).toEqual(['black', 'mask', 'object', 'surface', 'white'])
  expect(state.layerPrompts.exclude).toBe('grass, roads')
  for (const layer of Object.values(state.tileLayers['0,0']) as Array<{ path: string }>) expect(zip.file(layer.path)).not.toBeNull()

  // With a tile selected, loading a whole state stays one click away next to "Append load".
  await expect(page.getByRole('button', { name: 'Append load' })).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Load stitch state' }).click()
  await (await chooser).setFiles({ name: 'state.zip', mimeType: 'application/zip', buffer: saved })
  await expect(page.getByText('拼接状态已加载')).toBeVisible()
  await panel.getByText('Objects', { exact: true }).click()
  expect((await centerPixels(page, [[10, 5]]))[0]).toEqual([255, 0, 0, 255])
  await panel.getByText('Layer prompts').click()
  await expect(panel.getByLabel('Do not extract')).toHaveValue('grass, roads')
})
