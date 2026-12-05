import { expect, test } from '@playwright/test'

test('GrsAI video selects Agnes, sends a frame with its separate key and resumes a completed job', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Video Generation', exact: true }).click()
  await page.getByLabel('Video provider').selectOption('grsai')
  await page.getByLabel('Local bridge token').fill('example-local')
  await page.getByLabel('GrsAI route').selectOption('global')
  await page.getByLabel(/GrsAI key/i).fill('example-grsai')
  await page.getByLabel('Video model').selectOption('agnes-video-2.5')
  await page.getByLabel('Reference mode').selectOption('frames')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  await page
    .getByLabel('First frame', { exact: true })
    .setInputFiles({ name: 'pose.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Resolution').selectOption('2k')
  await page.getByLabel('Video prompt').fill('Step forward')
  let submitted = 0
  await page.route('**/api/studio/grsai-video', (route) => {
    submitted++
    expect(route.request().postDataJSON()).toEqual({
      route: 'global',
      prompt: 'Step forward',
      model: 'agnes-video-2.5',
      duration: 5,
      resolution: '2k',
      aspectRatio: '16:9',
      firstFrame: 'data:image/png;base64,' + png,
    })
    expect(route.request().headers()['x-grsai-key']).toBe('example-grsai')
    expect(route.request().headers()['x-model-studio-key']).toBeUndefined()
    return route.fulfill({ json: { id: 'agnes-job', status: 'RUNNING' } })
  })
  await page.route('**/api/studio/grsai-video/agnes-job/status', (route) =>
    route.fulfill({ json: { id: 'agnes-job', status: 'SUCCEEDED' } }),
  )
  await page.route('**/api/studio/grsai-video/agnes-job/download', (route) =>
    route.fulfill({ contentType: 'video/mp4', body: Buffer.from('000000146674797069736f6d', 'hex') }),
  )
  await page.getByRole('button', { name: 'Submit billable GrsAI job' }).click()
  await expect(page.getByLabel('Local job history')).toHaveValue('agnes-job')
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await page.getByRole('button', { name: 'Fetch video result' }).click()
  await expect(page.getByRole('link', { name: 'Download MP4' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open in Video to Frames' })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('example-grsai')
  expect(submitted).toBe(1)
})
