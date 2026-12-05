import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('local creative presets send editable output goals and both original references to the selected agent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  const samples = await page.evaluate(() => ['red', 'blue'].map(color => {
    const c = document.createElement('canvas')
    c.width = c.height = 5
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(1, 1, 3, 3)
    return c.toDataURL().split(',')[1]
  }))
  const files = samples.map((data, index) => ({ name: index ? 'palette.png' : 'subject.png', mimeType: 'image/png', buffer: Buffer.from(data,'base64') }))
  await page.locator('input[multiple]').setInputFiles(files)
  await page.getByRole('article').nth(0).getByRole('button', { name: 'Content reference' }).click()
  await page.getByRole('article').nth(1).getByRole('button', { name: 'Style reference' }).click()
  const preset = page.getByLabel('Local CLI creative preset')
  await preset.selectOption('character')
  await expect(page.getByLabel('Requested resolution')).toHaveValue('1K')
  await expect(page.getByLabel('Art direction')).toHaveValue(/pixel grid/)
  await expect(page.getByLabel('Request transparent PNG alpha')).not.toBeChecked()
  await preset.selectOption('ui')
  await expect(page.getByLabel('Requested resolution')).toHaveValue('4K')
  await expect(page.getByLabel('Request transparent PNG alpha')).toBeChecked()
  await page.getByLabel('Image description').fill('Inventory potion icon')
  await page.getByLabel('Art direction').fill('Hand-painted enamel with a brass rim')
  await page.getByLabel('Things to avoid').fill('letters, shadows')
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save canvas' }).click()
  const saved = await readFile(await (await saving).path())
  await preset.selectOption('character')
  await page.locator('input[accept=".json"]').setInputFiles({ name:'ui.json', mimeType:'application/json', buffer:saved })
  await expect(preset).toHaveValue('ui')
  await expect(page.getByLabel('Art direction')).toHaveValue('Hand-painted enamel with a brass rim')

  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex:true } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType:'image/png', body:files[0].buffer }))
  await page.getByRole('button', { name: 'Generate with style reference' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-offline-canvas-goals')
  await dialog.getByRole('button', { name:'Connect', exact:true }).click()
  const request = page.waitForRequest('**/api/image-agents/generate-with-reference')
  await dialog.getByRole('button', { name:'Generate image', exact:true }).click()
  const sent = await request
  const form = await new Response(sent.postDataBuffer(), { headers:{'Content-Type':sent.headers()['content-type']} }).formData()
  const prompt = String(form.get('prompt'))
  for (const phrase of ['Inventory potion icon','Hand-painted enamel with a brass rim','Avoid: letters, shadows','4K','alpha channel','reference image 1 for content','reference image 2 for style']) expect(prompt).toContain(phrase)
  const refs = form.getAll('reference') as File[]
  expect(refs.map(f => f.name)).toEqual(files.map(f => f.name))
  for (let i=0; i<refs.length; i++) expect(Buffer.from(await refs[i].arrayBuffer())).toEqual(files[i].buffer)
  await dialog.getByRole('button', { name:'Use in this tool' }).click()
  const result = page.getByRole('article').nth(2)
  await expect(result).toContainText('5 × 5')
  await expect(result.getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + samples[0])
})
