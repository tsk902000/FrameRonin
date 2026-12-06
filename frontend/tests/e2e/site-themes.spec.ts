import { expect, test, type Page } from '@playwright/test'
import { isSiteTheme, SITE_THEMES, siteThemeConfig, siteThemeOptions } from '../../src/config/siteThemes'

async function openHome(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function chooseTheme(page: Page, label: string) {
  await page.getByLabel('Theme', { exact: true }).click()
  await page.getByTitle(label, { exact: true }).click()
}

const layoutBackground = (page: Page) => page.locator('.app-layout').evaluate(node => getComputedStyle(node).backgroundImage)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('the theme switch keeps the three original themes and adds dark, paper, neutral and red', () => {
  expect(SITE_THEMES).toEqual(['wasteland', 'forest', 'ocean', 'midnight', 'paper', 'neutral', 'crimson'])
  for (const lang of ['en', 'zh', 'ja'] as const) {
    const labels = siteThemeOptions(lang).map(option => option.label)
    expect(new Set(labels).size).toBe(SITE_THEMES.length)
  }
  expect(siteThemeConfig('midnight').algorithm).toBeDefined()
  expect(siteThemeConfig('paper').algorithm).toBeUndefined()
  expect(siteThemeConfig('wasteland').token?.colorPrimary).toBe('#b55233')
  expect(siteThemeConfig('forest').token?.colorBgContainer).toBe('#edf5ee')
  expect(isSiteTheme('crimson')).toBe(true)
  expect(isSiteTheme('neon')).toBe(false)
})

test('each new theme recolours the page through CSS variables and is remembered per browser', async ({ page }) => {
  await openHome(page)
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-site-theme', 'wasteland')
  const seen = new Set([await layoutBackground(page)])
  for (const [theme, label] of [['midnight', 'Midnight (dark)'], ['paper', 'Paper'], ['neutral', 'Neutral light'], ['crimson', 'Crimson']]) {
    await chooseTheme(page, label)
    await expect(root).toHaveAttribute('data-site-theme', theme)
    expect(await page.evaluate(() => localStorage.getItem('frameronin-theme'))).toBe(theme)
    const background = await layoutBackground(page)
    expect(background).toContain('linear-gradient')
    seen.add(background)
  }
  expect(seen.size).toBe(5)
  await chooseTheme(page, 'Midnight (dark)')
  await page.reload()
  await page.locator('.migration-notice-secondary').click()
  await expect(root).toHaveAttribute('data-site-theme', 'midnight')
  expect(await root.evaluate(node => (node as HTMLElement).style.colorScheme)).toBe('dark')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fr-text').trim())).toBe('#e4e7ef')
  const homeCard = await page.locator('[data-feature-home]').evaluate(node => {
    const card = node.closest('.ant-card')
    return card ? getComputedStyle(card).backgroundImage : ''
  })
  expect(homeCard).toBe('linear-gradient(rgb(27, 31, 42) 0%, rgb(23, 26, 36) 100%)')
  const shot = process.env.FRAMERONIN_THEME_SCREENSHOT
  if (shot) await page.screenshot({ path: shot, fullPage: false })
})

test('modules with their own paper surfaces stay readable under the dark theme', async ({ page }) => {
  const WASTELAND_INK = 'rgb(61, 52, 40)'
  await page.addInitScript(() => localStorage.setItem('frameronin-theme', 'midnight'))
  await page.goto('/pixel-lab')
  await expect(page.getByRole('list', { name: 'Pixel Lab' }).getByRole('button').first()).toHaveCSS('color', WASTELAND_INK)
  await page.goto('/tool/mapStitch')
  await expect(page.locator('.fr-light-scope')).toHaveCount(1)
  await expect(page.locator('.map-stitch-fullscreen .ant-btn-default:not(:disabled)').first()).toHaveCSS('color', WASTELAND_INK)
  await page.goto('/tool/uiIcons')
  await expect(page.locator('.ui-icon-header h2')).toHaveCSS('color', 'rgb(228, 231, 239)')
  // Init scripts run in order, so this one wins on the next load.
  await page.addInitScript(() => localStorage.setItem('frameronin-theme', 'wasteland'))
  await page.goto('/tool/mapStitch')
  await expect(page.locator('.map-stitch-fullscreen')).toBeVisible()
  await expect(page.locator('.fr-light-scope')).toHaveCount(0)
})

test('the original themes keep their look and unknown stored values fall back to wasteland', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('frameronin-theme', 'ocean')
    }
  })
  await openHome(page)
  await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'ocean')
  expect(await layoutBackground(page)).toBe('linear-gradient(rgb(220, 232, 238), rgb(172, 197, 213))')
  await page.evaluate(() => localStorage.setItem('frameronin-theme', 'not-a-theme'))
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'wasteland')
  expect(await layoutBackground(page)).toBe('linear-gradient(rgb(201, 191, 176) 0%, rgb(184, 171, 154) 100%)')
})
