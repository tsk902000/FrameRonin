import { readFile, writeFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

type Rgba = [number, number, number, number]

/** Decode a PNG in the page and read pixels; also returns its size. */
async function decode(page: Page, png: Buffer, points: [number, number][]): Promise<{ size: [number, number]; rgba: Rgba[] }> {
  return page.evaluate(async ([encoded, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return { size: [canvas.width, canvas.height] as [number, number], rgba: list.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data) as Rgba) }
  }, [png.toString('base64'), points] as const)
}

/** First opaque pixel of a PNG inside a rectangle, scanning rows top to bottom. */
async function firstOpaque(page: Page, png: Buffer, rect: [number, number, number, number]): Promise<[number, number] | null> {
  return page.evaluate(async ([encoded, [x0, y0, w, h]]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, -x0, -y0)
    bitmap.close()
    const data = ctx.getImageData(0, 0, w, h).data
    for (let i = 3; i < data.length; i += 4) if (data[i]) return [x0 + ((i - 3) / 4) % w, y0 + Math.floor((i - 3) / 4 / w)] as [number, number]
    return null
  }, [png.toString('base64'), rect] as const)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('mannequin presets render the hosted geometries with hard-edged poses, props and a separate fishing effect layer', async ({ page }, info) => {
  test.setTimeout(120000)
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const presets: typeof import('../../src/lib/reskinPresets/presets') = await import('/src/lib/reskinPresets/presets.ts' as string)
    const render: typeof import('../../src/lib/reskinPresets/render') = await import('/src/lib/reskinPresets/render.ts' as string)
    const stage: typeof import('../../src/lib/reskinPresets/stage') = await import('/src/lib/reskinPresets/stage.ts' as string)
    const near = (d: Uint8ClampedArray, i: number, [r, g, b]: number[]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 30
    const sheets = presets.PRESET_IDS.map(id => {
      const preset = presets.MANNEQUIN_PRESETS[id]
      const canvas = render.renderCompactSheet(preset)
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let soft = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0 && data[i] !== 255) soft++
      const cells = Array.from({ length: preset.columns * presets.presetRows(preset) }, (_, index) => {
        const cx = (index % preset.columns) * preset.cellWidth, cy = Math.floor(index / preset.columns) * preset.cellHeight
        let gold = 0, opaque = 0, steel = 0, hash = 0
        for (let y = 0; y < preset.cellHeight; y++) for (let x = 0; x < preset.cellWidth; x++) {
          const i = ((cy + y) * canvas.width + cx + x) * 4
          if (!data[i + 3]) continue
          opaque++
          hash = (hash * 31 + x * 7 + y * 13) % 1000000007
          if (near(data, i, [0xe3, 0xb3, 0x41])) gold++
          // Iron props are light and unsaturated; the gold mannequin is saturated and its outline is dark.
          if (Math.max(data[i], data[i + 1], data[i + 2]) > 90 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 40) steel++
        }
        return { gold, opaque, steel, hash }
      })
      const layers = stage.stageLayers(preset, stage.sliceCompact(preset, canvas), 1)
      return { id, width: canvas.width, height: canvas.height, soft, cells, frames: preset.clips.map(clip => clip.frames), columns: preset.columns,
        props: preset.clips.map(clip => clip.prop ?? null), stage: [layers.character.width, layers.character.height], effect: Boolean(layers.effect), png: canvas.toDataURL().split(',')[1] }
    })
    // Stage placement and the fishing effect layer.
    const fishing = presets.MANNEQUIN_PRESETS['fishing-gathering']
    const compact = render.renderCompactSheet(fishing)
    const layers = stage.stageLayers(fishing, stage.sliceCompact(fishing, compact), 1)
    const cellPixels = Array.from(compact.getContext('2d')!.getImageData(3 * 64, 2 * 64, 64, 64).data)
    const placed = Array.from(layers.character.getContext('2d')!.getImageData(3 * 360 + 272, 2 * 180 + 104, 64, 64).data)
    const effect = layers.effect!.getContext('2d')!.getImageData(0, 0, 3600, 720).data
    const count = (rows: number[], color: number[]) => {
      let total = 0
      for (let i = 0; i < effect.length; i += 4) if (effect[i + 3] && rows.includes(Math.floor(i / 4 / 3600 / 180)) && near(effect, i, color)) total++
      return total
    }
    let softEffect = 0
    for (let i = 3; i < effect.length; i += 4) if (effect[i] !== 0 && effect[i] !== 255) softEffect++
    const bobber = Array.from(layers.effect!.getContext('2d')!.getImageData(69, 180 + 147, 3, 2).data)
    const composite = layers.composite.getContext('2d')!.getImageData(69, 180 + 147, 3, 2).data
    const zip = await stage.presetSourceZip(fishing)
    const bytes = new Uint8Array(await zip.arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { sheets, placedMatches: cellPixels.every((v, i) => v === placed[i]), placedOpaque: cellPixels.filter((v, i) => i % 4 === 3 && v).length,
      line: count([0, 1, 2], [0xf4, 0xef, 0xe2]), ripple: count([0, 1], [0xbf, 0xe9, 0xff]), fish: count([2], [0x8f, 0xb3, 0xc8]),
      berry: count([3], [0xd6, 0x33, 0x6c]), leaf: count([3], [0x4f, 0x9d, 0x3a]), softEffect, bobber, composite: Array.from(composite), zip: btoa(text) }
  })
  const expected: Record<string, { size: [number, number]; stage: [number, number] }> = {
    'eight-attacks': { size: [384, 768], stage: [384, 768] },
    'mine-woodcut': { size: [480, 300], stage: [480, 300] },
    'fishing-gathering': { size: [640, 256], stage: [3600, 720] },
    'full-action': { size: [704, 1216], stage: [1408, 1368] },
  }
  for (const sheet of report.sheets) {
    await writeFile(info.outputPath(`${sheet.id}.png`), Buffer.from(sheet.png, 'base64'))
    expect([sheet.width, sheet.height]).toEqual(expected[sheet.id].size)
    expect(sheet.stage).toEqual(expected[sheet.id].stage)
    expect(sheet.effect).toBe(sheet.id === 'fishing-gathering')
    expect(sheet.soft).toBe(0)
    sheet.frames.forEach((frames, row) => {
      const cells = sheet.cells.slice(row * sheet.columns, (row + 1) * sheet.columns)
      cells.forEach((cell, column) => {
        if (column >= frames) return expect(cell.opaque).toBe(0)
        expect(cell.gold, `${sheet.id} row ${row} frame ${column}`).toBeGreaterThan(12)
      })
      expect(new Set(cells.slice(0, frames).map(cell => cell.hash)).size, `${sheet.id} row ${row} animates`).toBeGreaterThan(1)
      const prop = sheet.props[row]
      if (prop === 'sword' || prop === 'pickaxe') expect(cells.slice(0, frames).some(cell => cell.steel > 0), `${sheet.id} row ${row} ${prop}`).toBe(true)
    })
  }
  expect(report.placedMatches).toBe(true)
  expect(report.placedOpaque).toBeGreaterThan(50)
  expect(report.line).toBeGreaterThan(200)
  expect(report.ripple).toBeGreaterThan(20)
  expect(report.fish).toBeGreaterThan(20)
  expect(report.berry).toBeGreaterThan(10)
  expect(report.leaf).toBeGreaterThan(20)
  expect(report.softEffect).toBe(0)
  // Wait row, first frame: the red bobber top floats at the landing point and shows in the composite.
  expect(report.bobber.slice(0, 4)).toEqual([0xe5, 0x48, 0x4d, 255])
  expect(report.composite).toEqual(report.bobber)
  const zip = await JSZip.loadAsync(Buffer.from(report.zip, 'base64'))
  expect(Object.keys(zip.files).sort()).toEqual(['fishing-gathering-clips.json', 'fishing-gathering-compact.png', 'fishing-gathering-stage-character.png',
    'fishing-gathering-stage-effect.png', 'fishing-gathering-stage.png'])
  const clips = JSON.parse(await zip.file('fishing-gathering-clips.json')!.async('text'))
  expect(clips).toMatchObject({ format: 'frameronin-mannequin-preset', preset: 'fishing-gathering', scale: 1,
    compact: { width: 640, height: 256, columns: 10, rows: 4 }, stage: { width: 3600, height: 720, cellWidth: 360, cellHeight: 180, effectLayer: true } })
  expect(clips.clips.map((clip: { name: string }) => clip.name)).toEqual(['fish_cast', 'fish_wait', 'fish_reel', 'gather'])
  const stagePng = await zip.file('fishing-gathering-stage.png')!.async('nodebuffer')
  await writeFile(info.outputPath('fishing-gathering-stage.png'), stagePng)
  expect((await decode(page, stagePng, [[0, 0]])).size).toEqual([3600, 720])
})

test('a fishing preset added in Quick Reskin reskins in pixel mode and exports the stage with its effect layer', async ({ page }, info) => {
  test.setTimeout(120000)
  await page.goto('/')
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
  await page.getByText('Original mannequin presets').click()
  await page.getByLabel('Mannequin preset').selectOption('fishing-gathering')
  await expect(page.getByText('10 × 4 cells of 64 × 64 px · 40 frames')).toBeVisible()
  await expect(page.getByText(/3600 × 720 px stage layout/)).toBeVisible()
  await expect(page.getByAltText('Mannequin preset preview')).toBeVisible()
  await page.getByRole('button', { name: 'Add mannequin preset' }).click()
  await expect(page.getByText(/10 × 4 · 64 × 64 px · 40 frames/)).toBeVisible()
  await page.getByLabel('Replacement appearance').fill('Fisher in a green raincoat')

  // The agent returns the packed 640 × 256 atlas with a red block in every cell.
  const output = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    for (let row = 0; row < 4; row++) for (let column = 0; column < 10; column++) ctx.fillRect(column * 64 + 20, row * 64 + 30, 20, 20)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
    prompts.push(String(form.get('prompt')))
    await route.fulfill({ contentType: 'image/png', body: output })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Quick Reskin' })
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  expect(prompts[0]).toContain('use exactly 10 columns and 4 rows of 64 × 64 px cells, containing 40 frames')

  const card = page.locator('.ant-card').filter({ hasText: 'Preset stage export' })
  await expect(card.getByText('Fishing & gathering (3600 × 720 + effects) · 1×')).toBeVisible()
  await card.getByRole('button', { name: 'Preview stage' }).click()
  await expect(card.getByAltText('Preview stage')).toBeVisible()
  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Download stage sheets (ZIP)' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('fishing-gathering-reskin-stage.zip')
  const zip = await JSZip.loadAsync(await readFile((await file.path())!))
  const character = await zip.file('fishing-gathering-stage-character.png')!.async('nodebuffer')
  const effect = await zip.file('fishing-gathering-stage-effect.png')!.async('nodebuffer')
  const composite = await zip.file('fishing-gathering-stage.png')!.async('nodebuffer')
  await writeFile(info.outputPath('reskinned-stage.png'), composite)
  // Reskinned cell (row 1, column 2) lands at its stage cell plus the compact offset; the stage gap stays empty.
  const placed = await decode(page, character, [[2 * 360 + 272 + 25, 180 + 104 + 35], [2 * 360 + 272 + 10, 180 + 104 + 10], [2 * 360 + 100, 180 + 40]])
  expect(placed.size).toEqual([3600, 720])
  expect(placed.rgba).toEqual([[255, 0, 0, 255], [0, 0, 0, 0], [0, 0, 0, 0]])
  const at = (await firstOpaque(page, effect, [0, 180, 260, 180]))!
  expect(at).not.toBeNull()
  const [effectPixel] = (await decode(page, effect, [at])).rgba
  expect(effectPixel[3]).toBe(255)
  expect((await decode(page, composite, [at])).rgba[0]).toEqual(effectPixel)
  expect((await decode(page, character, [at])).rgba[0]).toEqual([0, 0, 0, 0])
  expect(JSON.parse(await zip.file('fishing-gathering-clips.json')!.async('text'))).toMatchObject({ scale: 1, stage: { width: 3600, height: 720, effectLayer: true } })
})
