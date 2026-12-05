import { expect, test } from '@playwright/test'

test('one-click pipelines remove the Gemini logo only on a confident match', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const paths = ['/src/lib/geminiWatermark.ts', '/src/lib/geminiWatermarkDetect.ts', '/src/lib/sheetProPreprocess.ts']
    const wm: typeof import('../../src/lib/geminiWatermark') = await import(paths[0])
    const detect: typeof import('../../src/lib/geminiWatermarkDetect') = await import(paths[1])
    const sheet: typeof import('../../src/lib/sheetProPreprocess') = await import(paths[2])
    const size = 1024
    async function make(logo: { size: number; margin: number } | null): Promise<Blob> {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      for (let y = 0; y < size; y += 8) for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = `rgb(${60 + (x * 7 + y * 3) % 90}, ${70 + (x * 3 + y * 5) % 80}, ${90 + (x + y) % 60})`
        ctx.fillRect(x, y, 8, 8)
      }
      if (logo) {
        const base = await wm.getEmbeddedAlphaMask(48)
        const x0 = size - logo.margin - logo.size, y0 = size - logo.margin - logo.size
        const strength = logo.size >= 96 ? 0.85 : 1
        const alpha = detect.resizeAlpha(base.alpha, 48, logo.size)
        const image = ctx.getImageData(x0, y0, logo.size, logo.size)
        for (let i = 0; i < alpha.length; i++) {
          const a = Math.min(alpha[i]!, 0.99) * strength
          for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.round(a * 255 + (1 - a) * image.data[i * 4 + c]!)
        }
        ctx.putImageData(image, x0, y0)
      }
      return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    }
    async function pixel(blob: Blob, x: number, y: number) {
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return Array.from(ctx.getImageData(x, y, 1, 1).data)
    }
    const clean = await make(null)
    const marked = await make({ size: 96, margin: 64 })
    const cleanResult = await detect.detectAndRemoveGeminiWatermark(clean)
    const markedResult = await detect.detectAndRemoveGeminiWatermark(marked)
    const sheetClean = await sheet.applySheetProPreprocess(clean, {
      watermark: true, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0, padTop: 0, padRight: 0, padBottom: 0, padLeft: 0,
      resizeEnabled: false, resizeW: 1, resizeH: 1, resizeKeepAspect: true, matteMode: 'none', matteTolerance: 0, matteFeather: 0,
    })
    return {
      cleanUntouched: cleanResult.blob === clean && !cleanResult.match,
      sheetUntouched: sheetClean === clean,
      match: markedResult.match && { size: markedResult.match.size, x: markedResult.match.x, y: markedResult.match.y },
      restored: await pixel(markedResult.blob, 912, 912),
      reference: await pixel(clean, 912, 912),
      before: await pixel(marked, 912, 912),
    }
  })
  expect(result.cleanUntouched).toBe(true)
  expect(result.sheetUntouched).toBe(true)
  expect(result.match).toEqual({ size: 96, x: 864, y: 864 })
  for (let c = 0; c < 3; c++) expect(Math.abs(result.restored[c] - result.reference[c])).toBeLessThan(6)
  expect(result.before).not.toEqual(result.reference)
})

test('workflow documents before v13 remove the logo only on a confident match', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const paths = ['/src/lib/geminiWatermark.ts', '/src/lib/geminiWatermarkDetect.ts', '/src/lib/roninProWorkflow.ts']
    const wm: typeof import('../../src/lib/geminiWatermark') = await import(paths[0])
    const detect: typeof import('../../src/lib/geminiWatermarkDetect') = await import(paths[1])
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(paths[2])
    const size = 1024
    async function make(marked: boolean): Promise<Blob> {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      for (let y = 0; y < size; y += 8) for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = `rgb(${60 + (x * 7 + y * 3) % 90}, ${70 + (x * 3 + y * 5) % 80}, ${90 + (x + y) % 60})`
        ctx.fillRect(x, y, 8, 8)
      }
      if (marked) {
        const base = await wm.getEmbeddedAlphaMask(48)
        const alpha = detect.resizeAlpha(base.alpha, 48, 96)
        const image = ctx.getImageData(864, 864, 96, 96)
        for (let i = 0; i < alpha.length; i++) {
          const a = Math.min(alpha[i]!, 0.99) * 0.85
          for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.round(a * 255 + (1 - a) * image.data[i * 4 + c]!)
        }
        ctx.putImageData(image, 864, 864)
      }
      return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    }
    async function pixel(blob: Blob) {
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return Array.from(ctx.getImageData(912, 912, 1, 1).data)
    }
    const node = (version: number) => wf.parseWorkflowGraph(JSON.stringify({
      version, nodes: [{ id: 'node', type: 'geminiWatermarkRemove', params: {} }], edges: [],
    })).nodes[0]
    const clean = await make(false)
    const marked = await make(true)
    const legacy = node(7)
    const cleanOut = await wf.runWorkflowOnBlob(clean, [legacy])
    const markedOut = await wf.runWorkflowOnBlob(marked, [legacy])
    return {
      legacyFlag: legacy.params.legacyWatermark,
      currentFlag: node(13).params.legacyWatermark,
      cleanUntouched: cleanOut === clean,
      currentPassThrough: (await wf.runWorkflowOnBlob(marked, [node(13)])) === marked,
      restored: await pixel(markedOut),
      reference: await pixel(clean),
      before: await pixel(marked),
    }
  })
  expect(result.legacyFlag).toBe(1)
  expect(result.currentFlag).toBeUndefined()
  // A clean image is no longer erased at a guessed corner; v13 documents keep passing the image through.
  expect(result.cleanUntouched).toBe(true)
  expect(result.currentPassThrough).toBe(true)
  expect(result.before).not.toEqual(result.reference)
  for (let c = 0; c < 3; c++) expect(Math.abs(result.restored[c] - result.reference[c])).toBeLessThan(6)
})
