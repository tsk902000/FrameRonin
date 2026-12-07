import { expect, test, type Page } from '@playwright/test'

async function start(page: Page, path: string) {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto(path)
}

const hubCard = (page: Page, name: string) => page.getByRole('button', { name: new RegExp('^[a-z-]+ ' + name + ' ') })

test('browser Back from a full-page module opened on the SpriteBook Pro hub returns to the hub', async ({ page }) => {
  await start(page, '/ronin-pro')
  await hubCard(page, 'Map Stitch 2').click()
  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toBeVisible()
  await expect(page).toHaveURL(/\/tool\/mapStitch2$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/ronin-pro$/)
  await expect(hubCard(page, 'Tile Editor Pro')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toHaveCount(0)

  await hubCard(page, 'Scene Character Draw').click()
  await expect(page.getByRole('combobox', { name: 'Image agent' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to SpriteBook Pro' }).click()
  await expect(hubCard(page, 'Map Stitch 2')).toBeVisible()
  await expect(page).toHaveURL(/\/ronin-pro$/)
})

test('the module Back key returns to SpriteBook Pro, and a deep link never leaves a bounce-back entry', async ({ page }) => {
  await start(page, '/ronin-pro')
  await hubCard(page, 'Tile Editor Pro').click()
  await expect(page).toHaveURL(/\/tool\/tileAdjust/)
  await page.keyboard.press('b')
  await expect(hubCard(page, 'Map Stitch 2')).toBeVisible()

  await page.goto('/ronin-pro?feature=effectLibrary')
  await expect(page).toHaveURL(/\/tool\/effects$/)
  await expect(page.getByRole('button', { name: 'Back to SpriteBook Pro' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/ronin-pro$/)
  await expect(hubCard(page, 'Map Stitch 2')).toBeVisible()
})

test('an old history entry naming a full-page module shows the hub instead of reopening it', async ({ page }) => {
  await start(page, '/ronin-pro')
  await page.evaluate(() => {
    history.pushState(null, '', '/ronin-pro?feature=mapStitch2')
    history.pushState(null, '', '/ronin-pro?feature=simpleCrop')
  })
  await page.goBack()
  await expect(page).toHaveURL(/\/ronin-pro$/)
  await expect(hubCard(page, 'Map Stitch 2')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toHaveCount(0)
})
