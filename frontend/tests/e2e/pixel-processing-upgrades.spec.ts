import { expect, test, type Locator, type Page } from '@playwright/test'

type Decoded = { width: number; height: number; colors: string[]; alphas: number[]; pixels: number[] }

async function openPixelTool(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Pixel image transform & optimize', { exact: true }).first().click()
}

/** Draws a sprite sheet in the page: frames of 8×8 logical pixels, scaled, on an optional background. */
async function makeSheet(page: Page, opts: { frames: number; scale: number; pad: number; bg: string | null; blankLast?: boolean }) {
  return page.evaluate((o) => {
    const palette = ['#d22828', '#28c828', '#2828d2']
    const logical = (x: number, y: number, f: number) => palette[(x * 3 + y * 5 + f) % 4 === 0 ? 0 : (x + y) % 3 === 0 ? 1 : 2]!
    const frameSide = Math.round(8 * o.scale) + o.pad * 2
    const c = document.createElement('canvas')
    c.width = frameSide * o.frames
    c.height = frameSide
    const ctx = c.getContext('2d')!
    if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, c.width, c.height) }
    for (let f = 0; f < o.frames; f++) {
      if (o.blankLast && f === o.frames - 1) continue
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        ctx.fillStyle = logical(x, y, f)
        const x0 = Math.round(x * o.scale), x1 = Math.round((x + 1) * o.scale), y0 = Math.round(y * o.scale), y1 = Math.round((y + 1) * o.scale)
        ctx.fillRect(f * frameSide + o.pad + x0, o.pad + y0, x1 - x0, y1 - y0)
      }
    }
    return c.toDataURL().split(',')[1]!
  }, opts)
}

async function decode(img: Locator): Promise<Decoded> {
  return img.evaluate(async (node: HTMLImageElement) => {
    const blob = await (await fetch(node.src)).blob()
    const bitmap = await createImageBitmap(blob)
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const colors = new Set<string>()
    const alphas = new Set<number>()
    for (let i = 0; i < data.length; i += 4) {
      alphas.add(data[i + 3]!)
      if (data[i + 3]) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`)
    }
    return { width: bitmap.width, height: bitmap.height, colors: [...colors].sort(), alphas: [...alphas].sort((a, b) => a - b), pixels: [...data] }
  })
}

async function openTab(page: Page, name: string) {
  const tab = page.getByRole('tab', { name, exact: true })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1000 })
  }).toPass()
}

async function upload(page: Page, name: string, base64: string, input?: Locator) {
  await (input ?? page.locator('input[type=file][accept*=".png"]').first()).setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
}

test('palette match remaps the target onto the template palette and keeps alpha', async ({ page }) => {
  await openPixelTool(page)
  await openTab(page, 'Palette match')
  const [template, target] = await page.evaluate(() => {
    const draw = (colors: string[]) => {
      const c = document.createElement('canvas')
      c.width = colors.length; c.height = 1
      const ctx = c.getContext('2d')!
      colors.forEach((col, i) => { if (col !== 'none') { ctx.fillStyle = col; ctx.fillRect(i, 0, 1, 1) } })
      return c.toDataURL().split(',')[1]!
    }
    return [draw(['#ff0000', '#00ff00', '#0000ff', '#ffffff']), draw(['#f01010', '#10e020', '#2010f0', '#fafaf0', 'none', '#e00000', '#ffffff'])]
  })
  await upload(page, 'template.png', template, page.getByTestId('palette-match-template').locator('input[type=file]'))
  await upload(page, 'hero.png', target, page.getByTestId('palette-match-target').locator('input[type=file]'))
  await page.getByRole('button', { name: 'Match palette' }).click()
  await expect(page.getByTestId('palette-match-stats')).toContainText('Palette aligned: Yes')
  await expect(page.getByTestId('palette-match-stats')).toContainText('Template colours: 4')
  await expect(page.getByTestId('palette-match-stats')).toContainText('Target colours: 6')
  const out = await decode(page.getByRole('img', { name: 'Output', exact: true }))
  expect(out.width).toBe(7)
  expect(out.colors).toEqual(['0,0,255', '0,255,0', '255,0,0', '255,255,255'])
  expect(out.pixels[4 * 4 + 3]).toBe(0)
  expect(out.pixels.slice(5 * 4, 5 * 4 + 3)).toEqual([255, 0, 0])
  await page.getByText('Target', { exact: true }).click()
  await expect(page.getByRole('img', { name: 'Target', exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  expect((await download).suggestedFilename()).toBe('hero_palette.png')
})

test('super perfect pixel detects a fractional grid and honours an exact target size', async ({ page }) => {
  await openPixelTool(page)
  await upload(page, 'sheet.png', await makeSheet(page, { frames: 2, scale: 6.5, pad: 0, bg: null }))
  await openTab(page, 'Super Perfect Pixel')
  await page.getByRole('button', { name: 'Run Super Perfect Pixel' }).click()
  await expect(page.getByTestId('super-perfect-meta')).toHaveText('16 × 8px · cell ≈ 6.5px')
  const auto = await decode(page.getByRole('img', { name: 'Super Perfect Pixel result' }))
  expect([auto.width, auto.height]).toEqual([16, 8])
  expect(auto.colors).toEqual(['210,40,40', '40,200,40', '40,40,210'])
  await page.getByText('Target resolution', { exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Target width' }).fill('16')
  await page.getByRole('spinbutton', { name: 'Target height' }).fill('8')
  await expect(page.getByText('Cell ≈ 6.5px, output 16 × 8px')).toBeVisible()
  await expect(page.getByText('Resolution settings changed; reprocess to apply')).toBeVisible()
  await page.getByRole('button', { name: 'Reprocess' }).click()
  await expect(page.getByText('Resolution settings changed; reprocess to apply')).toHaveCount(0)
  const targeted = await decode(page.getByRole('img', { name: 'Super Perfect Pixel result' }))
  expect(targeted.pixels).toEqual(auto.pixels)
  await page.getByRole('button', { name: 'Open in fine editor' }).click()
  await expect(page.getByText('sheet_super.png', { exact: true }).first()).toBeVisible()
})

test('super perfect pixel keeps the fractional grid phase across transparent gaps between characters', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    const modulePath = '/src/lib/pixelSnap.ts'
    const { pixelSnap }: typeof import('../../src/lib/pixelSnap') = await import(modulePath)
    const palette = [[210, 40, 40], [40, 200, 40], [40, 40, 210]]
    const label = (x: number, y: number, f: number) => ((x * 3 + y * 5 + f) % 4 === 0 ? 0 : (x + y) % 3 === 0 ? 1 : 2)
    const cases = [{ scale: 6.5, gap: 6 }, { scale: 5.5, gap: 20 }, { scale: 7.5, gap: 40 }, { scale: 5.5, gap: 6 }, { scale: 7.5, gap: 11 }]
    return cases.map(({ scale, gap }) => {
      const logicalWidth = 16 + gap
      const logical = Array.from({ length: 8 * logicalWidth }, (_, p) => {
        const x = p % logicalWidth
        const lx = x < 8 ? x : x - 8 - gap
        return lx >= 0 && lx < 8 ? palette[label(lx, Math.floor(p / logicalWidth), x < 8 ? 0 : 1)]! : null
      })
      const width = Math.round(logicalWidth * scale)
      const height = Math.round(8 * scale)
      const data = new Uint8ClampedArray(width * height * 4)
      logical.forEach((colour, p) => {
        if (!colour) return
        const x = p % logicalWidth
        const y = Math.floor(p / logicalWidth)
        for (let yy = Math.round(y * scale); yy < Math.round((y + 1) * scale); yy++) {
          for (let xx = Math.round(x * scale); xx < Math.round((x + 1) * scale); xx++) data.set([...colour, 255], (yy * width + xx) * 4)
        }
      })
      const out = pixelSnap(new ImageData(data, width, height), { colors: 8 })
      const wrong = out.cols === logicalWidth && out.rows === 8
        ? logical.filter((colour, p) => {
          const got = Array.from(out.image.data.slice(p * 4, p * 4 + 4))
          return colour ? got.join() !== [...colour, 255].join() : got[3] !== 0
        }).length
        : -1
      return { scale, gap, size: `${out.cols}x${out.rows}`, expected: `${logicalWidth}x8`, wrong }
    })
  })
  for (const r of results) expect(r, `scale ${r.scale}, gap ${r.gap}`).toEqual({ ...r, size: r.expected, wrong: 0 })
})

test('lattice reconstruction splits frames, keeps blank frames and pads the sheet', async ({ page }) => {
  await openPixelTool(page)
  await upload(page, 'walk.png', await makeSheet(page, { frames: 4, scale: 4, pad: 8, bg: '#ffffff', blankLast: true }))
  await page.getByText('Frame-by-frame reconstruction', { exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Frame rows' }).fill('1')
  await page.getByRole('spinbutton', { name: 'Frame columns' }).fill('4')
  await page.getByRole('button', { name: 'Preview frame layout' }).click()
  await expect(page.getByTestId('lattice-seam-preview')).toBeVisible()
  await page.getByRole('button', { name: 'Reconstruct frames' }).click()
  await expect(page.getByTestId('lattice-decoded-sizes')).toHaveText('#1 8×8#2 8×8#3 8×8#4 —')
  await expect(page.getByTestId('lattice-padded-size')).toHaveText('Padded frame size: 8 × 8px')
  await expect(page.getByText('Blank frames kept transparent: #4')).toBeVisible()
  const sheet = await decode(page.getByRole('img', { name: 'Reconstructed frames' }))
  expect([sheet.width, sheet.height]).toEqual([32, 8])
  expect(sheet.alphas).toEqual([0, 255])
  expect(sheet.pixels.slice(3 * 8 * 4, 3 * 8 * 4 + 4)).toEqual([0, 0, 0, 0])
  expect(sheet.colors).toEqual(['210,40,40', '40,200,40', '40,40,210'])

  await page.getByRole('spinbutton', { name: 'Frame rows' }).fill('2')
  await page.getByRole('button', { name: 'Preview frame layout' }).click()
  await expect(page.locator('[data-crossing="true"]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Reconstruct frames' })).toBeDisabled()
  await page.getByLabel('I checked the cuts; use this layout').check()
  await expect(page.getByRole('button', { name: 'Reconstruct frames' })).toBeEnabled()

  await page.getByText('Detect character bounds', { exact: true }).first().click()
  await page.getByRole('button', { name: 'Detect character bounds' }).click()
  await expect(page.getByTestId('lattice-region-count')).toHaveText('Detected regions: 3')
  await page.getByRole('button', { name: '#1', exact: true }).click()
  await page.getByRole('button', { name: '#2', exact: true }).click()
  await page.getByRole('button', { name: 'Merge selected' }).click()
  await expect(page.getByTestId('lattice-region-count')).toHaveText('Detected regions: 2')
  await page.getByRole('button', { name: 'Reconstruct frames' }).click()
  await expect(page.getByTestId('lattice-decoded-sizes')).toHaveText('#1 20×8#2 8×8')
  await expect(page.getByTestId('lattice-padded-size')).toHaveText('Padded frame size: 20 × 8px')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  expect((await download).suggestedFilename()).toBe('walk_lattice.png')
})

test('classic perfect pixel applies binary alpha, quantizes from the original and zooms the preview', async ({ page }) => {
  await openPixelTool(page)
  const grid = (blueAlpha: number) => page.evaluate((a) => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')!
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      ctx.fillStyle = ['rgba(255,0,0,1)', 'rgba(0,160,0,1)', `rgba(0,0,255,${a})`][(x + y) % 3]!
      ctx.fillRect(x * 8, y * 8, 8, 8)
    }
    return c.toDataURL().split(',')[1]!
  }, blueAlpha)
  await upload(page, 'grid.png', await grid(0.4))
  await page.getByLabel(/Manual grid columns/).check()
  await page.getByRole('spinbutton', { name: 'Columns', exact: true }).fill('8')
  await page.getByRole('spinbutton', { name: 'Rows', exact: true }).fill('8')
  await page.getByLabel('Perfect Pixel post-process: binary alpha').check()
  await page.getByRole('button', { name: 'Run Perfect Pixel' }).click()
  const preview = page.getByRole('img', { name: 'Preview', exact: true })
  await expect(preview).toBeVisible()
  const binary = await decode(preview)
  expect(binary.alphas).toEqual([0, 255])
  expect(binary.colors).toEqual(['0,160,0', '255,0,0'])

  await page.getByLabel('Perfect Pixel post-process: binary alpha').uncheck()
  await upload(page, 'grid.png', await grid(1))
  await page.getByRole('button', { name: 'Run Perfect Pixel' }).click()
  await expect.poll(async () => (await decode(preview)).colors.length).toBe(3)
  await page.getByRole('button', { name: 'Quantize colours' }).click()
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'Colours' }).fill('2')
  await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click()
  await expect.poll(async () => (await decode(preview)).colors.length).toBe(2)
  // The pre-quantize result must survive the quantize button unmounting on a self-contained tab.
  await openTab(page, 'Palette match')
  await openTab(page, 'Perfect Pixel')
  await page.getByRole('button', { name: 'Quantize colours' }).click()
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'Colours' }).fill('3')
  await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click()
  await expect.poll(async () => (await decode(preview)).colors.length).toBe(3)
  await page.getByRole('button', { name: 'Quantize colours' }).click()
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'Colours' }).fill('2')
  await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click()
  await expect.poll(async () => (await decode(preview)).colors.length).toBe(2)
  await openTab(page, 'Super Perfect Pixel')
  await openTab(page, 'Perfect Pixel')
  await page.getByRole('button', { name: 'Quantize colours' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore original' }).click()
  await expect.poll(async () => (await decode(preview)).colors.length).toBe(3)

  await page.getByText('400%', { exact: true }).click()
  await expect.poll(() => preview.evaluate((n: HTMLImageElement) => n.getBoundingClientRect().width)).toBe(32)
  await page.getByRole('button', { name: 'Open in fine editor' }).click()
  await expect(page.getByText('grid.png', { exact: true }).first()).toBeVisible()
})
