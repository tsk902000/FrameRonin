import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('builds a numbered bead chart and counts from the uploaded pixel image', async ({ page }) => {
  // ~18 s alone; the full parallel suite pushes it past the 30 s default.
  test.setTimeout(60000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Pixel image transform & optimize', { exact: true }).first().click()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 8; c.height = 4
    const ctx = c.getContext('2d')!
    for (const [i, color] of ['#ee0000','#0000dc','transparent','#ee0000','#0000dc','#ee0000','rgba(255,0,0,0.25)','#0000dc'].entries()) {
      ctx.fillStyle = color
      ctx.fillRect((i % 4) * 2, Math.floor(i / 4) * 2, 2, 2)
    }
    return c.toDataURL().split(',')[1]
  })
  const input = page.locator('input[type=file][accept*=".png"]').first()
  await input.setInputFiles({ name: 'motif.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('tab', { name: 'Bead pattern' }).click()
  await page.getByLabel('Maximum beads on longest side').fill('4')
  await page.getByRole('button', { name: 'Make bead pattern' }).click()
  await expect(page.getByText('4 × 2 · 6 beads')).toBeVisible()
  await page.getByLabel('Custom palette').check()
  const palette = page.getByLabel('Hex colors in bead ID order')
  await palette.fill('#123oops')
  await page.getByRole('button', { name: 'Make bead pattern' }).click()
  await expect(page.getByRole('alert')).toContainText('unique #RRGGBB')
  await palette.fill('#FF0000, #0000FF')
  await page.getByRole('button', { name: 'Make bead pattern' }).click()
  await expect(page.getByRole('img', { name: 'Bead placement chart' })).toBeVisible()
  async function readDownload(name: string, filename: string) {
    const pending = page.waitForEvent('download')
    await page.getByRole('link', { name }).click()
    const file = await pending
    expect(file.suggestedFilename()).toBe(filename)
    return readFile((await file.path())!, 'utf8')
  }
  const csv = await readDownload('Download bead counts (CSV)', 'motif-beads.csv')
  expect(csv.trim().split(/\r?\n/)).toEqual(['id,hex,count','01,#FF0000,3','02,#0000FF,3'])
  const svg = await readDownload('Download printable SVG', 'motif-beads.svg')
  const chart = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
    const cells = Array.from(doc.querySelectorAll('rect[stroke-width]')).map(rect => rect.getAttribute('fill'))
    const labels = Array.from(doc.querySelectorAll('text[fill]')).map(t => t.textContent)
    return { cells, labels, legend: doc.documentElement.textContent }
  }, svg)
  expect(chart.cells).toEqual(['#FF0000','#0000FF','#FFFFFF','#FF0000','#0000FF','#FF0000','#FFFFFF','#0000FF'])
  expect(chart.labels).toEqual(['01','02','01','02','01','02'])
  expect(chart.legend).toContain('01 · #FF0000 × 3')
  await input.setInputFiles({ name: 'another.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByRole('link', { name: 'Download printable SVG' })).toHaveCount(0)
})
