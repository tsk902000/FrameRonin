import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'

test('Max batch checkpoints each job, resumes pending jobs and retries one failed job', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  async function openBatch() {
    await page.goto('/')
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
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const raw = route.request().postDataBuffer()!.toString('utf8')
    expect(raw).toContain('name="provider"\r\n\r\nantigravity')
    expect(raw).toMatch(/max-plus-[12]-guide\.png/)
    const promptMatch = raw.match(/name="prompt"\r\n\r\n([\s\S]*?)\r\n--/)
    calls.push(promptMatch?.[1] ?? raw)
    if (calls.length === 2) await route.fulfill({ status: 503, json: { detail: 'CLI unavailable' } })
    else await route.fulfill({ contentType: 'image/png', body: png })
  })
  await panel.getByLabel('Named characters').fill('Scout | green cloak\nSmith | black apron')
  await panel.getByRole('checkbox', { name: 'Max+2', exact: true }).press('Space')
  await expect(panel.getByRole('checkbox', { name: 'Max+2', exact: true })).toBeChecked()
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
  const rawDownload = page.waitForEvent('download')
  await panel.getByRole('button', { name: '001-Scout-max1-raw.png' }).click()
  expect(await readFile((await (await rawDownload).path())!)).toEqual(png)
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
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  const bytes = Buffer.from(await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]), 'base64')
  let requests = 0
  await page.route('**/api/image-agents/generate-with-reference', route => {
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

test('routes reference-only characters and Max+1 conversions to independent jobs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  await panel.getByLabel('Named characters').fill('Scout |\nSmith |')
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByText('Scout · Character settings', { exact: true }).click()
  const scout = panel.locator('details').filter({ hasText: 'Scout · Character settings' })
  await scout.getByLabel('Use separate reference views').check()
  await scout.getByLabel('Side', { exact: true }).setInputFiles({ name: 'side.png', mimeType: 'image/png', buffer: png })
  await scout.getByLabel('No weapons').uncheck()
  await page.getByText('Smith · Character settings', { exact: true }).click()
  const smith = panel.locator('details').filter({ hasText: 'Smith · Character settings' })
  await smith.getByLabel('Import completed Max+1 PNG').setInputFiles({ name: 'source.png', mimeType: 'image/png', buffer: png })
  const calls: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    calls.push(route.request().postDataBuffer()!.toString('latin1'))
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  await expect(panel.getByRole('button', { name: '002-Smith-max2.png' })).toBeVisible()
  expect(calls).toHaveLength(2)
  expect(calls[0]).toContain('side.png')
  expect(calls[0]).toContain('Reference 1: side view')
  expect(calls[0]).toContain('Preserve requested weapons')
  expect(calls[1]).toContain('source.png')
  expect(calls[1]).toContain('Convert the attached complete Max+1')
  expect(calls[1]).not.toContain('side.png')
})

test('adds rows that each draw their own random character and sends them per job', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('frameronin_lang', 'en')
    localStorage.setItem('frameronin.randomCharacterDesign', JSON.stringify({ values: {}, included: ['occupation', 'hairColor'], locked: [], regular: true }))
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Max+1 (384×832)', { exact: true }).last().click()
  await page.getByText('Max batch generation', { exact: true }).click()
  const panel = page.locator('details').filter({ has: page.getByText('Max batch generation', { exact: true }) })
  await panel.getByLabel('Named characters').fill('Random character 1 | kept description')
  await panel.getByLabel('Random characters').fill('2')
  await panel.getByRole('button', { name: 'Add random characters' }).click()
  const rows = (await panel.getByLabel('Named characters').inputValue()).split('\n')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toBe('Random character 1 | kept description')
  expect(rows[1]).toMatch(/^Random character 2 \| Occupation: .+; Hair colour: .+$/)
  expect(rows[2]).toMatch(/^Random character 3 \| Occupation: .+; Hair colour: .+$/)
  await expect(panel.getByText('Jobs · 3')).toBeVisible()

  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const prompts: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const raw = route.request().postDataBuffer()!.toString('utf8')
    const promptMatch = raw.match(/name="prompt"\r\n\r\n([\s\S]*?)\r\n--/)
    prompts.push(promptMatch?.[1] ?? raw)
    await route.fulfill({ contentType: 'image/png', body: png })
  })
  await panel.getByLabel('Local connection token').fill('fixture-token')
  await panel.getByRole('button', { name: 'Run batch' }).click()
  await expect(panel.getByRole('button', { name: '003-Random character 3-max1.png' })).toBeVisible()
  expect(prompts).toHaveLength(3)
  rows.forEach((row, index) => expect(prompts[index]).toContain(`Character: ${row.replace(' | ', '. ')}`))
})
