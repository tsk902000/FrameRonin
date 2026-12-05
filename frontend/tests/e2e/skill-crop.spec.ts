import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('Simple crop preserves original pixels between transparent padding and trimmed edges', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Simple crop', exact: true }).click()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 3
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 4, 3)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(3, 0, 1, 3)
    return c.toDataURL().split(',')[1]
  })
  await page.locator('main input[type=file]').first().setInputFiles({name:'source.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')})
  for (const [edge, value] of [['Left','-2'], ['Right','1'], ['Top','-1']]) {
    const input = page.getByRole('spinbutton', {name:edge,exact:true})
    await input.fill(value)
    await input.press('Tab')
  }
  await page.getByRole('button', {name:/Apply & preview$/}).click()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', {name:/\bDownload$/}).click()
  const saved = await readFile((await (await saving).path())!)
  const pixels = await page.evaluate(async data => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')!
    ctx.drawImage(img,0,0)
    img.close()
    const pixel = (x:number,y:number) => [...ctx.getImageData(x,y,1,1).data]
    return [c.width,c.height,pixel(0,1),pixel(2,0),pixel(2,1),pixel(4,3)]
  }, saved.toString('base64'))
  expect(pixels).toEqual([5,4,[0,0,0,0],[0,0,0,0],[255,0,0,255],[255,0,0,255]])
})
