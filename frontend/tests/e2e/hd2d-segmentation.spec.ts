import { expect, test } from '@playwright/test'

test('local GrabCut preserves thin details and alpha in both modes and rejects a blank image', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const modulePath = '/src/lib/hd2dSegmentation.ts'
    const { segmentHd2dForeground } = await import(modulePath)
    const source = new ImageData(800, 64)
    const paint = (x: number, y: number, rgb: number[], alpha = 255) => {
      source.data.set([...rgb, alpha], (y * source.width + x) * 4)
    }
    for (let y = 0; y < source.height; y++) {
      for (let x = 0; x < source.width; x++) {
        paint(x, y, x < 400 ? [243, 246, 247] : [199, 217, 232])
      }
    }
    for (const origin of [150, 550]) {
      for (let y = 14; y < 52; y++) {
        for (let x = origin; x < origin + 40; x++) paint(x, y, [24, 43, 68])
      }
      for (let x = origin + 40; x < origin + 72; x++) paint(x, 29, [51, 62, 75], 170)
    }
    const modes = []
    for (const mode of ['fast', 'quality']) {
      const work = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
      await segmentHd2dForeground(work, mode)
      const alpha = (x: number, y: number) => work.data[4 * (y * work.width + x) + 3]
      modes.push([alpha(0, 0), alpha(799, 63), alpha(170, 20), alpha(570, 20),
        alpha(210, 29), alpha(610, 29), source.data[3]])
    }
    let blankError = ''
    try {
      const blank = new ImageData(20, 20)
      blank.data.fill(255)
      await segmentHd2dForeground(blank, 'fast')
    } catch (error) { blankError = String(error) }
    return { modes, blankError }
  })
  expect(results.modes).toEqual(Array(2).fill([0, 0, 255, 255, 170, 170, 255]))
  expect(results.blankError).toContain('Could not distinguish')
})
