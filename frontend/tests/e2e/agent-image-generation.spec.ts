import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

const testToken = 'fixture-frameronin-e2e-valid-token'
const tokenHeader = 'X-FrameRonin-Image-Agent-Token'
const description = 'An oak chest sprite sheet with four 16×16 pixel art frames in one row on a transparent background.'
const spriteSheetPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
})

async function openImageGeneration(page: Page) {
  await page.getByText('AI image generation', { exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Local agent' })).toBeVisible()
}

test('the custom generator accepts ordered appearance references for the selected agent', async ({page}) => {
  await page.route('**/api/image-agents', route => route.fulfill({json: {claude: true}}))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({contentType: 'image/png', body: spriteSheetPng}))
  await openImageGeneration(page)
  const dialog = page
  await dialog.getByLabel('Image description').fill(description)
  const upload = dialog.getByLabel(/Appearance references/)
  const generate = dialog.getByRole('button', {name: 'Generate image', exact: true})
  await dialog.getByLabel('Agent', {exact: true}).click()
  await page.getByText('Claude Code', {exact: true}).click()
  await dialog.getByLabel('Local connection token').fill(testToken)
  await dialog.getByRole('button', {name: 'Connect', exact: true}).click()
  const files = ['front.png', 'side.png', 'rear.png', 'extra.png'].map(name => ({name, mimeType: 'image/png', buffer: spriteSheetPng}))
  await upload.setInputFiles(files)
  await expect(generate).toBeDisabled()
  await upload.setInputFiles(files.slice(0, 3))
  const request = page.waitForRequest('**/api/image-agents/generate-with-reference')
  await generate.click()
  const sent = await request
  const form = await new Response(sent.postDataBuffer(), {headers: {'Content-Type':sent.headers()['content-type']}}).formData()
  expect(form.get('provider')).toBe('claude')
  expect((form.getAll('reference') as File[]).map(f => f.name)).toEqual(['front.png', 'side.png', 'rear.png'])
  await dialog.getByRole('button', {name:'Clear references'}).click()
  await expect(dialog.getByText(/front\.png/)).toHaveCount(0)
})

test('an activated recharge key never turns the shared generator into a paid route', async ({page}) => {
  let paid = 0
  await page.route('**/api/studio/recharge-image**', route => { paid++; return route.abort() })
  await page.getByRole('button', {name: 'API Settings'}).click()
  const settings = page.getByRole('dialog')
  await settings.getByText('Recharge Mode (代充模式)', {exact: true}).click()
  await settings.getByPlaceholder('Paste sk-... recharge key (kept in memory only)').fill('fixture-recharge-key')
  await settings.getByRole('checkbox', {name: 'Activate API'}).check()
  await expect(settings.getByText('Default Resolution')).toHaveCount(0)
  await settings.getByRole('button', {name: 'Done'}).click()
  await expect(settings).toBeHidden()
  await openImageGeneration(page)
  await expect(page.getByRole('tab', {name: 'Local agent'})).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tab', {name: 'Recharge API'})).toHaveCount(0)
  expect(paid).toBe(0)
})

test('generates a sprite sheet and exports its frames from the stash', async ({ page }) => {
  await openImageGeneration(page)
  await page.route('**/api/image-agents', async (route) => {
    expect(route.request().method()).toBe('GET')
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    await route.fulfill({ json: { codex: true, antigravity: true, claude: false } })
  })
  await page.route('**/api/image-agents/generate', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    expect(route.request().postDataJSON()).toEqual({ provider: 'antigravity', prompt: description })
    await route.fulfill({ contentType: 'image/png', body: spriteSheetPng })
  })

  const generate = page.getByRole('button', { name: 'Generate image' })
  await expect(generate).toBeDisabled()
  await page.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).click()
  await page.getByLabel('Image description').fill(`  ${description}  `)
  await page.getByLabel('Local connection token').fill(testToken)
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Antigravity detected locally.')
  await generate.click()

  const preview = page.getByRole('img', { name: 'Generated image preview' })
  await expect(preview).toBeVisible()
  await expect(preview).toHaveJSProperty('naturalWidth', 64)
  await expect(preview).toHaveJSProperty('naturalHeight', 16)

  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('frameronin-antigravity.png')
  expect(await readFile(await download.path())).toEqual(spriteSheetPng)

  const stashItem = page.locator('.image-stash-item[draggable="true"]')
  const stashImage = stashItem.locator('img').first()
  await expect(stashImage).toHaveCount(0)
  await page.getByRole('button', { name: 'Add to stash' }).click()
  await expect(stashImage).toHaveAttribute('src', `data:image/png;base64,${spriteSheetPng.toString('base64')}`)

  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByText('Sprite Sheet', { exact: true }).click()
  await stashItem.dragTo(page.getByText('Click or drag sprite sheet (PNG)', { exact: true }))

  const splitPanel = page.getByRole('tabpanel', { name: 'Split' })
  const gridInputs = splitPanel.getByRole('spinbutton')
  await gridInputs.nth(0).fill('4')
  await gridInputs.nth(1).fill('1')
  await splitPanel.getByRole('button', { name: 'Split', exact: true }).click()
  const frames = splitPanel.getByRole('img', { name: /^Frame \d+$/ })
  await expect(frames).toHaveCount(4)
  for (const frame of await frames.all()) {
    await expect(frame).toHaveJSProperty('naturalWidth', 16)
    await expect(frame).toHaveJSProperty('naturalHeight', 16)
  }

  const zipEvent = page.waitForEvent('download')
  await splitPanel.getByRole('button', { name: 'Download Frames (ZIP)' }).click()
  const zipDownload = await zipEvent
  const archive = await JSZip.loadAsync(await readFile(await zipDownload.path()), { checkCRC32: true })
  expect(Object.keys(archive.files).sort()).toEqual([
    'frame_000.png',
    'frame_001.png',
    'frame_002.png',
    'frame_003.png',
  ])
})

test('keeps generation disabled when the bridge rejects the token', async ({ page }) => {
  await openImageGeneration(page)
  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Invalid local connection token.' } }),
  )
  await page.getByLabel('Image description').fill(description)
  await page.getByLabel('Local connection token').fill('fixture-frameronin-e2e-invalid-token')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Invalid local connection token.')
  await expect(page.getByRole('button', { name: 'Generate image' })).toBeDisabled()
})

test('opens generation from a preset and hands images directly to image tools', async ({ page }) => {
  const generated: Array<{ provider: string; prompt: string }> = []
  let tileReferences = 0
  let connections = 0
  await page.route('**/api/image-agents', async (route) => {
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    connections++
    await route.fulfill({ json: { codex: true, antigravity: true, claude: true } })
  })
  await page.route('**/api/image-agents/generate', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    generated.push(route.request().postDataJSON())
    await route.fulfill({ contentType: 'image/png', body: spriteSheetPng })
  })
  await page.route('**/api/image-agents/generate-with-reference', async (route) => {
    expect(await route.request().headerValue(tokenHeader)).toBe(testToken)
    expect(await route.request().headerValue('content-type')).toContain('multipart/form-data')
    tileReferences++
    await route.fulfill({ contentType: 'image/png', body: spriteSheetPng })
  })

  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.getByRole('button', { name: 'V1', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Layout reference').selectOption('none')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/RPG Maker/i)
  await expect(dialog.getByRole('link', { name: 'Open original Gemini preset' })).toHaveAttribute(
    'href',
    /^https:\/\/gemini\.google\.com\/gem\//,
  )
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).click()
  await dialog.getByLabel('Local connection token').fill(testToken)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByRole('status')).toHaveText('Antigravity detected locally.')
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.getByRole('img', { name: /^Original: rpgmaker-v1_/ })).toHaveJSProperty('naturalWidth', 64)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()

  await page.getByText('Sprite Sheet', { exact: true }).click()
  const splitPanel = page.getByRole('tabpanel', { name: 'Split' })
  await splitPanel.getByRole('button', { name: 'Generate image', exact: true }).click()
  await expect(dialog.getByRole('status')).toHaveText('Antigravity detected locally.')
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Codex', { exact: true }).click()
  await dialog.getByLabel('Image description').fill(description)
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()

  await splitPanel.getByRole('spinbutton').nth(0).fill('4')
  await splitPanel.getByRole('spinbutton').nth(1).fill('1')
  await splitPanel.getByRole('button', { name: 'Split', exact: true }).click()
  await expect(splitPanel.getByRole('img', { name: /^Frame \d+$/ })).toHaveCount(4)

  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.getByRole('button', { name: 'Generate map image' }).click()
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Claude Code', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.map-stitch-workspace')).toBeVisible()
  await page.locator('.map-stitch-neighbor-frame').first().click()
  await page.getByRole('button', { name: 'Generate selected tile' }).click()
  await expect(dialog.getByText(/Reference image: .*_overlap_template\.png$/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)

  expect(connections).toBe(1)
  expect(tileReferences).toBe(1)
  expect(generated).toEqual([
    { provider: 'antigravity', prompt: expect.stringMatching(/RPG Maker/i) },
    { provider: 'codex', prompt: description },
    { provider: 'claude', prompt: expect.stringContaining('top-down pixel-art game map') },
  ])
})

test('exports a starter sprite at the selected character height', async ({ page }) => {
  await page.route('**/api/image-agents', (route) =>
    route.fulfill({ json: { codex: true, antigravity: true, claude: true } }),
  )
  await page.route('**/api/image-agents/generate', (route) =>
    route.fulfill({ contentType: 'image/png', body: spriteSheetPng }),
  )
  await page.getByRole('button', { name: 'Starter Character', exact: true }).click()
  await page.getByLabel('Character height').click()
  await page.getByText('256 px', { exact: true }).last().click()
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill(testToken)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('img', { name: 'Starter Character' })).toHaveJSProperty('naturalHeight', 256)
  await expect(page.getByRole('img', { name: 'Starter Character' })).toHaveJSProperty('naturalWidth', 256)
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await downloadEvent).suggestedFilename()).toBe('starter-character-256px.png')

  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const historyImage = page.getByRole('dialog', { name: 'Local generation history' })
    .getByRole('img', { name: /^frameronin-codex-.+\.png$/ })
  await expect(historyImage).toBeVisible()
  const savedName = await historyImage.getAttribute('alt')
  await page.goto('/') // refresh keeps the open tool, so start again from home
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  await expect(historyImage).toHaveAttribute('alt', savedName ?? '')
})

test('browser Gemini sends ordered references directly and clears the key on reload', async ({ page }) => {
  await openImageGeneration(page)
  await page.getByRole('tab', {name: 'Browser API'}).click()
  await page.getByLabel('Image description').fill(description)
  await page.getByLabel('Gemini API Key').fill('fixture-browser-key')
  await page.getByLabel(/Appearance references/).setInputFiles({name: 'front.png', mimeType: 'image/png', buffer: spriteSheetPng})
  await page.route('https://generativelanguage.googleapis.com/v1beta/interactions', async route => {
    expect(await route.request().headerValue('x-goog-api-key')).toBe('fixture-browser-key')
    expect(route.request().postDataJSON()).toMatchObject({
      model: 'gemini-nano-banana-2.1', input: [{type: 'text', text: description},
        {type: 'image', mime_type: 'image/png', data: spriteSheetPng.toString('base64')}],
    })
    await route.fulfill({json: {steps: [{type: 'model_output', content: [
      {type: 'image', mime_type: 'image/png', data: spriteSheetPng.toString('base64')},
    ]}]}})
  })
  await page.getByRole('button', {name: 'Generate image', exact: true}).click()
  await expect(page.getByRole('img', {name: 'Generated image preview'})).toBeVisible()
  await page.reload()
  await openImageGeneration(page)
  await page.getByRole('tab', {name: 'Browser API'}).click()
  await expect(page.getByLabel('Gemini API Key')).toBeEmpty()
})

test('HiAi Seedream polls its own task and isolates provider keys', async ({page}) => {
  await openImageGeneration(page)
  await page.getByRole('tab', { name: 'Browser API' }).click()
  await page.getByLabel('Image description').fill(description)
  await page.getByLabel('Gemini API Key').fill('fixture-google-only')
  await page.getByLabel('Browser model').click()
  await page.getByText('HiAi · Seedream 5.5', {exact:true}).click()
  const generate = page.getByRole('button', {name:'Generate image', exact:true})
  await expect(page.getByLabel('HiAi API Key')).toBeEmpty()
  await expect(generate).toBeDisabled()
  await page.getByLabel('HiAi API Key').fill('fixture-hiai-only')
  await page.getByLabel(/Appearance references/).setInputFiles({name:'source.png',mimeType:'image/png',buffer:spriteSheetPng})
  await page.route('https://hiai1.com/api/v3/**', async route => {
    const request = route.request()
    expect(await request.headerValue('Authorization')).toBe('Bearer fixture-hiai-only')
    expect(await request.headerValue('x-goog-api-key')).toBeNull()
    if (request.method() === 'POST') {
      expect(request.url()).toBe('https://hiai1.com/api/v3/images/generations')
      expect(request.postDataJSON()).toMatchObject({model:'doubao-seedream-5-5-261028', prompt:description,
        image:['data:image/png;base64,' + spriteSheetPng.toString('base64')]})
      await route.fulfill({status:504, json:{task_id:'fixture-task'}})
    } else {
      expect(request.url()).toBe('https://hiai1.com/api/v3/tasks/fixture-task')
      await route.fulfill({json:{status:'succeeded',result:{images:[{url:'https://fixture.invalid/output.png'}]}}})
    }
  })
  await page.route('https://fixture.invalid/output.png', async route => {
    expect(await route.request().headerValue('Authorization')).toBeNull()
    expect(await route.request().headerValue('x-goog-api-key')).toBeNull()
    await route.fulfill({contentType:'image/png', body:spriteSheetPng})
  })
  await generate.click()
  await expect(page.getByRole('img', {name:'Generated image preview'})).toBeVisible({timeout:15000})
  await page.getByLabel('Browser model').click()
  await page.getByText('gemini-3-pro-image', {exact:true}).last().click()
  await expect(page.getByLabel('Gemini API Key')).toHaveValue('fixture-google-only')
  await page.route('https://generativelanguage.googleapis.com/v1beta/interactions', async route => {
    expect(await route.request().headerValue('x-goog-api-key')).toBe('fixture-google-only')
    expect(await route.request().headerValue('Authorization')).toBeNull()
    await route.fulfill({json:{steps:[{type:'model_output',content:[{type:'image',data:spriteSheetPng.toString('base64')}]}]}})
  })
  const sent = page.waitForResponse('https://generativelanguage.googleapis.com/v1beta/interactions')
  await generate.click()
  expect((await sent).ok()).toBe(true)
})

test('recovers an interrupted HiAi result by ID after reloading without resubmitting', async ({page}) => {
  await openImageGeneration(page)
  async function selectHiAi() {
    await page.getByRole('tab', {name:'Browser API'}).click()
    await page.getByLabel('Browser model').click()
    await page.getByText('HiAi · Seedream 5.5', {exact:true}).last().click()
  }
  await selectHiAi()
  await page.getByLabel('HiAi API Key').fill('fixture-hiai')
  await page.getByLabel('Image description').fill(description)
  let submissions = 0
  let lookups = 0
  await page.route('https://hiai1.com/api/v3/images/generations', route => {
    submissions++
    return route.fulfill({json:{task_id:'saved-fixture-id', data:[{url:'https://fixture.invalid/lost.png'}]}})
  })
  await page.route('https://fixture.invalid/lost.png', route => route.abort())
  await page.getByRole('button', {name:'Generate image', exact:true}).click()
  await expect(page.getByText('Recover a HiAi task · saved-fixture-id')).toBeVisible()
  await page.reload()
  await openImageGeneration(page)
  await selectHiAi()
  await expect(page.getByLabel('HiAi API Key')).toBeEmpty()
  await page.getByLabel('HiAi API Key').fill('fixture-hiai')
  await page.getByText('Recover a HiAi task · saved-fixture-id').click()
  await expect(page.getByLabel('HiAi task ID')).toHaveValue('saved-fixture-id')
  await page.route('https://hiai1.com/api/v3/tasks/saved-fixture-id', route => {
    lookups++
    expect(route.request().method()).toBe('GET')
    return route.fulfill({json:{status:'succeeded',result:{images:[{b64_json:spriteSheetPng.toString('base64')}]}}})
  })
  await page.getByRole('button', {name:'Retrieve result'}).click()
  await expect(page.getByRole('link', {name:'Download PNG'})).toHaveAttribute('download','saved-fixture-id.png')
  expect([submissions, lookups]).toEqual([1,1])
  await page.unroute('https://hiai1.com/api/v3/images/generations')
  await page.route('https://hiai1.com/api/v3/images/generations', route => route.abort())
  await page.getByLabel('Image description').fill(description)
  await page.getByRole('button', {name:'Generate image',exact:true}).click()
  await expect(page.getByRole('alert')).toContainText('submission outcome is unknown')
})
