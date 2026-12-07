import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('Start here opens Character Studio and the other common jobs', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('region', { name: 'Start here' })
  await expect(start.getByRole('heading', { name: 'Create a character' })).toBeVisible()
  await start.getByRole('button', { name: 'Open Character Studio' }).click()
  await expect(page).toHaveURL(/\/tool\/customActions$/)
  await expect(page.getByRole('heading', { name: 'Character Studio · One Image Custom' })).toBeVisible()
  await page.goBack()
  await page.getByRole('region', { name: 'Start here' }).getByRole('button', { name: 'Max+1 / Max+2 layouts' }).click()
  await expect(page).toHaveURL(/\/hd2d/)
})

test('every tool is listed once; folded groups keep one-line buttons and the open groups are remembered', async ({ page }) => {
  await page.goto('/')
  const tools = page.locator('[data-home-tool]')
  await expect(tools).toHaveCount(54)
  const keys = await tools.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-home-tool')))
  expect(new Set(keys).size).toBe(54)

  const characters = page.getByRole('button', { name: /^Characters & animation/ })
  await expect(characters).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#home-group-characters .home-tile')).toHaveCount(12)
  const maps = page.getByRole('button', { name: /^Maps & worlds/ })
  await expect(maps).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#home-group-maps').getByRole('button', { name: 'Map Stitch 2', exact: true })).toBeVisible()
  await expect(page.locator('#home-group-maps .home-tile')).toHaveCount(0)

  await maps.click()
  await characters.click()
  await expect(page.locator('#home-group-maps .home-tile')).toHaveCount(8)
  await page.reload()
  await expect(page.getByRole('button', { name: /^Maps & worlds/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('button', { name: /^Characters & animation/ })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#home-group-characters').getByRole('button', { name: 'Character Studio', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Show all details' }).click()
  await expect(page.locator('.home-tile')).toHaveCount(54)
  await page.getByRole('button', { name: 'Fold all groups' }).click()
  await expect(page.locator('.home-tile')).toHaveCount(0)
  await page.getByRole('button', { name: 'Terrain Editor', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
})

test('the tool search lists matches from every group, including preset versions', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox', { name: 'Find a tool' })
  await search.fill('zombie')
  await expect(page.getByRole('status').filter({ hasText: 'matching tool' })).toHaveText('1 matching tool')
  await expect(page.locator('.home-tile')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Zombie B1 · Climb', exact: true })).toBeVisible()
  await search.fill('no such tool here')
  await expect(page.getByText('No tool matches. Try another word.')).toBeVisible()
  await search.fill('')
  await expect(page.getByRole('button', { name: /^Characters & animation/ })).toBeVisible()
})
