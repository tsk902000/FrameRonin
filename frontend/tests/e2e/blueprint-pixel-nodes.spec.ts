import { expect, test } from '@playwright/test'

test('pixel nodes preserve alpha, encode a white JPEG matte and survive graph round trips', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(16, 0, 16, 16)
    ctx.fillStyle = '#fc0000'
    ctx.fillRect(0, 16, 16, 16)
    ctx.fillStyle = 'rgba(0,0,255,0.5)'
    ctx.fillRect(16, 16, 16, 16)
    const input = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)))
    async function decode(blob: Blob) {
      const bmp = await createImageBitmap(blob)
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const view = c.getContext('2d')!
      view.drawImage(bmp, 0, 0)
      bmp.close()
      const rgba = (x: number, y: number) => Array.from(view.getImageData(x, y, 1, 1).data)
      return { size: [c.width, c.height], transparent: rgba(4, 4), red: rgba(24, 4), similar: rgba(4, 24), translucent: rgba(24, 24) }
    }
    const perfect = wf.createGraphNode('perfectPixel', 40, 60)
    Object.assign(perfect.params, { manualGrid: 1, gridCols: 2, gridRows: 2, refineX100: 0 })
    const quant = wf.createGraphNode('colorQuantize', 100, 60)
    Object.assign(quant.params, { qColors: 3, qDelta: 4 })
    const jpg = wf.createGraphNode('pngToJpg', 160, 60)
    jpg.params.jpgQuality = 100
    const nodes = [quant, jpg, perfect]
    const edges = nodes.slice(1).map((node, i) => ({ id: String(i), source: nodes[i]!.id, target: node.id }))
    const graph = wf.parseWorkflowGraph(wf.serializeWorkflowGraph(nodes, edges))
    const legacy = wf.parseWorkflowGraph(JSON.stringify({ version: 2, nodes: [{ id: 'legacy', type: 'resize', params: { w: 64 } }] }))
    const invalid = wf.parseWorkflowGraph(JSON.stringify({ version: 7, nodes: [
      { type: 'colorQuantize', params: { qColors: 99999, qDelta: -1 } },
      { type: 'pngToJpg', params: { jpgQuality: -1 } },
    ] }))
    const linear = await wf.runWorkflowOnBlob(input, nodes)
    const dag = await wf.runDagExecution(graph.nodes, graph.edges, perfect.id, () => input)
    const reduced = await decode(await wf.runWorkflowOnBlob(input, [{ ...quant, params: { qColors: 2, qDelta: 0 } }]))
    const jpeg = await wf.runWorkflowOnBlob(input, [jpg])
    const dagBytes = new Uint8Array(await dag.arrayBuffer())
    return {
      roundtrip: JSON.stringify(graph.nodes) === JSON.stringify(nodes) && graph.edges.length === edges.length,
      legacy: wf.parseWorkflowGraph(wf.serializeWorkflowGraph(legacy.nodes, [])).nodes[0]?.params.w,
      clamped: invalid.nodes.map((node) => node.params),
      palette: await decode(await wf.runWorkflowOnBlob(input, [quant])), reduced, jpeg: await decode(jpeg), mime: jpeg.type,
      size: (await decode(linear)).size, dagMime: dag.type,
      sameOutput: (await linear.arrayBuffer()).byteLength === dag.size &&
        new Uint8Array(await linear.arrayBuffer()).every((v, i) => v === dagBytes[i]),
    }

  })
  expect(result.roundtrip).toBe(true)
  expect(result.legacy).toBe(64)
  expect(result.clamped).toEqual([{ qColors: 4096, qDelta: 0 }, { jpgQuality: 1 }])
  expect(result.palette.size).toEqual([32, 32])
  expect(result.palette.transparent[3]).toBe(0)
  expect(result.palette.translucent[3]).toBe(128)
  expect(result.palette.red).toEqual(result.palette.similar)
  expect(result.reduced.red).toEqual(result.reduced.similar)
  expect(result.mime).toBe('image/jpeg')
  expect(result.jpeg.transparent).toEqual([255, 255, 255, 255])
  expect(result.size).toEqual([2, 2])
  expect(result.dagMime).toBe('image/png')
  expect(result.sameOutput).toBe(true)
})

test('region edits use inclusive clipped corners and preserve overlapping pixel sources', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    const pixels = [[255, 0, 0, 255], [0, 255, 0, 128], [0, 0, 0, 0], [0, 0, 255, 255]]
    ctx.putImageData(new ImageData(Uint8ClampedArray.from(pixels.flat()), 4, 1), 0, 0)
    const input = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)))
    async function run(type: 'regionCopy' | 'regionDelete' | 'movePixels', params: Record<string, number>) {
      const node = wf.createGraphNode(type, 0, 0)
      Object.assign(node.params, params)
      const graph = wf.parseWorkflowGraph(wf.serializeWorkflowGraph([node], []))
      const output = await wf.runDagExecution(graph.nodes, [], node.id, () => input)
      const bitmap = await createImageBitmap(output)
      if (bitmap.width !== 4 || bitmap.height !== 1) throw new Error('Region edit changed image dimensions')
      ctx.clearRect(0, 0, 4, 1)
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return pixels.map((_, x) => Array.from(ctx.getImageData(x, 0, 1, 1).data))
    }
    const copy = { srcX1: 0, srcX2: 2, srcY1: 0, srcY2: 0, regionOffsetX: 1, regionOffsetY: 0 }
    return {
      copy: await run('regionCopy', copy),
      replace: await run('regionCopy', { ...copy, clearTargetFirst: 1 }),
      erase: await run('regionDelete', { srcX1: 1.2, srcX2: -9, srcY1: 0, srcY2: 99 }),
      move: await run('movePixels', { x1: 0, x2: 2, y1: 0, y2: 0, moveOffsetX: 1, moveOffsetY: 0 }),
      clipped: await run('movePixels', { x1: 0, x2: 1, y1: 0, y2: 0, moveOffsetX: -1, moveOffsetY: 0 }),
    }
  })
  const red = [255, 0, 0, 255]
  const green = [0, 255, 0, 128]
  const blue = [0, 0, 255, 255]
  const clear = [0, 0, 0, 0]
  expect(result.copy).toEqual([red, red, green, blue])
  expect(result.replace).toEqual([red, red, green, clear])
  expect(result.erase).toEqual([clear, clear, clear, blue])
  expect(result.move).toEqual([clear, red, green, clear])
  expect(result.clipped).toEqual([green, clear, clear, blue])
})
