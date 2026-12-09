/**
 * Seams of repeating textures: the check that tells a texture that tiles from one whose edges do not meet, the blend
 * that removes a seam without adding colours, and how the tile editor uses both when a texture becomes tiles.
 */
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

const LIB = '/src/lib/'
type Pattern = 'gradientX' | 'gradientY' | 'noise' | 'flat' | 'checker' | 'stripes' | 'blob' | 'faint' | 'tileableWave' | 'transparentEdge'

/** Seam report of a generated pattern, before and after blending, and whether blending kept the palette. */
function measure(page: Page, pattern: Pattern, width = 32, height = 32) {
  return page.evaluate(async ({ pattern, width, height, lib }) => {
    const { seamReport, makeSeamless } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    const image = new ImageData(width, height)
    let seed = 3
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let rgba: number[]
      switch (pattern) {
        case 'gradientX': rgba = [x * 255 / (width - 1), 90, 60, 255]; break
        case 'gradientY': rgba = [60, y * 255 / (height - 1), 90, 255]; break
        case 'noise': { const v = Math.round(random() * 3) * 60; rgba = [v, v / 2, 255 - v, 255]; break }
        case 'flat': rgba = [70, 140, 70, 255]; break
        case 'checker': rgba = (x + y) % 2 ? [40, 40, 40, 255] : [200, 200, 200, 255]; break
        case 'stripes': rgba = Math.floor(x / 4) % 2 ? [30, 90, 30, 255] : [60, 160, 60, 255]; break
        case 'blob': rgba = (x - 6) ** 2 + (y - 6) ** 2 < 25 ? [220, 180, 40, 255] : [40, 120, 40, 255]; break
        case 'faint': rgba = [100 + (x === width - 1 ? 6 : 0), 100, 100, 255]; break
        case 'tileableWave': { const v = 128 + 100 * Math.sin(x / width * Math.PI * 2) * Math.cos(y / height * Math.PI * 2); rgba = [v, v, 200, 255]; break }
        case 'transparentEdge': rgba = x === 0 ? [0, 0, 0, 0] : [120, 160, 120, 255]; break
      }
      image.data.set(rgba.map(Math.round), (y * width + x) * 4)
    }
    const fixed = makeSeamless(image)
    const colours = (data: Uint8ClampedArray) => { const set = new Set<string>(); for (let i = 0; i < data.length; i += 4) set.add(data.slice(i, i + 4).join()); return set }
    const before = colours(image.data), after = colours(fixed.data)
    const middle = ((height >> 1) * width + (width >> 1)) * 4
    return {
      before: seamReport(image), after: seamReport(fixed), keptPalette: [...after].every(colour => before.has(colour)),
      size: [fixed.width, fixed.height], unchangedMiddle: fixed.data.slice(middle, middle + 4).join() === image.data.slice(middle, middle + 4).join(),
    }
  }, { pattern, width, height, lib: LIB })
}

test.describe('seam check', () => {
  test('a left-to-right gradient shows a seam where its edges meet, and only across that wrap', async ({ page }) => {
    await page.goto('/')
    const { before } = await measure(page, 'gradientX')
    expect(before.visible).toBe(true)
    expect(before.horizontal).toBeGreaterThan(10)
    expect(before.vertical).toBeLessThan(1.5)
  })

  test('a top-to-bottom gradient shows a seam across the vertical wrap', async ({ page }) => {
    await page.goto('/')
    const { before } = await measure(page, 'gradientY')
    expect(before.visible).toBe(true)
    expect(before.vertical).toBeGreaterThan(10)
    expect(before.horizontal).toBeLessThan(1.5)
  })

  test('random noise looks the same across its wraps as inside', async ({ page }) => {
    await page.goto('/')
    const { before } = await measure(page, 'noise')
    expect(before.visible).toBe(false)
    expect(before.horizontal).toBeLessThan(1.5)
    expect(before.vertical).toBeLessThan(1.5)
  })

  test('a flat colour, and a texture designed to tile, have no seam', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'flat')).before.visible).toBe(false)
    expect((await measure(page, 'tileableWave')).before.visible).toBe(false)
  })

  test('a checkerboard of even size tiles; an odd one repeats a column, which is no colour step', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'checker', 32, 32)).before.visible).toBe(false)
    expect((await measure(page, 'checker', 31, 31)).before.horizontal).toBeLessThan(0.1)
  })

  test('stripes are no seam when their edge falls on the wrap, being no sharper than their other edges', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'stripes', 32, 16)).before.visible).toBe(false)
    expect((await measure(page, 'stripes', 30, 16)).before.horizontal).toBeLessThan(2)
  })

  test('a step too faint to see is not a seam, however it compares', async ({ page }) => {
    await page.goto('/')
    const { before } = await measure(page, 'faint')
    expect(before.horizontal).toBeGreaterThan(1)
    expect(before.visible).toBe(false)
  })

  test('a transparent column at one edge is a seam against the opaque one across the wrap', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'transparentEdge')).before.visible).toBe(true)
  })

  test('tiny textures are never reported', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'gradientX', 2, 2)).before).toEqual({ horizontal: 1, vertical: 1, visible: false })
  })
})

test.describe('removing a seam', () => {
  for (const [pattern, width, height] of [['gradientX', 32, 32], ['gradientY', 32, 32], ['gradientX', 48, 20], ['transparentEdge', 24, 24], ['blob', 16, 16]] as const) {
    test(`blending a ${pattern} ${width}×${height} leaves no seam and adds no colour`, async ({ page }) => {
      await page.goto('/')
      const result = await measure(page, pattern, width, height)
      expect(result.after.visible).toBe(false)
      expect(result.after.horizontal).toBeLessThanOrEqual(2)
      expect(result.after.vertical).toBeLessThanOrEqual(2)
      expect(result.keptPalette).toBe(true)
      expect(result.size).toEqual([width, height])
    })
  }

  test('the middle of the texture is left as it was', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 'gradientX')).unchangedMiddle).toBe(true)
  })

  test('blending a seamless texture keeps it seamless', async ({ page }) => {
    await page.goto('/')
    const result = await measure(page, 'noise')
    expect(result.after.visible).toBe(false)
    expect(result.keptPalette).toBe(true)
  })
})

/** A PNG of a left-to-right gradient (a seam where it repeats) or of random noise (none). */
async function texturePng(page: Page, kind: 'gradient' | 'noise', width = 32, height = 32): Promise<Buffer> {
  const data = await page.evaluate(({ kind, width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    let seed = 9
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      const v = kind === 'gradient' ? Math.round(x * 255 / (width - 1)) : Math.floor(seed / 2147483648 * 4) * 60
      ctx.fillStyle = `rgb(${v}, ${kind === 'gradient' ? 120 : v}, 80)`
      ctx.fillRect(x, y, 1, 1)
    }
    return canvas.toDataURL().split(',')[1]!
  }, { kind, width, height })
  return Buffer.from(data, 'base64')
}

/** Whether an <img> on the page shows a texture with a seam, read from its own pixels. */
function imageHasSeam(page: Page, selector: string) {
  return page.locator(selector).evaluate(async (image: HTMLImageElement, lib) => {
    const { seamReport } = await import(/* @vite-ignore */ lib + 'textureSeams.ts')
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return seamReport(ctx.getImageData(0, 0, canvas.width, canvas.height)).visible
  }, LIB)
}

async function buildFromTexture(page: Page, buffer: Buffer) {
  const choose = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Build from texture', exact: true }).click()
  await (await choose).setFiles({ name: 'texture.png', mimeType: 'image/png', buffer })
  await expect(page.getByRole('button', { name: 'Atlas PNG', exact: true })).toBeEnabled()
}

const BLENDED = 'The texture did not meet itself at its edges, so they were blended: the tiles now repeat without a seam.'

test.describe('textures in the tile editor', () => {
  test('a texture with a seam is blended before it becomes autotiles, and the editor says so', async ({ page }) => {
    await page.goto('/tile')
    await buildFromTexture(page, await texturePng(page, 'gradient'))
    await expect(page.getByText(BLENDED)).toBeVisible()
  })

  test('a texture without a seam is used as it is, with no message', async ({ page }) => {
    await page.goto('/tile')
    await buildFromTexture(page, await texturePng(page, 'noise'))
    await page.waitForTimeout(500)
    await expect(page.getByText(BLENDED)).toHaveCount(0)
  })

  test('the border builder warns about a texture with a seam, and blending it removes the seam', async ({ page }) => {
    await page.goto('/tile')
    await page.getByText('Two-terrain borders').click()
    await page.getByLabel('Upload: Base tile').setInputFiles({ name: 'gradient.png', mimeType: 'image/png', buffer: await texturePng(page, 'gradient') })
    const slot = page.locator('[data-terrain-slot="base"]')
    await expect(slot.getByText('Shows a seam when it repeats.')).toBeVisible()
    expect(await imageHasSeam(page, '[data-terrain-slot="base"] img')).toBe(true)
    await slot.getByRole('button', { name: 'Blend edges: Base tile' }).click()
    await expect(slot.getByText('Shows a seam when it repeats.')).toHaveCount(0)
    await expect.poll(() => imageHasSeam(page, '[data-terrain-slot="base"] img')).toBe(false)
    // The other slot is untouched.
    await expect(page.locator('[data-terrain-slot="border"]').getByText('Shows a seam when it repeats.')).toHaveCount(0)
  })

  test('a texture without a seam gets no warning in the border builder', async ({ page }) => {
    await page.goto('/tile')
    await page.getByText('Two-terrain borders').click()
    await page.getByLabel('Upload: Border tile').setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: await texturePng(page, 'noise') })
    const slot = page.locator('[data-terrain-slot="border"]')
    await expect(slot.locator('img')).toBeVisible()
    await expect(slot.getByText('Shows a seam when it repeats.')).toHaveCount(0)
  })

  test('a palette tile taken as a terrain texture is checked too', async ({ page }) => {
    await page.goto('/tile')
    // A one-tile atlas: a 16 px gradient tile.
    await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tile.png', mimeType: 'image/png', buffer: await texturePng(page, 'gradient', 16, 16) })
    await page.getByText('Two-terrain borders').click()
    await page.locator('[data-terrain-slot="base"]').getByRole('button', { name: 'Use selected tile' }).click()
    await expect(page.locator('[data-terrain-slot="base"]').getByText('Shows a seam when it repeats.')).toBeVisible()
  })

  test('the seam warning and button are translated', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'ja'))
    await page.goto('/tile')
    await page.locator('details').filter({ has: page.locator('[data-terrain-slot]') }).locator('summary').click()
    await page.locator('[data-terrain-slot="base"] input[type=file]').setInputFiles({ name: 'gradient.png', mimeType: 'image/png', buffer: await texturePng(page, 'gradient') })
    const slot = page.locator('[data-terrain-slot="base"]')
    await expect(slot.getByText('繰り返すと継ぎ目が見えます。')).toBeVisible()
    await expect(slot.getByRole('button', { name: /^端をなじませる: / })).toBeVisible()
  })
})
