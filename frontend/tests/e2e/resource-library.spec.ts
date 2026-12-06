import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'

test('an imported publisher ZIP persists and its selected sheet becomes the template layout', async ({ page }) => {
  const zip = new JSZip()
  const png = await readFile(new URL('../../public/characters/ember-fox-idle.png', import.meta.url))
  zip.file('sheets/fixture.png', png)
  zip.file('readme.txt', 'Pack information')
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free assets', exact: true }).click()
  await page.getByLabel('Asset category').selectOption('preset')
  await page.getByLabel('Import asset files or ZIPs').setInputFiles({
    name: 'licensed-fixture.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }),
  })
  await expect(page.getByRole('status')).toContainText('Imported assets · 1')
  await page.goto('/api-image')
  await page.getByRole('button', { name: 'RPG N', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'RPG N', exact: true })
  await dialog.getByText('My publisher assets · Preset sheets', { exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Saved asset' }).click()
  await page.getByText('licensed-fixture.zip / sheets/fixture.png', { exact: true }).last().click()
  await dialog.getByRole('button', { name: 'Use asset' }).click()
  const image = dialog.getByRole('img', { name: /Layout reference 1: fixture\.png/ })
  await expect(image).toBeVisible()
  const bytes = await image.evaluate(async el => Array.from(new Uint8Array(await (await fetch((el as HTMLImageElement).src)).arrayBuffer())))
  expect(Buffer.from(bytes)).toEqual(png)
  await dialog.getByRole('tab', { name: 'Browser API' }).click()
  await dialog.getByLabel('Gemini API Key').fill('fixture-key')
  await dialog.getByLabel('Browser model').click()
  const model = 'gemini-3-pro-image'
  await page.getByText(model, { exact: true }).last().click()
  let release!: () => void
  const resume = new Promise<void>(resolve => { release = resolve })
  await page.route('https://generativelanguage.googleapis.com/v1beta/interactions', async route => {
    const { input, model: actualModel } = route.request().postDataJSON()
    expect(actualModel).toBe(model)
    expect(input[1].data).toBe(png.toString('base64'))
    await resume
    await route.fulfill({ json: { steps: [{ type: 'model_output', content: [
      { type: 'image', mime_type: 'image/png', data: png.toString('base64') },
    ] }] } })
  })
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  try {
    await expect(dialog.getByLabel('Gemini API Key')).toBeDisabled()
    await expect(dialog.getByLabel('Browser model')).toBeDisabled()
  } finally { release() }
  await expect(dialog.locator('[data-template-result]')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await expect(history.getByText(model, { exact: true })).toBeVisible()
  await history.getByRole('tab', { name: 'Template results' }).click()
  await expect(history.locator('li[data-template-history="rpg-n"]')).toContainText(model)
})

test('resource directory exposes eight published entries and loads previews on demand', async ({ page }) => {
  const requests: string[] = []
  await page.route('https://frameronin.com/recharge-resources/**', route => {
    requests.push(route.request().url())
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAJUbJxkAAAAASUVORK5CYII=', 'base64') })
  })
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free assets', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(8)
  expect(requests).toEqual([])
  const pack = page.getByRole('article').filter({ hasText: 'Ancient village NPC pack' })
  await expect(pack.getByRole('link', { name: 'Download publisher ZIP' })).toHaveAttribute('href', 'https://frameronin.com/recharge-resources/ancient-village-npc/ancient-village-npc-pack.zip')
  await pack.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Ancient village NPC pack' })).toHaveAttribute('src', /ancient-village-npc-cover\.svg$/)
  await expect.poll(() => requests.length).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Check publisher access' })).toHaveAttribute('href', 'https://frameronin.com/recharge-resources#rr-slot-02')
  await expect(page.getByRole('link', { name: 'Open Quark share' })).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Open GitHub project' })).toHaveAttribute('href', 'https://github.com/winkidney/pixelfx-godot')
  await page.getByRole('button', { name: 'Compare four models' }).click()
  const comparison = page.getByRole('dialog')
  for (const name of ['Antihydrogen', 'Codex Astra 6.2', 'DeepSeek (DS41F)', 'Hunyuan (HY4)']) {
    await expect(comparison.getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expect(comparison.getByText(/press F5/)).toBeVisible()
  await expect(comparison.getByRole('link', { name: 'Download project archive' })).toHaveAttribute('href', /tdnf\.rar$/)
})
