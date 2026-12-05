import { expect, test } from '@playwright/test'

test('opens a two-action template with the correct layout and an editable prompt', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const description = page.locator('textarea').first()
  for (const [title, subject] of [['Fishing and gathering', 'fishing'], ['Mining and woodcutting', 'mining']]) {
    await page.getByRole('button', { name: title }).click()
    await expect(description).toHaveValue(new RegExp('Row 1, ' + subject))
    await expect(page.getByRole('table', { name: 'Layout preview' }).getByRole('row')).toHaveCount(2)
    await expect(page.getByRole('table', { name: 'Layout preview' }).getByRole('cell')).toHaveCount(12)
  }
  await description.fill('Row 1, collect geodes. Row 2, trim branches.')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await expect(page.getByRole('dialog').locator('textarea').first()).toHaveValue(/Row 1, collect geodes/)
})
