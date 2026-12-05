import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('Max identity is opt-in and yields to references, descriptions and conversion sources', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  const random = page.getByLabel('Draw a random identity for each new sheet')
  const prompt = page.getByRole('dialog').getByLabel('Image description')
  const generate = page.getByRole('button', { name: 'Generate sheet', exact: true })
  for (const layout of ['Max+1 (384×832)', 'Max+2 (640×896)']) {
    await page.getByLabel('Layout', { exact: true }).click()
    await page.getByText(layout, { exact: true }).last().click()
    await expect(random).not.toBeChecked()
    await random.check()
    await generate.click()
    await expect(prompt).toHaveValue(/Character: A .* carrying /)
    await page.keyboard.press('Escape')
    await page.getByLabel('Character description').fill('Crimson baker')
    await expect(random).toBeDisabled()
    await expect(random).not.toBeChecked()
    await generate.click()
    await expect(prompt).toHaveValue(/Character: Crimson baker/)
    await page.keyboard.press('Escape')
    await page.getByLabel('Character description').fill('')
  }
  const buffer = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 384
    c.height = 832
    return c.toDataURL().split(',')[1]
  }), 'base64')
  const image = { name: 'source.png', mimeType: 'image/png', buffer }
  await random.check()
  await page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input').setInputFiles(image)
  await page.getByRole('button', { name: 'Convert Max+1 to Max+2' }).click()
  await expect(prompt).toHaveValue(/Preserve the original character/)
  await expect(prompt).not.toHaveValue(/Character: A .* carrying /)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Choose reference image/ }).first().locator('..').locator('input').setInputFiles(image)
  await expect(random).toBeDisabled()
  await expect(random).not.toBeChecked()
  await generate.click()
  await expect(prompt).toHaveValue(/Preserve the character’s visual identity/)
})

for (const [preset, title] of [['pro', 'One Image Pro'], ['battle', 'Battle Eight']]) {
  test(title + ' supports editing a suggested appearance', async ({ page }) => {
    await page.goto('/api-image/simple?preset=' + preset)
    const target = page.getByLabel('Target character')
    await expect(target).toHaveValue('')
    await page.getByRole('button', { name: 'Suggest a random appearance' }).click()
    await expect(target).toHaveValue(/A .* carrying /)
    const edited = (await target.inputValue()) + ' Red boots.'
    await target.fill(edited)
    await page.getByRole('button', { name: title, exact: true }).click()
    expect(await page.getByRole('dialog').getByLabel('Image description').inputValue()).toContain(edited)
  })
}
