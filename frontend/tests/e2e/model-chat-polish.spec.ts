import { expect, test } from '@playwright/test'
import { formatUsage, IMAGE_ANIMATION_INSTRUCTION, parseChatReply } from '../../src/lib/modelChatReply'

test.describe('Model Chat reply details', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
  })

  test('shows token usage, copies a reply and offers to continue a truncated one', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const sent: { messages: Record<string, unknown>[] }[] = []
    await page.route('**/api/studio/chat', route => {
      sent.push(route.request().postDataJSON())
      return route.fulfill({ json: sent.length === 1
        ? { text: 'Pines and moss', usage: { input: 12, output: 64, total: 76 }, finishReason: 'length', truncated: true }
        : { text: 'and a quiet stream.' } })
    })
    await page.getByRole('button', { name: 'Model Chat', exact: true }).click()
    await page.getByLabel('Local bridge token').fill('fixture-local-token')
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Describe a forest')
    await page.getByRole('button', { name: 'Send to Ollama' }).click()
    await expect(page.getByText('Pines and moss', { exact: true })).toBeVisible()
    await expect(page.getByText('Tokens: 12 in · 64 out · 76 total')).toBeVisible()
    await expect(page.getByText(/stopped at the model’s length limit/)).toBeVisible()

    await page.getByRole('button', { name: 'Copy reply' }).click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Pines and moss')

    await page.getByRole('button', { name: 'Ask to continue' }).click()
    const message = page.getByRole('textbox', { name: 'Message', exact: true })
    await expect(message).toHaveValue('Please continue exactly where your last reply stopped.')
    await page.getByRole('button', { name: 'Send to Ollama' }).click()
    await expect(page.getByText('and a quiet stream.', { exact: true })).toBeVisible()
    expect(sent[1].messages.map(m => Object.keys(m).sort())).toEqual([
      ['images', 'role', 'text'], ['images', 'role', 'text'], ['images', 'role', 'text'],
    ])
    await expect(page.locator('[data-chat-usage]')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Ask to continue' })).toHaveCount(0)
  })

  test('the image animation chip inserts the full structured instruction', async ({ page }) => {
    await page.getByRole('button', { name: 'Model Chat', exact: true }).click()
    await page.getByRole('button', { name: 'Write an animation prompt for my image' }).click()
    const value = await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue()
    expect(value).toBe(IMAGE_ANIMATION_INSTRUCTION.en)
    for (const part of ['1. Read the image', '2. Plan the motion', '3. Camera and background', '4. Keep the character on model', '5. Reply with']) {
      expect(value).toContain(part)
    }
    expect(value.endsWith('The motion I want:')).toBe(true)
  })

  test('a copy failure tells the user to copy by hand', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } })
    })
    await page.reload()
    await page.locator('.migration-notice-secondary').click()
    await page.route('**/api/studio/chat', route => route.fulfill({ json: { text: 'Short reply.' } }))
    await page.getByRole('button', { name: 'Model Chat', exact: true }).click()
    await page.getByLabel('Local bridge token').fill('fixture-local-token')
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Hi')
    await page.getByRole('button', { name: 'Send to Ollama' }).click()
    await expect(page.getByText('Short reply.', { exact: true })).toBeVisible()
    await expect(page.locator('[data-chat-usage]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Copy reply' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Copy failed' })).toBeVisible()
  })
})

test('reply parsing keeps only valid token counts and requires text', () => {
  expect(parseChatReply({ text: 'ok', usage: { input: 3, output: -1, total: 1.5 }, truncated: 'yes' }))
    .toEqual({ text: 'ok', usage: { input: 3 }, truncated: false })
  expect(parseChatReply({ text: 'ok', usage: 'none', truncated: true })).toEqual({ text: 'ok', usage: undefined, truncated: true })
  expect(() => parseChatReply({ text: '  ' })).toThrow('No model reply')
  expect(() => parseChatReply(null)).toThrow('No model reply')
  expect(formatUsage({ output: 1200 }, 'en')).toBe('Tokens: 1,200 out')
  expect(formatUsage({ input: 5, output: 6, total: 11 }, 'zh')).toBe('本次 Token: 输入 5 · 输出 6 · 合计 11')
  for (const lang of ['zh', 'ja'] as const) expect(IMAGE_ANIMATION_INSTRUCTION[lang].split('\n')).toHaveLength(7)
})
