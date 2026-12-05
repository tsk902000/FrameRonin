import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('Full Action 2000 validates references and exports the selected agent output intact', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Full Action 2000 (local)', { exact: true }).last().click()
  const generate = page.getByRole('button', { name: 'Generate Full Action 2000 sheet' })
  await generate.click()
  await expect(page.getByRole('alert')).toContainText('at least one reference')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 97
    canvas.height = 53
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const input = page.getByRole('button', { name: /Choose side-view reference/ }).locator('..').locator('input')
  await input.setInputFiles({ name: 'side.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('side.png', { exact: true })).toBeVisible()
  await page.getByLabel('Character and actions').fill('Roll and recover facing right')
  await page.getByLabel('Empty hands').check()
  await generate.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Reference 1: side view\.[\s\S]*Roll and recover facing right[\s\S]*#00FF00[\s\S]*hands empty/)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.toString('latin1')).toContain('name="provider"\r\n\r\nantigravity')
    expect(body.includes(png)).toBeTruthy()
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('npc2000-fixture-token-1234567890abcdef')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(page.getByText('97 × 53 px')).toBeVisible()
  await page.getByLabel('Atlas columns').fill('3')
  await page.getByLabel('Atlas rows').fill('2')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download result PNG' }).click()
  const file = await downloading
  expect(file.suggestedFilename()).toBe('result.png')
  expect(await readFile(await file.path())).toEqual(png)
})
