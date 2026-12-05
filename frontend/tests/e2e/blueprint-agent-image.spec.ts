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
  await expect(page.getByRole('textbox', { name: 'Image description', exact: true })).toHaveValue(prompt)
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
  await page.locator('input[type="file"][name="file"][multiple]').setInputFiles({ name: 'reference.png', mimeType: 'image/png', buffer: png })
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

test('rejects a malformed hosted image node before modifying the graph', async ({ page }) => {
  await importBlueprint(page, [{ id: 'hosted', type: 'apiImageGenerate', params: {}, x: 220, y: 130 }])
  await expect(page.getByText('Invalid hosted image settings or prompt over 4,000 characters.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Image description', exact: true })).toHaveCount(0)
})

for (const template of ['text-to-image', 'image-connection', 'image-upload']) {
  test(`imports and explicitly runs hosted ${template}`, async ({ page }) => {
    const fixture = JSON.parse(await readFile(`tests/fixtures/hosted-workflows/api-${template}.json`, 'utf8'))
    const hosted = fixture.nodes.find((node: { type: string }) => node.type === 'apiImageGenerate')
    const privateFields = { apiKey: 'fixture-private-key', endpoint: 'https://private.invalid', path: 'private-reference.png' }
    Object.assign(hosted.apiImage, privateFields, { aspectRatio: '16:9', imageSize: '2K' })
    await connect(page)
    let submissions = 0
    const reference = template !== 'text-to-image'
    await page.route('**/api/image-agents/generate' + (reference ? '-with-reference' : ''), async (route) => {
      submissions++
      const body = route.request().postDataBuffer()!
      expect(body.toString()).toContain(prompt)
      expect(body.toString()).toContain('aspect ratio 16:9, resolution 2K')
      expect(body.toString()).not.toContain('nano-banana-2')
      if (template === 'image-upload') expect(body.includes(png)).toBe(true)
      if (template === 'image-connection') {
        const pngOffset = body.indexOf(Buffer.from([137, 80, 78, 71]))
        expect(pngOffset).toBeGreaterThan(0)
        expect(body.readUInt32BE(pngOffset + 16)).toBe(512)
      }
      await route.fulfill({ contentType: 'image/png', body: png })
    })
    const load = () => page.locator('#ronin-workflow-json-input').setInputFiles({
      name: 'workflow.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await load()
    await expect(page.getByText(/Imported from nano-banana-2/)).toBeVisible()
    await page.getByRole('textbox', { name: 'Image description', exact: true }).fill(prompt)
    if (template === 'image-upload') {
      await page.getByLabel('Choose a reference image for this node').setInputFiles({
        name: privateFields.path, mimeType: 'image/png', buffer: png,
      })
    } else if (template === 'image-connection') {
      await page.locator('input[type="file"][name="file"][multiple]').setInputFiles({ name: 'input.png', mimeType: 'image/png', buffer: png })
    }
    const stored = await page.evaluate(() => JSON.stringify(localStorage))
    for (const value of Object.values(privateFields)) expect(stored).not.toContain(value)
    expect(submissions).toBe(0)
    await page.getByRole('button', { name: 'Run workflow', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Download PNG' })).toBeVisible()
    expect(submissions).toBe(1)
    if (template === 'text-to-image') {
      await page.route('**/api/image-agents/generate', (route) =>
        route.fulfill({ status: 503, json: { detail: 'Fixture bridge offline' } }))
      await page.getByRole('button', { name: 'Run workflow', exact: true }).click()
      await expect(page.locator('.ant-message-error')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Download PNG' })).toBeVisible()
    }
    if (template === 'image-upload') {
      await load()
      await expect(page.getByRole('textbox', { name: 'Image description', exact: true })).toHaveValue('')
      await page.getByRole('textbox', { name: 'Image description', exact: true }).fill(prompt)
      await page.getByRole('button', { name: /Run workflow$/ }).click()
      await expect(page.locator('.ant-message').getByText('Choose a reference image for this node')).toBeVisible()
      expect(submissions).toBe(1)
    }
  })
}

test('rejects unknown nodes while keeping the working graph', async ({ page }) => {
  const agent = { id: 'keep', type: 'agentImageGenerate', agentImage: { provider: 'claude', prompt } }
  await importBlueprint(page, [agent])
  await importBlueprint(page, [agent, { type: 'missing-node' }])
  await expect(page.getByText(/contains a node this editor does not support/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Image description', exact: true })).toHaveValue(prompt)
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

test('rejects ambiguous hosted job counts with multiple queued files before generation', async ({ page }) => {
  await connect(page)
  let submissions = 0
  await page.route('**/api/image-agents/generate*', (route) => {
    submissions++
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  await page.locator('input[type="file"][name="file"][multiple]').setInputFiles(
    ['first.png', 'second.png'].map((name) => ({ name, mimeType: 'image/png', buffer: png })),
  )
  const resize = { id: 'resize', type: 'resize', x: 100 }
  const stitch = { id: 'stitch', type: 'simpleStitchVertical' }
  for (const mode of ['text', 'upload']) {
    const agent = { id: 'agent', type: 'apiImageGenerate', x: 500, apiImage: {
      prompt, imageToImage: mode === 'upload', referenceMode: 'upload',
    } }
    for (const dag of [false, true]) {
      await importBlueprint(page, dag ? [agent, resize, stitch] : [resize, agent], dag ? [
        { source: 'agent', target: 'stitch', targetPort: 'in1' },
        { source: 'resize', target: 'stitch', targetPort: 'in2' },
      ] : [])
      await expect(page.getByText(/Connect the nodes explicitly/).last()).toBeVisible()
      await expect(page.getByRole('textbox', { name: 'Image description' })).toHaveCount(0)
      expect(submissions).toBe(0)
    }
  }
})

test('rejects malformed hosted links before normalization', async ({ page }) => {
  const agent = { id: 'agent', type: 'apiImageGenerate', apiImage: {
    prompt, imageToImage: true, referenceMode: 'connection',
  } }
  const resize = { id: 'resize', type: 'resize' }
  for (const invalid of [{ targetPort: 'in' }, { sourcePort: 'out9' }, { source: 'missing' }]) {
    await importBlueprint(page, [resize, agent], [{ source: 'resize', target: 'agent', ...invalid }])
    await expect(page.getByText(/Check the incoming connection/).last()).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Image description' })).toHaveCount(0)
  }
})

for (const template of ['text-to-image', 'image-upload', 'image-connection']) {
  test(`batches hosted ${template} by line and retries only the failed request`, async ({ page }) => {
    const fixture = JSON.parse(await readFile(`tests/fixtures/hosted-workflows/api-${template}.json`, 'utf8'))
    const hosted = fixture.nodes.find((node: {type: string}) => node.type === 'apiImageGenerate')
    Object.assign(hosted.apiImage, { prompt: 'first\n \nsecond', onePromptPerLine: true })
    await importBlueprint(page, fixture.nodes, fixture.edges)
    await expect(page.getByRole('checkbox', {name: 'One prompt per line'})).toBeChecked()
    if (template !== 'text-to-image') {
      const input = template === 'image-upload' ? page.getByLabel('Choose a reference image for this node') :
        page.locator('input[type="file"][name="file"][multiple]')
      await input.setInputFiles({ name: 'ref.png', mimeType: 'image/png', buffer: png })
    }
    await connect(page)
    const requests: string[] = []
    await page.route('**/api/image-agents/generate*', async route => {
      const body = route.request().postDataBuffer()!
      const line = body.toString().includes('first') ? 'first' : 'second'
      if (template !== 'text-to-image') {
        const offset = body.indexOf(Buffer.from([137, 80, 78, 71]))
        expect(offset).toBeGreaterThan(0)
        expect(body.readUInt32BE(offset + 16)).toBe(template === 'image-upload' ? 64 : 512)
      } else expect(route.request().postDataJSON().prompt).toBe(line + '\n\nRequested image composition: resolution 1K.')
      requests.push(line)
      if (requests.length === 1) return route.fulfill({ status: 503, json: { detail: 'Fixture failure' } })
      return route.fulfill({ contentType: 'image/png', body: png })
    })
    await expect(page.getByText('Generation requests: 2')).toBeVisible()
    expect(requests).toEqual([])
    await page.getByRole('button', { name: 'Run workflow', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(1)
    await page.getByRole('button', { name: 'Retry line 1' }).click()
    await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(2)
    expect(requests).toEqual(['first', 'second', 'first'])
  })
}

test('local batch is opt-in and rejects multiple agents or source files', async ({page}) => {
  const node = { id: 'agent', type: 'agentImageGenerate', agentImage: { provider: 'claude', prompt: 'one\ntwo' } }
  await importBlueprint(page, [node])
  const option = page.getByRole('checkbox', {name: 'One prompt per line'})
  await expect(option).not.toBeChecked()
  await option.check()
  await expect(page.getByText('Generation requests: 2')).toBeVisible()
  const editor = page.getByRole('textbox', {name: 'Image description'})
  await editor.fill(Array(33).fill('prompt').join('\n'))
  await expect(page.getByRole('button', {name: 'Run workflow', exact: true})).toBeDisabled()
  await editor.fill('one\ntwo')
  await importBlueprint(page, [
    {...node, agentImage: {...node.agentImage, onePromptPerLine: true}}, {...node, id: 'extra'},
  ])
  await expect(page.getByRole('button', {name: 'Run workflow', exact: true})).toBeDisabled()
  await importBlueprint(page, [{...node, agentImage: {...node.agentImage, onePromptPerLine: true}}])
  await page.locator('input[type="file"][name="file"][multiple]').setInputFiles(
    ['a.png','b.png'].map(name => ({name, mimeType: 'image/png', buffer: png})))
  await expect(page.getByRole('button', {name: 'Run workflow', exact: true})).toBeDisabled()
})

test('retries downstream processing without resubmitting a generated image', async ({ page }) => {
  await connect(page)
  let submissions = 0
  await page.route('**/api/image-agents/generate', async route => {
    submissions++
    expect(route.request().postDataJSON()).toEqual({ provider: 'claude', prompt: 'generate' })
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('fixture decode error') })
  })
  await importBlueprint(page, [
    { id: 'agent', type: 'agentImageGenerate', agentImage: { provider: 'claude', prompt: 'generate', onePromptPerLine: true }},
    { id: 'resize', type: 'resize' },
  ], [{source: 'agent', target: 'resize'}])
  await page.getByRole('button', {name: 'Run workflow', exact: true}).click()
  const retry = page.getByRole('button', {name: 'Retry line 1'})
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(retry).toBeEnabled()
  expect(submissions).toBe(1)
})
test('keeps retries after a canvas drag and replaces the previous batch on a fresh run', async ({ page }) => {
  await connect(page)
  await importBlueprint(page, [{ id: 'agent', type: 'agentImageGenerate', x: 150, y: 100,
    agentImage: { provider: 'claude', prompt: 'one\ntwo', onePromptPerLine: true } }])
  let submissions = 0
  await page.route('**/api/image-agents/generate', route => {
    submissions++
    if (submissions === 1) return route.fulfill({ status: 503, json: { detail: 'fixture failure' } })
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  const run = page.getByRole('button', { name: 'Run workflow', exact: true })
  const retry = page.getByRole('button', { name: 'Retry line 1' })
  const images = page.getByRole('button', { name: 'Download PNG' }).locator('..').locator('img')
  await run.click()
  await expect(images).toHaveCount(1)
  const header = page.locator('div[style*="cursor: grab;"]').filter({hasText: 'Generate with local agent'}).last()
  await header.scrollIntoViewIfNeeded()
  const box = (await header.boundingBox())!
  await page.mouse.move(box.x + 45, box.y + 12)
  await page.mouse.down()
  await page.mouse.move(box.x + 85, box.y + 32, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await header.boundingBox())!.x).toBeGreaterThan(box.x + 5)
  await expect(retry).toBeVisible()
  const description = page.getByRole('textbox', { name: 'Image description' })
  await description.fill('one\nchanged')
  await expect(retry).toHaveCount(0)
  await description.fill('one\ntwo')
  await retry.click()
  await expect(images).toHaveCount(2)
  const oldURLs = await images.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).src))
  await run.click()
  await expect.poll(() => submissions).toBe(5)
  await expect(images).toHaveCount(2)
  for (const url of oldURLs) {
    expect(await page.evaluate(async value => fetch(value).then(() => true, () => false), url)).toBe(false)
  }
})

test('preflights and runs two connected multi-prompt generation stages', async ({page}) => {
  const first={id:'first',type:'apiImageGenerate',apiImage:{prompt:'A1\nA2',imageToImage:false,onePromptPerLine:true}}
  const second={id:'second',type:'apiImageGenerate',apiImage:{prompt:'B1\nB2\nB3',imageToImage:true,referenceMode:'connection',onePromptPerLine:true}}
  await importBlueprint(page,[first,second],[{source:'first',target:'second'}])
  await expect(page.getByText('Generation requests: 8')).toBeVisible()
  await connect(page)
  let heads=0,branches=0
  await page.route('**/api/image-agents/generate', route=>{heads++;return route.fulfill({contentType:'image/png',body:png})})
  await page.route('**/api/image-agents/generate-with-reference',route=>{
    expect(route.request().postDataBuffer()?.includes(png)).toBe(true)
    branches++;return route.fulfill({contentType:'image/png',body:png})
  })
  await page.getByRole('button',{name:'Run workflow',exact:true}).click()
  await expect(page.getByRole('button',{name:'Download PNG'})).toHaveCount(6)
  expect([heads,branches]).toEqual([2,6])
})
test('rejects an imported composition over the prompt cap before submitting', async ({page}) => {
  await importBlueprint(page,[{id:'gen',type:'apiImageGenerate',apiImage:{
    prompt:'a'.repeat(4000),imageToImage:false,aspectRatio:'2:1',imageSize:'2K',
  }}])
  await connect(page)
  let requests=0
  await page.route('**/api/image-agents/generate*', route=>{requests++;return route.abort()})
  await page.getByRole('button',{name:'Run workflow',exact:true}).click()
  await expect(page.getByText(/Shorten the image prompt/).first()).toBeVisible()
  expect(requests).toBe(0)
})
