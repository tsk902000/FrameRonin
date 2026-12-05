import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { parseGIF, decompressFrames } from 'gifuct-js'

test('edits a local motion GIF and exports reordered colors and timing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const original = Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7', 'base64')
  await page.getByLabel('Motion reference GIF').setInputFiles({ name: 'move.gif', mimeType: 'image/gif', buffer: original })
  await expect(page.getByLabel('Duration (ms)')).toHaveValue('80')
  await page.getByRole('button', { name: 'Move later' }).click()
  await page.getByLabel('Duration (ms)').fill('230')
  await page.getByLabel('Duration (ms)').press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download animated GIF' }).click()
  const bytes = await readFile((await (await download).path())!)
  const frames = decompressFrames(parseGIF(Uint8Array.from(bytes).buffer), true)
  expect(frames.map(frame => frame.delay)).toEqual([190, 230])
  expect(frames.map(frame => Array.from(frame.patch.slice(0, 4)))).toEqual([[0,255,0,255], [255,0,0,255]])
  await page.getByLabel('Export columns').fill('1')
  await page.getByLabel('Export columns').press('Enter')
  const zipDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download frames and timing (ZIP)' }).click()
  const zip = await JSZip.loadAsync(await readFile((await (await zipDownload).path())!))
  const manifest = JSON.parse(await zip.file('sequence.json')!.async('text'))
  expect(manifest).toMatchObject({ columns: 1, rows: 2, frames: [{durationMs: 190}, {durationMs: 230}] })
  const atlas = await zip.file('sequence.png')!.async('nodebuffer')
  expect([atlas.readUInt32BE(16), atlas.readUInt32BE(20)]).toEqual([4, 8])

})

test('composites transparent patches and local disposal rectangles', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const bytes = Buffer.from('R0lGODlhAwABAIEAAAAAAP8AAAD/AAAA/yH5BAUKAAAALAAAAAADAAEAAAgGAAMAABAQACH5BA0KAAAALAAAAAACAAEAAAgFAAEICAgAIfkECQoAAAAsAQAAAAIAAQAACAUAAQwICAAh+QQFCgAAACwBAAAAAQABAAAIBAAFBAQAOw==', 'base64')
  await page.getByLabel('Motion reference GIF').setInputFiles({ name: 'patches.gif', mimeType: 'image/gif', buffer: bytes })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download animated GIF' }).click()
  const output = await readFile((await (await download).path())!)
  const frames = decompressFrames(parseGIF(Uint8Array.from(output).buffer), true)
  const R = [255, 0, 0, 255], G = [0, 255, 0, 255], B = [0, 0, 255, 255], T = [0, 0, 0, 0]
  expect(frames.map(f => Array.from(f.patch))).toEqual([[R,T,T], [R,G,T], [R,T,B], [R,G,T]].map(row => row.flat()))
})

test('rejects oversized encoded sheet dimensions before decoding', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const png = Buffer.from('89504e470d0a1a0a0000000d494844520001000000010000','hex')
  await page.getByLabel('Import sheet to edit with this layout').setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByRole('alert')).toContainText('65536 x 65536')
})

test('preserves primary, both endpoint poses and every GIF frame within three agent attachments', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    return canvas.toDataURL().split(',')[1]
  })
  for (const [button, filename] of [['Choose reference image', 'source.png'], ['Choose first-frame reference', 'first.png'], ['Choose last-frame reference', 'last.png']]) {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: button }).click()
    await (await chooser).setFiles({ name: filename, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
  }
  const gif = Buffer.from('R0lGODlhAwABAIEAAAAAAP8AAAD/AAAA/yH5BAUKAAAALAAAAAADAAEAAAgGAAMAABAQACH5BA0KAAAALAAAAAACAAEAAAgFAAEICAgAIfkECQoAAAAsAQAAAAIAAQAACAUAAQwICAAh+QQFCgAAACwBAAAAAQABAAAIBAAFBAQAOw==', 'base64')
  await page.getByLabel('Motion reference GIF').setInputFiles({ name: 'move.gif', mimeType: 'image/gif', buffer: gif })
  await page.getByLabel('Motion', { exact: true }).fill('Hop')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  for (const filename of ['source.png', 'start-and-end-poses.png', 'motion-reference.png']) {
    await expect(dialog.getByText(filename, { exact: false })).toBeVisible()
  }
  await expect(dialog.locator('textarea')).toHaveValue(/first pose on the left and the last pose on the right[\s\S]+4 poses in reading order, 2 columns/)
})

test('keeps the agent preview when a generated sheet cannot fit its grid', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Free Sequence', exact: true }).click()
  await page.getByLabel('Motion', { exact: true }).fill('Hop')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Free Sequence' })
  await dialog.getByRole('tab', { name: 'Desktop agent' }).click()
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    return c.toDataURL().split(',')[1]
  })
  await dialog.locator('input[type=file]').setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog.getByText('This image could not be opened in the current tool.')).toBeVisible()
  await expect(dialog.getByRole('img', { name: 'Generated image preview' })).toBeVisible()
})

test('keeps endpoint pixel sizes, offsets and original files on a shared square canvas', async ({page}) => {
  await page.goto('/')
  const actual = await page.evaluate(async () => {
    const path = '/src/lib/sequencePoseLayout.ts'
    const { prepareEndpoints, defaultPoseLayout } = await import(path)
    async function source(width: number, height: number) {
      const c = document.createElement('canvas')
      c.width = width; c.height = height
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#00ff00'
      ctx.fillRect(0, 0, width, height)
      return new File([(await new Promise<Blob | null>(resolve => c.toBlob(resolve)))!], 'pose.png', { type: 'image/png' })
    }
    const start = await source(31,11)
    const end = await source(7,19)
    const prepared = await prepareEndpoints({start,end}, {...defaultPoseLayout, left:48, x:2, y:-4}, 'auto')
    const frame = await createImageBitmap(prepared.files.start)
    const c = document.createElement('canvas'); c.width=c.height=frame.width
    const ctx = c.getContext('2d')!; ctx.drawImage(frame,0,0)
    const pixels = ctx.getImageData(0,0,c.width,c.height).data
    const green = []
    for (let i=0; i<pixels.length;i+=4) if (pixels[i]===0 && pixels[i+1]===255 && pixels[i+2]===0) green.push(i/4)
    const endBitmap = await createImageBitmap(prepared.files.end)
    const original = await createImageBitmap(start)
    const mismatch = await prepareEndpoints({start, end:await source(256,1)},defaultPoseLayout,'transparent').then(()=>'',String)
    return { side:frame.width, end:endBitmap.width, pixels:green.length, x:green[0]%c.width, y:Math.floor(green[0]/c.width), original:original.width, mismatch, color:prepared.color }
  })
  expect(actual).toMatchObject({ side:128, end:128,pixels:341,x:74,y:54,original:31 })
  expect(actual.color).not.toBe('#00ff00')
  expect(actual.mismatch).toContain('does not fit')
})
