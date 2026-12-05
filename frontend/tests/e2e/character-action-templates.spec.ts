import { expect, test, type Page, type Request } from '@playwright/test'

/** 16 × 16 Pro sheet: a red front pose in frame 1 and a green back pose in frame 5 of its 4 × 4 grid. */
function proSheet(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#d70000'
    ctx.fillRect(0, 0, 4, 4)
    ctx.fillStyle = '#008300'
    ctx.fillRect(0, 4, 4, 4)
    return canvas.toDataURL().split(',')[1]
  })
}

async function references(page: Page, request: Request) {
  const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
  const files = form.getAll('reference') as File[]
  const packed = await page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return { size: [image.width, image.height], pixels: [0, 4, 5].map(x => Array.from(ctx.getImageData(x, 0, 1, 1).data)) }
  }, Array.from(new Uint8Array(await files[files.length - 1].arrayBuffer())))
  return { prompt: String(form.get('prompt')), names: files.map(file => file.name), packed }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
})

test('One Image Pro runs as a template and 续战八 carries its front and back poses into Battle Eight automatically', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('button', { name: /^HD2D Character Full Action Generation \(Small\)/ }).click()
  for (const [name, prompt] of [['Wuxia meditation', 'seated cross-legged meditation loop'], ['Side-scrolling shooter', 'holds the same firearm with both hands']]) {
    await page.getByRole('button', { name, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await expect(dialog.getByLabel('Image description')).toHaveValue(new RegExp(prompt))
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  }
  const sheet = Buffer.from(await proSheet(page), 'base64')
  const sent: Request[] = []
  await page.route('**/api/image-agents/generate-with-reference', route => {
    sent.push(route.request())
    return route.fulfill({ contentType: 'image/png', body: sheet })
  })
  await page.getByRole('button', { name: 'One Image Pro', exact: true }).click()
  const pro = page.getByRole('dialog', { name: 'One Image Pro' })
  await pro.getByLabel('Character description').fill('Explorer with a green scarf')
  await expect(pro.getByLabel('Image description')).toHaveValue(/Template: One Image Pro\.[\s\S]*Character: Explorer with a green scarf\.[\s\S]*Column 1 of rows 1 and 2 holds the standing front pose/)
  await pro.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await pro.getByRole('button', { name: 'Connect', exact: true }).click()
  await pro.getByRole('button', { name: /^Generate image/ }).click()
  await expect(pro.locator('[data-template-result]')).toHaveCount(1)

  await pro.getByText('Front / back frames').click()
  await pro.getByLabel('Back frame').fill('2')
  await pro.getByRole('button', { name: 'Continue to Battle Eight' }).click()
  await expect(pro.getByRole('alert').filter({ hasText: 'visible pixels' })).toBeVisible()
  await pro.getByLabel('Back frame').fill('5')
  await pro.getByRole('button', { name: 'Continue to Battle Eight' }).click()

  const battle = page.getByRole('dialog', { name: 'Battle Eight (continued)' })
  await expect(battle.getByRole('img', { name: 'Character image (optional): front-back.png' })).toBeVisible()
  await expect(page.getByText('Battle Eight started with the front and back reference frames')).toBeVisible()
  await battle.getByRole('button', { name: /^Generate image/ }).click()
  await expect(battle.locator('[data-template-result]')).toHaveCount(1)
  const request = await references(page, sent[1])
  expect(request.names).toEqual([expect.stringMatching(/layout-guide\.png$/), 'front-back.png'])
  expect(request.prompt).toContain('The last attached image is the character to draw')
  expect(request.prompt).toContain('follow the front view for the south-facing rows')
  expect(request.packed).toEqual({ size: [9, 4], pixels: [[215, 0, 0, 255], [0, 0, 0, 0], [0, 131, 0, 255]] })
})

test('the Pro route keeps results in template history and the dock offers 续战八 on Pro jobs', async ({ page }) => {
  await page.goto('/')
  const sheet = Buffer.from(await proSheet(page), 'base64')
  await page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 1 } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await page.goto('/api-image/simple?preset=pro')
  const pro = page.locator('[data-template-job="one-image-all-actions-pro"]')
  await pro.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await pro.getByRole('button', { name: 'Connect', exact: true }).click()
  await pro.getByRole('button', { name: 'Run in background (1)' }).click()
  const job = page.getByRole('region', { name: 'Background image jobs' }).getByRole('group', { name: '#1 One Image Pro' })
  await expect(job).toContainText('Saved to template history')
  await job.getByRole('button', { name: 'Continue to Battle Eight' }).click()
  const battle = page.getByRole('dialog', { name: 'Battle Eight (continued)' })
  await expect(battle.getByRole('img', { name: 'Character image (optional): front-back.png' })).toBeVisible()
  await battle.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Local generation history' })
  await history.getByRole('tab', { name: 'Template results' }).click()
  await expect(history.locator('li[data-template-history="one-image-all-actions-pro"]')).toHaveCount(1)
})
