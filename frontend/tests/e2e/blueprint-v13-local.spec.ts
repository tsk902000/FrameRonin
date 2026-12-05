import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const names = ['branch-stitch', 'complex-copy', 'grid-rearrange', 'batch-clean', 'targeted-images', 'double-background']
const graphs = names.map(name => readFileSync(`tests/fixtures/blueprint-v13/${name}.json`, 'utf8'))

test('v13 bundled image blueprints execute in the browser', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async documents => {
    const modulePath = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(modulePath)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')!
    async function input(bg: string) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 128, 128)
      ctx.fillStyle = 'red'
      ctx.fillRect(2, 2, 8, 8)
      return new Promise<Blob>(r => canvas.toBlob(b => r(b!)))
    }
    async function read(blob: Blob) {
      const bmp = await createImageBitmap(blob)
      const out = document.createElement('canvas')
      out.width = bmp.width
      out.height = bmp.height
      const ctx = out.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      bmp.close()
      const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      return { size: [out.width, out.height], origin: pixel(0, 0), red: pixel(3, 3), copy1: pixel(35, 3), copy2: pixel(67, 35), corner: pixel(out.width - 1, 0) }
    }
    const black = await input('black'), white = await input('white')
    const outputs = []
    for (const document of documents) {
      const { nodes, edges } = wf.parseWorkflowGraph(document)
      const plan = wf.computeWorkflowRunStrategy(nodes, edges, 2)
      if (!plan.ok) throw Error(plan.reason)
      const strategy = plan.strategy
      if (strategy.kind === 'dag_once' || strategy.kind === 'dag_per_file') {
        outputs.push([await read(await wf.runDagExecution(strategy.topo, edges, strategy.sinkId,
          head => head.params.imageIndex === 2 ? white : black))])
      } else if (strategy.kind === 'targeted') {
        outputs.push(await Promise.all(strategy.plans.map(async p => read(await wf.runWorkflowOnBlob(p.fileIndex0 ? white : black, p.steps)))))
      } else outputs.push([await read(await wf.runWorkflowOnBlob(black, strategy.order))])
    }
    const erase = wf.createWorkflowNode('conditionalSuperEraser')
    const matte = wf.createWorkflowNode('perfectMatte')
    const gate = wf.createWorkflowNode('timeGate')
    gate.params.expiresAtMs = 1
    const expired = await wf.runWorkflowOnBlob(white, [gate]).then(() => false, () => true)
    const branch = wf.parseWorkflowGraph(documents[0])
    branch.edges[1].sourcePort = 'out1'
    return { outputs, erase: await read(await wf.runWorkflowOnBlob(white, [erase])), matte: await read(await wf.runWorkflowOnBlob(white, [matte])), expired, rejectsDuplicate: !wf.validateDagWorkflow(branch.nodes, branch.edges).ok }
  }, graphs)
  expect(result.outputs.map(group => group.map(o => o.size))).toEqual([
    [[256,128]], [[128,128]], [[128,128]], [[128,128]], [[64,64],[132,132]], [[128,128]],
  ])
  const red = [255,0,0,255]
  expect(result.outputs[0][0].corner[3]).toBe(0)
  expect(result.outputs[1][0].copy1).toEqual(red)
  expect(result.outputs[1][0].copy2).toEqual(red)
  expect(result.erase.red).toEqual(red)
  expect(result.erase.origin[3]).toBe(0)
  expect(result.matte.origin[3]).toBe(0)
  expect(result.matte.size).toEqual([64,64])
  expect(result.expired).toBe(true)
  expect(result.rejectsDuplicate).toBe(true)
})

test('keeps input pixels immutable across offsets, uses PNG mask alpha, and checks expiry before generation', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(modulePath)
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = 'blue'
    ctx.fillRect(2, 0, 6, 2)
    const input = await new Promise<Blob>(r => canvas.toBlob(b => r(b!)))
    ctx.clearRect(0, 0, 8, 2)
    ctx.fillRect(0, 0, 2, 1)
    const copy = wf.createWorkflowNode('complexRegionCopy')
    copy.complexSelection = { referenceWidth: 8, referenceHeight: 2, maskPngDataUrl: canvas.toDataURL() }
    copy.params.clearTargetFirst = 1
    copy.copyOffsets = [{ x: 1, y: 0 }, { x: 4, y: 0 }]
    const roundtrip = wf.parseWorkflowGraph(wf.serializeWorkflow([copy]))
    const bitmap = await createImageBitmap(await wf.runWorkflowOnBlob(input, roundtrip.nodes))
    ctx.clearRect(0, 0, 8, 2)
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const samples = [0, 1, 2, 4, 5, 6].map(x => Array.from(ctx.getImageData(x, 0, 1, 1).data))
    const erase = wf.createWorkflowNode('conditionalSuperEraser')
    erase.seedPoints = [{ x: 0, y: 0 }, { x: 2, y: 1 }]
    Object.assign(erase.params, { targetR: 0, targetG: 0, targetB: 255 })
    const erased = await createImageBitmap(await wf.runWorkflowOnBlob(input, [erase]))
    ctx.clearRect(0, 0, 8, 2)
    ctx.drawImage(erased, 0, 0)
    erased.close()
    const seedAlphas = [0, 3].map(x => ctx.getImageData(x, 0, 1, 1).data[3])
    const gen = wf.createWorkflowNode('agentImageGenerate')
    gen.agentImage!.prompt = 'synthetic'
    const gate = wf.createWorkflowNode('timeGate')
    gate.params.expiresAtMs = Date.now() - 1000
    let calls = 0
    const expired = await wf.runWorkflowOnBlob(undefined, [gen, gate], async () => {
      calls++
      return input
    }).then(() => false, () => true)
    const incompatible = { ...copy, complexSelection: { ...copy.complexSelection, referenceWidth: 4 } }
    const mismatched = await wf.runWorkflowOnBlob(input, [incompatible]).then(() => false, () => true)
    return { samples, seedAlphas, calls, expired, mismatched }
  })
  const red = [255, 0, 0, 255], clear = [0, 0, 0, 0]
  expect(result.samples).toEqual([red, red, clear, red, clear, [0, 0, 255, 255]])
  expect(result.seedAlphas).toEqual([255, 0])
  expect(result.expired).toBe(true)
  expect(result.calls).toBe(0)
  expect(result.mismatched).toBe(true)
})

test('places hidden matte with M and renders both numbered copy outputs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  await expect(page.getByText('Perfect matte', { exact: true })).toHaveCount(0)
  await page.keyboard.down('m')
  await page.getByTestId('workflow-blueprint-viewport').click({ position: { x: 140, y: 150 } })
  await page.keyboard.up('m')
  await expect(page.getByText('Perfect matte', { exact: true })).toBeVisible()
  await page.locator('#ronin-workflow-json-input').setInputFiles({
    name: 'branch-stitch.json', mimeType: 'application/json', buffer: Buffer.from(graphs[0]),
  })
  await expect(page.getByTitle('out1', { exact: true })).toBeVisible()
  await expect(page.getByTitle('out2', { exact: true })).toBeVisible()
})
