import { expect, test } from '@playwright/test'

test('carries different front and back poses from a Pro result into Battle Eight', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('https://frameronin.com/base/**', route => route.abort())
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', {name: 'Feature index', exact: true}).click()
  await page.getByRole('button', {name: /^HD2D Character Full Action Generation \(Small\)/}).click()
  for (const [name, prompt] of [['Wuxia meditation', 'seated cross-legged meditation loop'], ['Side-scrolling shooter', 'holds the same firearm with both hands']]) {
    await page.getByRole('button', {name, exact: true}).click()
    const dialog = page.getByRole('dialog', {name, exact: true})
    await expect(dialog.getByLabel('Image description')).toHaveValue(new RegExp(prompt))
    await dialog.getByRole('button', {name: 'Close', exact: true}).click()
  }
  const sheet = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#d70000'
    ctx.fillRect(0, 0, 4, 4)
    ctx.fillStyle = '#008300'
    ctx.fillRect(0, 4, 4, 4)
    return canvas.toDataURL().split(',')[1]
  })
  await page.route('**/api/image-agents', route => route.fulfill({json: {codex: true}}))
  await page.route('**/api/image-agents/generate', route => route.fulfill({contentType: 'image/png', body: Buffer.from(sheet, 'base64')}))
  await page.getByLabel('Target character').fill('Explorer with a green scarf')
  await page.getByRole('button', {name: 'One Image Pro', exact: true}).click()
  const pro = page.getByRole('dialog', {name: 'One Image Pro'})
  await pro.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await pro.getByRole('button', {name: 'Connect', exact: true}).click()
  await pro.getByRole('button', {name: 'Generate image', exact: true}).click()
  await pro.getByRole('button', {name: 'Use in this tool'}).click()
  await expect(page.getByRole('link', {name: 'Download Pro original'})).toBeVisible()
  await page.getByLabel('Back frame').fill('2')
  await page.getByRole('button', {name: 'Continue to Battle Eight'}).click()
  await expect(page.getByRole('alert')).toContainText('visible pixels')
  await page.getByLabel('Back frame').fill('5')
  await page.getByRole('button', {name: 'Continue to Battle Eight'}).click()
  const battle = page.getByRole('dialog', {name: 'Battle Eight', exact: true})
  const request = page.waitForRequest('**/api/image-agents/generate-with-reference')
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({contentType: 'image/png', body: Buffer.from(sheet, 'base64')}))
  await battle.getByRole('button', {name: 'Generate image', exact: true}).click()
  const sent = await request
  const form = await new Response(sent.postDataBuffer(), {headers: {'Content-Type': sent.headers()['content-type']}}).formData()
  expect(form.get('prompt')).toContain('Target character: Explorer with a green scarf')
  const refs = form.getAll('reference') as File[]
  expect(refs.map(file => file.name)).toEqual(['front.png', 'back.png'])
  const colors = []
  for (const ref of refs) {
    colors.push(await page.evaluate(async bytes => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(bytes)], {type: 'image/png'}))
      const ctx = new OffscreenCanvas(4, 4).getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return [image.width, image.height, ...ctx.getImageData(0, 0, 1, 1).data]
    }, Array.from(new Uint8Array(await ref.arrayBuffer()))))
  }
  expect(colors).toEqual([[4, 4, 215, 0, 0, 255], [4, 4, 0, 131, 0, 255]])
})
