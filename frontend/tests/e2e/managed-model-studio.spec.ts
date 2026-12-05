import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
})
test('changing the Alibaba workspace starts a separate chat history', async ({ page }) => {
  const requests: { messages: { text: string }[]; workspace: string }[] = []
  await page.route('**/api/studio/chat', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: { text: 'Reply ' + requests.length } })
  })
  await page.getByRole('button', { name: 'Model Chat', exact: true }).click()
  await page.getByRole('radio', { name: 'Alibaba Qwen' }).check()
  await page.getByLabel('Local bridge token').fill('fixture-local-token')
  await page.getByLabel('Alibaba Model Studio API key').fill('fixture-provider-key')
  await page.getByLabel(/workspace ID/i).fill('first')
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('First workspace only')
  await page.getByRole('button', { name: 'Send to Alibaba' }).click()
  await expect(page.getByText('Reply 1', { exact: true })).toBeVisible()
  await page.getByLabel(/workspace ID/i).fill('second')
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Second workspace only')
  await page.getByRole('button', { name: 'Send to Alibaba' }).click()
  await expect(page.getByText('Reply 2', { exact: true })).toBeVisible()
  expect(requests[1].workspace).toBe('second')
  expect(requests[1].messages.map(message => message.text)).toEqual(['Second workspace only'])
})
test('GrsAI uses the selected route and starts fresh when it changes', async ({ page }) => {
  const sent: { provider: string; route: string; model: string; messages: { text: string; images: string[] }[] }[] = []
  await page.route('**/api/studio/chat', route => {
    expect(route.request().headers()['x-grsai-key']).toBe('fixture-grsai')
    expect(route.request().headers()['x-model-studio-key']).toBeUndefined()
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: { text: 'A forest.' } })
  })
  await page.getByRole('button', { name: 'Model Chat', exact: true }).click()
  await page.getByRole('radio', { name: /FrameRonin top-up/ }).check()
  await page.getByLabel('Local bridge token').fill('fixture-bridge')
  await page.getByLabel('FrameRonin top-up / GrsAI key').fill('fixture-grsai')
  await expect(page.getByLabel('Model ID')).toHaveValue('gemini-3.1-pro')
  await page.getByRole('button', { name: 'Write a pixel-art forest scene prompt' }).click()
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await expect(message).toHaveAttribute('maxlength', '20000')
  await message.press('End')
  await message.press('Shift+Enter')
  await message.pressSequentially('With mushrooms.')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  await page.getByLabel('Reference images', { exact: true }).setInputFiles({name: 'forest.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')})
  await expect(page.getByRole('button', { name: 'Remove reference 1' })).toBeVisible()
  await message.press('Enter')
  await expect(page.getByText('A forest.', { exact: true })).toBeVisible()
  expect(sent[0]).toMatchObject({ provider: 'grsai', route: 'domestic', model: 'gemini-3.1-pro' })
  expect(sent[0].messages[0].images[0]).toMatch(/^data:image\/png;base64,/)
  expect(sent[0].messages[0].text).toContain('\nWith mushrooms.')
  await page.getByLabel('GrsAI route').selectOption('global')
  await expect(page.getByText('A forest.', { exact: true })).toHaveCount(0)
  await message.fill('New conversation')
  await message.press('Enter')
  await expect(page.getByText('A forest.', { exact: true })).toBeVisible()
  expect(sent[1]).toMatchObject({route: 'global', messages: [{role:'user',text:'New conversation',images:[]}]})
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('fixture-grsai')
})

test('Ollama vision chat includes the prior reply on a follow-up and keeps credentials in memory', async ({ page }) => {
  const sent: { role: string; text: string; images: string[] }[][] = []
  await page.route('**/api/studio/chat', async (route) => {
    expect(route.request().headers()['x-model-studio-key']).toBeUndefined()
    sent.push(route.request().postDataJSON().messages)
    await route.fulfill({ json: { text: sent.length === 1 ? 'Red frame.' : 'First frame.' } })
  })
  await page.getByText('Model Chat', { exact: true }).first().click()
  await page.getByLabel('Local bridge token').fill('fixture-local-token')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  await page
    .getByLabel('Reference images', { exact: true })
    .setInputFiles({ name: 'ref.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Describe the frame')
  await page.getByRole('button', { name: 'Send to Ollama' }).click()
  await expect(page.getByText('Red frame.', { exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Which frame?')
  await page.getByRole('button', { name: 'Send to Ollama' }).click()
  await expect(page.getByText('First frame.', { exact: true })).toBeVisible()
  expect(sent[1].map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  expect(sent[1][0].images[0]).toMatch(/^data:image\/png;base64,/)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('fixture-local-token')
})
test('Wan submits two frame references once, resumes by task ID and downloads MP4', async ({ page }) => {
  let submissions = 0
  const task = { id: 'wan-test-job-id', status: 'PENDING', code: '' }
  await page.route('**/api/studio/video', async (route) => {
    submissions++
    const body = route.request().postDataJSON()
    expect(body.first).toMatch(/^data:image\/jpeg;base64,/)
    expect(body.last).toMatch(/^data:image\/jpeg;base64,/)
    expect(route.request().headers()['x-model-studio-key']).toBe('fixture-provider-only')
    await route.fulfill({ json: task })
  })
  await page.route('**/api/studio/video/wan-test-job-id/status', (route) =>
    route.fulfill({ json: { ...task, status: 'SUCCEEDED' } }),
  )
  await page.route('**/api/studio/video/wan-test-job-id/download', (route) =>
    route.fulfill({ contentType: 'video/mp4', body: Buffer.from('000000146674797069736f6d', 'hex') }),
  )
  async function open() {
    await page.getByText('Video Generation', { exact: true }).first().click()
    await page.getByLabel('Local bridge token').fill('fixture-local-token')
    await page.getByLabel('Alibaba Model Studio API key').fill('fixture-provider-only')
  }
  await open()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 240
    return c.toDataURL().split(',')[1]
  })
  const file = { name: 'pose.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  await page.getByLabel('First frame', { exact: true }).setInputFiles(file)
  await page.getByLabel('Last frame (optional)', { exact: true }).setInputFiles(file)
  await page.getByLabel('Video prompt').fill('Pan left')
  await page.getByRole('button', { name: 'Submit billable Wan job' }).click()
  await expect(page.getByLabel('Local job history')).toHaveValue(task.id)
  await page.getByRole('button', { name: /Back to Home/i }).click()
  await open()
  await page.getByLabel('Local job history').selectOption(task.id)
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await page.getByRole('button', { name: 'Fetch video result' }).click()
  const result = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download MP4' }).click()
  expect((await result).suggestedFilename()).toBe('wan-wan-test-job-id.mp4')
  expect(submissions).toBe(1)
  const stored = await page.evaluate(() => JSON.stringify(localStorage))
  expect(stored).toContain(task.id)
  for (const secret of ['fixture-provider-only', 'fixture-local-token', 'data:image', 'Pan left'])
    expect(stored).not.toContain(secret)
})

test('independent tabs retain both Beijing text jobs and resume a task missing from history', async ({
  context,
  page,
}) => {
  const second = await context.newPage()
  await second.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await second.goto('/')
  await second.locator('.migration-notice-secondary').click()
  let sequence = 0
  await context.route('**/api/studio/video', (route) =>
    route.fulfill({ json: { id: 'beijing-' + ++sequence, status: 'PENDING', model: 'wanx2.1-t2v-plus' } }),
  )
  await context.route('**/api/studio/video/recovered-task/status', (route) =>
    route.fulfill({ json: { id: 'recovered-task', status: 'RUNNING' } }),
  )
  for (const tab of [page, second]) {
    await tab.getByText('Video Generation', { exact: true }).first().click()
    await tab.getByLabel('Local bridge token').fill('fixture-bridge')
    await tab.getByLabel('Alibaba Model Studio region').selectOption('cn-beijing')
    await tab.getByLabel('Alibaba Model Studio API key').fill('fixture-provider')
    await tab.getByLabel('Video prompt').fill('Slide right')
    await expect(tab.getByText('wanx2.1-t2v-plus', { exact: true })).toBeVisible()
  }
  await Promise.all([page, second].map((tab) => tab.getByRole('button', { name: 'Submit billable Wan job' }).click()))
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('frameronin.wan.jobs.v1') || '[]').length))
    .toBe(2)
  await page.getByLabel('Task ID from this workspace').fill('recovered-task')
  await page.getByRole('button', { name: 'Resume by task ID' }).click()
  await expect(page.getByLabel('Local job history')).toHaveValue('recovered-task')
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('frameronin.wan.jobs.v1') || '[]').length))
    .toBe(3)
})

test('blocks oversized encoded chat history before dispatch', async ({ page }) => {
  let calls = 0
  await page.route('**/api/studio/chat', (route) => {
    calls++
    return route.fulfill({ json: { text: 'unexpected' } })
  })
  const result = await page.evaluate(async () => {
    const path = '/src/lib/modelStudio.ts'
    const { studioRequest, studioBodyLimit }: typeof import('../../src/lib/modelStudio') = await import(path)
    const existingReference = 'x'.repeat(8 * 1024 * 1024)
    const messages = [0, 1, 2, 3].map(() => ({ role: 'user', text: 'follow-up', images: [existingReference] }))
    try {
      await studioRequest(
        'chat',
        { token: 'fixture', apiKey: '', workspace: '', region: 'ap-southeast-1', grsaiKey: '', grsaiRoute: 'domestic' },
        { messages },
        'ollama',
      )
      return ''
    } catch (e) {
      return String(e) + ' ' + studioBodyLimit
    }
  })
  expect(result).toContain('Remove reference images or start a new conversation')
  expect(calls).toBe(0)
})
