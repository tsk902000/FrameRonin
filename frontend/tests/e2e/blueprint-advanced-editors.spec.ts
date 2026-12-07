import { expect, test } from '@playwright/test'

test('colour quantize binarises alpha only when asked, and hosted alpha params survive a round trip', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgba(255,0,0,0.6)'
    ctx.fillRect(0, 0, 4, 8)
    ctx.fillStyle = 'rgba(0,0,255,0.3)'
    ctx.fillRect(4, 0, 4, 8)
    const input = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!)))
    async function alphas(blob: Blob) {
      const bitmap = await createImageBitmap(blob)
      const c = document.createElement('canvas')
      c.width = bitmap.width
      c.height = bitmap.height
      const view = c.getContext('2d')!
      view.drawImage(bitmap, 0, 0)
      bitmap.close()
      return [Array.from(view.getImageData(1, 1, 1, 1).data), Array.from(view.getImageData(6, 1, 1, 1).data)]
    }
    const quant = wf.createGraphNode('colorQuantize', 0, 0)
    const plain = await alphas(await wf.runWorkflowOnBlob(input, [quant]))
    const binary = await alphas(await wf.runWorkflowOnBlob(input, [{ ...quant, params: { ...quant.params, qAlphaBinary: 1 } }]))
    const strict = await alphas(await wf.runWorkflowOnBlob(input, [{ ...quant, params: { ...quant.params, qAlphaBinary: 1, qAlphaThreshold: 200 } }]))
    const hosted = wf.parseWorkflowGraph(JSON.stringify({ version: 13, nodes: [
      { id: 'q', type: 'colorQuantize', params: { qColors: 8, qDelta: 0, qAlphaBinary: 1, qAlphaThreshold: 999 } },
    ], edges: [] }))
    return { plain, binary, strict, hosted: hosted.nodes[0]!.params, fresh: quant.params }
  })
  expect(result.plain[0][3]).toBe(153)
  expect(result.binary[0]).toEqual([255, 0, 0, 255])
  expect(result.binary[1]).toEqual([0, 0, 0, 0])
  expect(result.strict[0]).toEqual([0, 0, 0, 0])
  expect(result.hosted).toEqual({ qColors: 8, qDelta: 0, qAlphaBinary: 1, qAlphaThreshold: 255 })
  expect(result.fresh).toEqual({ qColors: 16, qDelta: 2 })
})

test.describe('editors', () => {
  test.use({ viewport: { width: 1900, height: 1500 } })

  test('advanced blueprint nodes get labelled editors instead of raw parameter keys', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
    await page.goto('/ronin-pro?feature=customWorkflow')
    const nodes = [
      { id: 'matte', type: 'perfectMatte', x: 20, y: 20, params: {} },
      { id: 'erase', type: 'conditionalSuperEraser', x: 360, y: 20, params: {} },
      { id: 'copy', type: 'complexRegionCopy', x: 700, y: 20, params: {} },
      { id: 'gate', type: 'timeGate', x: 1040, y: 20, params: {} },
      { id: 'quant', type: 'colorQuantize', x: 1040, y: 320, params: {} },
    ]
    await page.locator('#ronin-workflow-json-input').setInputFiles({
      name: 'advanced.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 13, nodes, edges: [] })),
    })
    await expect(page.getByRole('checkbox', { name: 'Step 1: force resize to 256×256' })).toBeChecked()
    for (const raw of ['resize256', 'autoTone', 'edgeColorDistance', 'seedX', 'targetR', 'regionOffsetX', 'expiresAtMs']) {
      await expect(page.getByText(raw, { exact: true })).toHaveCount(0)
    }
    await page.getByText('4-way', { exact: true }).click()
    await expect(page.getByRole('radio', { name: '4-way' })).toBeChecked()
    await expect(page.getByRole('spinbutton', { name: 'Background tolerance' })).toHaveValue('23')

    await page.getByRole('button', { name: 'Add point' }).click()
    await page.getByRole('spinbutton', { name: 'Point 2 X' }).fill('12')
    await page.getByRole('spinbutton', { name: 'Point 2 X' }).blur()
    await page.getByLabel('Target colour').fill('#00ff00')
    const eraser = page.locator('details').filter({ hasText: 'Seed points (JSON)' })
    await eraser.locator('summary').click()
    await expect(eraser.locator('textarea')).toHaveValue('{"seedPoints":[{"x":0,"y":0},{"x":12,"y":0}]}')

    await page.getByRole('button', { name: 'Add copy target' }).click()
    await expect(page.getByRole('spinbutton', { name: 'Target 2 Y' })).toHaveValue('0')
    await page.getByRole('button', { name: 'Delete Target 2' }).click()
    await expect(page.getByRole('spinbutton', { name: 'Target 2 Y' })).toHaveCount(0)

    await page.getByRole('checkbox', { name: 'Never expires' }).uncheck()
    await expect(page.getByLabel('Expires at (local time)')).toHaveValue(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
    await page.getByLabel('Expires at (local time)').fill('2030-01-02T03:04')
    await expect(page.getByLabel('Expires at (local time)')).toHaveValue('2030-01-02T03:04')

    await page.getByRole('checkbox', { name: 'Binarize alpha' }).check()
    await expect(page.getByRole('spinbutton', { name: 'Alpha threshold' })).toHaveValue('128')
  })
})
