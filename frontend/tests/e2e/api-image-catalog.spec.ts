import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('API catalogue routes each series template to its editable layout and quantity', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Feature index',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'API generation',exact:true}).click()
  await expect(page).toHaveURL(/\/api-image$/)
  await expect(page.getByRole('link',{name:/Cavalry/})).toHaveCount(0)
  for (const name of ['Three Kingdoms cavalry','Three Kingdoms archer','Three Kingdoms spearman','Three Kingdoms swordsman'])
    await expect(page.getByRole('button',{name,exact:true})).toBeVisible()
  for (const [name, preset, subject, rows, columns] of [
    ['Eight attacks','one-image-eight-attacks','eight different game attacks',8,4],
    ['Fishing and gathering','one-image-fish-gain','Row 1, fishing',2,6],
    ['Mining and woodcutting','one-image-mine-woodcut','Row 1, mining',2,6],
  ] as const) {
    await page.getByRole('button',{name:new RegExp(name)}).click()
    await expect(page).toHaveURL(new RegExp('preset='+preset))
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

test('Battle template accepts separate desktop draws and downloads the chosen original', async ({ page }) => {
  await page.goto('/api-image/simple?preset=battle')
  await page.getByLabel('Target character').fill('Purple scarf')
  await page.getByLabel('Requested resolution').selectOption('2K')
  await page.getByLabel('Sheet aspect ratio').selectOption('2:3')
  await page.getByLabel('Drawing style').selectOption('cartoon')
  await page.getByRole('combobox',{name:/^Background/}).selectOption('white')
  await page.getByLabel('Include held item').check()
  await page.getByLabel('Result count').fill('2')
  await page.getByRole('button',{name:'Battle Eight',exact:true}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/eight rows: south.*Purple scarf/s)
  const prompt = dialog.getByLabel('Image description')
  for (const fragment of ['a white background','2K','2:3','cartoon','held item'])
    expect(await prompt.inputValue()).toContain(fragment)
  await dialog.getByRole('tab',{name:/desktop/i}).click()
  const images = await page.evaluate(() => ['red','blue'].map(color => {
    const c = document.createElement('canvas'); c.width = c.height = 8
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color; ctx.fillRect(0,0,8,8)
    return c.toDataURL().split(',')[1]
  }))
  for (const [i, data] of images.entries()) {
    await dialog.locator('input[type=file]').setInputFiles({name:'draw-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
    await dialog.getByRole('button',{name:'Use in this tool'}).click()
    await expect(dialog.getByRole('button',{name:new RegExp('Import image.*'+(i+1)+'/2')})).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await page.getByLabel('Result variant').selectOption('0')
  const link = page.getByRole('link',{name:'Download battle original'})
  await expect(link).toHaveAttribute('download','draw-0.png')
  const bytes = await link.evaluate(async a => Array.from(new Uint8Array(await (await fetch((a as HTMLAnchorElement).href)).arrayBuffer())))
  expect(Buffer.from(bytes)).toEqual(Buffer.from(images[0],'base64'))
  await page.getByRole('button',{name:'Remove result variant'}).click()
  await expect(link).toHaveAttribute('download','draw-1.png')
  await page.getByRole('button',{name:'API generation',exact:true}).click()
  await page.getByRole('button',{name:'One Image Pro',exact:true}).click()
  await expect(page.getByLabel('Open a Pro sheet')).toBeVisible()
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
