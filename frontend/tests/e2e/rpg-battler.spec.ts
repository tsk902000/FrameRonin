import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('both battler variants use the MV/MZ motion layout and preserve the source while exporting 54 cells', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  const makeSheet = async (count: number) => Buffer.from(await page.evaluate(n => {
    const canvas = document.createElement('canvas')
    canvas.width = 1152
    canvas.height = 768
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = 'rgb(' + (i + 10) + ',45,90)'
      ctx.fillRect(i % 9 * 128 + 16, Math.floor(i / 9) * 128 + 16, 48, 64)
    }
    return canvas.toDataURL().split(',')[1]
  }, count), 'base64')
  const source = await makeSheet(54)
  for (const variant of ['V3A', 'V3B']) {
    await page.getByRole('button', { name: variant, exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'RPG Maker ' + variant + ' · Side-view battler' })).toBeVisible()
    await page.getByLabel('Character reference (optional)').setInputFiles({ name: 'reference.png', mimeType: 'image/png', buffer: source })
    await page.getByRole('button', { name: 'Generate battler' }).click()
    await expect(page.getByLabel('Image description')).toHaveValue(/Row 6: evade, item, dead/)
    await page.getByRole('dialog', { name: 'RPG Maker ' + variant, exact: true }).getByRole('button', { name: 'Close' }).click()
    await page.getByRole('dialog', { name: /Side-view battler/ }).getByRole('button', { name: 'Close' }).click()
  }
  await page.getByRole('button', { name: 'V3B', exact: true }).click()
  const input = page.getByLabel('Import a sheet')
  await input.setInputFiles({ name: 'source.png', mimeType: 'image/png', buffer: source })
  const png = page.getByRole('link', { name: 'Export PNG' })
  await expect(png).toBeVisible()
  await page.getByLabel('Motion preview',{exact:true}).selectOption({label:'dead'})
  await expect(page.locator('svg[aria-label="dead"]')).toHaveAttribute('viewBox','384 320 64 64')
  await page.getByRole('button',{name:'Play motion'}).click()
  await expect(page.locator('svg[aria-label="dead"]')).not.toHaveAttribute('viewBox','384 320 64 64')
  await page.getByRole('button',{name:'Pause'}).click()
  const download = page.waitForEvent('download')
  await png.click()
  const data = await readFile(await (await download).path())
  expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([576,384])
  const raw = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Original image' }).click()
  expect(await readFile(await (await raw).path())).toEqual(source)
  await input.setInputFiles({ name: 'empty-cell.png', mimeType: 'image/png', buffer: await makeSheet(53) })
  await expect(page.getByRole('alert')).toContainText('Each cell')
  await expect(png).toBeVisible()
  await expect(page.getByRole('link', { name: 'Original image', exact: true })).toHaveAttribute('download', 'source.png')
  await expect(page.getByRole('link', { name: /empty-cell.png/ })).toBeVisible()
  const wide = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 480
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 900, 480)
    ctx.fillStyle = 'blue'
    for (let i = 0; i < 54; i++) ctx.fillRect(i % 9 * 100 + 30, Math.floor(i / 9) * 80 + 20, 40, 40)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await input.setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: wide })
  await expect(page.getByRole('alert')).toContainText('3:2')
  await page.getByRole('button', { name: 'Fit to 9×6 grid' }).click()
  await expect(page.getByRole('link', { name: 'Original image', exact: true })).toHaveAttribute('download', 'wide.png')
  const pixels = await page.getByRole('img', { name: 'Side-view battler' }).evaluate(async img => {
    const image = img as HTMLImageElement
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return [ctx.getImageData(1, 32, 1, 1).data[3], ...ctx.getImageData(32, 32, 1, 1).data]
  })
  expect(pixels).toEqual([0, 0, 0, 255, 255])
})
