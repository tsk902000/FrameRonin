import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.route('https://frameronin.com/**', route => route.abort())
})

async function download(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await click()
  return readFile(await (await pending).path())
}

async function decode(page: Page, bytes: Buffer, points: [number, number][]): Promise<{ width: number; height: number; pixels: number[][] }> {
  return page.evaluate(async ({ data, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, pixels: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, { data: bytes.toString('base64'), points })
}

test('RPG Maker collection filters templates, keeps favourites and snaps imported sheets to the grid', async ({ page }) => {
  await page.goto('/rpg-maker')
  const list = page.getByRole('list', { name: 'RPG Maker collection' })
  await expect(list.getByRole('listitem')).toHaveCount(16)
  await page.getByRole('group', { name: 'Engine' }).getByRole('button', { name: 'VX', exact: true }).click()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list).toContainText('RPG Maker VX')
  await page.getByRole('group', { name: 'Engine' }).getByRole('button', { name: 'All', exact: true }).click()
  await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Battle', exact: true }).click()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'All', exact: true }).click()
  await page.getByRole('button', { name: 'Favourite VX / VX Ace walk 32×32' }).click()
  await page.reload()
  await page.getByText('Favourites only').click()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await page.getByText('Favourites only').click()

  await list.getByRole('button', { name: 'VX / VX Ace walk 32×32', exact: true }).click()
  await page.getByLabel('Describe the character').fill('a lighthouse keeper with a lantern')
  await page.getByRole('button', { name: 'Generate sheet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/lighthouse keeper with a lantern[\s\S]*3 columns × 4 rows[\s\S]*32×32/)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 800
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 600, 800)
    for (let i = 0; i < 12; i++) {
      if (i === 5) continue
      ctx.fillStyle = `rgb(${40 + i * 15}, 20, 90)`
      ctx.fillRect((i % 3) * 200 + 60 + (i % 2) * 20, Math.floor(i / 3) * 200 + 30, 80, 150)
    }
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByLabel('Import a sheet').setInputFiles({ name: 'keeper.png', mimeType: 'image/png', buffer: sheet })
  await expect(page.getByText('Processed sheet: 96 × 128')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'Empty cells' })).toContainText('2,3')
  const png = await download(page, () => page.getByRole('link', { name: 'Download PNG' }).click())
  const decoded = await decode(page, png, [[0, 0], [16, 31], [2, 16], [80, 63], [48, 63], [16, 0]])
  expect([decoded.width, decoded.height]).toEqual([96, 128])
  // Corners and side margins are cleared, frames stand on the cell bottom, the empty cell stays empty.
  expect(decoded.pixels.map(pixel => pixel[3])).toEqual([0, 255, 0, 0, 255, 255])

  await page.getByText('Custom template', { exact: true }).click()
  await page.getByLabel('Columns').fill('0')
  await page.getByRole('button', { name: 'Use custom template' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Columns and rows' })).toBeVisible()
  await page.getByLabel('Columns').fill('2')
  await page.getByLabel('Rows').fill('2')
  await page.getByRole('button', { name: 'Use custom template' }).click()
  await expect(page.getByText('Custom template · 96×96 · 2×2 · 48×48 px')).toBeVisible()
})

test('bead photo restore detects the bead grid, samples centres and exports the usage list', async ({ page }) => {
  await page.goto('/tool/pixelate')
  const colors = ['#E0315A', '#3E8E3A', '#2547A3', '#F7D53B']
  const photo = Buffer.from(await page.evaluate(colors => {
    const cols = 12, rows = 8, cell = 18
    const canvas = document.createElement('canvas')
    canvas.width = cols * cell
    canvas.height = rows * cell
    const ctx = canvas.getContext('2d')!
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const border = r === 0 || c === 0 || r === rows - 1 || c === cols - 1
        ctx.fillStyle = '#202020'
        ctx.fillRect(c * cell, r * cell, cell, cell)
        ctx.fillStyle = border ? '#fbfbfb' : colors[(r + c) % colors.length]
        ctx.fillRect(c * cell + 2, r * cell + 2, cell - 4, cell - 4)
        ctx.fillStyle = '#9a9a9a'
        ctx.fillRect(c * cell + 8, r * cell + 8, 2, 2)
      }
    }
    return canvas.toDataURL().split(',')[1]
  }, colors), 'base64')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'beads-photo.png', mimeType: 'image/png', buffer: photo })
  // The tab strip overflows at this width, so select the tab directly instead of clicking its clipped position.
  const tab = page.getByRole('tab', { name: 'Bead photo restore' })
  await tab.dispatchEvent('click')
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Restore pixels' }).click()
  const status = page.getByRole('status').filter({ hasText: 'Size:' })
  await expect(status).toHaveText('Detected · Size: 12 × 8 · Total beads: 60')
  const png = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click())
  const decoded = await decode(page, png, [[0, 0], [1, 1], [2, 1], [3, 1], [4, 1]])
  expect([decoded.width, decoded.height]).toEqual([12, 8])
  expect(decoded.pixels[0][3]).toBe(0)
  const hex = (p: number[]) => '#' + p.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
  expect(decoded.pixels.slice(1).map(hex)).toEqual([colors[2], colors[3], colors[0], colors[1]])
  const text = (await download(page, () => page.getByRole('button', { name: 'Download usage list' }).click())).toString('utf8')
  expect(text).toContain('Size: 12 × 8')
  expect(text).toContain('Total beads: 60')
  expect(text).toMatch(/#E0315A\t15/)
  await page.getByText('Set columns × rows').click()
  const columns = page.getByLabel('Columns', { exact: true })
  await columns.fill('300')
  await columns.blur()
  await expect(columns).toHaveValue('256')
  await columns.fill('24')
  await page.getByLabel('Rows', { exact: true }).fill('16')
  await page.getByLabel('Rows', { exact: true }).blur()
  await page.getByRole('button', { name: 'Restore pixels' }).click()
  await expect(status).toContainText(/^Size: 24 × 16/)
})

test('stash drops keep their names and JFIF files are accepted up to 30 MB', async ({ page }) => {
  await page.goto('/tool/pixelate')
  await expect(page.getByText('PNG / JPG / JFIF / WebP, max 30MB')).toBeVisible()
  expect(await page.locator('input[type=file]').first().getAttribute('accept')).toContain('.jfif')
  const image = (type: string) => page.evaluate(type => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    canvas.getContext('2d')!.fillRect(0, 0, 4, 4)
    return canvas.toDataURL(type).split(',')[1]
  }, type)
  await page.locator('.ant-upload-drag').first().evaluate((zone, data) => {
    const transfer = new DataTransfer()
    transfer.setData('application/x-frameronin-stash-url', 'data:image/png;base64,' + data)
    transfer.setData('application/x-frameronin-stash-name', 'knight-idle.png')
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, await image('image/png'))
  await expect(page.getByText('knight-idle.png', { exact: true })).toBeVisible()
  const jpeg = Buffer.from(await image('image/jpeg'), 'base64')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'scan.jfif', mimeType: 'image/jpeg', buffer: jpeg })
  await expect(page.getByText('scan.jfif', { exact: true })).toBeVisible()
})

test('Gemini watermark auto mode finds catalogue and resized logos and leaves clean images unchanged', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/tool/geminiwatermark')
  type Logo = { size: number; margin: number } | null
  const LOGO_96: Logo = { size: 96, margin: 64 }
  const make = (size: number, scaled: number, watermark: Logo) => page.evaluate(async ({ size, scaled, watermark }) => {
    const paths = ['/src/lib/geminiWatermark.ts', '/src/lib/geminiWatermarkDetect.ts']
    const wm = await import(paths[0])
    const detect = await import(paths[1])
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    for (let y = 0; y < size; y += 8) for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = `rgb(${60 + (x * 7 + y * 3) % 90}, ${70 + (x * 3 + y * 5) % 80}, ${90 + (x + y) % 60})`
      ctx.fillRect(x, y, 8, 8)
    }
    if (watermark) {
      // The tool models a 96 px logo as the 48 px mask at 85 % strength, so the fixture uses the same blend.
      const base = await wm.getEmbeddedAlphaMask(48)
      const logo = watermark.size, x0 = size - watermark.margin - logo, y0 = size - watermark.margin - logo
      const strength = logo >= 96 ? 0.85 : 1
      const alpha = detect.resizeAlpha(base.alpha, 48, logo)
      const image = ctx.getImageData(x0, y0, logo, logo)
      for (let i = 0; i < alpha.length; i++) {
        const a = Math.min(alpha[i], 0.99) * strength
        for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.round(a * 255 + (1 - a) * image.data[i * 4 + c])
      }
      ctx.putImageData(image, x0, y0)
    }
    const out = document.createElement('canvas')
    out.width = out.height = scaled
    out.getContext('2d')!.drawImage(canvas, 0, 0, scaled, scaled)
    return out.toDataURL().split(',')[1]
  }, { size, scaled, watermark })
  const input = page.locator('input[type=file]').first()
  const status = page.getByRole('status').filter({ hasText: /logo|watermark/ })

  await input.setInputFiles({ name: 'gemini.png', mimeType: 'image/png', buffer: Buffer.from(await make(1024, 1024, LOGO_96), 'base64') })
  await page.getByRole('button', { name: 'Remove watermark' }).click()
  await expect(status).toContainText('Detected a 96×96 logo at 864, 864')
  const cleaned = await download(page, () => page.getByRole('link', { name: /Download/ }).click())
  const original = Buffer.from(await make(1024, 1024, null), 'base64')
  const points: [number, number][] = [[912, 912], [900, 930], [925, 905]]
  const restored = await decode(page, cleaned, points)
  const reference = await decode(page, original, points)
  restored.pixels.forEach((pixel, i) => { for (let c = 0; c < 3; c++) expect(Math.abs(pixel[c] - reference.pixels[i][c])).toBeLessThan(6) })

  // Gemini 2.5 Flash 1024×1024 output can carry the small logo; the catalogue's 96 px guess must not hide it.
  await input.setInputFiles({ name: 'flash.png', mimeType: 'image/png', buffer: Buffer.from(await make(1024, 1024, { size: 48, margin: 32 }), 'base64') })
  await page.getByRole('button', { name: 'Remove watermark' }).click()
  await expect(status).toContainText('Detected a 48×48 logo at 944, 944')
  await expect(page.getByRole('link', { name: /Download/ })).toBeVisible()

  await input.setInputFiles({ name: 'resized.png', mimeType: 'image/png', buffer: Buffer.from(await make(1024, 800, LOGO_96), 'base64') })
  await page.getByRole('button', { name: 'Remove watermark' }).click()
  await expect(status).toContainText(/Detected a 7[4-6]×7[4-6] logo/)

  await input.setInputFiles({ name: 'clean.png', mimeType: 'image/png', buffer: original })
  await page.getByRole('button', { name: 'Remove watermark' }).click()
  await expect(status).toContainText('No Gemini watermark was found')
  await expect(page.getByRole('link', { name: /Download/ })).toHaveCount(0)
})

test('HD2D hub groups small and large entries, and Gem Pixel Potpourri links to Pixel Animals', async ({ page }) => {
  await page.goto('/tool/nanobananaFullChar')
  await expect(page.getByRole('heading', { name: /^1\. Small HD-2D · 2 entries$/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^2\. Large HD-2D · 7 entries$/ })).toBeVisible()
  await expect(page.locator('[data-hd2d-card="v4tx3"]')).toContainText('Under revision')
  await expect(page.locator('[data-hd2d-card="eight-idle"]')).toContainText('Eight directions with idle')
  await expect(page.locator('[data-hd2d-card="v23ot"] img')).toHaveAttribute('src', /v2\.3ot/)
  await page.getByRole('button', { name: 'Generate · V2.3OT character sheet' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/tool/gemPixelPotpourri')
  await page.getByRole('button', { name: 'Open AI Pixel Animals' }).click()
  await expect(page).toHaveURL(/\/tool\/aiPixelAnimals$/)
})

test('custom home editor searches, removes, previews and reorders with the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Customize home', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Customize home' })
  const search = dialog.getByRole('searchbox', { name: 'Search modules' })
  await search.fill('zzzz-none')
  await expect(dialog.getByText('No matching modules')).toBeVisible()
  await search.fill('Camera')
  await expect(dialog.getByRole('checkbox')).toHaveCount(2)
  await expect(dialog.getByRole('checkbox', { name: 'Camera Angle Prompts' })).toHaveCount(1)
  await dialog.getByRole('checkbox', { name: 'Camera Angle Prompts' }).check()
  const preview = dialog.getByRole('region', { name: 'Layout preview' })
  await expect(preview.locator('[data-module-title]')).toHaveCount(7)
  await expect(preview.locator('[data-module-title]').last()).toHaveText('Camera Angle Prompts')
  await dialog.getByRole('button', { name: 'Remove Freeform image' }).click()
  await expect(preview.locator('[data-module-title]')).toHaveCount(6)
  await dialog.getByRole('button', { name: 'Reorder Camera Angle Prompts' }).focus()
  await page.keyboard.press('ArrowUp')
  await expect(dialog.locator('p[aria-live="polite"]')).toHaveText('Moved Camera Angle Prompts to position 5')
  await expect(dialog.getByRole('button', { name: 'Reorder Camera Angle Prompts' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Move to top Camera Angle Prompts' }).click()
  await expect(preview.locator('[data-module-title]').first()).toHaveText('Camera Angle Prompts')
  await dialog.getByRole('button', { name: 'Save and enter' }).click()
  const modules = page.getByRole('navigation', { name: 'My modules' })
  await expect(modules.locator('[data-module-title]').first()).toHaveText('Camera Angle Prompts')
  await expect(modules.getByRole('button', { name: 'Camera Angle Prompts' })).toContainText('50')
  await modules.getByRole('button', { name: 'Camera Angle Prompts' }).click()
  await expect(page).toHaveURL(/\/tool\/cameraView$/)
})

test('hosted job recovery offers Perfect Eight Directions jobs', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Local generation history', exact: true }).click()
  await page.getByText('Recover a hosted job', { exact: true }).click()
  await page.getByLabel('Job type').selectOption('directions')
  await expect(page.getByLabel('Job type').locator('option:checked')).toHaveText('Perfect Eight Directions')
})
