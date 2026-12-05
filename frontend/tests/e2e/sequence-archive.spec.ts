import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function download(page: Page, button: Locator) {
  const saving = page.waitForEvent('download')
  await button.click()
  return readFile(await (await saving).path())
}

test('reopens the named current variant with its original, selected frames, timing, and prompt history', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  async function enter() {
    await page.goto('/')
    const notice = page.locator('.migration-notice-secondary')
    if (await notice.isVisible()) await notice.click()
    await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  }
  await enter()
  const prompt = 'Lantern swinging in the wind'
  await page.getByLabel('Motion', { exact: true }).fill(prompt)
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const art = await page.evaluate(() => ['red', 'blue'].map(color => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 4
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 8, 4)
    ctx.fillStyle = 'white'
    ctx.fillRect(2, 0, 2, 1)
    return c.toDataURL().split(',')[1]
  }))
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles(art.map((data, i) => ({
    name: 'lantern-' + i + '.png', buffer: Buffer.from(data, 'base64'), mimeType: 'image/png',
  })))
  await expect(page.getByLabel('Result variant')).toContainText('lantern-1.png')
  const frame = page.getByRole('spinbutton', { name: 'Frame', exact: true })
  await frame.fill('2')
  await page.getByRole('button', { name: 'Move earlier' }).click()
  await page.getByRole('spinbutton', { name: 'Duration (ms)' }).fill('270')
  await frame.fill('4')
  await page.getByRole('button', { name: 'Remove frame' }).click()
  await page.getByLabel('Export columns').fill('3')
  const zipButton = page.getByRole('button', { name: 'Download frames and timing (ZIP)' })
  const before = await JSZip.loadAsync(await download(page, zipButton))
  await page.getByLabel('Archive name').fill('Swing edit')
  await page.getByRole('button', { name: 'Archive current result' }).click()
  await expect(page.getByRole('list', { name: 'Archived results' })).toContainText('Swing edit')
  await enter()
  // Generating saved the prompt in the prompt library, the single prompt history UI.
  await page.getByText(/^Prompt library \(\d+\)$/).click()
  await page.getByRole('list', { name: 'Prompt library' }).getByRole('button', { name: 'Use prompt: ' + prompt }).click()
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue(prompt)
  await page.getByLabel('Motion', { exact: true }).fill('Another motion')
  await page.getByRole('button', { name: 'Open Swing edit' }).click()
  await expect(frame).toHaveValue('4')
  await expect(page.getByLabel('Export columns')).toHaveValue('3')
  await expect(page.getByLabel('Motion', { exact: true })).toHaveValue(prompt)
  expect(await download(page, page.getByRole('link', { name: 'Download original sheet' }))).toEqual(Buffer.from(art[1], 'base64'))
  const after = await JSZip.loadAsync(await download(page, zipButton))
  const meta = JSON.parse(await after.file('sequence.json')!.async('string'))
  expect(meta.frames).toHaveLength(7)
  expect(meta.frames[0].durationMs).toBe(270)
  expect(meta.columns).toBe(3)
  expect(Object.keys(after.files)).toEqual(Object.keys(before.files))
  for (const file of Object.keys(before.files)) {
    expect(await after.file(file)!.async('nodebuffer')).toEqual(await before.file(file)!.async('nodebuffer'))
  }
})

test('browses, searches, sorts and pages archived results, backs them up, clears the cache and re-imports without duplicates', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const sheet = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 8
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'teal'
    ctx.fillRect(0, 0, 16, 8)
    return c.toDataURL().split(',')[1]
  })
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'cycle.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') })
  const motion = page.getByLabel('Motion', { exact: true })
  for (const [name, prompt] of [['Alpha walk', 'calm walk cycle'], ['Beta jump', 'high jump with landing']]) {
    await motion.fill(prompt)
    await page.getByLabel('Archive name').fill(name)
    await page.getByRole('button', { name: 'Archive current result' }).click()
    await expect(page.getByRole('button', { name: 'Open ' + name })).toBeVisible()
  }
  const list = page.getByRole('list', { name: 'Archived results' })
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list.getByRole('listitem').first()).toContainText('Beta jump')
  await page.getByText('Oldest first', { exact: true }).click()
  await expect(list.getByRole('listitem').first()).toContainText('Alpha walk')
  await page.getByRole('searchbox', { name: 'Search archived results' }).fill('landing')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list).toContainText('Beta jump')
  await page.getByRole('searchbox', { name: 'Search archived results' }).fill('nothing like this')
  await expect(page.getByText('No matching results')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search archived results' }).fill('')
  await page.getByRole('button', { name: 'Details Beta jump' }).click()
  const details = page.getByTestId('archive-details')
  await expect(details).toContainText('high jump with landing')
  await expect(details).toContainText('4 × 2 grid · 8 frames')
  await expect(details.getByRole('img', { name: 'Original sheet' })).toBeVisible()
  await details.getByRole('button', { name: 'Back to all results' }).click()

  const backup = await JSZip.loadAsync(await download(page, page.getByRole('button', { name: 'Export locally' })))
  const manifest = JSON.parse(await backup.file('manifest.json')!.async('string'))
  // Version 2 adds saved references and the pose canvas; version 1 backups still import (checked below).
  expect(manifest).toMatchObject({ format: 'frameronin-sequence-archive', version: 2 })
  expect(manifest.entries.map((entry: { name: string }) => entry.name).sort()).toEqual(['Alpha walk', 'Beta jump'])
  expect(backup.file(manifest.entries[0].original)).toBeTruthy()
  const backupBytes = await backup.generateAsync({ type: 'nodebuffer' })

  // The edited motion is auto-saved to the prompt library; clearing the module cache empties it too.
  await expect(page.getByText('Prompt library (1)', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Clear module cache' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear cache' }).click()
  await expect(page.getByText('No archived results')).toBeVisible()
  await expect(page.getByText('Prompt library (0)', { exact: true })).toBeVisible()

  const importInput = page.getByLabel('Import locally')
  await importInput.setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: backupBytes })
  await expect(page.getByText('Imported 2 results; skipped 0 duplicates.')).toBeVisible()
  await importInput.setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: backupBytes })
  await expect(page.getByText('Imported 0 results; skipped 2 duplicates.')).toBeVisible()
  await expect(page.getByText('Imported 0 results; skipped 2 duplicates.')).toHaveCount(0)
  const legacy = await JSZip.loadAsync(backupBytes)
  const legacyManifest = JSON.parse(await legacy.file('manifest.json')!.async('string'))
  const legacyEntries = legacyManifest.entries.map((entry: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'pose' && key !== 'references')))
  legacy.file('manifest.json', JSON.stringify({ ...legacyManifest, version: 1, entries: legacyEntries }))
  await importInput.setInputFiles({ name: 'legacy.zip', mimeType: 'application/zip', buffer: await legacy.generateAsync({ type: 'nodebuffer' }) })
  await expect(page.getByText('Imported 0 results; skipped 2 duplicates.')).toBeVisible()

  const evil = await JSZip.loadAsync(backupBytes)
  const evilManifest = JSON.parse(await evil.file('manifest.json')!.async('string'))
  evilManifest.entries[0].original = '../../outside.png'
  evil.file('manifest.json', JSON.stringify(evilManifest))
  await importInput.setInputFiles({ name: 'evil.zip', mimeType: 'application/zip', buffer: await evil.generateAsync({ type: 'nodebuffer' }) })
  // The path-traversal entry is skipped and counted; the other entry is still checked (here: a duplicate).
  await expect(page.getByText('Imported 0 results; skipped 1 duplicates. Skipped 1 invalid entries.')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(2)

  const many = await JSZip.loadAsync(backupBytes)
  const base = manifest.entries[0]
  many.file('manifest.json', JSON.stringify({ ...manifest, entries: Array.from({ length: 7 }, (_, i) => ({ ...base, name: `Pose ${i + 1}`, description: `pose ${i + 1}`, createdAt: 1_000 + i })) }))
  await importInput.setInputFiles({ name: 'many.zip', mimeType: 'application/zip', buffer: await many.generateAsync({ type: 'nodebuffer' }) })
  await expect(page.getByText('Imported 7 results; skipped 0 duplicates.')).toBeVisible()
  await expect(page.getByText('9 results', { exact: true })).toBeVisible()
  await expect(page.getByText('Page 1 / 2')).toBeVisible()
  await expect(list.getByRole('listitem').first()).toContainText('Pose 1')
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('Page 2 / 2')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: 'Delete Pose 7' }).click()
  await expect(list.getByRole('listitem')).toHaveCount(2)

  // Layouts and timings the app itself can archive (hosted 128 × 2, fractional delays) import; a bad loop
  // range and a zip-bomb image are skipped without aborting the rest of the backup.
  const mixed = await JSZip.loadAsync(backupBytes)
  const wide = { ...base, name: 'Wide hosted', description: 'wide hosted', columns: 128, rows: 2,
    frames: [{ sourceIndex: 0, delay: 83.5 }, { sourceIndex: 255, delay: 5 }], view: { index: 1, columns: 2, loop: { start: 0, end: 1, count: 2 } } }
  const badLoop = { ...base, name: 'Bad loop', description: 'bad loop', view: { ...base.view, loop: { start: 3, end: 1, count: 2 } } }
  const bomb = { ...base, name: 'Bomb', description: 'bomb', original: 'entries/9/original.png' }
  mixed.file('entries/9/original.png', Buffer.alloc(65 * 1024 * 1024), { compression: 'DEFLATE' })
  mixed.file('manifest.json', JSON.stringify({ ...manifest, entries: [wide, badLoop, bomb] }))
  const mixedBytes = await mixed.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  expect(mixedBytes.length).toBeLessThan(2 * 1024 * 1024)
  await importInput.setInputFiles({ name: 'mixed.zip', mimeType: 'application/zip', buffer: mixedBytes })
  await expect(page.getByText('Imported 1 results; skipped 0 duplicates. Skipped 2 invalid entries.')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search archived results' }).fill('wide hosted')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'Details Wide hosted' }).click()
  await expect(page.getByTestId('archive-details')).toContainText('128 × 2 grid · 2 frames')
})
