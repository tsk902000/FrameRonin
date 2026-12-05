import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

test('Free Sequence applies local AI per native frame and retains the original atlas', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.route('**/api/local-matte', route => route.request().method() === 'GET'
    ? (process.env.FRAMERONIN_TEST_REAL_MATTE === '1' ? route.continue() : route.fulfill({json:{ready:true,model:'u2netp'}}))
    : route.fallback())
  await page.getByRole('button',{name:'Free Sequence', exact:true}).click()
  const source = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 96
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,160,96)
    ctx.fillStyle = 'red'
    for (let i = 0; i < 8; i++) {
      ctx.beginPath()
      ctx.ellipse(20 + (i % 4) * 40, 24 + Math.floor(i / 4) * 48, 14, 18, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    return canvas.toDataURL().split(',')[1]
  })
  const dimensions: number[][] = []
  // Set FRAMERONIN_TEST_REAL_MATTE=1 when Vite proxies a local API with the checkpoint installed.
  const real = process.env.FRAMERONIN_TEST_REAL_MATTE === '1'
  await page.route('**/api/local-matte', async route => {
    if (route.request().method() === 'GET') return route.fallback()
    const body = route.request().postDataBuffer()!
    dimensions.push([body.readUInt32BE(16),body.readUInt32BE(20)])
    if (real) await route.continue()
    else await route.fulfill({contentType:'image/png',body})
  })
  await page.getByLabel('Local AI · U²-Net small').check()
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({
    name:'red.png', mimeType:'image/png', buffer:Buffer.from(source,'base64'),
  })
  await expect(page.getByText('Download original sheet')).toBeVisible({timeout:45_000})
  expect(dimensions).toEqual(Array(8).fill([40,48]))
  const raw = page.waitForEvent('download')
  await page.getByText('Download original sheet').click()
  expect(await readFile(await (await raw).path())).toEqual(Buffer.from(source,'base64'))
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'Download frames and timing (ZIP)'}).click()
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()))
  const timing = JSON.parse(await zip.file('sequence.json')!.async('text'))
  expect(timing.frames.map((frame:{durationMs:number})=>frame.durationMs)).toEqual(Array(8).fill(100))
  if (real) {
    const png = await zip.file('frame_0001.png')!.async('base64')
    const alpha = await page.evaluate(async encoded => {
      const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(img,0,0)
      img.close()
      return [ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(20,24,1,1).data[3]]
    }, png)
    expect(alpha[0]).toBeLessThan(20)
    expect(alpha[1]).toBeGreaterThan(200)
  }
})

test('Free Sequence explains native setup and can recheck after installing', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  let status = 403
  let ready = false
  await page.route('**/api/local-matte', route =>
    route.fulfill({status,json:{ready,model:'u2netp'}}))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Free Sequence',exact:true}).click()
  const choice = page.getByLabel('Local AI · U²-Net small')
  await expect(choice).toBeDisabled()
  await expect(page.getByText(/Use the native API and Vite/)).toBeVisible()
  status = 200
  await page.getByRole('button',{name:'Check again'}).click()
  await expect(page.getByText(/native API’s Python environment/)).toBeVisible()
  await expect(choice).toBeDisabled()
  ready = true
  await page.getByRole('button',{name:'Check again'}).click()
  await expect(choice).toBeEnabled()
  await expect(choice).not.toBeChecked()
})
