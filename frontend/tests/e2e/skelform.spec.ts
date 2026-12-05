import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

test('opens isolated SkelForm from the feature index, edits an SKF project offline and retains it across tools', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('frameronin_lang', 'en')
  })
  const external: string[] = []
  await page.route(/^https?:\/\//, async route => {
    const url = new URL(route.request().url())
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue()
    external.push(url.origin)
    return route.abort()
  })
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('list').getByRole('button', { name: 'Skeletal Animator', exact: true }).click()
  const iframe = page.locator('iframe[title="SkelForm"]')
  await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-downloads')
  const editor = page.frameLocator('iframe[title="SkelForm"]')
  const canvas = editor.locator('#canvas')
  await expect(canvas).toBeVisible()
  await expect(editor.locator('#ui-slider')).toHaveCSS('visibility', 'hidden', { timeout: 30000 })
  const isolated = await canvas.evaluate(() => {
    try { return typeof parent.document.title !== 'string' } catch { return true }
  })
  expect(isolated).toBe(true)
  expect(await canvas.evaluate(() => {
    try { localStorage.getItem('frameronin_lang'); return false } catch { return true }
  })).toBe(true)
  expect(await canvas.evaluate(async () => {
    try { await fetch('/outside-editor-probe'); return false } catch { return true }
  })).toBe(true)
  const src = 'public/skelform-0.9.1/_skellina.skf'
  await editor.locator('#file-input').setInputFiles(src)
  await expect.poll(() => canvas.evaluate(() => window.getFileName()), { timeout: 20000 }).toBe('')
  await page.getByText('Sprite rig and Godot export', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Open project' })).toBeVisible()
  await page.getByText('SkelForm', { exact: true }).click()
  await canvas.focus()
  const pending = page.waitForEvent('download', { timeout: 12000 })
  await page.keyboard.press('Control+s')
  const saved = await pending
  expect(saved.suggestedFilename()).toMatch(/\.skf$/i)
  const project = await JSZip.loadAsync(await readFile(await saved.path()))
  const armature = JSON.parse(await project.file('armature.json')!.async('string'))
  expect(armature.bones).toHaveLength(32)
  expect(armature.animations).toHaveLength(3)
  const videoDownload = page.waitForEvent('download')
  await canvas.evaluate(() => window.downloadMp4(new Uint8Array(4 * 4 * 3 * 2).fill(160), 4, 4, 'sample-motion', 8))
  const video = await videoDownload
  expect(video.suggestedFilename()).toBe('sample-motion.mp4')
  expect((await readFile(await video.path())).toString('ascii', 4, 8)).toBe('ftyp')
  // The WebAssembly editor handles egui input on animation frames. Playwright
  // cannot use DOM labels inside its canvas, so wait for its redraw between inputs.
  const redraw = () => canvas.evaluate(() => new Promise<void>(resolve => {
    let remaining = 4
    function tick() { if (--remaining === 0) resolve(); else requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  }))
  async function clickModal(x: number, y: number) {
    const bounds = (await canvas.boundingBox())!
    await canvas.click({ position: { x: bounds.width / 2 + x, y: bounds.height / 2 + y } })
    await redraw()
  }
  async function readCycleField() {
    const box = (await canvas.boundingBox())!
    // Crop just the unfocused numeric glyphs, clear of borders, caret and pointer.
    return page.screenshot({ clip: { x: Math.round(box.x + box.width / 2 + 152),
      y: Math.round(box.y + box.height / 2 - 105), width: 26, height: 16 } })
  }
  await canvas.focus()
  await page.keyboard.press('Control+e')
  await redraw()
  await clickModal(-180, -166)
  // The upstream canvas draws the modal controls. Choose Walk, then export its sheet.
  await clickModal(179, 17)
  const sheetsDownload = page.waitForEvent('download', { timeout: 30000 })
  await clickModal(135, 195)
  const sheets = await JSZip.loadAsync(await readFile(await (await sheetsDownload).path()))
  expect(sheets.file('0.png')).toBeTruthy()
  const godot = page.getByRole('button', { name: 'Download baked Godot project' })
  await expect(godot).toBeEnabled()
  const bakedDownload = page.waitForEvent('download')
  await godot.click()
  const baked = await bakedDownload
  await baked.saveAs(testInfo.outputPath('baked.zip'))
  const resources = await JSZip.loadAsync(await readFile(await baked.path()))
  expect(await resources.file('sheet_0.png')!.async('nodebuffer')).toEqual(await sheets.file('0.png')!.async('nodebuffer'))
  const frames = await resources.file('baked.tres')!.async('string')
  expect(frames).toContain('&"Walk"')
  expect(frames).toContain('"speed": 60.0')
  expect(frames.match(/type="AtlasTexture"/g)).toHaveLength(71)
  await canvas.focus()
  await page.keyboard.press('Control+e')
  await redraw()
  await clickModal(-180, -141)
  // SkelForm exposes cycle count under Video > MP4, and uses it for the bake.
  await clickModal(145, -163)
  await clickModal(144, -136)
  await clickModal(-65, -96)
  const oneCycle = await readCycleField()
  await expect(async () => {
    await clickModal(168, -96)
    await page.keyboard.press('Control+a')
    await redraw()
    await page.keyboard.press('3')
    await redraw()
    await page.keyboard.press('Enter')
    await redraw()
    await clickModal(-65, -96)
    expect((await readCycleField()).equals(oneCycle)).toBe(false)
  }).toPass({ timeout: 15000 })
  await clickModal(-180, -166)
  await clickModal(179, -75)
  await clickModal(179, 17)
  const sparseSheets = page.waitForEvent('download')
  await clickModal(135, 195)
  await sparseSheets
  const sparseDownload = page.waitForEvent('download')
  await godot.click()
  const sparseFile = await sparseDownload
  await sparseFile.saveAs(testInfo.outputPath('sparse.zip'))
  const sparse = await JSZip.loadAsync(await readFile(await sparseFile.path()))
  const sparseFrames = await sparse.file('baked.tres')!.async('string')
  // The source Walk keys are 0, 18, 34, 50 and 70 at 60 FPS.
  expect([...sparseFrames.matchAll(/"duration": (\d+)\.0/g)].map(match => Number(match[1]))).toEqual(Array.from({ length: 3 }, () => [18, 16, 16, 20, 1]).flat())
  expect(external).toEqual([])
})

declare global {
  interface Window {
    getFileName(): string
    downloadMp4(rgb: Uint8Array, width: number, height: number, name: string, fps: number): Promise<void>
  }
}
