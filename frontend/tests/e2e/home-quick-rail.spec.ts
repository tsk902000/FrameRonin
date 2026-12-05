import { expect, test, type Page } from '@playwright/test'

async function home(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1600, height: 900 } })

  test('the standard home shows both quick-access stacks pinned to the page edges', async ({ page }) => {
    await home(page)
    const rail = page.getByRole('navigation', { name: 'Home quick access' })
    for (const name of ['Follow links', 'Wuxia Dream', 'Free characters', 'Building generator', 'Free image', 'API image', 'NPC plugin', 'Terrain plugin', 'Free assets']) {
      await expect(rail.getByRole('button', { name })).toBeVisible()
    }
    await expect(rail.locator('.home-quick-rail-left')).toHaveCSS('position', 'fixed')
    const left = await rail.getByRole('button', { name: 'Building generator' }).boundingBox()
    const right = await rail.getByRole('button', { name: 'Free assets' }).boundingBox()
    expect(left!.x).toBeLessThan(40)
    expect(right!.x + right!.width).toBeGreaterThan(1600 - 40)

    await rail.getByRole('button', { name: 'Building generator' }).click()
    await expect(page.getByRole('heading', { name: 'Building generator', exact: true })).toBeVisible()
    await expect(rail).toHaveCount(0)
    await page.keyboard.press('b')
    await rail.getByRole('button', { name: 'Follow links' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Periodic table view' }).click()
    await expect(rail).toHaveCount(0)
  })
})

test('narrow screens fold the rail into one row above the modules', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await home(page)
  const rail = page.getByRole('navigation', { name: 'Home quick access' })
  await expect(rail.locator('.home-quick-rail-left')).toHaveCSS('position', 'static')
  await rail.getByRole('button', { name: 'Free assets' }).click()
  await expect(page).toHaveURL(/\/recharge-resources$/)
})

test('periodic and feature-index search match RoninPro and Pixel Lab tools by module name', async ({ page }) => {
  await home(page)
  await page.getByRole('button', { name: 'Periodic table view' }).click()
  const search = page.getByRole('searchbox', { name: 'Search tools, symbols or numbers' })
  const table = page.locator('[data-periodic-module]')
  await search.fill('RoninPro')
  await expect(page.locator('[data-periodic-module="68"]')).toBeVisible()
  await expect(page.locator('[data-periodic-module="79"]')).toBeVisible()
  await expect(page.locator('[data-periodic-module="43"]')).toBeVisible()
  await expect(page.locator('[data-periodic-module="1"]')).toHaveCount(0)
  expect(await table.count()).toBeGreaterThanOrEqual(23)
  await search.fill('像素实验区')
  await expect(page.locator('[data-periodic-module="54"]')).toBeVisible()
  await expect(page.locator('[data-periodic-module="57"]')).toBeVisible()
  await expect(page.locator('[data-periodic-module="68"]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Back to standard home' }).click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('searchbox').fill('pixel lab')
  await expect(modal.locator('output')).toHaveText(/^(8|9|1\d) \//)
  await modal.getByRole('searchbox').fill('roninpro')
  await expect(modal.locator('output')).toHaveText(/^2[3-9] \//)
})
