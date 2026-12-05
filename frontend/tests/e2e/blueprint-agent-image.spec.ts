import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const testToken = 'fixture-frameronin-blueprint-token'
const prompt = 'A tiny cloaked cartographer in pixel art.'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

function importBlueprint(page: Page, nodes: unknown[], edges: unknown[] = []) {
  return page.locator('#ronin-workflow-json-input').setInputFiles({
    name: 'fixture-blueprint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 7, nodes, edges })),
  })
}

async function connect(page: Page) {
  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ json: { codex: true, antigravity: true, claude: true } }),
  )
  await page.getByRole('button', { name: 'Open image generator', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill(testToken)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
})

test('requires explicit Run and round-trips prompt-only generation settings without the token', async ({ page }) => {
  let submissions = 0
  await page.route('**/api/image-agents/generate', async (route) => {
    submissions += 1
    expect(await route.request().headerValue('X-FrameRonin-Image-Agent-Token')).toBe(testToken)
    expect(route.request().postDataJSON()).toEqual({ provider: 'claude', prompt })
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await importBlueprint(page, [{
    id: 'generate', type: 'agentImageGenerate', params: {}, x: 220, y: 130,
    agentImage: { provider: 'claude', prompt, useReference: false, token: testToken },
  }])
  await expect(page.getByLabel('Image description')).toHaveValue(prompt)
  await expect(page.getByText('Connect to the local image agents before running this workflow.')).toBeVisible()
  await connect(page)
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export workflow JSON' }).click()
  const exported = await readFile(await (await downloadEvent).path(), 'utf8')
  expect(exported).not.toContain(testToken)
  expect(JSON.parse(exported).nodes[0].agentImage).toEqual({ provider: 'claude', prompt, useReference: false })
  expect(submissions).toBe(0)
  await page.getByRole('button', { name: 'Run workflow', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeVisible()
  expect(submissions).toBe(1)
})

test('sends the reference only when enabled and feeds the generated PNG into a downstream DAG node', async ({ page }) => {
  let submissions = 0
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    submissions += 1
    const body = route.request().postDataBuffer()!
    expect(body.includes(png)).toBe(true)
    expect(body.toString()).toContain('antigravity')
    expect(body.toString()).toContain(prompt)
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await page.locator('input[type="file"][multiple]').setInputFiles({ name: 'reference.png', mimeType: 'image/png', buffer: png })
  await importBlueprint(page, [
    { id: 'generate', type: 'agentImageGenerate', params: {}, x: 150, y: 130,
      agentImage: { provider: 'antigravity', prompt, useReference: false } },
    { id: 'stitch', type: 'simpleStitchVertical', params: { stitchSlotCount: 2 }, x: 450, y: 130 },
  ], [{ id: 'wire', source: 'generate', target: 'stitch', targetPort: 'in1' }])
  await expect(page.getByRole('checkbox', { name: 'Send input image as a reference' })).not.toBeChecked()
  await page.getByRole('checkbox', { name: 'Send input image as a reference' }).check()
  await expect(page.getByText('Reference-enabled nodes send their input images to the selected image agents.')).toBeVisible()
  await connect(page)
  expect(submissions).toBe(0)
  await page.getByRole('button', { name: 'Run workflow', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeVisible()
  expect(submissions).toBe(1)
})

test('rejects a hosted image node instead of sending it to a local provider', async ({ page }) => {
  await importBlueprint(page, [{ id: 'hosted', type: 'apiImageGenerate', params: {}, x: 220, y: 130 }])
  await expect(page.getByText('This blueprint uses a hosted API image node. Replace that node with a local agent node before importing.')).toBeVisible()
  await expect(page.getByLabel('Image description')).toHaveCount(0)
})

test('loads a direct-run preset with an agent node for review without submitting it', async ({ page }) => {
  let submissions = 0
  await page.route('**/api/image-agents/generate', (route) => {
    submissions += 1
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  await connect(page)
  await page.route('**/bpseti/*.json', (route) => route.fulfill({ json: {
    version: 7,
    nodes: [{
      id: 'generate', type: 'agentImageGenerate', params: {}, x: 220, y: 130,
      agentImage: { provider: 'codex', prompt, useReference: false },
    }],
  } }))
  await page.getByRole('button', { name: 'Load & run preset (no canvas)' }).click()
  await page.getByRole('button', { name: /128 potato/ }).click()
  await expect(page.getByRole('textbox', { name: 'Image description' })).toHaveValue(prompt)
  await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(0)
  expect(submissions).toBe(0)
})
