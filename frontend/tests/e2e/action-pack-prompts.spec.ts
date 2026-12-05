import { expect, test, type Page } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/')
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  await page.getByRole('button', { name: 'Eight-direction action pack', exact: true }).click()
}

test('each action keeps its own editable prompt, saved in the pack and sent with its jobs', async ({ page }) => {
  test.setTimeout(90000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await open(page)
  const [sheet, animation] = await page.evaluate(() => {
    function png(cols: number, rows: number, size: number) {
      const canvas = document.createElement('canvas')
      canvas.width = cols * size
      canvas.height = rows * size
      const ctx = canvas.getContext('2d')!
      for (let i = 0; i < cols * rows; i++) {
        ctx.fillStyle = 'rgb(' + (i + 10) + ',5,9)'
        ctx.fillRect(i % cols * size + i % 3, Math.floor(i / cols) * size + 2, 2, 3)
      }
      return canvas.toDataURL().split(',')[1]
    }
    return [png(3, 3, 8), png(6, 4, 64)]
  })
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
    prompts.push(String(form.get('prompt')))
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(animation, 'base64') })
  })
  await page.getByLabel('Turnaround PNG').setInputFiles({ name: 'compass.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') })
  await expect(page.getByLabel('Action prompt · Walk')).toHaveValue(/walking loop/)
  for (const action of ['Walk', 'Run', 'Idle']) await page.getByRole('checkbox', { name: action, exact: true }).uncheck()
  await expect(page.getByLabel('Action prompt · Walk')).toHaveCount(0)
  const attack = page.getByLabel('Action prompt · Attack')
  await expect(attack).toHaveValue('Show anticipation, strike, follow-through and recovery in one attack.')
  await attack.fill('Overhead axe chop with a heavy landing.')
  await page.getByRole('button', { name: 'Prepare jobs (5)' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(5)

  await page.getByLabel('Local connection token').fill('fixture')
  await page.getByRole('button', { name: 'Run job' }).first().click()
  await expect(page.getByText('Attack · front · done')).toBeVisible()
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('attack action')
  expect(prompts[0]).toContain('Overhead axe chop with a heavy landing.')
  expect(prompts[0]).not.toContain('Show anticipation')

  await page.getByText('Action prompts', { exact: true }).click()
  await expect(attack).toHaveValue('Overhead axe chop with a heavy landing.')
  const save = page.getByRole('button', { name: 'Save prompts' })
  await expect(save).toBeDisabled()
  await attack.fill('Spinning slash that ends in a crouch.')
  await save.click()
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Run job' }).first().click()
  await expect(page.getByText('Attack · back · done')).toBeVisible()
  expect(prompts).toHaveLength(2)
  expect(prompts[1]).toContain('Spinning slash that ends in a crouch.')
  expect(prompts[1]).not.toContain('Overhead axe chop')

  // Running with an edited prompt saves it first, so the job sends the text shown in the field.
  await attack.fill('Low sweeping kick.')
  await expect(save).toBeEnabled()
  await page.getByRole('button', { name: 'Run job' }).first().click()
  await expect(page.getByText('Attack · left · done')).toBeVisible()
  expect(prompts).toHaveLength(3)
  expect(prompts[2]).toContain('Low sweeping kick.')
  expect(prompts[2]).not.toContain('Spinning slash')
  await expect(save).toBeDisabled()

  await open(page)
  await page.getByText('Action prompts', { exact: true }).click()
  await expect(page.getByLabel('Action prompt · Attack')).toHaveValue('Low sweeping kick.')
})
