import { expect, test } from '@playwright/test'

test('repaints the selected pixels and preserves the surrounding RGBA pixels in the exported PNG', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('AI image generation', { exact: true }).click()
  const fixtures = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 32, 32)
    const source = canvas.toDataURL().split(',')[1]
    ctx.clearRect(0, 0, 32, 32)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(0, 0, 16, 32)
    return { source, patch: canvas.toDataURL().split(',')[1] }
  })
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const form = await new Response(route.request().postDataBuffer(), { headers: { 'Content-Type': route.request().headers()['content-type'] } }).formData()
    expect(form.get('provider')).toBe('codex')
    expect(form.get('prompt')).toContain('Blue and clear')
    const reference = Buffer.from(await (form.get('reference') as File).arrayBuffer())
    expect([reference.readUInt32BE(16), reference.readUInt32BE(20)]).toEqual([8, 8])
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(fixtures.patch, 'base64') })
  })
  await page.getByLabel('Image description').fill('Blue and clear')
  await page.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await page.getByLabel('Repaint an area').check()
  await page.locator('input[type=file][aria-label="Upload source image"]').setInputFiles({
    name: 'source.png', mimeType: 'image/png', buffer: Buffer.from(fixtures.source, 'base64'),
  })
  const source = page.getByRole('img', { name: 'Repaint source' })
  await expect(source).toHaveJSProperty('naturalWidth', 32)
  await source.scrollIntoViewIfNeeded()
  const box = (await source.boundingBox())!
  await page.mouse.move(box.x + box.width * 8.5 / 32, box.y + box.height * 10.5 / 32)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 15.5 / 32, box.y + box.height * 17.5 / 32)
  await page.mouse.up()
  await page.getByRole('button', { name: 'Repaint selection' }).click()
  const output = page.getByRole('link', { name: 'Download image' })
  await expect(output).toHaveAttribute('download', 'frameronin-codex-repaint.png')
  const mismatches = await output.evaluate(async link => {
    const bitmap = await createImageBitmap(await (await fetch((link as HTMLAnchorElement).href)).blob())
    const ctx = new OffscreenCanvas(32, 32).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, 32, 32).data
    let mismatches = bitmap.width !== 32 || bitmap.height !== 32 ? 1 : 0
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const inside = x >= 8 && x < 16 && y >= 10 && y < 18
      const expected = !inside ? [255, 0, 0, 255] : x < 12 ? [0, 0, 255, 255] : [0, 0, 0, 0]
      if (expected.some((value, channel) => pixels[(y * 32 + x) * 4 + channel] !== value)) mismatches++
    }
    return mismatches
  })
  expect(mismatches).toBe(0)
  await expect.poll(() => output.evaluate(async link => {
    const modulePath = '/src/agentImage/history.ts'
    const history: typeof import('../../src/agentImage/history') = await import(modulePath)
    const entries = await history.listGeneratedImages()
    if (entries.length !== 1) return false
    const downloaded = await (await fetch((link as HTMLAnchorElement).href)).arrayBuffer()
    const saved = new Uint8Array(await entries[0].png.arrayBuffer())
    const png = new Uint8Array(downloaded)
    return saved.length === png.length && saved.every((b, i) => b === png[i])
  })).toBe(true)
})
