import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('v13 grid sampling, quantization and compatibility flags preserve earlier local resize graphs', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(path)
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 4
    const ctx = c.getContext('2d')!
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = ['red', 'blue', 'lime', 'yellow'][(x + y) % 4]
        ctx.fillRect(x * 2, y * 2, 2, 2)
      }
    const input = await new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b!)))
    const node = (version: number, type: string, params: Record<string, number> = {}) =>
      wf.parseWorkflowGraph(JSON.stringify({ version, nodes: [{ id: 'node', type, params }], edges: [] })).nodes[0]
    async function read(params: Record<string, number>, version = 13) {
      const b = await wf.runWorkflowOnBlob(input, [node(version, 'resizeHard', params)])
      const bm = await createImageBitmap(b),
        canvas = document.createElement('canvas')
      canvas.width = bm.width
      canvas.height = bm.height
      const context = canvas.getContext('2d')!
      context.drawImage(bm, 0, 0)
      bm.close()
      return [
        canvas.width,
        canvas.height,
        new Set(new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer)).size,
      ]
    }
    return {
      auto: await read({ px_gMax: 4, px_qEn: 0 }),
      manual: await read({ px_gMode: 1, px_gSize: 2, px_qCol: 2, px_qDel: 0 }),
      original: await read({ px_recon: 0, px_regEn: 0, px_qEn: 0 }),
      merged: await read({ px_recon: 0, px_regEn: 1, px_regTh: 44200, px_qEn: 0 }),
      legacy: await read({ w: 16, h: 12, keepAspect: 0 }, 7),
      passthrough: input === (await wf.runWorkflowOnBlob(input, [node(13, 'geminiWatermarkRemove')])),
      legacyRemoval: node(7, 'geminiWatermarkRemove').params.legacyWatermark,
    }
  })
  expect(result).toEqual({
    auto: [4, 2, 4],
    manual: [4, 2, 2],
    original: [8, 4, 4],
    merged: [8, 4, 1],
    legacy: [16, 12, 4],
    passthrough: true,
    legacyRemoval: 1,
  })
})

test('plans eight generation calls for six outputs and reuses paid stages on retry', async ({ page }) => {
  await page.goto('/')
  const data = await page.evaluate(async () => {
    const path = '/src/lib/roninProWorkflow.ts',
      bp = '/src/lib/workflowBatchStages.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(path)
    const batch: typeof import('../../src/lib/workflowBatchStages') = await import(bp)
    const { nodes, edges } = wf.parseWorkflowGraph(
      JSON.stringify({
        version: 13,
        nodes: [
          {
            id: 'first',
            type: 'apiImageGenerate',
            apiImage: { prompt: 'a\nb', onePromptPerLine: true, imageToImage: false },
          },
          {
            id: 'second',
            type: 'apiImageGenerate',
            apiImage: { prompt: 'x\ny\nz', onePromptPerLine: true, imageToImage: true, referenceMode: 'connection' },
          },
        ],
        edges: [{ source: 'first', target: 'second' }],
      }),
    )
    const plan = batch.planWorkflowBatch(nodes, edges, 0)!
    const cache = new Map<number, Blob>(),
      attempt = new Map<number, Promise<Blob>>()
    const calls: string[] = [],
      outputs: string[] = []
    const generate: import('../../src/lib/roninProWorkflow').WorkflowImageGenerator = async (settings, ref) => {
      const text = (ref ? await ref.text() : '') + settings.prompt
      calls.push(text)
      if (text === 'ax' && calls.length === 2) throw Error('Temporary upstream failure')
      return new Blob([text])
    }
    for (let i = 0; i < plan.outputs.length; i++) {
      try {
        outputs.push(await (await batch.renderWorkflowBatchOutput(plan, i, [], generate, cache, attempt)).text())
      } catch {
        outputs.push('failed')
      }
    }
    outputs[0] = await (await batch.renderWorkflowBatchOutput(plan, 0, [], generate, cache, new Map())).text()
    return { requests: plan.requests, outputs, calls }
  })
  expect(data).toEqual({
    requests: 8,
    outputs: ['ax', 'ay', 'az', 'bx', 'by', 'bz'],
    calls: ['a', 'ax', 'ay', 'az', 'b', 'bx', 'by', 'bz', 'ax'],
  })
})

test('draws an editable contour over the input and shows imported group bounds', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  await page.locator('#ronin-workflow-json-input').setInputFiles({
    name: 'group.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 13,
        nodes: [
          { id: 'resize', type: 'resize', params: { w: 16, h: 24 }, x: 0, y: 64 },
          { id: 'pick', type: 'complexRegionCopy', x: 400, y: 64 },
        ],
        edges: [{ source: 'resize', target: 'pick' }],
        groups: [{ name: 'Artwork', id: 'art', nodeIds: ['pick'] }],
      }),
    ),
  })
  const node = page.locator('[data-workflow-node=pick]'),
    group = page.locator('[data-workflow-group=art]')
  await expect(group).toHaveText('Artwork')
  await expect
    .poll(async () => {
      const g = await group.boundingBox(),
        n = await node.boundingBox()
      return !!g && !!n && g.height >= n.height
    })
    .toBe(true)
  const content = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    return c.toDataURL().split(',')[1]
  })
  await page
    .locator('input[type=file][multiple]')
    .setInputFiles({ name: 'ref.png', mimeType: 'image/png', buffer: Buffer.from(content, 'base64') })
  await page.getByRole('button', { name: 'Draw selection' }).click()
  await expect(page.getByRole('dialog').getByRole('img', { name: 'ref.png' })).toHaveJSProperty('naturalWidth', 16)
  await expect(page.getByRole('dialog').getByRole('img', { name: 'ref.png' })).toHaveJSProperty('naturalHeight', 24)
  const line = page.getByLabel('Polygon points')
  for (const [x, y] of [
    [50, 50],
    [150, 50],
    [50, 150],
  ])
    await line.click({ position: { x, y } })
  await page.getByRole('button', { name: 'Close polygon' }).click()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(node.locator('textarea')).toHaveValue(/"contours":\[\{"operation":"add"/)
  await page.getByRole('button', { name: 'Draw selection' }).click()
  const maskInput = page.getByLabel('Import black/white mask (black selects)')
  await maskInput.setInputFiles({ name: 'wrong-size.png', mimeType: 'image/png', buffer: Buffer.from(content, 'base64') })
  await expect(page.getByRole('dialog')).toContainText('Mask dimensions must match')
  const mask = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 24
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 16, 24)
    ctx.fillStyle = 'black'
    ctx.fillRect(13, 20, 1, 1)
    return canvas.toDataURL().split(',')[1]
  })
  await maskInput.setInputFiles({ name: 'mask.png', mimeType: 'image/png', buffer: Buffer.from(mask, 'base64') })
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  const selection = JSON.parse(await node.locator('textarea').inputValue()).complexSelection
  expect([selection.referenceWidth, selection.referenceHeight]).toEqual([16,24])
  const alpha = await page.evaluate(async dataUrl => {
    const image = new Image()
    image.src = dataUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 24
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return [ctx.getImageData(13,20,1,1).data[3], ctx.getImageData(12,20,1,1).data[3]]
  }, selection.maskPngDataUrl)
  expect(alpha).toEqual([255, 0])

})

test('pairs same-length prompt branches, broadcasts one input, and rejects mismatched joins', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const wp = '/src/lib/roninProWorkflow.ts',
      bp = '/src/lib/workflowBatchStages.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(wp)
    const b: typeof import('../../src/lib/workflowBatchStages') = await import(bp)
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const ctx = c.getContext('2d')!
    const lengths = []
    for (const prompts of ['blue', 'blue\nyellow', 'blue\nyellow\nblack']) {
      const { nodes, edges } = wf.parseWorkflowGraph(
        JSON.stringify({
          version: 13,
          nodes: [
            ...[
              ['a', 'red\nlime'],
              ['b', prompts],
            ].map(([id, prompt]) => ({
              id,
              type: 'apiImageGenerate',
              apiImage: { prompt, onePromptPerLine: true, imageToImage: false },
            })),
            { id: 'merge', type: 'simpleStitchVertical', params: { stitchSlotCount: 2, stitchMode: 0 } },
          ],
          edges: [
            { source: 'a', target: 'merge', targetPort: 'in1' },
            { source: 'b', target: 'merge', targetPort: 'in2' },
          ],
        }),
      )
      const plan = b.planWorkflowBatch(nodes, edges, 0)
      if (!plan) {
        lengths.push(null)
        continue
      }
      const cache = new Map<number, Blob>(),
        attempt = new Map<number, Promise<Blob>>()
      const colors = []
      for (let i = 0; i < plan.outputs.length; i++) {
        const output = await b.renderWorkflowBatchOutput(
          plan,
          i,
          [],
          async (settings) => {
            ctx.fillStyle = settings.prompt
            ctx.fillRect(0, 0, 1, 1)
            return await new Promise<Blob>((r) => c.toBlob((blob) => r(blob!)))
          },
          cache,
          attempt,
        )
        const bmp = await createImageBitmap(output)
        const out = document.createElement('canvas')
        out.width = bmp.width
        out.height = bmp.height
        const oc = out.getContext('2d')!
        oc.drawImage(bmp, 0, 0)
        bmp.close()
        colors.push([...oc.getImageData(0, 0, 1, 2).data])
      }
      lengths.push({ calls: plan.requests, colors })
    }
    return lengths
  })
  expect(results).toEqual([
    {
      calls: 3,
      colors: [
        [255, 0, 0, 255, 0, 0, 255, 255],
        [0, 255, 0, 255, 0, 0, 255, 255],
      ],
    },
    {
      calls: 4,
      colors: [
        [255, 0, 0, 255, 0, 0, 255, 255],
        [0, 255, 0, 255, 255, 255, 0, 255],
      ],
    },
    null,
  ])
})
test('appends overlapping IDs and copies only internal connections of selected nodes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  const graph = {
    version: 13, nodes: [
      { id: 'a', type: 'agentImageGenerate', x: 0, y: 0, agentImage: { prompt: 'leaf', uploadReference: true } },
      { id: 'b', type: 'resize', x: 300, y: 0 }, { id: 'c', type: 'resize', x: 600, y: 0 },
    ],
    edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
  }
  const file = { name: 'batch.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(graph)) }
  await page.locator('#ronin-workflow-json-input').setInputFiles(file)
  const nodes = page.locator('[data-workflow-node]')
  await expect(nodes).toHaveCount(3)
  const original = page.locator('[data-workflow-node=a]')
  const ref = { name: 'private-ref.png', mimeType: 'image/png', buffer: Buffer.from('fixture') }
  await original.locator('input[type=file]').setInputFiles(ref)
  await page.locator('[data-workflow-node=a] div[style*="cursor: grab"]').first().click()
  await page.locator('[data-workflow-node=b] div[style*="cursor: grab"]').first().click({ modifiers: ['Shift'] })
  await page.getByRole('textbox', { name: 'Group name' }).fill('Pair')
  await page.getByRole('button', { name: 'Group selected nodes' }).click()
  await page.getByRole('button', { name: 'Copy group' }).click()
  await expect(nodes).toHaveCount(5)
  await expect(nodes.filter({ hasText: ref.name })).toHaveCount(2)
  await original.locator('input[type=file]').setInputFiles({ ...ref, name: 'new-ref.png' })
  await expect(nodes.filter({ hasText: ref.name })).toHaveCount(1)
  await page.locator('#ronin-workflow-append-json-input').setInputFiles(file)
  await expect(nodes).toHaveCount(8)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('roninProCustomWorkflow.v3')!))
  expect(new Set(saved.nodes.map((n: { id: string }) => n.id)).size).toBe(8)
  expect(JSON.stringify(saved)).not.toContain(ref.name)
  expect(JSON.stringify(saved)).not.toContain('new-ref.png')
  expect(saved.edges).toHaveLength(5)
  expect(saved.groups.map((g: {nodeIds: string[]}) => g.nodeIds.length)).toEqual([2, 2, 3])
  await page.locator('#ronin-workflow-json-input').setInputFiles(file)
  await expect(nodes).toHaveCount(3)
  await expect(page.locator('[data-workflow-group]')).toHaveCount(0)
})
test('opening a selection downstream of generation never calls an agent', async ({ page }) => {
  let calls = 0
  await page.route('**/api/image-agents/generate**', async route => { calls++; await route.abort() })
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  await page.locator('#ronin-workflow-json-input').setInputFiles({
    name: 'generated-input.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 13, nodes: [
      { id: 'generate', type: 'apiImageGenerate', apiImage: { prompt: 'A leaf', imageToImage: false } },
      { id: 'pick', type: 'complexRegionCopy', x: 320, y: 0 },
    ], edges: [{ source: 'generate', target: 'pick' }] })),
  })
  await page.getByRole('button', { name: 'Draw selection' }).click()
  await expect(page.getByRole('dialog')).toContainText('Import its exported image')
  await expect(page.getByRole('button', { name: 'OK', exact: true })).toBeDisabled()
  expect(calls).toBe(0)
})

test('rejects a partial hosted copy and reopens a complete hosted input chain after copying', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  const input = page.locator('#ronin-workflow-json-input')
  await input.setInputFiles('tests/fixtures/hosted-workflows/api-image-connection.json')
  const nodes = page.locator('[data-workflow-node]')
  const header = (id: string) => page.locator(`[data-workflow-node=${id}] div[style*="cursor: grab"]`).first()
  await header('generate').click()
  const name = page.getByRole('textbox', { name: 'Group name' })
  const group = page.getByRole('button', { name: 'Group selected nodes' })
  const copy = page.getByRole('button', { name: 'Copy group' })
  await name.fill('Partial')
  await group.click()
  await copy.click()
  await expect(page.getByText(/This group cannot be copied/)).toBeVisible()
  await expect(nodes).toHaveCount(3)
  await header('input').click()
  await header('resize').click({ modifiers: ['Shift'] })
  await header('generate').click({ modifiers: ['Shift'] })
  await name.fill('Complete')
  await group.click()
  await copy.click()
  await expect(nodes).toHaveCount(6)
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export workflow JSON' }).click()
  const saved = await readFile(await (await event).path())
  await input.setInputFiles('tests/fixtures/hosted-workflows/api-image-connection.json')
  await expect(nodes).toHaveCount(3)
  await input.setInputFiles({ name: 'roundtrip.json', mimeType: 'application/json', buffer: saved })
  await expect(nodes).toHaveCount(6)
  const doc = JSON.parse(saved.toString('utf8'))
  const copies = doc.nodes.filter((n: { type: string }) => n.type === 'agentImageGenerate')
  expect(copies).toHaveLength(2)
  for (const n of copies) {
    expect(n.agentImage.hosted.model).toBe('nano-banana-2')
    const incoming = doc.edges.filter((e: { target: string }) => e.target === n.id)
    expect(incoming).toHaveLength(1)
    expect(doc.nodes.find((up: { id: string }) => up.id === incoming[0].source).type).toBe('resize')
  }
})
