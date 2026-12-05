import { expect, test } from '@playwright/test'

test('resource directory exposes eight published entries and loads previews on demand', async ({ page }) => {
  const requests: string[] = []
  await page.route('https://frameronin.com/recharge-resources/**', route => {
    requests.push(route.request().url())
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAJUbJxkAAAAASUVORK5CYII=', 'base64') })
  })
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Free assets', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(8)
  expect(requests).toEqual([])
  const pack = page.getByRole('article').filter({ hasText: 'Ancient village NPC pack' })
  await expect(pack.getByRole('link', { name: 'Download publisher ZIP' })).toHaveAttribute('href', 'https://frameronin.com/recharge-resources/ancient-village-npc/ancient-village-npc-pack.zip')
  await pack.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Ancient village NPC pack' })).toHaveAttribute('src', /ancient-village-npc-cover\.svg$/)
  await expect.poll(() => requests.length).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Check publisher access' })).toHaveAttribute('href', 'https://frameronin.com/recharge-resources#rr-slot-02')
  await expect(page.getByRole('link', { name: 'Open Quark share' })).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Open GitHub project' })).toHaveAttribute('href', 'https://github.com/winkidney/pixelfx-godot')
  await page.getByRole('button', { name: 'Compare four models' }).click()
  const comparison = page.getByRole('dialog')
  for (const name of ['Antihydrogen', 'Codex Astra 6.2', 'DeepSeek (DS41F)', 'Hunyuan (HY4)']) {
    await expect(comparison.getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expect(comparison.getByText(/press F5/)).toBeVisible()
  await expect(comparison.getByRole('link', { name: 'Download project archive' })).toHaveAttribute('href', /tdnf\.rar$/)
})
