import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function openBatch(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.keyboard.press('z')
  await page.getByLabel('Image description').fill('Forest')
  await page.getByLabel('Image count').selectOption('3')
  await page.getByRole('button', { name: 'Generate image', exact: true }).click()
  return page.getByRole('dialog')
}

async function fixture(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 5
    c.getContext('2d')!.fillRect(1, 1, 2, 2)
    return c.toDataURL().split(',')[1]
  }), 'base64')
}

test('keeps a rejected PNG, retries insertion locally, and stops before dispatching the next draw', async ({ page }) => {
  const dialog = await openBatch(page)
  const png = await fixture(page)
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window)
    let rejectOnce = true
    window.createImageBitmap = (...args: Parameters<typeof createImageBitmap>) => {
      if (rejectOnce && args[0] instanceof File && args[0].name.endsWith('-1.png')) {
        rejectOnce = false
        return Promise.reject(new Error('Canvas import failed'))
      }
      return decode(...args)
    }
  })
  let calls = 0
  let release!: () => void
  const waitForStop = new Promise<void>(r => { release = r })
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', async route => {
    if (++calls === 2) await waitForStop
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await dialog.getByLabel('Local connection token').fill('mock')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image (0/3)' }).click()
  await expect(dialog.getByText('Canvas import failed')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Generate image (0/3)' })).toBeDisabled()
  const saving = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Download image' }).click()
  expect(await readFile(await (await saving).path())).toEqual(png)
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog.getByRole('button', { name: 'Generate image (1/3)' })).toBeEnabled()
  expect(calls).toBe(1)
  await dialog.getByRole('button', { name: 'Generate image (1/3)' }).click()
  await expect.poll(() => calls).toBe(2)
  await dialog.getByRole('button', { name: 'Stop after current image' }).click()
  release()
  await expect(dialog.getByRole('button', { name: 'Generate image (2/3)' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
  expect(calls).toBe(2)
})

test('desktop prompt reports remaining files and imports each supplied output in order', async ({ page }) => {
  const dialog = await openBatch(page)
  const png = await fixture(page)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: () => Promise.reject(new Error('manual')) },
  }))
  await dialog.getByRole('tab', { name: 'Desktop agent' }).click()
  for (let i = 0; i < 3; i++) {
    await dialog.getByRole('button', { name: /Copy prompt/ }).click()
    await expect(dialog.getByLabel('Copy the prompt from the field below.')).toHaveValue(new RegExp('Generate ' + (3-i) + ' separate PNG'))
    const file = { name: 'forest-' + i + '.png', buffer: png, mimeType: 'image/png' }
    await dialog.locator('input[type=file]').setInputFiles(file)
    await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  }
  await expect(dialog.getByRole('button', { name: 'Import image (3/3)' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Close' }).click()
  for (let i = 0; i < 3; i++) await expect(page.getByRole('article').nth(i)).toContainText('forest-' + i + '.png')
})
