import { expect, test, type Page } from '@playwright/test'

async function fixturePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 6
    canvas.height = 8
    canvas.getContext('2d')!.fillRect(0, 0, 6, 8)
    return canvas.toDataURL().split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

test('a character on stage opens a close-up with download, stash and remove', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/tool/sceneDraw')
  const png = await fixturePng(page)
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: png }))
  await page.getByLabel('Characters per batch').fill('1')
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate characters (1)' }).click()
  await expect(page.getByTestId('stage-count')).toHaveText('On stage 1/10')
  await expect(page.getByText('Records are shared with Starter Character.')).toBeVisible()

  await page.getByTestId('scene-stage').getByRole('button', { name: 'Enlarge character' }).click()
  const dialog = page.getByRole('dialog', { name: 'Character close-up' })
  await expect(dialog.getByTestId('scene-character-preview')).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download PNG' }).click()
  expect((await download).suggestedFilename()).toMatch(/^scene-character-[0-9a-f]{8}\.png$/)
  await dialog.getByRole('button', { name: 'Stash character' }).click()
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('spritebook_stash') ?? '[]').length)).toBe(1)
  await dialog.getByRole('button', { name: 'Remove from scene' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('stage-count')).toHaveText('On stage 0/10')
  await expect(page.getByRole('heading', { name: 'Tavern records (1)' })).toBeVisible()

  // The draw is kept in the shared record store, so Starter Character lists it too.
  await page.goto('/starter-character')
  await page.getByText(/Generation records \(1\)/).click()
  await expect(page.getByRole('listitem', { name: /^Scene Character Draw · / })).toBeVisible()
})

test('Starter Character records can be put on the scene stage', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/')
  const png = await fixturePng(page)
  await page.evaluate(async encoded => {
    const path = '/src/lib/starterRecords.ts'
    const { starterRecords }: typeof import('../../src/lib/starterRecords') = await import(path)
    const blob = await (await fetch('data:image/png;base64,' + encoded)).blob()
    await starterRecords.put({
      id: 'starter-fixture', createdAt: Date.now(), templateId: 'fixed-height', description: 'A starter knight', height: 64,
      raw: blob, rawName: 'raw.png', outputs: [{ blob, name: 'knight', width: 6, height: 8 }],
    })
  }, png.toString('base64'))
  await page.goto('/tool/sceneDraw')
  await expect(page.getByRole('heading', { name: 'Tavern records (1)' })).toBeVisible()
  await expect(page.getByText('A starter knight')).toBeVisible()
  await page.getByRole('button', { name: 'Add to scene' }).click()
  await expect(page.getByTestId('stage-count')).toHaveText('On stage 1/10')
})

test('scene draws keep their own store, so a large batch never evicts Starter records', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/')
  const png = await fixturePng(page)
  // 64 mixed records: when scene draws shared the Starter store (at most 60 records), the oldest Starter record was evicted.
  const kept = await page.evaluate(async encoded => {
    const starterPath = '/src/lib/starterRecords.ts'
    const scenePath = '/src/lib/sceneCharacterRecords.ts'
    const { starterRecords }: typeof import('../../src/lib/starterRecords') = await import(starterPath)
    const { saveSceneDraw }: typeof import('../../src/lib/sceneCharacterRecords') = await import(scenePath)
    const blob = await (await fetch('data:image/png;base64,' + encoded)).blob()
    const start = Date.now()
    for (let i = 0; i < 64; i++) {
      if (i % 20 === 0) {
        await starterRecords.put({
          id: `starter-${i}`, createdAt: start + i, templateId: 'fixed-height', description: `Starter knight ${i}`, height: 64,
          raw: blob, rawName: 'raw.png', outputs: [{ blob, name: 'knight', width: 6, height: 8 }],
        })
      } else {
        await saveSceneDraw({ id: `scene-${i}`, createdAt: start + i, description: `Scene traveller ${i}`, provider: 'codex', style: 'sprite', image: blob })
      }
    }
    return (await starterRecords.list()).map(record => record.id)
  }, png.toString('base64'))
  expect(kept).toEqual(['starter-60', 'starter-40', 'starter-20', 'starter-0'])

  await page.goto('/starter-character')
  await page.getByText(/Generation records \(64\)/).click()
  await expect(page.getByRole('listitem', { name: /^Scene Character Draw · / })).toHaveCount(60)
  await expect(page.getByText('Starter knight 0', { exact: true })).toBeVisible()

  await page.goto('/tool/sceneDraw')
  await expect(page.getByRole('heading', { name: 'Tavern records (64)' })).toBeVisible()
  await expect(page.getByText('Starter knight 0', { exact: true })).toBeVisible()
})
