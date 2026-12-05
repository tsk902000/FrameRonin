import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'

test('Max batch checkpoints each job, resumes pending jobs and retries one failed job', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  async function openBatch() {
    await page.goto('/')
    const dismiss = page.locator('.migration-notice-secondary')
    if (await dismiss.isVisible()) await dismiss.click()
    await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
    await page.getByLabel('Layout', { exact: true }).click()
    await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
    await page.getByText('Max batch generation', { exact: true }).click()
  }
  await openBatch()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 10
    canvas.height = 14
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const calls: string[] = []
  await page.route('**/api/image-agents/generate', async route => {
    const { prompt, provider } = route.request().postDataJSON()
    expect(provider).toBe('antigravity')
    calls.push(prompt)
    if (calls.length === 2) await route.fulfill({ status: 503, json: { detail: 'CLI unavailable' } })
    else await route.fulfill({ contentType: 'image/png', body: png })
  })
  await panel.getByLabel('Named characters').fill('Scout | green cloak\nSmith | black apron')
  await panel.getByLabel('Max+2').press('Space')
  await expect(panel.getByLabel('Max+2')).toBeChecked()
  await panel.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await expect(panel.getByText('Jobs · 4')).toBeVisible()
  await panel.getByRole('button', { name: 'Run batch' }).click()
  await expect(panel.getByText('CLI unavailable')).toBeVisible()
  expect(calls).toHaveLength(2)
  await openBatch()
  await expect(panel.getByRole('button', { name: '001-Scout-max1.png' })).toBeVisible()
  expect(calls).toHaveLength(2)
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run pending jobs' }).click()
  await expect(panel.getByRole('button', { name: '004-Smith-max2.png' })).toBeVisible()
  await panel.getByRole('button', { name: 'Retry this job' }).click()
  await expect(panel.getByRole('button', { name: '002-Scout-max2.png' })).toBeVisible()
  expect(calls).toHaveLength(5)
  expect(calls[4]).toBe(calls[1])
  const downloaded = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download completed sheets (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile((await (await downloaded).path())!))
  expect(Object.keys(zip.files)).toHaveLength(4)
  for (const [name, entry] of Object.entries(zip.files)) {
    const buffer = await entry.async('nodebuffer')
    expect([buffer.readUInt32BE(16), buffer.readUInt32BE(20)]).toEqual(name.endsWith('max1.png') ? [384, 832] : [640, 896])
  }
})

test('keeps an unsaved completed sheet downloadable until its checkpoint can be retried', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('frameronin_lang', 'en')
    let fail = true
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (fail && this.name === 'plans' && value.jobs.some((job: { status: string }) => job.status === 'done')) {
        this.transaction.abort()
        fail = false
      }
      return request
    }
  })
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const bytes = Buffer.from(await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]), 'base64')
  let requests = 0
  await page.route('**/api/image-agents/generate', route => {
    requests++
    return route.fulfill({ contentType: 'image/png', body: bytes })
  })
  await panel.getByLabel('Named characters').fill('Scout | green cloak\nSmith | black apron')
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  await expect(panel.getByText(/Could not save batch progress/)).toBeVisible()
  const resume = panel.getByRole('button', { name: 'Run pending jobs' })
  await expect(resume).toBeDisabled()
  const download = page.waitForEvent('download')
  await panel.getByRole('button', { name: '001-Scout-max1.png' }).click()
  expect((await download).suggestedFilename()).toBe('001-Scout-max1.png')
  await panel.getByRole('button', { name: 'Retry saving progress' }).click()
  await expect(resume).toBeEnabled()
  expect(requests).toBe(1)
  await resume.click()
  await expect(panel.getByRole('button', { name: '002-Smith-max1.png' })).toBeVisible()
  expect(requests).toBe(2)
})
