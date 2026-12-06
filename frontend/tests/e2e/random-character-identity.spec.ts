import { expect, test } from '@playwright/test'
import { SETTING_PACKS, type SettingPack } from '../../src/lib/randomCharacterPacks'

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

for (const [preset, templateId] of [['pro', 'one-image-all-actions-pro'], ['battle', 'one-image-battle-8dir']]) {
  test(preset + ' route uses the template designer, keeps edits and draws a new character per draw', async ({ page }) => {
    await page.goto('/api-image/simple?preset=' + preset)
    const job = page.locator(`[data-template-job="${templateId}"]`)
    await job.getByRole('button', { name: 'Random character designer' }).click()
    const designer = page.getByRole('dialog', { name: 'Random character designer' })
    await designer.getByRole('checkbox', { name: /^Regular/ }).check()
    await designer.getByRole('button', { name: 'Randomise all' }).click()
    await designer.getByRole('button', { name: 'Replace description' }).click()
    const description = job.getByLabel('Character description')
    await expect(description).toHaveValue(/Occupation: .*Species: human/)
    const edited = (await description.inputValue()) + '; red boots'
    await description.fill(edited)
    await expect(job.getByLabel('Image description')).toHaveValue(/red boots\./)
    await job.getByRole('checkbox', { name: 'New random character for each draw' }).check()
    await expect(job.getByText(/Each draw replaces the description with a new random character/)).toBeVisible()
  })
}

test('regular characters come from one coherent setting and the designer can be searched', async ({ page }) => {
  await page.goto('/api-image/simple?preset=battle')
  await page.getByRole('button', { name: 'Random character designer' }).click()
  const designer = page.getByRole('dialog', { name: 'Random character designer' })
  await designer.getByRole('checkbox', { name: /^Regular/ }).check()
  const english = (pack: SettingPack, key: string) => (pack.fields[key] ?? []).map(option => option.en)
  const packOf = (world: string) => {
    const pack = SETTING_PACKS.find(entry => english(entry, 'world').includes(world))
    return pack && { top: english(pack, 'body'), shoes: english(pack, 'shoes') }
  }
  const value = (name: string) => designer.getByRole('combobox', { name, exact: true }).inputValue()
  for (let draw = 0; draw < 6; draw++) {
    await designer.getByRole('button', { name: 'Randomise all' }).click()
    const pack = packOf(await value('World'))
    if (!pack) throw new Error('The drawn world belongs to no setting pack.')
    expect(pack.top).toContain(await value('Top'))
    expect(pack.shoes).toContain(await value('Footwear'))
    await designer.getByRole('button', { name: 'Random Footwear' }).click()
    expect(pack.shoes).toContain(await value('Footwear'))
  }
  const search = designer.getByPlaceholder('Search fields or options, e.g. swordsman, shirt, cloak')
  await search.fill('cloak')
  await expect(designer.getByRole('combobox', { name: 'Outerwear', exact: true })).toBeVisible()
  await expect(designer.getByRole('combobox', { name: 'Age', exact: true })).toHaveCount(0)
  await search.fill('no such option')
  await expect(designer.getByText('No field or option matches.')).toBeVisible()
})
