import { expect, test } from '@playwright/test'

test('concurrent history writes keep twenty local results with explicit metadata', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/agentImage/history.ts'
    const history: typeof import('../../src/agentImage/history') = await import(modulePath)
    const saved = await Promise.all(Array.from({ length: 24 }, (_, index) =>
      history.recordGeneratedImage('codex', new Blob([String(index)], { type: 'image/png' })),
    ))
    const entries = await history.listGeneratedImages()
    return {
      saved,
      count: entries.length,
      ids: new Set(entries.map((item) => item.id)).size,
      keys: Object.keys(entries[0]).sort(),
      payloads: await Promise.all(entries.map((item) => item.png.text())),
    }
  })
  expect(result.saved).toEqual(Array(24).fill(true))
  expect(result.count).toBe(20)
  expect(result.ids).toBe(20)
  expect(result.keys).toEqual(['createdAt', 'filename', 'id', 'png', 'provider'])
  expect(new Set(result.payloads).size).toBe(20)
})

test('storage failures leave the generated payload readable', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Disabled', 'SecurityError') } })
    const modulePath = '/src/agentImage/history.ts'
    const history: typeof import('../../src/agentImage/history') = await import(modulePath)
    const png = new Blob(['generated image'], { type: 'image/png' })
    return [await history.recordGeneratedImage('claude', png), await png.text()]
  })
  expect(result).toEqual([false, 'generated image'])
})
