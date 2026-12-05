import { expect, test, type Page } from '@playwright/test'

const token = 'fixture-frameronin-e2e-valid-token'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

async function openTemplate(page: Page, name: string) {
  await page.goto('/api-image')
  await page.getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog', { name, exact: true })
}

async function whitePng(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 32, 32)
    ctx.fillStyle = '#123456'
    ctx.fillRect(8, 8, 16, 16)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(data, 'base64')
}

test('the random designer keeps locked fields and every draw gets its own regular character', async ({ page }) => {
  await page.goto('/')
  const png = await whitePng(page)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate', route => {
    prompts.push(route.request().postDataJSON().prompt)
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  const dialog = await openTemplate(page, 'Eight directions + idle')
  await expect(dialog.getByLabel('Layout reference')).toHaveValue('local')
  await dialog.getByLabel('Layout reference').selectOption('none')
  await dialog.getByRole('button', { name: 'Random character designer' }).click()
  const designer = page.getByRole('dialog', { name: 'Random character designer' })
  await designer.getByRole('checkbox', { name: /^Regular/ }).check()
  await designer.getByRole('combobox', { name: 'Hair colour', exact: true }).fill('teal ribbon braid')
  await designer.getByRole('checkbox', { name: 'Lock Hair colour' }).check()
  await designer.getByRole('button', { name: 'Randomise all' }).click()
  const preview = designer.getByLabel('Preview')
  await expect(preview).toContainText('Hair colour: teal ribbon braid')
  await expect(preview).toContainText('Species: human')
  await expect(designer.getByRole('button', { name: 'Random Hair colour' })).toBeDisabled()
  await designer.getByRole('checkbox', { name: 'Use Accessory' }).uncheck()
  await expect(preview).not.toContainText('Accessory:')
  await designer.getByRole('button', { name: 'Replace description' }).click()
  await expect(designer).toBeHidden()
  await expect(dialog.getByLabel('Character description')).toHaveValue(/Hair colour: teal ribbon braid/)

  await dialog.getByRole('checkbox', { name: 'New random character for each draw' }).check()
  await dialog.getByLabel('Count').fill('2')
  await dialog.getByLabel('Local connection token').fill(token)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(2)
  expect(prompts).toHaveLength(2)
  for (const prompt of prompts) {
    expect(prompt).toContain('Hair colour: teal ribbon braid')
    expect(prompt).toContain('Species: human')
    expect(prompt).not.toContain('Accessory:')
    expect(prompt).toContain('Columns 1–4 are a gentle idle breathing loop')
  }
  expect(prompts[0]).not.toBe(prompts[1])
  await expect(dialog.getByText(/^Character for this draw:/)).toHaveCount(2)

  await dialog.getByRole('checkbox', { name: 'New random character for each draw' }).uncheck()
  await dialog.getByLabel('Character description').fill('Knight')
  await dialog.getByLabel('Count').fill('1')
  await dialog.getByRole('button', { name: 'Start a new round' }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(3)
  expect(prompts[2]).toContain('Character: Knight.')
  await expect(dialog.getByText(/^Character for this draw:/)).toHaveCount(2)
  const savedDescriptions = () => page.evaluate(async () => {
    const modulePath = '/src/agentImage/templateHistory.ts'
    const history: typeof import('../../src/agentImage/templateHistory') = await import(modulePath)
    return (await history.listTemplateHistory()).sort((a, b) => a.createdAt - b.createdAt).map(entry => entry.description)
  })
  await expect.poll(async () => (await savedDescriptions()).length).toBe(3)
  const saved = await savedDescriptions()
  expect(saved[2]).toBe('Knight')
  expect(saved.slice(0, 2)).toEqual([expect.stringContaining('Hair colour: teal ribbon braid'), expect.stringContaining('Hair colour: teal ribbon braid')])
})

test('scene templates join the expert prefix with the scene prompt and default to 16:9 without references', async ({ page }) => {
  await page.goto('/')
  const png = await whitePng(page)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate', route => {
    prompts.push(route.request().postDataJSON().prompt)
    return route.fulfill({ contentType: 'image/png', body: png })
  })
  const dialog = await openTemplate(page, 'Sandbox cross-section scene')
  const scene = dialog.getByLabel('Scene prompt')
  await expect(scene).toHaveAttribute('placeholder', /moonlit forest/)
  await expect(dialog.getByLabel('Aspect ratio')).toHaveValue('16:9')
  await expect(dialog.getByLabel('Background colour')).toHaveCount(0)
  await expect(dialog.getByLabel('Layout reference')).toHaveCount(0)
  await expect(dialog.getByLabel('Character image (optional)')).toHaveCount(0)
  await scene.fill('a crystal cave under a lake')
  const prompt = dialog.getByLabel('Image description')
  await expect(prompt).toHaveValue(/^You are a senior pixel-art environment artist\. Paint a side-view sandbox cross-section/)
  await expect(prompt).toHaveValue(/Scene: a crystal cave under a lake/)
  await expect(prompt).toHaveValue(/aspect ratio 16:9/)
  await dialog.getByLabel('Local connection token').fill(token)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)
  expect(prompts[0]).toContain('Scene: a crystal cave under a lake')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Front-view scene', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Front-view scene' }).getByLabel('Image description'))
    .toHaveValue(/top-down orthographic panorama.*front face to the viewer/s)
})

test('template history pages eight results, shows an overview and deletes after confirmation', async ({ page }) => {
  await page.goto('/api-image')
  await page.evaluate(async () => {
    const modulePath = '/src/agentImage/templateHistory.ts'
    const settingsPath = '/src/lib/templateSettings.ts'
    const catalogPath = '/src/lib/templateCatalog.ts'
    const history: typeof import('../../src/agentImage/templateHistory') = await import(modulePath)
    const settings: typeof import('../../src/lib/templateSettings') = await import(settingsPath)
    const catalog: typeof import('../../src/lib/templateCatalog') = await import(catalogPath)
    const template = catalog.findTemplate('dog')!
    for (let index = 0; index < 9; index++) {
      await history.saveTemplateHistory({
        id: 'seed-' + index, createdAt: Date.now() - index * 1000, templateId: 'dog', title: 'Dog', provider: 'codex',
        prompt: 'seed prompt ' + index, description: 'seed ' + index, settings: settings.defaultTemplateSettings(template),
        original: { name: 'dog-' + index + '.png', blob: new Blob([String(index)], { type: 'image/png' }) }, processed: [],
      })
    }
  })
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByRole('tab', { name: 'Template results' }).click()
  const rows = history.locator('li[data-template-history="dog"]')
  await expect(rows).toHaveCount(8)
  await history.getByRole('listitem', { name: '2' }).click()
  await expect(rows).toHaveCount(1)
  await expect(history.getByRole('link', { name: 'dog-8.png' })).toBeVisible()
  await history.getByRole('listitem', { name: '1' }).click()
  await history.getByText('Overview', { exact: true }).click()
  await expect(history.getByRole('button', { name: 'View image: Dog' })).toHaveCount(8)
  await history.getByText('List', { exact: true }).click()
  await rows.first().getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('tooltip').getByRole('button', { name: 'OK' }).click()
  await expect(history.getByRole('link', { name: 'dog-0.png' })).toHaveCount(0)
  await expect(rows).toHaveCount(8)
  await expect(history.getByRole('listitem', { name: '2' })).toHaveCount(0)
})

test('original local presets run on synthetic sheets and appear in the blueprint editor', async ({ page }) => {
  await page.goto('/')
  const sizes = await page.evaluate(async () => {
    const workflowsPath = '/src/lib/templateWorkflows.ts'
    const workflows: typeof import('../../src/lib/templateWorkflows') = await import(workflowsPath)
    const sheet = async (width: number, height: number) => {
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#ff0000'
      ctx.fillRect(4, 36, 8, 20)
      ctx.fillStyle = '#0000ff'
      ctx.fillRect(12, 36, 8, 20)
      return canvas.convertToBlob({ type: 'image/png' })
    }
    const result: Record<string, number[]> = {}
    for (const [id, width, height] of [['direct-xx2', 160, 160], ['direct-yijianquandongzuo', 300, 200], ['direct-yitusheji', 192, 192], ['rpgN', 240, 240], ['direct-feavata', 128, 128]] as const) {
      const [output] = await workflows.runTemplateProcessor(id, await sheet(width, height), 'seed.png')
      const bitmap = await createImageBitmap(output.blob)
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      result[id] = [bitmap.width, bitmap.height, ctx.getImageData(0, 0, 1, 1).data[3]]
      if (id === 'direct-xx2') {
        const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
        result.mirror = [at(6, 74)[3], ...at(24, 74).slice(0, 3), ...at(6, 42).slice(0, 3)]
      }
    }
    return result
  })
  expect(sizes['direct-xx2']).toEqual([160, 192, 0])
  expect(sizes.mirror).toEqual([0, 255, 0, 0, 255, 0, 0])
  expect(sizes['direct-yijianquandongzuo']).toEqual([252, 252, 0])
  expect(sizes['direct-yitusheji']).toEqual([224, 224, 0])
  expect(sizes.rpgN).toEqual([240, 320, 0])
  expect(sizes['direct-feavata']).toEqual([96, 96, 0])

  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('RoninPro', { exact: true }).click()
  await page.getByText('Custom workflow', { exact: true }).click()
  await page.getByRole('button', { name: 'Load finished presets' }).click()
  await expect(page.getByRole('button', { name: 'RPG N', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Load & run preset (no canvas)' }).click()
  for (const name of ['XX2 (V2 + mirrored left walk)', 'All actions one-click (一键全动作)', 'All actions 2 frames (6 × 8, 一图全动作2)', 'FEAVATA portrait crop', 'Shooter frames (一图射击)']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
})

test('the all actions 2 atlas keeps every one of its 6 × 8 frames inside its own padded cell', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const workflowsPath = '/src/lib/templateWorkflows.ts'
    const catalogPath = '/src/lib/templateCatalog.ts'
    const workflows: typeof import('../../src/lib/templateWorkflows') = await import(workflowsPath)
    const catalog: typeof import('../../src/lib/templateCatalog') = await import(catalogPath)
    const colours = [[255, 0, 0], [0, 170, 0], [0, 0, 255], [170, 85, 0], [170, 0, 170], [0, 136, 136], [128, 0, 0], [0, 64, 128]]
    const sheet = new OffscreenCanvas(504, 512)
    const draw = sheet.getContext('2d')!
    draw.fillStyle = '#ffffff'
    draw.fillRect(0, 0, 504, 512)
    for (let row = 0; row < 8; row++) for (let col = 0; col < 6; col++) {
      draw.fillStyle = `rgb(${colours[row].join(',')})`
      draw.fillRect(col * 84 + 4, row * 64 + 4, 76, 56)
    }
    const presetId = catalog.findTemplate('one-image-all-actions-2')!.workflow!.presetId
    const [output] = await workflows.runTemplateProcessor(presetId, await sheet.convertToBlob({ type: 'image/png' }), 'atlas.png')
    const bitmap = await createImageBitmap(output.blob)
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
    const mismatches: string[] = []
    for (let row = 0; row < 8; row++) for (let col = 0; col < 6; col++) {
      const [x0, y0] = [col * 128, row * 128]
      for (const [x, y] of [[64, 64], [46, 51], [82, 77]]) {
        if (at(x0 + x, y0 + y).join() !== [...colours[row], 255].join()) mismatches.push(`frame ${row},${col} at ${x},${y}`)
      }
      for (const [x, y] of [[44, 64], [84, 64], [64, 49], [64, 79], [10, 10]]) {
        if (at(x0 + x, y0 + y)[3] !== 0) mismatches.push(`gap ${row},${col} at ${x},${y}`)
      }
    }
    const inputs = await Promise.all(['direct-yituquandongzuo2', 'Dfinal', 'rpgmakerV3X'].map(id => workflows.processorInputCount(id)))
    return { presetId, size: [bitmap.width, bitmap.height], mismatches, inputs }
  })
  expect(report.presetId).toBe('direct-yituquandongzuo2')
  expect(report.size).toEqual([768, 1024])
  expect(report.mismatches).toEqual([])
  expect(report.inputs).toEqual([1, 2, 2])
})

test('entry pages open the new local templates', async ({ page }) => {
  await page.goto('/api-image')
  const threeKingdoms = page.getByRole('region', { name: 'Three Kingdoms' })
  for (const name of ['Three Kingdoms cavalry', 'Three Kingdoms archer', 'Three Kingdoms spearman', 'Three Kingdoms swordsman']) {
    await expect(threeKingdoms.getByRole('button', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('link', { name: /publisher Studio/ })).toHaveCount(0)
  await threeKingdoms.getByRole('button', { name: 'Three Kingdoms archer', exact: true }).click()
  const archer = page.getByRole('dialog', { name: 'Three Kingdoms archer' })
  await expect(archer.getByLabel('Aspect ratio')).toHaveValue('1:1')
  await expect(archer.getByLabel('Image description')).toHaveValue(/Keep the recurve bow in the soldier's hands in every frame/)
  await archer.getByRole('button', { name: 'Close', exact: true }).click()

  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('button', { name: /^HD2D Character Full Action Generation \(Small\)/ }).click()
  await page.getByRole('button', { name: 'Eight directions + idle', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Eight directions + idle' }).getByLabel('Image description')).toHaveValue(/south-west, west, north-west/)
})

test('a template result whose history save fails can be saved again', async ({ page }) => {
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB)
    let failures = 1
    indexedDB.open = ((name: string, version?: number) => {
      if (name === 'frameronin-template-history' && failures-- > 0) throw new DOMException('Storage is full', 'QuotaExceededError')
      return open(name, version)
    }) as typeof indexedDB.open
  })
  await page.goto('/')
  const png = await whitePng(page)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: png }))
  const dialog = await openTemplate(page, 'Eight directions + idle')
  await dialog.getByLabel('Layout reference').selectOption('none')
  await dialog.getByLabel('Local connection token').fill(token)
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await expect(dialog.getByRole('alert').filter({ hasText: 'Saving to the template history failed.' })).toBeVisible()
  await expect(dialog.getByLabel('Processing preset')).toHaveValue('')
  await expect(dialog.getByRole('button', { name: 'One-click process' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Retry saving' }).click()
  await expect(dialog.getByRole('button', { name: 'Retry saving' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByRole('tab', { name: 'Template results' }).click()
  await expect(history.locator('li[data-template-history="topdown-8dir-idle"]')).toHaveCount(1)
})
