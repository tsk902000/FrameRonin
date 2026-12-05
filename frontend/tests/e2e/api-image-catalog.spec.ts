import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('API catalogue opens each One Image series in Quick Reskin with its mannequin sheet, keeping the text version', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Feature index',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'API generation',exact:true}).click()
  await expect(page).toHaveURL(/\/api-image$/)
  await expect(page.getByRole('link',{name:/Cavalry/})).toHaveCount(0)
  for (const name of ['Three Kingdoms cavalry','Three Kingdoms archer','Three Kingdoms spearman','Three Kingdoms swordsman'])
    await expect(page.getByRole('button',{name,exact:true})).toBeVisible()
  for (const [name, preset, sheet, subject, rows, columns] of [
    ['Eight attacks (6 × 12)','one-image-eight-attacks','mannequin-eight-attacks.png · 6 × 12','eight different game attacks',8,4],
    ['Fishing & gathering (3600 × 720 + effects)','one-image-fish-gain','mannequin-fishing-gathering.png','Row 1, fishing',2,6],
    ['Mining & woodcutting (8 × 6)','one-image-mine-woodcut','mannequin-mine-woodcut.png · 8 × 6','Row 1, mining',2,6],
  ] as const) {
    await page.getByRole('button',{name,exact:true}).click()
    await expect(page).toHaveURL(new RegExp('preset='+preset))
    await expect(page.getByRole('heading',{name:'Quick Reskin'})).toBeVisible()
    await expect(page.getByText(sheet)).toBeVisible()
    await expect(page.locator('strong',{hasText:/^mannequin-/})).toHaveCount(1)
    await page.getByRole('button',{name:new RegExp('^Text-only Free Sequence version · '+columns+' × '+rows+'$')}).click()
    await expect(page.locator('textarea').first()).toHaveValue(new RegExp(subject))
    const grid = page.getByRole('table',{name:'Layout preview'})
    await expect(grid.getByRole('row')).toHaveCount(rows)
    await expect(grid.getByRole('cell')).toHaveCount(columns*rows)
    await page.getByLabel('Result count',{exact:true}).fill('2')
    await page.getByRole('button',{name:'Generate sheet'}).click()
    await expect(page.getByRole('dialog').getByLabel('Image description')).toHaveValue(new RegExp(subject))
    await page.keyboard.press('Escape')
    await page.goBack()
    await expect(page.getByRole('heading',{name:'API generation'})).toBeVisible()
  }
  await page.getByRole('button',{name:'Custom image prompt'}).click()
  await expect(page.getByRole('dialog').getByLabel('Image description')).toBeVisible()
})

test('Battle Eight route runs the template layer: desktop draws become kept results with their originals', async ({ page }) => {
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.goto('/api-image/simple?preset=battle')
  const job = page.locator('[data-template-job="one-image-battle-8dir"]')
  await job.getByLabel('Character description').fill('Purple scarf')
  await job.getByLabel('Resolution goal').selectOption('2K')
  await job.getByLabel('Aspect ratio').selectOption('2:3')
  await job.getByRole('radio', { name: 'Cartoon' }).check()
  await job.getByLabel('Has weapon or item').check()
  await job.getByLabel('Count').fill('2')
  const prompt = job.getByLabel('Image description')
  await expect(prompt).toHaveValue(/Template: Battle Eight\.[\s\S]*Character: Purple scarf\.[\s\S]*south, south-west, west/)
  for (const fragment of ['2K', '2:3', 'cartoon', 'may carry the weapon']) expect(await prompt.inputValue()).toContain(fragment)
  await job.getByRole('tab', { name: /desktop/i }).click()
  const images = await page.evaluate(() => ['red', 'blue'].map(color => {
    const c = document.createElement('canvas'); c.width = c.height = 8
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color; ctx.fillRect(0, 0, 8, 8)
    return c.toDataURL().split(',')[1]
  }))
  for (const [i, data] of images.entries()) {
    await job.locator('input[type=file][hidden]').setInputFiles({ name: 'draw-' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
    await job.getByRole('button', { name: 'Use in this tool' }).click()
    await expect(job.locator('[data-template-result]')).toHaveCount(i + 1)
  }
  const link = job.locator('[data-template-result="1"]').getByRole('link', { name: /^Download one-image-battle-8dir_.*_1\.png$/ })
  const bytes = await link.evaluate(async a => Array.from(new Uint8Array(await (await fetch((a as HTMLAnchorElement).href)).arrayBuffer())))
  expect(Buffer.from(bytes)).toEqual(Buffer.from(images[0], 'base64'))
  await page.getByRole('button', { name: 'API generation', exact: true }).click()
  await page.getByRole('button', { name: 'One Image Pro', exact: true }).first().click()
  await expect(page.getByLabel('Open a Pro sheet')).toBeVisible()
})

test('a One Image series link adds its mannequin sheet exactly once, also after a reload', async ({ page }) => {
  await page.goto('/api-image/simple?preset=one-image-eight-attacks')
  await expect(page.getByText('mannequin-eight-attacks.png · 6 × 12')).toBeVisible()
  await page.reload()
  await expect(page.locator('strong', { hasText: /^mannequin-/ })).toHaveCount(1)
})

test('single-character replacement restores its route on reload and Back returns to Quick Reskin', async ({ page }) => {
  await page.goto('/api-image/simple?preset=quick-reskin')
  const replace = page.getByRole('button', { name: 'Replace a single character' })
  await replace.click()
  await expect(page).toHaveURL(/preset=replace-character$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Replace character' })).toBeVisible()
  await page.goBack()
  await expect(replace).toBeVisible()
  await page.goForward()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(replace).toBeVisible()
})
