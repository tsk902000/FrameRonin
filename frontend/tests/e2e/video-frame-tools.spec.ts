import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

/**
 * A short MediaRecorder WebM gives the <video> element real metadata and seek events, while the
 * init script makes every captured frame deterministic: the frame at time t shows a dark square at
 * one of four positions (phase = round(t × 12) mod 4) on a green screen, with a green 2×2 island
 * enclosed inside the square, plus a fixed dark "feet" bar touching the bottom edge. With 12 FPS
 * extraction the sequence therefore loops every 4 frames.
 */
async function videoFixture(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(15)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = event => chunks.push(event.data)
    const done = new Promise<void>(resolve => { recorder.onstop = () => resolve() })
    recorder.start()
    const started = performance.now()
    await new Promise<void>(resolve => {
      const tick = () => {
        ctx.fillStyle = `hsl(${(performance.now() - started) / 4}, 60%, 50%)`
        ctx.fillRect(0, 0, 48, 32)
        if (performance.now() - started > 1500) resolve()
        else requestAnimationFrame(tick)
      }
      tick()
    })
    recorder.stop()
    await done
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(base64, 'base64')
}

async function deterministicFrames(page: Page) {
  await page.addInitScript(() => {
    const requested = new WeakMap<HTMLMediaElement, number>()
    // Recorder WebM durations vary (or are Infinity); pin one second so extraction yields 12 frames.
    Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get() { return 1 } })
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get() { return time.get!.call(this) },
      set(value: number) { requested.set(this, value); time.set!.call(this, Math.min(value, 1.2)) },
    })
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const source = args[0]
      if (!(source instanceof HTMLVideoElement)) return (draw as (...a: unknown[]) => void).apply(this, args)
      const phase = Math.round((requested.get(source) ?? 0) * 12) % 4
      const { width, height } = this.canvas
      this.fillStyle = 'rgb(0,255,0)'
      this.fillRect(0, 0, width, height)
      this.fillStyle = 'rgb(40,40,40)'
      this.fillRect(4 + phase * 9, 10, 8, 8)
      this.fillStyle = 'rgb(0,255,0)'
      this.fillRect(7 + phase * 9, 13, 2, 2)
      this.fillStyle = 'rgb(40,40,40)'
      this.fillRect(30, height - 4, 10, 4)
    } as typeof draw
  })
}

const tile = (page: Page, frame: number) => page.locator(`[data-frame-index="${frame - 1}"]`)

test('finds loop points, keeps a match span, sweeps selections and keys frames in both matte modes', async ({ page }) => {
  test.setTimeout(120_000)
  await deterministicFrames(page)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const notice = page.locator('.migration-notice-secondary')
  if (await notice.isVisible()) await notice.click()
  const video = await videoFixture(page)
  await page.getByText('Video to Frames', { exact: true }).first().click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'loop.webm', mimeType: 'video/webm', buffer: video })
  await page.getByRole('button', { name: 'Next: Parameters' }).click()
  await page.getByRole('button', { name: 'reload Extract', exact: true }).click()
  await expect(page.getByText('Select frames (12/12)')).toBeVisible({ timeout: 30_000 })

  await page.getByRole('checkbox', { name: 'Ignore the nearest 4 frames' }).uncheck()
  await page.getByRole('button', { name: 'Find similar frames' }).click()
  await expect(page.getByText('Nearest similar frame labeled for all 12 frames')).toBeVisible()
  await expect(tile(page, 1)).toContainText('100% like 5')
  await expect(tile(page, 2)).toContainText('100% like 6')
  await page.getByRole('checkbox', { name: 'Ignore the nearest 4 frames' }).check()
  await page.getByRole('button', { name: 'Find similar frames' }).click()
  await expect(tile(page, 1)).toContainText('100% like 9')

  await tile(page, 1).getByRole('button', { name: /^Select 9 frames between frame 1/ }).click()
  await expect(page.getByText('Select frames (9/12)')).toBeVisible()
  for (const frame of [10, 11, 12]) await expect(tile(page, frame)).toHaveAttribute('data-selected', 'false')

  await tile(page, 10).scrollIntoViewIfNeeded()
  const boxes = await Promise.all([10, 11, 12].map(frame => tile(page, frame).locator('img').boundingBox()))
  await page.mouse.move(boxes[0]!.x + 20, boxes[0]!.y + 30)
  await page.mouse.down()
  for (const box of boxes.slice(1)) await page.mouse.move(box!.x + 20, box!.y + 30, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByText('Select frames (12/12)')).toBeVisible()
  await tile(page, 3).locator('img').scrollIntoViewIfNeeded()
  const third = (await tile(page, 3).locator('img').boundingBox())!
  const fifth = (await tile(page, 5).locator('img').boundingBox())!
  await page.mouse.move(third.x + 20, third.y + 30)
  await page.mouse.down()
  await page.mouse.move(fifth.x + 20, fifth.y + 30, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByText('Select frames (9/12)')).toBeVisible()
  for (const frame of [3, 4, 5]) await expect(tile(page, frame)).toHaveAttribute('data-selected', 'false')

  await page.getByRole('img', { name: 'Original', exact: true }).click({ position: { x: 1, y: 1 } })
  await expect(page.getByText('Picked background #00ff00')).toBeVisible()
  async function matte(mode: 'Continuous' | 'Full-frame', edge: number) {
    await page.getByRole('radio', { name: new RegExp(`^${mode}`) }).check()
    const slider = page.getByRole('slider', { name: 'Edge adjust' })
    await slider.focus()
    await slider.press('Home')
    for (let i = 0; i < edge; i++) await slider.press('ArrowRight')
    await page.getByRole('button', { name: 'Start matte (9 frames)' }).click()
    const saving = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download matted (9)' }).click()
    const zip = await JSZip.loadAsync(await readFile(await (await saving).path()))
    const first = await zip.file('matted_frames/matte_00001.png')!.async('base64')
    return page.evaluate(async b64 => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap as unknown as CanvasImageSource, 0, 0)
      const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]
      return { background: alpha(1, 1), island: alpha(7, 13), body: alpha(5, 11), edge: alpha(4, 10), feet: alpha(35, canvas.height - 1) }
    }, first)
  }
  // Frame 1 (phase 0): square at x 4–11, island at x 7–8, y 13–14; feet bar on the bottom row at x 30–39.
  expect(await matte('Continuous', 0)).toEqual({ background: 0, island: 255, body: 255, edge: 255, feet: 255 })
  expect(await matte('Full-frame', 0)).toEqual({ background: 0, island: 0, body: 255, edge: 255, feet: 255 })
  // Edge adjust erodes only next to keyed background: the subject touching the frame border keeps its bottom row.
  expect(await matte('Continuous', 1)).toEqual({ background: 0, island: 255, body: 255, edge: 0, feet: 255 })
})
