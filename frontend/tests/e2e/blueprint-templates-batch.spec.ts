import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

const TEMPLATE_IDS = ['api-text-to-image', 'api-image-upload', 'api-image-connection', 'batch-clean', 'double-background',
  'branch-stitch', 'targeted-images', 'grid-rearrange', 'complex-copy']

async function openWorkflow(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('RoninPro', { exact: true }).first().click()
  await page.getByRole('button', { name: /Custom workflow/ }).click()
}

async function png(page: Page, background: string) {
  return Buffer.from(await page.evaluate(bg => {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const ctx = c.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 32, 32)
    ctx.fillStyle = '#c03030'
    ctx.fillRect(8, 8, 16, 16)
    return c.toDataURL().split(',')[1]
  }, background), 'base64')
}

test('the nine original templates parse, and the image-only ones execute', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async ids => {
    const modulePath = '/src/lib/roninProWorkflow.ts'
    const wf: typeof import('../../src/lib/roninProWorkflow') = await import(modulePath)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')!
    const input = async (bg: string) => {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 128, 128)
      ctx.fillStyle = 'red'
      ctx.fillRect(2, 2, 8, 8)
      return new Promise<Blob>(r => canvas.toBlob(b => r(b!)))
    }
    const size = async (blob: Blob) => { const b = await createImageBitmap(blob); const s = [b.width, b.height]; b.close(); return s }
    const black = await input('black'), white = await input('white')
    const out: Record<string, unknown> = {}
    for (const id of ids) {
      const graph = wf.parseWorkflowGraph(await (await fetch(`/workflow-templates/${id}.json`)).text())
      const agents = graph.nodes.filter(n => n.type === 'agentImageGenerate')
      if (agents.length) {
        out[id] = agents.map(n => [n.agentImage!.prompt.length > 20, !!n.agentImage!.useReference, !!n.agentImage!.uploadReference])
        continue
      }
      const plan = wf.computeWorkflowRunStrategy(graph.nodes, graph.edges, 2)
      if (!plan.ok) throw new Error(id + ': ' + plan.reason)
      const s = plan.strategy
      if (s.kind === 'dag_once' || s.kind === 'dag_per_file') {
        out[id] = [await size(await wf.runDagExecution(s.topo, graph.edges, s.sinkId, head => head.params.imageIndex === 2 ? white : black))]
      } else if (s.kind === 'targeted') {
        out[id] = await Promise.all(s.plans.map(async p => size(await wf.runWorkflowOnBlob(p.fileIndex0 ? white : black, p.steps))))
      } else {
        out[id] = [await size(await wf.runWorkflowOnBlob(black, s.order))]
      }
    }
    return out
  }, TEMPLATE_IDS)
  expect(result).toEqual({
    'api-text-to-image': [[true, false, false]],
    'api-image-upload': [[true, false, true]],
    'api-image-connection': [[true, true, false]],
    'batch-clean': [[96, 96]],
    'double-background': [[132, 132]],
    'branch-stitch': [[128, 256]],
    'targeted-images': [[96, 96], [128, 128]],
    'grid-rearrange': [[64, 256]],
    'complex-copy': [[128, 128]],
  })
})

test('a template batch runs in parallel task slots, reports a partial failure and downloads a ZIP', async ({ page }) => {
  await openWorkflow(page)
  await page.getByRole('button', { name: 'Workflow templates' }).click()
  await page.getByRole('button', { name: 'Batch matte, trim, resize, quantize' }).click()
  await expect(page.locator('[data-workflow-node]')).toHaveCount(4)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Add images · 0 loaded/ }).click()
  await (await chooser).setFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: await png(page, '#ffffff') },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png at all') },
    { name: 'c.png', mimeType: 'image/png', buffer: await png(page, '#00ff00') },
  ])
  await expect(page.getByRole('button', { name: /Add images · 3 loaded/ })).toBeVisible()
  await page.getByRole('button', { name: 'Run pipeline on all images' }).click()
  const status = page.getByTestId('workflow-batch-status')
  await expect(status).toContainText(/3\/3 · [1-4] task slots/)
  await expect(status).toContainText('Batch done: 2 succeeded, 1 failed')
  await expect(status).toContainText('broken.png')

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download all as ZIP/ }).click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/_results\.zip$/)
  const zip = await JSZip.loadAsync(await readFile((await file.path())!))
  expect(Object.keys(zip.files).sort()).toEqual(['a_workflow.png', 'c_workflow.png'])
  const first = await zip.file('a_workflow.png')!.async('base64')
  const pixels = await page.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [bitmap.width, bitmap.height, ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(48, 48, 1, 1).data[3]]
  }, first)
  expect(pixels).toEqual([96, 96, 0, 255])
})

test('blueprint hold keys, groups, fullscreen and the collapsible palette', async ({ page }) => {
  await openWorkflow(page)
  const viewport = page.getByTestId('workflow-blueprint-viewport')
  await viewport.scrollIntoViewIfNeeded()
  const box = (await viewport.boundingBox())!
  const nodes = page.locator('[data-workflow-node]')
  const titles = ['Pad transparent edges', 'Crop edges', 'Matte (contiguous)', 'Matte (global chroma)']
  for (const [i, key] of ['k', 'c', 'q', 'e'].entries()) {
    await page.mouse.move(box.x + 140 + (i % 2) * 320, box.y + 110 + Math.floor(i / 2) * 300)
    await page.keyboard.down(key)
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up(key)
    await expect(nodes).toHaveCount(i + 1)
    await expect(nodes.nth(i)).toContainText(titles[i]!)
  }
  await expect(page.getByRole('button', { name: 'Fullscreen blueprint' })).toBeVisible()

  await nodes.nth(0).locator('span').first().click()
  await nodes.nth(1).locator('span').first().click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('workflow-selected-count')).toHaveText('2 nodes selected')
  await page.getByRole('button', { name: 'Group selected nodes' }).click()
  const picked = page.locator('select[aria-label="Select group"] option:checked')
  await expect(picked).toHaveText('Group 1')
  page.once('dialog', dialog => void dialog.accept('Edges'))
  await page.getByRole('button', { name: 'Rename group' }).click()
  await expect(picked).toHaveText('Edges')
  await page.getByRole('button', { name: 'Copy group' }).click()
  await expect(picked).toHaveText('Edges copy')
  await expect(nodes).toHaveCount(6)
  await page.getByRole('button', { name: 'Ungroup' }).click()
  await expect(page.locator('select[aria-label="Select group"] option')).toHaveText(['Select group', 'Edges'])
  await expect(nodes).toHaveCount(6)

  await page.getByRole('button', { name: 'Fullscreen blueprint' }).click()
  const blueprint = page.getByTestId('workflow-blueprint')
  await expect(blueprint).toHaveAttribute('data-fullscreen', 'true')
  await expect(page.getByRole('complementary', { name: 'Preset nodes' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(blueprint).toHaveAttribute('data-fullscreen', 'false')
  await page.getByRole('button', { name: 'Close preset nodes' }).click()
  await expect(page.getByRole('complementary', { name: 'Preset nodes' })).toHaveCount(0)
  await page.getByRole('button', { name: /Open preset nodes/ }).click()
  await expect(page.getByRole('complementary', { name: 'Preset nodes' })).toBeVisible()
})
