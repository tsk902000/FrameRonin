import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

/** Max+1 sheet on a green screen with a red block in cell (0, 0). */
async function maxSheet(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(0,255,0)'
    ctx.fillRect(0, 0, 384, 832)
    ctx.fillStyle = 'rgb(220,20,20)'
    ctx.fillRect(10, 10, 10, 10)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
}

async function home(page: Page) {
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
}

async function layout(page: Page, name: string) {
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText(name, { exact: true }).last().click()
}

async function alphaAt(page: Page, bytes: Buffer, x: number, y: number) {
  return page.evaluate(async ([b64, px, py]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(px as number, py as number, 1, 1).data[3]
  }, [bytes.toString('base64'), x, y] as const)
}

async function atlas(page: Page) {
  const saving = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download atlas PNG' }).click()
  const file = await saving
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

async function fineSave(page: Page, viewer: Locator, name: string) {
  await viewer.getByRole('button', { name: 'Fine processing' }).click()
  const dialog = page.getByRole('dialog', { name: `Fine processing · ${name}` })
  await expect(dialog.getByTestId('fine-editor-canvas')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Save as new result' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Save as new result' }).click()
  await expect(dialog).toBeHidden()
}

/** Turns on the whole-image super eraser at 100 % and clicks one sheet pixel. */
async function eraseAt(page: Page, viewer: Locator, canvasName: string, x: number, y: number) {
  await viewer.getByText('Super eraser', { exact: true }).click()
  await viewer.getByText('Whole image same colour', { exact: true }).click()
  await viewer.getByRole('combobox', { name: 'Zoom' }).click()
  await page.getByTitle('100%').click()
  const fold = page.locator('.image-stash-panel').getByRole('button', { name: 'Collapse' })
  if (await fold.isVisible()) await fold.click()
  await viewer.getByTestId('max-viewer-area').evaluate(element => { element.scrollTo(0, 0); element.scrollIntoView({ block: 'center' }) })
  const box = (await viewer.getByLabel(canvasName, { exact: true }).boundingBox())!
  await page.mouse.click(box.x + x + 0.5, box.y + y + 0.5)
  await expect(viewer.getByText(/^Erased \d+ pixels$/)).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('One Image Max: fine processing keeps a new result, and the edited result is saved and restored after a reload', async ({ page }) => {
  await home(page)
  await layout(page, 'Max+1 (384×832)')
  await page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input')
    .setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await maxSheet(page) })
  const viewer = page.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero.png')
  await fineSave(page, viewer, 'hero.png')
  await expect(viewer.getByText('Saved the fine-processed sheet as a new result; the previous one is kept.')).toBeVisible()
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero-fine.png')
  await expect(page.getByRole('button', { name: 'Restore before cutout' })).toBeVisible()
  expect((await atlas(page)).name).toBe('hero-fine.png')

  // Whole-image erase of the green screen, then wait for the autosave to hold it.
  await eraseAt(page, viewer, 'hero-fine.png', 200, 400)
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/lib/maxSession.ts'
    const { readMaxSession } = await import(path)
    const record = await readMaxSession()
    if (!record?.edited) return null
    const bitmap = await createImageBitmap(record.edited)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [record.layout, record.sheet.name, ctx.getImageData(200, 400, 1, 1).data[3], ctx.getImageData(15, 15, 1, 1).data[3]]
  })).toEqual(['max1', 'hero.png', 0, 255])

  await home(page)
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByRole('button', { name: 'Restore last result' }).click()
  await expect(page.getByTestId('max-result-viewer').getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero-fine.png')
  await expect(page.getByRole('button', { name: 'Restore before cutout' })).toBeVisible()
  const restored = await atlas(page)
  expect([await alphaAt(page, restored.bytes, 200, 400), await alphaAt(page, restored.bytes, 15, 15)]).toEqual([0, 255])
  await page.getByRole('button', { name: 'Restore before cutout' }).click()
  expect(await alphaAt(page, (await atlas(page)).bytes, 200, 400)).toBe(255)
})

/** Steps in the saved erase history and the session's edited alpha at (200, 400) and (15, 15), read from IndexedDB. */
function savedHistory(page: Page) {
  return page.evaluate(async () => {
    const paths = ['/src/lib/maxEraseHistory.ts', '/src/lib/maxSession.ts']
    const { readEraseHistory } = await import(paths[0])
    const { readMaxSession } = await import(paths[1])
    const [history, session] = await Promise.all([readEraseHistory(), readMaxSession()])
    if (!history || !session?.edited) return null
    const bitmap = await createImageBitmap(session.edited)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [history.steps.length, ctx.getImageData(200, 400, 1, 1).data[3], ctx.getImageData(15, 15, 1, 1).data[3]]
  })
}

test('One Image Max: the erase undo history survives a reload with Restore last result and goes with Discard', async ({ page }) => {
  test.setTimeout(90_000)
  await home(page)
  await layout(page, 'Max+1 (384×832)')
  await page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input')
    .setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: await maxSheet(page) })
  const viewer = page.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero.png')
  // Two whole-image erases: the green screen, then the red block.
  await eraseAt(page, viewer, 'hero.png', 200, 400)
  await expect(viewer.getByRole('button', { name: 'Undo erase (1)' })).toBeEnabled()
  const box = (await viewer.getByLabel('hero.png', { exact: true }).boundingBox())!
  await page.mouse.click(box.x + 15.5, box.y + 15.5)
  await expect(viewer.getByRole('button', { name: 'Undo erase (2)' })).toBeEnabled()
  await expect.poll(() => savedHistory(page)).toEqual([2, 0, 0])

  await home(page)
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByRole('button', { name: 'Restore last result' }).click()
  const restored = page.getByTestId('max-result-viewer')
  await expect(restored.getByTestId('max-viewer-position')).toHaveText('1 / 1 · hero.png')
  await restored.getByText('Super eraser', { exact: true }).click()
  // Both steps came back with the restored result: undo brings back the red block, then the green screen.
  const shown = async () => {
    const bytes = (await atlas(page)).bytes
    return [await alphaAt(page, bytes, 200, 400), await alphaAt(page, bytes, 15, 15)]
  }
  expect(await shown()).toEqual([0, 0])
  await restored.getByRole('button', { name: 'Undo erase (2)' }).click()
  await expect(restored.getByRole('button', { name: 'Undo erase (1)' })).toBeEnabled()
  await expect.poll(shown).toEqual([0, 255])
  await restored.getByRole('button', { name: 'Undo erase (1)' }).click()
  await expect(restored.getByRole('button', { name: 'Undo erase (0)' })).toBeDisabled()
  await expect.poll(shown).toEqual([255, 255])
  await expect.poll(() => savedHistory(page)).toEqual([0, 255, 255])

  // Discarding the offered result drops its undo history too.
  await home(page)
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/lib/maxEraseHistory.ts'
    const { readEraseHistory } = await import(path)
    return readEraseHistory()
  })).toBeNull()
})

test('Max batch: fine processing adds a new finished entry and keeps the original job', async ({ page }) => {
  await home(page)
  await layout(page, 'Max+1 (384×832)')
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const sheet = await maxSheet(page)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await panel.getByLabel('Named characters').fill('Scout | green cloak')
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  const viewer = panel.getByTestId('max-result-viewer')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 1 · 001-Scout-max1.png')
  await fineSave(page, viewer, '001-Scout-max1.png')
  await expect(viewer.getByTestId('max-viewer-position')).toHaveText('1 / 2 · 001-Scout-max1.png')
  await expect(panel.getByText('Scout · fine · Max+1 · Completed')).toBeVisible()
  const jobs = await page.evaluate(async () => {
    const path = '/src/lib/hd2dMaxBatch.ts'
    const { batchCheckpoint } = await import(path)
    const plan = await batchCheckpoint()
    return plan.jobs.map((job: { name: string; status: string; file?: File }) => [job.name, job.status, job.file?.name])
  })
  expect(jobs).toEqual([['Scout', 'done', '001-Scout-max1.png'], ['Scout · fine', 'done', '002-Scout · fine-max1.png']])
})

test('Full Action 2000 follows the fixed layout: pose guide, row prompt, timed animation data and the Max viewer', async ({ page }) => {
  await home(page)
  const shared = await page.evaluate(async () => {
    const layoutPath = '/src/lib/npc2000Layout.ts'
    const presetPath = '/src/lib/reskinPresets/presets.ts'
    const { NPC2000_LAYOUT } = await import(layoutPath)
    const { MANNEQUIN_PRESETS } = await import(presetPath)
    const preset = MANNEQUIN_PRESETS['full-action']
    return {
      layout: NPC2000_LAYOUT.clips.map((clip: { name: string; count: number; loop: boolean }) => [clip.name, clip.count, clip.loop]),
      preset: preset.clips.map((clip: { id: string; frames: number; loop: boolean }) => [clip.id, clip.frames, clip.loop]),
      grid: [NPC2000_LAYOUT.columns, NPC2000_LAYOUT.rows, preset.columns, preset.clips.length],
    }
  })
  // The shared CLI layout file mirrors the original mannequin preset clip for clip.
  expect(shared.layout).toEqual(shared.preset)
  expect(shared.grid).toEqual([11, 19, 11, 19])

  await layout(page, 'Full Action 2000 (local)')
  const reference = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 20
    canvas.height = 30
    canvas.getContext('2d')!.fillRect(0, 0, 20, 30)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByRole('button', { name: /Choose side-view reference/ }).locator('..').locator('input')
    .setInputFiles({ name: 'side.png', mimeType: 'image/png', buffer: reference })
  await expect(page.getByText('side.png', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Generate Full Action 2000 sheet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/exactly 11 columns and 19 rows[\s\S]*Row 10, columns 1–8: death[\s\S]*mannequin pose guide/)
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 704
    canvas.height = 1216
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 704, 1216)
    ctx.fillStyle = '#aa2233'
    ctx.fillRect(20, 20, 20, 40)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    expect(route.request().postDataBuffer()!.toString('latin1')).toContain('full-action-2000-guide.png')
    await route.fulfill({ contentType: 'image/png', body: sheet })
  })
  await dialog.getByLabel('Local connection token').fill('npc2000-layout-token-1234567890abcdef')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(page.getByText('704 × 1216 px')).toBeVisible()

  const viewer = page.getByTestId('max-result-viewer')
  await expect(viewer.getByText('Timed by the result animation data')).toBeVisible()
  await expect(viewer.getByLabel('Sequence preview', { exact: true })).toHaveAttribute('data-duration', '0.125')
  await expect(page.getByRole('combobox', { name: 'Animation', exact: true })).toHaveValue('0')
  const saving = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download original metadata' }).click()
  const data = JSON.parse(await readFile((await (await saving).path())!, 'utf8'))
  expect(data.image).toEqual({ file: 'result.png', width: 704, height: 1216 })
  expect(data.pivot).toEqual({ x: 32, y: 64 })
  expect(data.animations).toHaveLength(19)
  const death = data.animations.find((clip: { name: string }) => clip.name === 'death')
  expect(death.frames[7]).toEqual({ x: 448, y: 576, width: 64, height: 64, duration: 0.5 })

  await eraseAt(page, viewer, 'result.png', 300, 300)
  const source = page.getByRole('combobox', { name: 'Preview and export image' })
  await expect(source).toHaveValue('cutout')
  await expect(source.locator('option:checked')).toHaveText('Edited PNG')
})

test('Starter recovers a hosted tg_ task and keeps the character in local records', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['http:', 'https:'].includes(url.protocol) && url.hostname !== '127.0.0.1') return route.abort()
    return route.continue()
  })
  await home(page)
  const character = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 32
    canvas.getContext('2d')!.fillRect(4, 2, 16, 28)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const id = 'tg_fixture-Starter_01'
  const base = '/api/studio/hosted-results/starter/' + id
  const files = ['character-01.png', 'character-01-original.png', 'character-256.png', 'starter.json']
  await page.route('**/api/studio/hosted-results/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === base) return route.fulfill({ json: { id, status: 'unconfirmed' } })
    if (path === base + '/recover') return route.fulfill({ json: { id, status: 'succeeded', files, directory: 'C:/recovered' } })
    if (path.startsWith(base + '/download/character-')) return route.fulfill({ contentType: 'image/png', body: character })
    throw Error('Unexpected recovery request ' + path)
  })
  await page.getByRole('button', { name: 'Starter Character', exact: true }).click()
  const summary = page.getByText('Recover a hosted job', { exact: true })
  await summary.click()
  const form = summary.locator('..')
  await form.getByLabel('Hosted job ID').fill('not-a-starter-id')
  await form.getByLabel('FrameRonin recharge key').fill('fixture-hosted-key')
  await form.getByLabel('Local connection token').fill('fixture-local-token')
  await expect(form.getByRole('button', { name: 'Check status' })).toBeDisabled()
  await form.getByLabel('Hosted job ID').fill(id)
  await form.getByRole('button', { name: 'Check status' }).click()
  await expect(form.getByText(/has no record of this task yet/)).toBeVisible()
  await form.getByRole('button', { name: 'Recover files' }).click()
  // Only the transparent characters open (multi-image claims number them up to 256); the original-background PNG
  // and the JSON are downloads.
  await expect(form.getByRole('button', { name: 'Open in this editor' })).toHaveCount(2)
  await form.getByRole('button', { name: 'Open in this editor' }).last().click()
  await expect(page.getByText('Generation records (1)')).toBeVisible()
  await form.getByRole('button', { name: 'Open in this editor' }).first().click()
  await expect(page.getByText('Generation records (2)')).toBeVisible()
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/lib/starterRecords.ts'
    const { starterRecords } = await import(path)
    const rows = await starterRecords.list()
    return rows.map((row: { id: string; rawName: string; outputs: { name: string; width: number; height: number }[] }) =>
      [row.id, row.rawName, row.outputs[0].name, row.outputs[0].width, row.outputs[0].height])
  }).then(rows => rows.sort())).toEqual([
    ['hosted-tg_fixture-Starter_01-01', 'character-01-original.png', 'starter-character-hosted-01', 24, 32],
    ['hosted-tg_fixture-Starter_01-256', 'character-256.png', 'starter-character-hosted-256', 24, 32],
  ])
})
