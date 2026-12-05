import { expect, test } from '@playwright/test'

test('drawn characters walk into the test scene up to ten, with profession chips and display size', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Scene Character Draw', exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 6
    canvas.height = 8
    canvas.getContext('2d')!.fillRect(0, 0, 6, 8)
    return canvas.toDataURL().split(',')[1]
  })
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate', route => {
    prompts.push(route.request().postDataJSON().prompt)
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(png, 'base64') })
  })
  const stage = page.getByTestId('scene-stage')
  const count = page.getByTestId('stage-count')
  await expect(count).toHaveText('On stage 0/10')
  await expect(page.locator('audio')).toHaveAttribute('src', /defultbgm\.ogg$/)
  await expect(page.getByRole('switch', { name: 'Music' })).toBeVisible()

  const chips = page.getByRole('group', { name: 'Professions' })
  await expect(chips.getByRole('button')).toHaveCount(9)
  await chips.getByRole('button').first().click()
  const description = page.getByLabel('Character description')
  await expect(description).toHaveValue(/^An? .+\.$/)
  await expect(page.getByLabel('Randomize each character')).not.toBeChecked()
  await chips.getByRole('button', { name: 'Shuffle' }).click()
  await expect(chips.getByRole('button')).toHaveCount(9)

  await page.getByLabel('Characters per batch').fill('2')
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate characters (2)' }).click()
  await expect(page.getByRole('heading', { name: 'Tavern records (2)' })).toBeVisible()
  await expect(count).toHaveText('On stage 2/10')
  await expect(stage.locator('[data-stage-actor]')).toHaveCount(2)
  expect(prompts[0]).toContain(await description.inputValue())

  const actor = stage.locator('[data-stage-actor] img').first()
  await expect(actor).toHaveCSS('height', '72px')
  await page.getByRole('slider', { name: 'Display size' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(actor).toHaveCSS('height', '80px')

  await stage.getByRole('button', { name: 'Remove from scene' }).first().click()
  await expect(count).toHaveText('On stage 1/10')
  await expect(page.locator('button:not([disabled])', { hasText: 'Add to scene' })).toHaveCount(1)
  await page.locator('button:not([disabled])', { hasText: 'Add to scene' }).click()
  await expect(count).toHaveText('On stage 2/10')

  await page.getByLabel('Characters per batch').fill('9')
  await page.getByRole('button', { name: 'Generate characters (9)' }).click()
  await expect(page.getByRole('heading', { name: 'Tavern records (11)' })).toBeVisible()
  await expect(count).toHaveText('On stage 10/10')
  await expect(stage.locator('[data-stage-actor]')).toHaveCount(10)
  await expect(page.getByText('The scene holds at most 10 characters. Remove one first.').first()).toBeVisible()
})
