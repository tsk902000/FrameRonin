import { expect, test } from '@playwright/test'

test('offers a local ladder row beside the two original zombie motion briefs', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.locator('.migration-notice-secondary').click()
  const cases = [
    ['Zombie B1', /sixteen-frame shamble cycle.*three-frame claw swipe/s],
    ['Zombie B1 · Climb', /Rows 1–3 show walking down, right and up\. Row 4 shows a back-facing ladder climb/],
    ['Zombie B2', /idle sway, shamble, heavy attack and collapse/],
  ] as const
  for (const [name, motion] of cases) {
    await page.getByRole('button', {name, exact:true}).click()
    const dialog = page.getByRole('dialog', {name, exact:true})
    await expect(dialog.getByLabel('Image description')).toHaveValue(motion)
    await dialog.getByRole('button', {name:'Close', exact:true}).first().click()
    await expect(dialog).toBeHidden()
  }
})
