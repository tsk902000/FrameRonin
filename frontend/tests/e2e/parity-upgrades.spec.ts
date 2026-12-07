import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('Global API Settings modal activates Recharge mode and checks credits via backend route', async ({ page }) => {
  await page.route('**/api/studio/hosted-paid/account/balance', async route => {
    expect(await route.request().headerValue('x-frameronin-hosted-key')).toBe('sk-test-recharge-key')
    expect(await route.request().headerValue('x-frameronin-image-agent-token')).toBe('fixture-local-token-0123456789abcdef')
    await route.fulfill({ json: { credits: 329 } })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'API Settings' }).click()
  const dialog = page.getByRole('dialog', { name: /Global API Settings/ })
  await expect(dialog).toBeVisible()

  await dialog.getByText('Recharge Mode (代充模式)').click()
  await dialog.getByPlaceholder(/Paste sk-/).fill('sk-test-recharge-key')
  await dialog.getByLabel(/Activate API/).check()

  // Local bridge token input is the second password field in the modal.
  const passwords = dialog.locator('input[type="password"]')
  await passwords.nth(1).fill('fixture-local-token-0123456789abcdef')
  await dialog.getByRole('button', { name: 'Check credits' }).click()
  await expect(dialog.getByText('Remaining uses: 329').first()).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  // The header shows the credit count. The shared generator still opens on the Local tab and offers
  // no Recharge tab, because that tab is hidden until it asks for approval before each paid run.
  await expect(page.getByRole('button', { name: /API Settings \(329\)/ })).toBeVisible()
  await page.locator('.app-header-right button.ant-btn-primary').click()
  const genDialog = page.getByRole('dialog')
  await expect(genDialog.getByRole('tab', { name: 'Local agent', selected: true })).toBeVisible()
  await expect(genDialog.getByRole('tab', { name: 'Recharge API' })).toHaveCount(0)
})

test('superSplitTransparent ignores halo noise and 1px limb gaps and handles opaque backdrops', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { detectSpriteBoxesByGutter } = await import('/src/lib/superSplitTransparent.ts')
    const { detectSheetGrid } = await import('/src/lib/sheetGridDetect.ts')

    // Build a 100x50 transparent sheet with 2 characters (each 30x36), a 1px internal gap inside char 1,
    // and faint alpha=8 halo pixels between them.
    const c = document.createElement('canvas')
    c.width = 100
    c.height = 50
    const ctx = c.getContext('2d')!
    // Faint halo across the whole sheet (alpha = 8) should be ignored.
    ctx.fillStyle = 'rgba(255,255,255,0.03)'
    ctx.fillRect(0, 0, 100, 50)
    // Character 1: two halves separated by 1px gap (x=8..20 and x=22..36, y=6..42) -> must stay 1 sprite.
    ctx.fillStyle = 'rgba(200,40,40,1)'
    ctx.fillRect(8, 6, 13, 36)
    ctx.fillRect(22, 6, 15, 36)
    // Character 2: x=60..88, y=10..42
    ctx.fillStyle = 'rgba(40,80,200,1)'
    ctx.fillRect(60, 10, 28, 32)
    const boxes = detectSpriteBoxesByGutter(ctx.getImageData(0, 0, 100, 50))

    // Build a 4x2 opaque white-background sheet with 10px outer margin -> detectSheetGrid must find 4x2.
    const g = document.createElement('canvas')
    g.width = 220
    g.height = 120
    const gctx = g.getContext('2d')!
    gctx.fillStyle = '#ffffff'
    gctx.fillRect(0, 0, 220, 120)
    gctx.fillStyle = '#223344'
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 4; col++) {
        gctx.fillRect(16 + col * 50, 14 + r * 50, 34, 34)
      }
    }
    const grid = detectSheetGrid(gctx.getImageData(0, 0, 220, 120))
    return { boxes, grid }
  })

  expect(result.boxes).toHaveLength(2)
  expect(result.boxes[0]).toEqual({ x: 8, y: 6, w: 29, h: 36 })
  expect(result.boxes[1]).toEqual({ x: 60, y: 10, w: 28, h: 32 })
  expect(result.grid).toEqual({ cols: 4, rows: 2 })
})

test('normalizeMaxSheet without auto clean preserves sprite aspect ratio on mismatched square AI outputs', async ({ page }) => {
  await page.goto('/')
  const check = await page.evaluate(async () => {
    const { normalizeMaxSheet } = await import('/src/components/hd2dMax.ts')
    // Simulate a 600x600 square AI sheet for a 6x13 Max+1 layout (cell aspect != 1).
    const c = document.createElement('canvas')
    c.width = 600
    c.height = 600
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 600, 600)
    // Put a 20x30 sprite in cell (0,0).
    ctx.fillStyle = '#332266'
    ctx.fillRect(40, 8, 20, 30)
    const blob = await new Promise<Blob>(resolve => c.toBlob(b => resolve(b!), 'image/png'))
    const file = new File([blob], 'ai-square.png', { type: 'image/png' })
    const normalized = await normalizeMaxSheet(file, 6, 13, false, false)
    const bmp = await createImageBitmap(normalized)
    const out = document.createElement('canvas')
    out.width = bmp.width
    out.height = bmp.height
    const octx = out.getContext('2d')!
    octx.drawImage(bmp, 0, 0)
    bmp.close()
    // Measure sprite bbox inside cell (0,0) [0..64, 0..64] ignoring green backdrop.
    const data = octx.getImageData(0, 0, 64, 64).data
    let minX = 64, maxX = -1, minY = 64, maxY = -1
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const i = (y * 64 + x) * 4
        if (Math.abs(data[i]! - 0) + Math.abs(data[i + 1]! - 255) + Math.abs(data[i + 2]! - 0) > 36) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x)
          minY = Math.min(minY, y); maxY = Math.max(maxY, y)
        }
      }
    }
    return { outW: out.width, outH: out.height, spriteW: maxX - minX + 1, spriteH: maxY - minY + 1 }
  })
  expect(check.outW).toBe(384)
  expect(check.outH).toBe(832)
  // Original aspect ratio was 20:30 (0.667); scaled uniformly to 54px target height should be ~36x54 (not squashed!).
  expect(check.spriteH).toBe(54)
  expect(check.spriteW).toBeGreaterThanOrEqual(34)
  expect(check.spriteW).toBeLessThanOrEqual(38)
})

test('maxPoseGuide renders exact Max+1 and Max+2 cell occupancy matching max-layouts.json', async ({ page }) => {
  await page.goto('/')
  const check = await page.evaluate(async () => {
    const { renderMaxPoseGuideCanvas } = await import('/src/lib/maxPoseGuide.ts')
    const { maxMotionData } = await import('/src/lib/maxMotion.ts')

    const verify = (version: 1 | 2, includeWeapons: boolean) => {
      const canvas = renderMaxPoseGuideCanvas(version, includeWeapons)
      const ctx = canvas.getContext('2d')!
      const data = maxMotionData(canvas.width, canvas.height)
      const occupied = new Set<string>()
      for (const anim of data.animations) {
        for (const f of anim.frames) occupied.add(`${f.x / 64},${f.y / 64}`)
      }
      const cols = canvas.width / 64
      const rows = canvas.height / 64
      let occupiedNonEmpty = 0
      let emptyActuallyEmpty = 0
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const px = ctx.getImageData(c * 64, r * 64, 64, 64).data
          let alphaCount = 0
          for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) alphaCount++
          if (occupied.has(`${c},${r}`)) {
            if (alphaCount > 20) occupiedNonEmpty++
          } else {
            if (alphaCount === 0) emptyActuallyEmpty++
          }
        }
      }
      return {
        width: canvas.width,
        height: canvas.height,
        expectedOccupied: occupied.size,
        occupiedNonEmpty,
        expectedEmpty: cols * rows - occupied.size,
        emptyActuallyEmpty,
      }
    }

    return {
      max1: verify(1, false),
      max2: verify(2, true),
    }
  })
  expect(check.max1).toEqual({
    width: 384, height: 832, expectedOccupied: 73, occupiedNonEmpty: 73, expectedEmpty: 5, emptyActuallyEmpty: 5,
  })
  expect(check.max2).toEqual({
    width: 640, height: 896, expectedOccupied: 94, occupiedNonEmpty: 94, expectedEmpty: 46, emptyActuallyEmpty: 46,
  })
})
