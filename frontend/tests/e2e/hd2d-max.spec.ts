import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('checks raster limits before decoding and accepts rotated dimensions', async ({ page }) => {
  await page.goto('/')
  const checks = await page.evaluate(async () => {
    const modulePath = '/src/components/hd2dMax.ts'
    const { validMaxReference, normalizeMaxSheet } = await import(modulePath)
    const canvas = document.createElement('canvas')
    canvas.width = 6
    canvas.height = 13
    const png = (await new Promise<Blob | null>(resolve => canvas.toBlob(resolve)))!
    const makeFile = async (width: number, height: number) => {
      const buffer = await png.arrayBuffer()
      const header = new DataView(buffer)
      header.setUint32(16, width)
      header.setUint32(20, height)
      return new File([buffer], 'fixture.png', { type: 'image/png' })
    }
    let decodes = 0
    const decode = window.createImageBitmap.bind(window)
    window.createImageBitmap = async () => { decodes++; return decode(canvas) }
    try {
      const huge = await makeFile(99999, 99999)
      const hugeReference = await validMaxReference(huge)
      const hugeSheet = await normalizeMaxSheet(huge, 6, 13, false).then(() => true, () => false)
      const rejectedBeforeDecode = decodes === 0
      const mismatch = await validMaxReference(await makeFile(4, 20))
      const rotated = await validMaxReference(await makeFile(13, 6))
      return { hugeReference, hugeSheet, rejectedBeforeDecode, mismatch, rotated }
    } finally { window.createImageBitmap = decode }
  })
  expect(checks).toEqual({ hugeReference: false, hugeSheet: false, rejectedBeforeDecode: true, mismatch: false, rotated: true })
})

test('converts an intact Max+1 source with the selected CLI and exports exact Max+2 cells', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  const fixture = async (width: number, height: number) => Buffer.from(await page.evaluate(([w, h]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#1476ce'
    ctx.fillRect(1, 0, 1, 1)
    return canvas.toDataURL().split(',')[1]
  }, [width, height]), 'base64')
  const original = await fixture(384, 832)
  const small = await fixture(10, 14)
  const reference = page.getByRole('button', { name: /Choose reference image/ }).locator('..').locator('input')
  await reference.setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: small })
  await expect(page.getByText('front.png', { exact: true })).toBeVisible()
  await reference.setInputFiles({ name: 'damaged.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('alert')).toContainText('16 million pixels')
  await expect(page.getByText('front.png', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Remove.*front.png/i }).click()
  const upload = page.getByRole('button', { name: 'Import completed Max+1 PNG' }).locator('..').locator('input')
  const convert = page.getByRole('button', { name: 'Convert Max+1 to Max+2' })
  await upload.setInputFiles({ name: 'wrong.png', mimeType: 'image/png', buffer: small })
  await expect(convert).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('384×832')
  await upload.setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: original })
  await expect(convert).toBeEnabled()
  await page.getByLabel('Character description').fill('Keep the blue scarf')
  await page.getByLabel('Limit exported atlas to 64 colors').check()
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!
    expect(body.toString('latin1')).toContain('name="provider"\r\n\r\nantigravity')
    expect(body.includes(original)).toBeTruthy()
    await route.fulfill({ contentType: 'image/png', body: small })
  })
  await convert.click()
  const dialog = page.getByRole('dialog', { name: 'Generate Max+2 from Max+1' })
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Keep the blue scarf/)
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('hd2d-fixture-token-1234567890abcdef')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(dialog).toBeHidden()
  const rawDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download original generated image' }).click()
  expect(await readFile(await (await rawDownload).path())).toEqual(small)
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download atlas PNG' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('max-plus-2.png')
  const png = await readFile(await file.path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([640, 896])
  const pixels = await page.evaluate(async b64 => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [[63, 0], [64, 0], [127, 63], [128, 0], [64, 64]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, png.toString('base64'))
  expect(pixels).toEqual([[0, 0, 0, 0], [20, 118, 206, 255], [20, 118, 206, 255], [0, 0, 0, 0], [0, 0, 0, 0]])
})

test('local Max cutout detects border colors, protects eye whites and drops isolated noise',async({page})=>{
  await page.goto('/')
  const result=await page.evaluate(async()=>{
    const path='/src/lib/hd2dCutout.ts'
    const {applyHd2dCutout}=await import(path)
    const make=()=>{
      const image=new ImageData(10,10)
      for(let i=0;i<100;i++)image.data.set([0,255,0,255],i*4)
      for(let y=3;y<7;y++)for(let x=3;x<7;x++)image.data.set([100,100,100,255],4*(10*y+x))
      image.data.set([0,255,0,255],4*44)
      image.data.set([255,0,0,255],4*11)
      image.data.set([255,255,0,255],4*18)
      return image
    }
    const settings={background:'#ffffff',autoColor:true,tolerance:8,connected:false,protectColor:'#ffff00',protectEyes:true,speckArea:1}
    const a=make(),b=make()
    const color=applyHd2dCutout(a,settings)
    applyHd2dCutout(b,{...settings,protectEyes:false})
    return {color,edge:a.data[3],eye:a.data[44*4+3],noise:a.data[11*4+3],kept:a.data[18*4+3],removed:b.data[44*4+3]}
  })
  expect(result).toEqual({color:'#00ff00',edge:0,eye:255,noise:0,kept:255,removed:0})
})
