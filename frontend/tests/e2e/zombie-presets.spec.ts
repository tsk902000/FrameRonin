import { expect, test } from '@playwright/test'

test('offers a local ladder strip matching the side-view B1 sheet beside the two original zombie motion briefs', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.locator('.migration-notice-secondary').click()
  const cases = [
    ['Zombie B1', /sixteen-frame shamble cycle.*three-frame claw swipe/s],
    ['Zombie B1 · Climb', /side-view Zombie B1.*one row of eight tall cells, each 32 × 64.*from behind, climbing in place/s],
    ['Zombie B2', /idle sway, shamble, heavy attack and collapse/],
  ] as const
  for (const [name, motion] of cases) {
    await page.getByRole('button', {name, exact:true}).click()
    const dialog = page.getByRole('dialog', {name, exact:true})
    await expect(dialog.getByLabel('Image description')).toHaveValue(motion)
    if (name === 'Zombie B1 · Climb') await expect(dialog.getByLabel('Image description')).not.toHaveValue(/top-down|three columns/)
    await dialog.getByRole('button', {name:'Close', exact:true}).first().click()
    await expect(dialog).toBeHidden()
  }
})
