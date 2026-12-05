import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

test('preflights every source, packs three appearance views, and restores individual grids and GIF timing', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.route('**/api/local-matte', route => route.request().method() === 'GET'
    ? route.fulfill({json:{ready:true,model:'u2netp'}})
    : route.fallback())
  await page.getByRole('button', {name: 'Quick Reskin', exact: true}).click()
  const gif = Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7', 'base64')
  const png = async (width: number, height: number) => Buffer.from(await page.evaluate(([w,h]) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c.toDataURL().split(',')[1]
  }, [width,height]), 'base64')
  const choose = page.locator('input[type=file][multiple]')
  const still = {name: 'still.png', mimeType: 'image/png', buffer: await png(8,8)}
  await choose.setInputFiles([still, {name:'walk.gif', mimeType:'image/gif', buffer:gif}])
  await expect(page.getByText('walk.gif', {exact:true})).toBeVisible()
  const oversized = Buffer.from(gif)
  oversized.writeUInt16LE(65,6)
  await choose.setInputFiles({name:'logical.gif',mimeType:'image/gif',buffer:oversized})
  await expect(page.getByRole('alert')).toContainText('65 × 4')
  await choose.setInputFiles({...still, buffer: await png(9,8)})
  await expect(page.getByRole('alert')).toContainText('2.25 × 4')
  for (const role of ['Front','Back','Side']) {
    await page.getByLabel('Choose an appearance reference · ' + role).setInputFiles({...still, name:role + '.png'})
    await expect(page.getByText(role + '.png', {exact:false})).toBeVisible()
  }
  await page.getByLabel('Replacement appearance').fill('Winter coat')
  await page.getByLabel('Empty hands in every frame').check()
  await page.getByLabel('Local AI · U²-Net small').check()
  const matteDimensions: number[][] = []
  await page.route('**/api/local-matte', async route => {
    if (route.request().method() === 'GET') return route.fallback()
    const frame = route.request().postDataBuffer()!
    matteDimensions.push([frame.readUInt32BE(16), frame.readUInt32BE(20)])
    await route.fulfill({contentType:'image/png', body:frame})
  })
  await page.getByLabel('Effect overlay (PNG)').setInputFiles(still)
  await page.getByRole('button', {name:'Generate sheet'}).click()
  await expect(page.getByRole('alert')).toContainText('expected 8 × 12')
  await expect(page.getByRole('dialog', {name:'Quick Reskin'})).toHaveCount(0)
  const glow = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 12
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'rgba(255, 0, 0, 0.5)'
    ctx.fillRect(5, 9, 1, 1)
    return c.toDataURL().split(',')[1]
  })
  await page.getByLabel('Effect overlay (PNG)').setInputFiles({name:'glow.png', mimeType:'image/png', buffer: Buffer.from(glow, 'base64')})
  await page.getByRole('button', {name:'Generate sheet'}).click()
  const dialog = page.getByRole('dialog', {name:'Quick Reskin'})
  await expect(dialog.locator('textarea')).toHaveValue(/front appearance on the left and back appearance on the right[\s\S]+side appearance[\s\S]+y=8/)
  await expect(dialog.locator('textarea')).toHaveValue(/empty hands in every frame/)
  await page.route('**/api/image-agents', route => route.fulfill({json:{codex:true, antigravity:true, claude:true}}))
  let output = await png(16,24)
  await page.route('**/api/image-agents/generate-with-reference', route => {
    expect(route.request().postDataBuffer()!.toString('latin1').match(/filename="/g)).toHaveLength(3)
    return route.fulfill({contentType:'image/png', body:output})
  })
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button',{name:'Connect',exact:true}).click()
  await dialog.getByRole('button',{name:'Generate image',exact:true}).click()
  await dialog.getByRole('button',{name:'Use in this tool',exact:true}).click()
  await expect(page.getByText(/nearest-neighbor sampling/)).toContainText('16 × 24 → 8 × 12')
  expect(matteDimensions).toEqual([...Array(8).fill([2,4]), [4,4], [4,4]])
  const result = page.locator('section').filter({has:page.getByRole('heading',{name:'walk.gif',exact:true})}).last()
  const download = page.waitForEvent('download')
  await result.getByRole('button',{name:'Download frames and timing (ZIP)'}).click()
  const zip = await JSZip.loadAsync(await readFile((await (await download).path())!))
  expect(JSON.parse(await zip.file('sequence.json')!.async('text'))).toMatchObject({columns:2,rows:1,frames:[{durationMs:80},{durationMs:190}]})
  const atlas = await zip.file('sequence.png')!.async('nodebuffer')
  expect([atlas.readUInt32BE(16),atlas.readUInt32BE(20)]).toEqual([8,4])
  const pixel = await page.evaluate(async png => {
    const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    image.close()
    return Array.from(ctx.getImageData(5, 1, 1, 1).data)
  }, atlas.toString('base64'))
  expect(pixel).toEqual([255, 0, 0, 128])
  await result.getByRole('button', { name: 'Remove frame' }).click()
  await result.getByLabel('Duration (ms)', { exact: true }).fill('270')
  await result.getByLabel('Duration (ms)', { exact: true }).press('Tab')
  const editedDownload = page.waitForEvent('download')
  await result.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const edited = await JSZip.loadAsync(await readFile(await (await editedDownload).path()))
  expect(JSON.parse(await edited.file('sequence.json')!.async('string')).frames).toEqual([{file:'frame_0001.png',durationMs:270}])
  output = await png(12,12)
  await page.getByRole('button',{name:'Generate sheet'}).click()
  await dialog.getByRole('button',{name:'Generate image',exact:true}).click()
  await dialog.getByRole('button',{name:'Use in this tool',exact:true}).click()
  await expect(dialog.getByText(/Aspect ratio: 12 × 12/)).toBeVisible()
  await dialog.getByRole('button',{name:'Close',exact:true}).click()
  await expect(result.getByRole('button',{name:'Download frames and timing (ZIP)'})).toBeVisible()
  const rawDownload = page.waitForEvent('download')
  await page.getByRole('button', {name:'Download original result'}).click()
  expect(await readFile((await (await rawDownload).path())!)).toEqual(output)
})
test('quick reskin GIF exports retain absent, infinite and finite repeat counts', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Quick Reskin', exact: true }).click()
  const infinite = Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7', 'base64')
  const id = infinite.indexOf('NETSCAPE2.0')
  const finite = Buffer.from(infinite)
  finite.writeUInt16LE(513, id + 13)
  const absent = Buffer.concat([infinite.subarray(0, id - 3), infinite.subarray(id + 16)])
  const inputs = [absent, infinite, finite].map((buffer, i) => ({ name: i + '.gif', mimeType: 'image/gif', buffer }))
  await page.locator('input[type=file][multiple]').setInputFiles(inputs)
  await page.getByLabel('Replacement appearance').fill('Fixture')
  await page.route('**/api/image-agents', r => r.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async r => {
    const req = r.request()
    const data = await new Response(req.postDataBuffer(), { headers: { 'Content-Type': req.headers()['content-type'] } }).formData()
    const reference = data.get('reference') as File
    await r.fulfill({ contentType: 'image/png', body: Buffer.from(await reference.arrayBuffer()) })
  })
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Quick Reskin' })
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  for (const [i, expected] of [null, 0, 513].entries()) {
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: i + '.gif', exact: true }) }).last()
    const event = page.waitForEvent('download')
    await section.getByRole('button', { name: 'Download animated GIF', exact: true }).click()
    const out = await readFile(await (await event).path())
    const ext = out.indexOf('NETSCAPE2.0')
    expect(ext < 0 ? null : out.readUInt16LE(ext + 13)).toBe(expected)
  }
})
test('automatic reskin backdrop considers appearance and only removes exact matches before overlay', async ({page}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/lib/reskin.ts'
    const rs: typeof import('../../src/lib/reskin') = await import(modulePath)
    async function asset(name: string, colors: (string | null)[]) {
      const canvas = document.createElement('canvas')
      canvas.width = colors.length
      canvas.height = 1
      const ctx = canvas.getContext('2d')!
      colors.forEach((color, x) => {
        if (color) { ctx.fillStyle = color; ctx.fillRect(x, 0, 1, 1) }
      })
      return new File([await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))], name, {type:'image/png'})
    }
    const motion = await asset('motion.png', ['white', 'white', 'white'])
    const appearance = await asset('appearance.png', ['#00ff00'])
    const overlay = await asset('overlay.png', [null, null, '#0000ff'])
    const raw = await asset('raw.png', ['#0000ff', '#0000fe', '#0000ff'])
    const source = await rs.prepareReskinSource(motion, 1, 1, 3)
    const color = await rs.chooseReskinColor([motion, appearance])
    async function pixels(remove: boolean) {
      const { results } = await rs.unpackReskin(raw, [source], 3, 1, overlay, remove ? color : undefined)
      return Array.from(results[0].frames[0].canvas.getContext('2d')!.getImageData(0,0,3,1).data)
    }
    return { color, motionOnly: await rs.chooseReskinColor([motion]), removed: await pixels(true), kept: await pixels(false) }
  })
  expect(result.color).toBe('blue')
  expect(result.motionOnly).toBe('green')
  expect(result.removed).toEqual([0,0,0,0, 0,0,254,255, 0,0,255,255])
  expect(result.kept).toEqual([0,0,255,255, 0,0,254,255, 0,0,255,255])
})
