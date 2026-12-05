import { expect, test } from '@playwright/test'

test('reimports WebM fallback and seeks to both encoded shots', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/videoTimeline.ts'
    const timeline: typeof import('../../src/lib/videoTimeline') = await import(path)
    const supported = MediaRecorder.isTypeSupported.bind(MediaRecorder)
    MediaRecorder.isTypeSupported = type => type.startsWith('video/webm') && supported(type)
    const mime = timeline.recordingType()
    if (!mime) throw Error('Browser does not provide a WebM recorder')
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 90
    const ctx = canvas.getContext('2d')!
    async function shot(color: string) {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))
      const clip = await timeline.loadClip(new File([blob], 'shot.png', {type: 'image/png'}))
      clip.end = 0.8
      return clip
    }
    const clips = [await shot('red'), await shot('blue')]
    const blob = await timeline.playTimeline(canvas, clips, null, 0, new AbortController().signal, () => {}, mime)
    const imported = await timeline.loadClip(new File([blob!], 'cut.webm', {type: 'video/webm'}))
    async function pixel(time: number) {
      await timeline.still(canvas, [imported], time, () => true)
      return Array.from(ctx.getImageData(80,45,1,1).data)
    }
    const first = await pixel(0.3)
    const second = await pixel(1.2)
    for (const clip of [...clips, imported]) timeline.release(clip.source)
    return {first, second, duration: imported.duration, mime}
  })
  expect(result.mime).toContain('video/webm')
  expect(result.duration).toBeGreaterThan(1.3)
  expect(result.duration).toBeLessThan(2)
  expect(result.first[0]).toBeGreaterThan(200)
  expect(result.second[2]).toBeGreaterThan(200)
})
