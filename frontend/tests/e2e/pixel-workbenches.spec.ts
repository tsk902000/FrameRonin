import { test, expect } from '@playwright/test'

for (const tool of ['Pixel Alignment', 'Pixel Engine']) {
  test(tool + ' exports the selected grid through RoninPro', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByText('RoninPro', { exact: true }).first().click()
    await page.getByRole('button', { name: new RegExp(tool) }).click()
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = c.height = 64
      const ctx = c.getContext('2d')!
      for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) {
        ctx.fillStyle = ['#f00', '#0f0', '#00f'][(x+y)%3]
        ctx.fillRect(x*8,y*8,8,8)
      }
      return c.toDataURL().split(',')[1]
    })
    await page.locator('input[type=file][accept*=".png"]').first().setInputFiles({
      name: 'grid.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    })
    await page.getByLabel(/Manual grid columns/).check()
    await page.getByRole('spinbutton', {name:'Columns', exact:true}).fill('8')
    await page.getByRole('spinbutton', {name:'Rows', exact:true}).fill('8')
    if (tool === 'Pixel Engine') {
      await page.getByLabel('Color quantize').check()
      await page.getByLabel('Target colors').fill('2')
    }
    await page.getByRole('button', {name:'Run Perfect Pixel'}).click()
    const preview = page.getByRole('img', {name:'Preview', exact:true})
    await expect(preview).toBeVisible()
    const pixels = await preview.evaluate(async (node: HTMLImageElement) => {
      const blob = await (await fetch(node.src)).blob()
      const bitmap = await createImageBitmap(blob)
      const ctx = new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d')!
      ctx.drawImage(bitmap,0,0)
      const { data } = ctx.getImageData(0,0,bitmap.width,bitmap.height)
      const colors = new Set()
      for (let i=0; i<data.length; i+=4) if (data[i+3]) colors.add(data.slice(i,i+3).join(','))
      return [blob.type,bitmap.width,bitmap.height,colors.size,data[3]]
    })
    expect(pixels).toEqual(['image/png',8,8,tool === 'Pixel Engine' ? 2 : 3,0])
    const download = page.waitForEvent('download')
    await page.getByRole('button', {name:/Download/i}).click()
    expect((await download).suggestedFilename()).toBe('grid.png')
    if (tool === 'Pixel Alignment') {
      await page.evaluate(() => {
        const original = HTMLCanvasElement.prototype.toBlob
        HTMLCanvasElement.prototype.toBlob = function(callback, ...args) {
          original.call(this, blob => {
            document.body.dataset.encoding = 'waiting'
            document.addEventListener('resume-test-encoding', () => callback(blob), {once:true})
          }, ...args)
        }
      })
      await page.getByRole('button', {name:'Run Perfect Pixel'}).click()
      await expect(page.locator('body')).toHaveAttribute('data-encoding', 'waiting')
      await page.locator('input[type=file][accept*=".png"]').first().setInputFiles({
        name:'replacement.png', mimeType:'image/png', buffer:Buffer.from(png,'base64'),
      })
      await page.evaluate(() => document.dispatchEvent(new Event('resume-test-encoding')))
      await expect(page.getByRole('button', {name:'Run Perfect Pixel'})).toBeEnabled()
      await expect(preview).toHaveCount(0)
      await expect(page.getByRole('button', {name:'Open in fine editor'})).toHaveCount(0)
    }
    if (tool === 'Pixel Engine') {
      await page.getByRole('button', {name:'Open in fine editor'}).click()
      await expect(page.getByText('grid.png', {exact:true}).first()).toBeVisible()
    }
  })
}
