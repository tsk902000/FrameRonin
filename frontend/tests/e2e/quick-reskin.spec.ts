import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

test('preflights every source, packs three appearance views, and restores individual grids and GIF timing', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', {name: 'Quick Reskin', exact: true}).click()
  const gif = Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7', 'base64')
  const png = async (width: number, height: number) => Buffer.from(await page.evaluate(([w,h]) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c.toDataURL().split(',')[1]
  }, [width,height]), 'base64')
  const choose = page.locator('input[type=file][multiple]')
  const still = {name: 'still.png', mimeType: 'image/png', buffer: await png(8,8)}
  await choose.setInputFiles([still, {name:'walk.gif', mimeType:'image/gif', buffer:gif}])
  await expect(page.getByText('walk.gif', {exact:true})).toBeVisible()
  const oversized = Buffer.from(gif)
  oversized.writeUInt16LE(65,6)
  await choose.setInputFiles({name:'logical.gif',mimeType:'image/gif',buffer:oversized})
  await expect(page.getByRole('alert')).toContainText('65 × 4')
  await choose.setInputFiles({...still, buffer: await png(9,8)})
  await expect(page.getByRole('alert')).toContainText('2.25 × 4')
  for (const role of ['Front','Back','Side']) {
    await page.getByLabel('Choose an appearance reference · ' + role).setInputFiles({...still, name:role + '.png'})
    await expect(page.getByText(role + '.png', {exact:false})).toBeVisible()
  }
  await page.getByLabel('Replacement appearance').fill('Winter coat')
  await page.getByRole('button', {name:'Generate sheet'}).click()
  const dialog = page.getByRole('dialog', {name:'Quick Reskin'})
  await expect(dialog.locator('textarea')).toHaveValue(/front appearance on the left and back appearance on the right[\s\S]+side appearance[\s\S]+y=8/)
  await page.route('**/api/image-agents', route => route.fulfill({json:{codex:true, antigravity:true, claude:true}}))
  let output = await png(16,24)
  await page.route('**/api/image-agents/generate-with-reference', route => {
    expect(route.request().postDataBuffer()!.toString('latin1').match(/filename="/g)).toHaveLength(3)
    return route.fulfill({contentType:'image/png', body:output})
  })
  await dialog.getByLabel('Local connection token').fill('sequence-fixture-token-0123456789')
  await dialog.getByRole('button',{name:'Connect',exact:true}).click()
  await dialog.getByRole('button',{name:'Generate image',exact:true}).click()
  await dialog.getByRole('button',{name:'Use in this tool',exact:true}).click()
  await expect(page.getByText(/nearest-neighbor sampling/)).toContainText('16 × 24 → 8 × 12')
  const result = page.locator('section').filter({has:page.getByRole('heading',{name:'walk.gif',exact:true})}).last()
  const download = page.waitForEvent('download')
  await result.getByRole('button',{name:'Download frames and timing (ZIP)'}).click()
  const zip = await JSZip.loadAsync(await readFile((await (await download).path())!))
  expect(JSON.parse(await zip.file('sequence.json')!.async('text'))).toMatchObject({columns:2,rows:1,frames:[{durationMs:80},{durationMs:190}]})
  const atlas = await zip.file('sequence.png')!.async('nodebuffer')
  expect([atlas.readUInt32BE(16),atlas.readUInt32BE(20)]).toEqual([8,4])
  await result.getByRole('button', { name: 'Remove frame' }).click()
  await result.getByLabel('Duration (ms)', { exact: true }).fill('270')
  await result.getByLabel('Duration (ms)', { exact: true }).press('Tab')
  const editedDownload = page.waitForEvent('download')
  await result.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const edited = await JSZip.loadAsync(await readFile(await (await editedDownload).path()))
  expect(JSON.parse(await edited.file('sequence.json')!.async('string')).frames).toEqual([{file:'frame_0001.png',durationMs:270}])
  output = await png(12,12)
  await page.getByRole('button',{name:'Generate sheet'}).click()
  await dialog.getByRole('button',{name:'Generate image',exact:true}).click()
  await dialog.getByRole('button',{name:'Use in this tool',exact:true}).click()
  await expect(dialog.getByText(/Aspect ratio: 12 × 12/)).toBeVisible()
  await dialog.getByRole('button',{name:'Close',exact:true}).click()
  await expect(result.getByRole('button',{name:'Download frames and timing (ZIP)'})).toBeVisible()
})
