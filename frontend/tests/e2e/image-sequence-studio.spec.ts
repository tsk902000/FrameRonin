import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Page, type Route } from '@playwright/test'
import JSZip from 'jszip'

type Provider = 'Codex' | 'Antigravity' | 'Claude Code'

async function fixtureSheet(page: Page, columns: number, rows: number) {
  const base64 = await page.evaluate(({ columns, rows }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * 8
    canvas.height = rows * 8
    const ctx = canvas.getContext('2d')!
    for (let index = 0; index < columns * rows; index++) {
      ctx.fillStyle = 'rgb(' + (index + 1) * 17 + ',40,120)'
      ctx.fillRect((index % columns) * 8, Math.floor(index / columns) * 8, 8, 8)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, rows })
  return Buffer.from(base64, 'base64')
}

async function attach(page: Page, filename: string, bytes: Buffer) {
  const chosen = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await chosen).setFiles({ name: filename, mimeType: 'image/png', buffer: bytes })
  await expect(page.getByText(filename, { exact: true })).toBeVisible()
}

function referenceRequest(route: Route, provider: string, filename: string, original: Buffer) {
  const request = route.request()
  expect(request.method()).toBe('POST')
  expect(request.headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/)
  const bytes = request.postDataBuffer()!
  expect(bytes.includes(original)).toBe(true)
  const body = bytes.toString('latin1')
  expect(body).toContain('name="provider"\r\n\r\n' + provider + '\r\n')
  expect(body).toContain('name="reference"; filename="' + filename + '"')
  return body
}

async function generate(page: Page, title: string, provider: Provider, width: number) {
  const dialog = page.getByRole('dialog', { name: title })
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText(provider, { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText(provider + ' detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(dialog.getByRole('img', { name: 'Generated image preview' })).toHaveJSProperty('naturalWidth', width)
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
}

async function expectGrid(page: Page, columns: number, rows: number) {
  const split = page.getByRole('tabpanel', { name: 'Split' })
  await expect(split.getByRole('spinbutton').nth(0)).toHaveValue(String(columns))
  await expect(split.getByRole('spinbutton').nth(1)).toHaveValue(String(rows))
  return split
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ json: { codex: true, antigravity: true, claude: true } }),
  )
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})

test('sends the Turnaround reference to the selected agent and keeps the original in the centre cell', async ({ page }) => {
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Generate directions', exact: true })).toBeDisabled()

  // The original is a transparent 8×8 canvas; the generated cells hold figures on a flat white backdrop.
  const draw = (size: number, cells: number[], backdrop: boolean) => page.evaluate(({ size, cells, backdrop }) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    if (backdrop) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size) }
    for (const index of cells) {
      ctx.fillStyle = 'rgb(' + (index + 1) * 17 + ',40,120)'
      ctx.fillRect((index % 3) * 8 + 2, Math.floor(index / 3) * 8 + 1, 4, 6)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { size, cells, backdrop })
  const original = Buffer.from(await draw(8, [0], false), 'base64')
  const generated = Buffer.from(await draw(24, [0, 1, 2, 3, 5, 6, 7, 8], true), 'base64')
  await page.getByLabel('Choose character image').setInputFiles({ name: 'original-character.png', mimeType: 'image/png', buffer: original })
  await expect(page.getByText('original-character.png', { exact: true })).toBeVisible()
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    const body = referenceRequest(route, 'antigravity', 'original-character.png', original)
    expect(body).toContain('Use exactly 3 columns and 3 rows of equal cells.')
    expect(body).toContain('Row 2, column 2: leave empty, background only.')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })

  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  await generate(page, 'Character Turnaround', 'Antigravity', 24)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download grid PNG' }).click()
  const grid = await readFile(await (await download).path())
  const reds = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.canvas.width = bitmap.width
    ctx.canvas.height = bitmap.height
    ctx.drawImage(bitmap, 0, 0)
    return Array.from({ length: 9 }, (_, index) => ctx.getImageData((index % 3) * 10 + 5, Math.floor(index / 3) * 10 + 5, 1, 1).data[0])
  }, [...grid])
  // Cells keep their generated figures; the centre holds the original (colour 17).
  expect(reds).toEqual([17, 34, 51, 68, 17, 102, 119, 136, 153])
})

test('uses the selected Free Sequence grid in a plain JSON request', async ({ page }) => {
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  await page.getByLabel('Motion', { exact: true }).fill('A small explorer leaping over a puddle.')
  await page.getByLabel('Frames', { exact: true }).fill('12')
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByRole('option', { name: '3 columns × 4 rows', exact: true }).click()
  const layout = page.getByRole('table', { name: 'Layout preview' })
  await expect(layout.getByRole('row')).toHaveCount(4)
  await expect(layout.getByRole('cell')).toHaveCount(12)

  const generated = await fixtureSheet(page, 3, 4)
  await page.route('**/api/image-agents/generate', async (route) => {
    const request = route.request()
    expect(request.headers()['content-type']).toBe('application/json')
    expect(request.postDataJSON()).toEqual({
      provider: 'codex',
      prompt: expect.stringContaining('A small explorer leaping over a puddle.'),
    })
    expect(request.postDataJSON().prompt).toContain('exactly 3 columns and 4 rows')
    expect(request.postDataJSON().prompt).toContain('Fill all 12 cells')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await generate(page, 'Free Sequence', 'Codex', 24)
  await expectGrid(page, 3, 4)
})

test('preserves the skill’s 126 and 156 frame sequence layouts through export', async ({ page }) => {
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  for (const [count, columns, rows] of [[126,14,9], [156,13,12]]) {
    await page.getByLabel('Frames', { exact: true }).fill(String(count))
    await page.getByLabel('Layout', { exact: true }).click()
    await page.getByRole('option', { name: columns + ' columns × ' + rows + ' rows', exact: true }).click()
    await expect(page.getByRole('table', { name: 'Layout preview' }).getByRole('cell')).toHaveCount(count)
    const generated = await fixtureSheet(page, columns, rows)
    await page.getByLabel('Import sheet to edit with this layout').setInputFiles({name: 'long-sequence.png', mimeType: 'image/png', buffer: generated})
    await expect(page.getByRole('spinbutton', {name:'Frame', exact:true}).first()).toHaveAttribute('aria-valuemax', String(count))
    const result = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download frames and timing (ZIP)' }).first().click()
    const zip = await JSZip.loadAsync(await readFile((await (await result).path())!))
    const timing = JSON.parse(await zip.file('sequence.json')!.async('string'))
    expect(timing.frames).toHaveLength(count)
    expect(zip.file('frame_' + String(count).padStart(4, '0') + '.png')).toBeTruthy()
  }
})

test('requires a Quick Reskin reference and forwards the original grid', async ({ page }) => {
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
  const submit = page.getByRole('button', { name: 'Generate sheet' })
  await expect(submit).toBeDisabled()
  await page.getByLabel('Replacement appearance').fill('Replace the red outfit with a dark green coat.')
  await page.getByLabel('Columns', { exact: true }).fill('2')
  await page.getByLabel('Rows', { exact: true }).fill('3')
  await expect(submit).toBeDisabled()

  const original = await fixtureSheet(page, 2, 3)
  await attach(page, 'original-poses.png', original)
  await expect(submit).toBeEnabled()
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    const body = referenceRequest(route, 'codex', 'original-poses.png', original)
    expect(body).toContain('exactly 2 columns and 3 rows')
    expect(body).toContain('Replacement appearance: Replace the red outfit with a dark green coat.')
    expect(body).toContain('Preserve the exact source canvas proportions, frame order, occupied and empty cells')
    await route.fulfill({ contentType: 'image/png', body: original })
  })
  await submit.click()
  await generate(page, 'Quick Reskin', 'Codex', 16)
  await expect(page.getByLabel('Export columns', { exact: true })).toHaveValue('2')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await pending).path()))
  const timing = JSON.parse(await zip.file('sequence.json')!.async('string'))
  expect(timing).toMatchObject({ columns: 2, rows: 3 })
  expect(timing.frames).toHaveLength(6)
})

test('lets an Effects preset be edited and sends the edited effect to Claude Code', async ({ page }) => {
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  await page.getByLabel('Effect preset').click()
  await page.getByRole('option', { name: 'Ice', exact: true }).click()
  await expect(page.getByLabel('Effect description')).toHaveValue(/ice crystal grows/)
  await page.getByLabel('Effect description').fill('A violet frost rune blooms and dissolves into mist.')
  await page.getByLabel('Frames', { exact: true }).fill('6')
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByRole('option', { name: '2 columns × 3 rows', exact: true }).click()

  const generated = await fixtureSheet(page, 2, 3)
  await page.route('**/api/image-agents/generate', async (route) => {
    const request = route.request()
    expect(request.headers()['content-type']).toBe('application/json')
    const { provider, prompt } = request.postDataJSON() as { provider: string; prompt: string }
    expect(provider).toBe('claude')
    expect(prompt).toContain('Effect description: A violet frost rune blooms and dissolves into mist.')
    expect(prompt).not.toContain('ice crystal grows')
    expect(prompt).toContain('exactly 2 columns and 3 rows')
    await route.fulfill({ contentType: 'image/png', body: generated })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await generate(page, 'Effects', 'Claude Code', 16)
  await expectGrid(page, 2, 3)
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Godot 4 scene (ZIP)' }).last().click()
  const zip = await JSZip.loadAsync(await readFile(await (await pending).path()))
  expect((await zip.file('effect.tscn')!.async('string')).match(/type="AtlasTexture"/g)).toHaveLength(6)
})

test('downloads original Effects library artwork and preserves frame timing in Godot', async ({ page }) => {
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  await page.getByLabel('Library effect').click()
  await page.getByRole('option', { name: 'Orbiting comet' }).click()
  await page.getByLabel('Duration (ms)', { exact: true }).fill('130')
  async function download(button: string) {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: button, exact: true }).click()
    return readFile(await (await pending).path())
  }
  const atlas = await download('Download sequence PNG')
  expect(atlas.readUInt32BE(16)).toBe(256)
  expect(atlas.readUInt32BE(20)).toBe(192)
  const gif = await download('Download animated GIF')
  expect(gif.toString('ascii', 0, 3)).toBe('GIF')
  const archive = await download('Download Godot 4 scene (ZIP)')
  await writeFile(test.info().outputPath('comet-godot4.zip'), archive)
  const zip = await JSZip.loadAsync(archive)
  expect(await zip.file('effect.png')!.async('nodebuffer')).toEqual(atlas)
  const scene = await zip.file('effect.tscn')!.async('string')
  expect(scene).toContain('"duration": 1.3')
  expect(scene).toContain('"loop": true')
  expect(scene.match(/type="AtlasTexture"/g)).toHaveLength(12)

  const variation = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 768
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = 'rgba(' + (i + 1) * 10 + ', 0, 0, 0.5)'
      ctx.fillRect(i % 4 * 256 + 64, Math.floor(i / 4) * 256 + 64, 128, 128)
    }
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = referenceRequest(route, 'antigravity', 'comet-reference.png', atlas)
    expect(body).toContain('Orbiting comet')
    expect(body).toContain('130, 70, 70')
    await route.fulfill({ contentType: 'image/png', body: variation })
  })
  await page.getByRole('button', { name: 'Customize selected effect' }).click()
  await generate(page, 'Customize selected effect', 'Antigravity', 1024)
  await expect(page.getByLabel('Duration (ms)', { exact: true })).toHaveValue('130')
  const customized = await download('Download sequence PNG')
  expect(customized.readUInt32BE(16)).toBe(256)
  expect(customized.readUInt32BE(20)).toBe(192)
  const pixels = await page.evaluate(async base64 => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return Array.from({ length: 12 }, (_, i) => {
      const x = i % 4 * 64, y = Math.floor(i / 4) * 64
      return [ctx.getImageData(x, y, 1, 1).data[3], ...ctx.getImageData(x + 32, y + 32, 1, 1).data]
    })
  }, customized.toString('base64'))
  expect(pixels).toEqual(Array.from({ length: 12 }, (_, i) => [0, (i + 1) * 10, 0, 0, 128]))
})

test('processes returned variants without changing their originals or timing', async ({ page }) => {
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const original = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 32; c.height = 16
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'red'
    for (let i = 0; i < 8; i++) ctx.fillRect(i % 4 * 8 + 2, Math.floor(i / 4) * 8 + 2, 4, 4)
    return c.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles(['one.png', 'two.png'].map(name => ({name, mimeType: 'image/png', buffer: original})))
  const variant = page.getByLabel('Result variant')
  await expect(variant.locator('option')).toHaveCount(2)
  await variant.selectOption({index: 0})
  const delay = page.getByRole('spinbutton', {name: 'Duration (ms)'})
  await delay.fill('250')
  await delay.blur()
  await variant.selectOption({index: 1})
  await expect(delay).toHaveValue('100')
  await variant.selectOption({index: 0})
  await expect(delay).toHaveValue('250')
  await page.getByLabel('Output pixel grid').selectOption('auto')
  await page.getByLabel('Output anti-aliasing').check()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', {name:'Download frames and timing (ZIP)'}).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const meta = JSON.parse(await zip.file('sequence.json')!.async('string'))
  expect(meta.frames[0].durationMs).toBe(250)
  const png = await zip.file('frame_0001.png')!.async('base64')
  const sample = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + bytes)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ...ctx.getImageData(1, 1, 1, 1).data]
  }, png)
  expect(sample).toEqual([4,4,255,0,0,191])
  await page.getByLabel('Output pixel grid').selectOption('manual')
  await page.getByRole('spinbutton', {name: 'Cell size'}).fill('4')
  await page.getByRole('spinbutton', {name: 'Cell size'}).blur()
  const gifDownload = page.waitForEvent('download')
  await page.getByRole('button', {name: 'Download animated GIF'}).click()
  const gif = await readFile(await (await gifDownload).path())
  expect([gif.readUInt16LE(6), gif.readUInt16LE(8)]).toEqual([2, 2])
  const raw = page.waitForEvent('download')
  await page.getByRole('link', {name:'Download original sheet'}).click()
  expect(await readFile(await (await raw).path())).toEqual(original)
})

test('rejects cumulative variant pixels before decoding and releases removed originals', async ({page}) => {
  await page.getByRole('button', {name:'Free Sequence', exact:true}).click()
  const input = page.getByLabel('Import sheet to edit with this layout')
  const normal = await fixtureSheet(page, 4, 2)
  const upload = (name: string, buffer: Buffer) => input.setInputFiles({name, mimeType:'image/png', buffer})
  await upload('keep.png', normal)
  const remove = page.getByRole('button', {name:'Remove result variant'})
  await expect(remove).toBeVisible()
  const oversized = Buffer.from(normal)
  oversized.writeUInt32BE(8000, 16)
  oversized.writeUInt32BE(4000, 20)
  await page.evaluate(() => {
    const create = window.createImageBitmap.bind(window)
    window.createImageBitmap = ((...args: Parameters<typeof create>) => {
      if (args[0] instanceof File && args[0].name === 'large.png') {
        document.body.dataset.triedDecode = 'yes'
        throw Error('Decoded oversize sheet')
      }
      return create(...args)
    }) as typeof create
  })
  await upload('large.png', oversized)
  await expect(page.getByText(/Results can hold 20 variants/)).toBeVisible()
  expect(await page.locator('body').getAttribute('data-tried-decode')).toBeNull()
  await remove.click()
  await expect(remove).toHaveCount(0)
  await upload('large.png', oversized)
  await expect(page.locator('body')).toHaveAttribute('data-tried-decode', 'yes')
  await upload('small.png', normal)
  await expect(remove).toBeVisible()
  await expect(page.getByText(/Results can hold 20 variants/)).toHaveCount(0)
})

test('generates Free Sequence variants with the same endpoints and retains a rejected original', async ({page}) => {
  await page.getByRole('button', {name: 'Free Sequence', exact: true}).click()
  await page.getByLabel('Motion', {exact:true}).fill('Leap over a puddle')
  await attach(page, 'pose.png', await fixtureSheet(page, 1, 1))
  await page.getByLabel('Result count', {exact:true}).fill('3')
  const valid = await fixtureSheet(page, 4, 2)
  const invalid = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    return c.toDataURL().split(',')[1]
  }), 'base64')
  const inputs: Buffer[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), {headers:{'Content-Type':request.headers()['content-type']}}).formData()
    expect(form.get('prompt')).toEqual(expect.stringContaining('exactly 4 columns and 2 rows'))
    expect(form.get('prompt')).toEqual(expect.stringContaining('Endpoint canvases are 64×64'))
    inputs.push(Buffer.from(await (form.get('reference') as File).arrayBuffer()))
    await route.fulfill({contentType:'image/png', body:inputs.length === 3 ? invalid : valid})
  })
  await page.getByRole('button', {name:'Generate sheet'}).click()
  const dialog = page.getByRole('dialog', {name:'Free Sequence'})
  await dialog.getByLabel('Agent', {exact:true}).click()
  await page.getByText('Codex', {exact:true}).last().click()
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', {name:'Connect',exact:true}).click()
  await dialog.getByRole('button', {name:'Generate image (0/3)'}).click()
  await expect(dialog.getByRole('button', {name:'Generate image (2/3)'})).toBeDisabled()
  const pending = page.waitForEvent('download')
  await dialog.getByRole('link', {name:'Download image'}).click()
  expect(await readFile(await (await pending).path())).toEqual(invalid)
  await dialog.getByRole('button', {name:'Use in this tool'}).click()
  await expect(dialog.getByRole('button', {name:'Generate image (2/3)'})).toBeDisabled()
  expect(inputs).toEqual([inputs[0],inputs[0],inputs[0]])
  await dialog.getByRole('button', {name:'Close',exact:true}).click()
  const variants = page.getByLabel('Result variant')
  await expect(variants.locator('option')).toHaveCount(2)
  await variants.selectOption({index:0})
  const delay = page.getByRole('spinbutton', {name:'Duration (ms)'})
  await delay.fill('220')
  await delay.blur()
  await variants.selectOption({index:1})
  await expect(delay).toHaveValue('100')
  await variants.selectOption({index:0})
  await expect(delay).toHaveValue('220')
})
