import { expect, test, type Page } from '@playwright/test'

const TOKEN = 'sequence-fixture-token-0123456789'
const NEW_PRESETS = ['Subtle idle', 'Subtle wing sway', 'Subtle flag ripple', 'Water ball bounce', 'Body wave', 'Triple slash',
  'Heavy strike', 'Lunge and bite', 'Landing rebound', 'Open-claw sweep', 'Throw attack']

async function solidPng(page: Page, width: number, height: number, color: string) {
  const base64 = await page.evaluate(({ width, height, color }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height, color })
  return Buffer.from(base64, 'base64')
}

async function openFreeSequence(page: Page, name = 'Free Sequence') {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function connect(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Codex', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill(TOKEN)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  return dialog
}

async function generatorPrompt(page: Page) {
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  const text = await dialog.getByLabel('Image description').inputValue()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  return text
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await openFreeSequence(page)
})

test('quick presets open an 8-direction compass and the library holds all 23 presets with diagonal facings', async ({ page }) => {
  const description = page.getByLabel('Motion', { exact: true })
  await description.fill('Keep the red scarf.')
  await page.getByRole('button', { name: 'Biped walk', exact: true }).click()
  const walk = page.getByRole('group', { name: 'Biped walk direction' })
  await expect(walk.getByRole('button')).toHaveCount(9)
  await walk.getByRole('button', { name: 'NE · Three-quarter back, turned right' }).click()
  await expect(description).toHaveValue(/^Walk in place through a complete left and right step[^\n]*\nFacing · Three-quarter back, turned right\nKeep the red scarf\.$/)
  await expect(page.getByText('This template recommends 36 frames. Check the frame count below.')).toBeVisible()
  await page.getByRole('button', { name: 'Biped run', exact: true }).click()
  await page.getByRole('group', { name: 'Biped run direction' }).getByRole('button', { name: 'Unspecified (keep the reference facing)' }).click()
  await expect(description).toHaveValue(/^Run in place with alternating push-offs[^\n]*\nKeep the red scarf\.$/)

  await page.getByText('Motion prompt library (23)').click()
  const template = page.getByLabel('Motion template', { exact: true })
  await expect(template.locator('option')).toHaveCount(23)
  for (const name of [...NEW_PRESETS, 'Sneak', 'Single slash']) await expect(template.locator('option', { hasText: name + ' ·' })).toHaveCount(1)
  await page.getByLabel('Search prompt templates').fill('##旗帜微动')
  await expect(template.locator('option')).toHaveText(['Subtle flag ripple · 24 frames suggested'])
  await page.getByLabel('Search prompt templates').fill('')
  await template.selectOption('tripleSlash')
  const facing = page.getByLabel('Facing', { exact: true })
  await expect(facing.locator('option')).toHaveCount(9)
  await facing.selectOption({ label: 'Three-quarter front, turned left' })
  await page.getByRole('button', { name: 'Use motion prompt' }).click()
  await expect(description).toHaveValue(/^Three chained weapon cuts[^\n]*\nFacing · Three-quarter front, turned left\nKeep the red scarf\.$/)
  await page.getByRole('button', { name: 'Use 54 frames' }).click()
  await expect(page.getByLabel('Frames', { exact: true })).toHaveValue('54')
})

test('the template catalogue lists 50 templates with groups, search, branches and custom values', async ({ page }) => {
  const summary = await page.evaluate(async () => {
    const path = '/src/lib/sequenceTemplates/index.ts'
    const lib = await import(path)
    const groups: Record<string, number> = {}
    const problems: string[] = []
    for (const template of lib.SEQUENCE_TEMPLATES) {
      groups[template.group] = (groups[template.group] ?? 0) + 1
      for (const lang of ['en', 'zh', 'ja']) {
        const values = lib.initialValues(template, lang)
        if (lib.invalidFields(template, values).length) problems.push(`${template.id} ${lang} invalid defaults`)
        if (!lib.composeTemplate(template, values, lang).startsWith(`##${template.id} ${template.title[lang]}\n${template.body[lang]}`)) problems.push(`${template.id} ${lang} title`)
        for (const mode of template.modes ?? []) {
          if (!lib.composeTemplate(template, { ...values, mode: mode.id }, lang).includes(mode.body[lang])) problems.push(`${template.id} ${mode.id}`)
        }
        for (const field of template.fields) {
          if (!field.label[lang] || (field.options ?? []).some((option: { label: Record<string, string> }) => !option.label[lang])) problems.push(`${template.id} ${field.id} ${lang}`)
        }
      }
    }
    return { ids: lib.SEQUENCE_TEMPLATES.map((template: { id: string }) => template.id), groups, problems,
      frames: [...new Set(lib.SEQUENCE_TEMPLATES.map((template: { frames: number }) => template.frames))].sort() }
  })
  const ids = [...Array.from({ length: 30 }, (_, i) => 'T' + String(i + 1).padStart(2, '0')), ...Array.from({ length: 20 }, (_, i) => 'U' + String(i + 1).padStart(2, '0'))]
  expect(summary.ids).toEqual(ids)
  expect(summary.groups).toEqual({ basic: 4, assets: 3, sword: 10, spear: 4, combat: 4, stance: 3, casting: 11, mechanism: 4, life: 3, fist: 3, beast: 1 })
  expect(summary.frames).toEqual([24, 36, 54])
  expect(summary.problems).toEqual([])

  await page.getByRole('button', { name: 'Template catalogue (50)' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence template catalogue' })
  const list = dialog.getByRole('list', { name: 'Templates' })
  await expect(list.getByRole('listitem')).toHaveCount(50)
  await dialog.getByLabel('Template group').selectOption('sword')
  await expect(list.getByRole('listitem')).toHaveCount(10)
  await dialog.getByLabel('Template group').selectOption('all')
  const search = dialog.getByRole('searchbox', { name: 'Search templates' })
  await search.fill('##T08')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await list.getByRole('button').click()
  await expect(dialog.getByLabel('First strike direction')).toBeVisible()
  await dialog.getByLabel('Branch').selectOption({ label: 'Custom combo' })
  await expect(dialog.getByLabel('First strike direction')).toHaveCount(0)
  await expect(dialog.getByLabel('Segments')).toHaveValue('3')
  await dialog.getByLabel('Custom sequence').fill('jab → spin → chop')
  await expect(dialog.getByLabel('Template preview')).toHaveValue(/^##T08 Multi-hit combo and effect-free form\n[^\n]*Follow the custom sequence[^\n]*\nWeapon · the weapon in the reference\nCustom sequence · jab → spin → chop\nSegments · 3\n/)

  await search.fill('单手水平')
  await list.getByRole('button', { name: /^U02 · One-handed horizontal slash/ }).click()
  await dialog.getByLabel('Grip', { exact: true }).selectOption({ label: 'Left hand' })
  await dialog.getByLabel('Slash effect', { exact: true }).selectOption({ label: 'Custom…' })
  await dialog.getByLabel('Slash effect: custom value').fill('red sparks')
  await dialog.getByRole('button', { name: 'Insert template' }).click()
  await expect(dialog).toBeHidden()
  const description = page.getByLabel('Motion', { exact: true })
  await expect(description).toHaveValue(/^##U02 One-handed horizontal slash\n[\s\S]*\nGrip · Left hand\n[\s\S]*\nSlash effect · red sparks$/)
  await expect(page.getByText('This template recommends 54 frames. Check the frame count below.')).toBeVisible()
  // A quick preset replaces the inserted template instead of stacking on it.
  await page.getByRole('button', { name: 'Turn in place', exact: true }).click()
  await expect(description).toHaveValue(/^Rotate through a complete turn/)
  await expect(description).not.toHaveValue(/##U02/)
})

test('an empty four-field prompt is not a prompt: it cannot be saved to the library or generated', async ({ page }) => {
  await page.getByLabel('Prompt format').getByText('Four fields').click()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue('')
  await page.getByText(/^Prompt library \(\d+\)$/).click()
  await expect(page.getByRole('button', { name: 'Save current prompt' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Generate sheet' })).toBeDisabled()
  await page.getByLabel('Notes', { exact: true }).fill('Loop cleanly')
  await expect(page.getByRole('button', { name: 'Save current prompt' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Generate sheet' })).toBeEnabled()
})

test('four-field prompts expand into labelled sections and the pixel toggle switches the art style', async ({ page }) => {
  const description = page.getByLabel('Motion', { exact: true })
  await description.fill('Swing the lantern once')
  const format = page.getByLabel('Prompt format')
  await format.getByText('Four fields').click()
  const appearance = page.getByLabel('Appearance', { exact: true })
  await expect(page.getByLabel('Specific action', { exact: true })).toHaveValue('Swing the lantern once')
  await appearance.pressSequentially('Red scarf knight ')
  await expect(appearance).toHaveValue('Red scarf knight ')
  await appearance.fill('Red scarf knight')
  await page.getByLabel('Notes', { exact: true }).fill('Loop cleanly')
  await page.getByRole('button', { name: 'Turn in place', exact: true }).click()
  await expect(page.getByLabel('Basic action', { exact: true })).toHaveValue(/^Rotate through a complete turn/)
  await expect(page.getByLabel('Specific action', { exact: true })).toHaveValue('Swing the lantern once')

  const pixel = page.getByRole('checkbox', { name: 'Pixel character' })
  await expect(pixel).toBeChecked()
  await pixel.uncheck()
  const hd = await generatorPrompt(page)
  expect(hd).toContain('Create a game sprite sheet showing an original 2D game art motion sequence.')
  expect(hd).toContain('do not convert it to pixel art')
  expect(hd).toMatch(/Motion: Appearance: Red scarf knight\nBasic action: Rotate through a complete turn[^\n]*\nSpecific action: Swing the lantern once\nNotes: Loop cleanly/)
  expect(hd).not.toMatch(/##FR4|##A\d/)
  await pixel.check()
  await expect(page.getByLabel('Hard-edge protection')).toHaveValue('strong')
  expect(await generatorPrompt(page)).toContain('original pixel art motion sequence')

  await format.getByText('Free prompt').click()
  await expect(description).toHaveValue('Swing the lantern once')
  await format.getByText('Four fields').click()
  await expect(appearance).toHaveValue('Red scarf knight')
  const archived = await page.evaluate(async () => {
    const path = '/src/lib/sequenceCanvasSettings.ts'
    const { readCanvasSettings } = await import(path)
    return [readCanvasSettings({}).pixelStyle, readCanvasSettings({ pixelStyle: false }).pixelStyle]
  })
  expect(archived).toEqual([true, false])
})

test('optimises free and four-field prompts through a local text model with stop, restore and before-generate', async ({ page }) => {
  const calls: { body: { provider: string; model: string; messages: { text: string }[] }; token: string | null }[] = []
  let reply: () => Promise<{ status?: number; json: unknown }> = async () => ({ json: { text: '' } })
  await page.route('**/api/studio/chat', async route => {
    calls.push({ body: route.request().postDataJSON(), token: await route.request().headerValue('x-frameronin-image-agent-token') })
    const next = await reply()
    try { await route.fulfill({ status: next.status ?? 200, json: next.json }) } catch { /* the page aborted this request */ }
  })
  const description = page.getByLabel('Motion', { exact: true })
  const optimise = page.getByRole('button', { name: 'Optimise prompt', exact: true })
  await description.fill('##T01 idle\nBreathe slowly')
  await expect(optimise).toBeDisabled()
  await expect(page.getByText('The optimiser needs a local text model. Enter the local bridge token below, or connect a local image agent first.')).toBeVisible()
  await page.getByText('Text model route').click()
  await page.getByLabel('Local bridge token').fill(TOKEN)
  await expect(optimise).toBeEnabled()

  reply = async () => ({ json: { text: '```\n##T01 idle\nBreathe slowly in a four-beat loop.\n```' } })
  await optimise.click()
  await expect(description).toHaveValue('##T01 idle\nBreathe slowly in a four-beat loop.')
  await expect(page.getByText('Prompt optimised. Use “Restore original prompt” to undo.')).toBeVisible()
  expect(calls[0].token).toBe(TOKEN)
  expect(calls[0].body).toMatchObject({ provider: 'ollama', model: 'gemma3' })
  expect(calls[0].body.messages[0].text).toContain('<<<\n##T01 idle\nBreathe slowly\n>>>')
  expect(calls[0].body.messages[0].text).toContain('pixel art')
  await page.getByRole('button', { name: 'Restore original prompt' }).click()
  await expect(description).toHaveValue('##T01 idle\nBreathe slowly')

  reply = async () => ({ json: { text: 'Breathe slowly' } })
  await optimise.click()
  await expect(page.getByText('The optimised prompt dropped these tokens, so it was not used: ##T01')).toBeVisible()
  await expect(description).toHaveValue('##T01 idle\nBreathe slowly')
  reply = async () => ({ status: 502, json: { detail: 'Unable to reach the selected provider.' } })
  await optimise.click()
  await expect(page.getByText('Optimisation failed: Unable to reach the selected provider.')).toBeVisible()

  let release = () => {}
  reply = () => new Promise(resolve => { release = () => resolve({ json: { text: '##T01 late reply' } }) })
  await optimise.click()
  // Generating mid-optimisation would use the stale prompt, so it waits for the optimiser.
  await expect(page.getByRole('button', { name: 'Generate sheet' })).toBeDisabled()
  await page.getByRole('button', { name: 'Stop optimising' }).click()
  await expect(page.getByRole('button', { name: 'Generate sheet' })).toBeEnabled()
  await expect(page.getByText('Optimisation stopped; the prompt was not changed.')).toBeVisible()
  release()
  await expect(description).toHaveValue('##T01 idle\nBreathe slowly')

  await page.getByLabel('Prompt format').getByText('Four fields').click()
  reply = async () => ({ json: { text: 'Here it is:\n##FR4\n##A0\nA knight in a red scarf\n\n##A1\n##T01 idle\n\n##A2\nBreathe on a four-beat loop\n\n##A3\nKeep the facing' } })
  await optimise.click()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue('A knight in a red scarf')
  await expect(page.getByLabel('Basic action', { exact: true })).toHaveValue('##T01 idle')
  expect(calls[calls.length - 1].body.messages[0].text).toContain('Reply in exactly this layout')

  await page.getByRole('checkbox', { name: 'Optimise once before generating' }).check()
  // The prompt is the optimiser's own output, so generating does not optimise it again.
  const before = calls.length
  expect(await generatorPrompt(page)).toContain('Basic action: ##T01 idle\n')
  expect(calls.length).toBe(before)
  await page.getByLabel('Notes', { exact: true }).fill('Keep the facing, no effects')
  reply = async () => ({ json: { text: '##FR4\n##A0\nA knight in a red scarf\n\n##A1\n##T01 idle, polished\n\n##A2\nBreathe\n\n##A3\nKeep the facing, no effects' } })
  expect(await generatorPrompt(page)).toContain('Basic action: ##T01 idle, polished')
  expect(calls.length).toBe(before + 1)
  expect(await generatorPrompt(page)).toContain('Basic action: ##T01 idle, polished')
  expect(calls.length).toBe(before + 1)
  const stored = await page.evaluate(() => localStorage.getItem('frameronin-sequence-optimizer'))
  expect(JSON.parse(stored ?? 'null')).toEqual({ provider: 'ollama', model: 'gemma3', beforeGenerate: true })
  expect(stored).not.toContain(TOKEN)
})

test('warns about oversized references and downscales them in one click', async ({ page }) => {
  const choose = async (name: string, width: number, height: number) => {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: /Choose reference image/ }).click()
    await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: await solidPng(page, width, height, 'red') })
  }
  await choose('keep.png', 700, 100)
  await expect(page.getByText('“keep.png” is 700 × 100 px.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Keep original' }).click()
  await expect(page.getByText('“keep.png” is', { exact: false })).toHaveCount(0)
  await choose('hero.png', 600, 300)
  await page.getByRole('button', { name: 'Downscale to 512 × 256' }).click()
  await expect(page.getByText('hero-512x256.png', { exact: true })).toBeVisible()
  await expect(page.getByText('“hero', { exact: false })).toHaveCount(0)
  await choose('small.png', 512, 64)
  await expect(page.getByText('small.png', { exact: true })).toBeVisible()
  await expect(page.getByText('“small.png” is', { exact: false })).toHaveCount(0)
  const tall = await page.evaluate(async () => {
    const path = '/src/lib/sequenceReferenceSize.ts'
    const lib = await import(path)
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 900
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result!), 'image/png'))
    const small = await lib.downscaleReference(new File([blob], 'tall.png', { type: 'image/png' }), true)
    const bitmap = await createImageBitmap(small)
    return { name: small.name, size: [bitmap.width, bitmap.height] }
  })
  expect(tall).toEqual({ name: 'tall-171x512.png', size: [171, 512] })
})

test('copies the prompt of the shown result and of archived results, and opens the chaptered guide', async ({ page }) => {
  await page.addInitScript(() => {
    const copied: string[] = []
    Object.assign(window, { copied })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { copied.push(text) } } })
  })
  await openFreeSequence(page)
  const sheet = await solidPng(page, 16, 8, 'teal')
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  const copied = () => page.evaluate(() => (window as unknown as { copied: string[] }).copied)
  const description = page.getByLabel('Motion', { exact: true })
  await description.fill('Lantern swinging in the wind')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = await connect(page)
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
  const result = page.getByRole('region', { name: 'Preview and export frames' })
  await description.fill('A different draft')
  await result.getByRole('button', { name: 'Copy prompt' }).click()
  await expect.poll(copied).toEqual(['Lantern swinging in the wind'])

  await description.fill('Lantern swinging, archived')
  await page.getByLabel('Archive name').fill('Lantern')
  await page.getByRole('button', { name: 'Archive current result' }).click()
  await page.getByRole('button', { name: 'Details Lantern' }).click()
  await page.getByTestId('archive-details').getByRole('button', { name: 'Copy prompt' }).click()
  await expect.poll(copied).toEqual(['Lantern swinging in the wind', 'Lantern swinging, archived'])

  await page.getByRole('button', { name: /Guide$/ }).click()
  const guide = page.getByRole('dialog', { name: 'Free Sequence · Guide' })
  await expect(guide.getByRole('heading', { level: 5 })).toHaveCount(8)
  await expect(guide.getByRole('heading', { name: '04 · Prompt optimiser' })).toBeVisible()
  await expect(guide.getByRole('link', { name: 'Prompt optimiser' })).toHaveAttribute('href', '#fs-guide-3')
  await guide.getByRole('button', { name: 'Got it' }).click()
  await expect(guide).toBeHidden()
})

test('shows the Chinese guide and labels', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'zh'))
  await openFreeSequence(page, '自由序列')
  await page.getByRole('button', { name: /说明$/ }).click()
  const guide = page.getByRole('dialog', { name: '自由序列 · 使用说明' })
  await expect(guide.getByRole('heading', { name: '03 · 怎么写提示词' })).toBeVisible()
  await guide.getByRole('button', { name: '知道了' }).click()
  await expect(page.getByRole('button', { name: '提示样板目录 (50)' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '像素人物' })).toBeChecked()
})

test('imports an authorized sequence body with the selected token and fields', async ({ page }) => {
  await page.getByRole('button', { name: 'Template catalogue (50)' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence template catalogue' })
  await dialog.getByLabel('Import authorized prompt (.txt)').setInputFiles({
    name: 'sequence.txt', mimeType: 'text/plain', buffer: Buffer.from('Licensed sequence body.'),
  })
  const preview = dialog.getByLabel('Template preview')
  await expect(preview).toHaveValue(/^##T01 [^\n]+\nLicensed sequence body\./)
  const motion = await preview.inputValue()
  await dialog.getByRole('button', { name: 'Insert template' }).click()
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue(motion)
})
