import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/** A model answer in a job's wrapped layout: line `i` holds `count` frames of action `action` from frame `start`, on green. */
async function wrappedSheet(page: Page, columns: number, lines: { action: number; start: number; count: number }[], cell = 100) {
  return Buffer.from(await page.evaluate(({ columns, lines, cell }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = lines.length * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    lines.forEach((line, row) => {
      for (let k = 0; k < line.count; k++) {
        ctx.fillStyle = `rgb(${120 + line.action * 40}, ${30 + (line.start + k) * 10}, 40)`
        ctx.fillRect(k * cell + cell * 0.3, row * cell + cell * 0.25, cell * 0.4, cell * 0.65)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, lines, cell }), 'base64')
}

/** Alpha of the centre of every 64-pixel cell of a PNG, row by row. */
function cellCentres(page: Page, png: Buffer) {
  return page.evaluate(async b64 => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    const rows: number[][] = []
    for (let y = 0; y < bitmap.height / 64; y++) {
      const row: number[] = []
      for (let x = 0; x < bitmap.width / 64; x++) {
        let drawn = 0
        for (let py = y * 64; py < y * 64 + 64; py++) for (let px = x * 64; px < x * 64 + 64; px++) if (data[(py * bitmap.width + px) * 4 + 3]) drawn++
        row.push(drawn > 20 ? 1 : 0)
      }
      rows.push(row)
    }
    return { width: bitmap.width, height: bitmap.height, rows }
  }, png.toString('base64'))
}

test('the frames of a jump, a hop and a hover are in the air by what the pose guide shows; a crouch, a stride and a seat are not', async ({ page }) => {
  await page.goto('/')
  const lifts = await page.evaluate(async () => {
    const { frameLift } = await import(/* @vite-ignore */ '/src/lib/customActions/poses.ts')
    const of = (kind: string, view: string, frames: number, loop: boolean) => Array.from({ length: frames }, (_, frame) => Math.round(frameLift(kind, view, frame, frames, loop, 96) as number))
    return {
      jump: of('jump', 'left', 6, false), victory: of('victory', 'down', 6, false), backstep: of('backstep', 'left', 5, false),
      hover: of('hover', 'down', 4, true), cheer: of('cheer', 'down', 4, true),
      grounded: ['idle', 'walk', 'run', 'crouch', 'meditate', 'roll', 'death', 'charge', 'swim', 'shrug'].flatMap(kind => of(kind, 'left', 6, true)),
    }
  })
  // Crouch, take off, airborne, coming down, landing crouch, stand: the mannequin's feet are tucked up in both crouches, which stand on the ground.
  expect(lifts.jump).toEqual([0, 3, 21, 9, 0, 0])
  expect(lifts.victory).toEqual([0, 0, 9, 4, 0, 0])
  expect(lifts.backstep).toEqual([0, 8, 10, 5, 0])
  expect(lifts.hover).toEqual([8, 9, 10, 9])
  expect(lifts.cheer).toEqual([0, 2, 3, 2])
  expect(new Set(lifts.grounded)).toEqual(new Set([0]))
})

test('a drawn jump keeps its height when the sheet is cut into rows, and the walk beside it stays on the ground', async ({ page }) => {
  await page.goto('/')
  const bottoms = await page.evaluate(async () => {
    const [{ planJobs, normalizeJobImage }, { CATALOG_BY_ID }] = await Promise.all(['/src/lib/customActions/jobs.ts', '/src/lib/customActions/catalog.ts'].map(path => import(/* @vite-ignore */ path)))
    const [plan] = planJobs(['a011', 'a005'].map(id => ({ id, frames: CATALOG_BY_ID.get(id).frames })), 2, false)
    // The model draws every frame the same size with its feet on one line; only the guide knows which are in the air.
    const size = 200
    const canvas = document.createElement('canvas')
    canvas.width = plan.wrap * size
    canvas.height = plan.lines.length * size
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#1a1a2e'
    plan.lines.forEach((line: { count: number }, at: number) => {
      for (let column = 0; column < line.count; column++) ctx.fillRect(column * size + 70, at * size + 60, 60, 120)
    })
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result!), 'image/png'))
    const { file } = await normalizeJobImage(new File([blob], 'sheet.png', { type: 'image/png' }), plan, 96)
    const bitmap = await createImageBitmap(file)
    const read = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    read.drawImage(bitmap, 0, 0)
    const image = read.getImageData(0, 0, bitmap.width, bitmap.height)
    return [0, 1].map(row => Array.from({ length: 6 }, (_, column) => {
      const filled = Array.from({ length: 96 }, (_, y) => y).filter(y => image.data[((row * 96 + y) * image.width + column * 96 + 48) * 4 + 3])
      return filled[filled.length - 1]!
    }))
  })
  // Lifts of 2.7, 21.2 and 8.9 pixels under a sprite 57.6 pixels tall.
  expect(bottoms).toEqual([[92, 90, 71, 84, 92, 92], [92, 92, 92, 92, 92, 92]])
})

test('jobs wrap long actions so every generated grid stays close to square', async ({ page }) => {
  await page.goto('/')
  const plans = await page.evaluate(async () => {
    const path = '/src/lib/customActions/jobs.ts'
    const { planJobs, wrapWidth } = await import(path)
    const widths = [[9, 8], [6, 6], [6], [3, 6], [1], [10, 8]].map(frames => wrapWidth(frames))
    const [plan] = planJobs([{ id: 'm201', frames: 9 }, { id: 'm202', frames: 8 }], 2, false)
    return { widths, wrap: plan.wrap, columns: plan.columns, lines: plan.lines }
  })
  expect(plans.widths).toEqual([5, 4, 3, 3, 1, 5])
  expect(plans).toMatchObject({ wrap: 5, columns: 9 })
  expect(plans.lines).toEqual([
    { row: 0, start: 0, count: 5 }, { row: 0, start: 5, count: 4 }, { row: 1, start: 0, count: 5 }, { row: 1, start: 5, count: 3 },
  ])
})

test('the Max+2 set and the spell switch turn weapon rows into casts, two actions per generation', async ({ page }) => {
  await page.goto('/api-image/custom')
  await page.getByRole('button', { name: 'Max+2 set (14)' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('14 actions selected · 94 frames')
  await expect(page.getByText('94 frames in 7 batches')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate 14 actions in 7 batches' })).toBeVisible()
  await expect(page.getByText(/download as a 640×896 Max\+2 sheet/)).toBeVisible()
  await page.getByRole('button', { name: 'Magic (12)' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('26 actions selected · 164 frames')
  await page.getByRole('button', { name: 'Remove Blink' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('25 actions selected · 158 frames')
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  await drawer.getByText('Magic', { exact: true }).first().click()
  await expect(drawer.locator('.ca-tile')).toHaveCount(12)
  await expect(drawer.locator('.ca-tile.is-selected')).toHaveCount(11)
  await drawer.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('switch', { name: 'No weapons — cast spells instead' }).click()
  await expect(page.getByRole('switch', { name: 'Weapon mode (W)' })).toBeDisabled()
  await page.getByLabel('Character description').fill('fire mage in a red hood')
  await page.locator('.ca-job[data-job="1"]').getByRole('button', { name: 'Generate', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const prompt = dialog.getByLabel('Image description')
  await expect(prompt).toHaveValue(/exactly 5 columns and 4 rows/)
  await expect(prompt).toHaveValue(/Max\+2 · Bow attack: aims an open hand as if drawing a bow and releases a spell bolt/)
  await expect(prompt).toHaveValue(/Max\+2 · Bow attack \(continued\): frames 6–9 of 9 in columns 1–4; leave column 5 empty\./)
  await expect(prompt).toHaveValue(/No weapons or held props/)
  await expect(prompt).toHaveValue(/Draw spell effects only where an action asks for one/)
  await expect(prompt).not.toHaveValue(/holding a bow/)
  await expect(dialog.getByText(/pose-guide-5x4\.png/)).toBeVisible()
})

test('Max+2 actions generated a few at a time download as a 640×896 Max+2 sheet', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/api-image/custom')
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  for (const name of ['Max+2 · Dodge', 'Max+2 · Run down-left']) await page.getByRole('button', { name, exact: true }).click()
  await page.locator('.ant-drawer').filter({ hasText: 'Action selection' }).getByRole('button', { name: 'Close' }).click()
  await page.getByLabel('Character description').fill('fire mage')
  let requests = 0
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    requests++
    expect(route.request().postDataBuffer()!.toString('latin1')).toContain('exactly 4 columns and 4 rows')
    await route.fulfill({ contentType: 'image/png', body: await wrappedSheet(page, 4, [
      { action: 0, start: 0, count: 4 }, { action: 0, start: 4, count: 2 }, { action: 1, start: 0, count: 4 }, { action: 1, start: 4, count: 2 },
    ]) })
  })
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate 2 actions' }).click()
  await expect(page.getByRole('heading', { name: 'Result · fire mage' })).toBeVisible()
  expect(requests).toBe(1)
  await expect(page.getByRole('button', { name: 'Download other actions PNG' })).toHaveCount(0)

  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Max+2 sheet (640×896)' }).click()
  const sheet = await cellCentres(page, await readFile((await (await saving).path())!))
  expect([sheet.width, sheet.height]).toEqual([640, 896])
  // Row 6 is the dodge slot and row 12 the down-left run slot; every other row stays empty.
  sheet.rows.forEach((row, index) => expect(row, `row ${index + 1}`).toEqual(index === 5 || index === 11 ? [1, 1, 1, 1, 1, 1, 0, 0, 0, 0] : Array(10).fill(0)))
})

/** Picks four six-frame cast actions: two batches of two actions, each a 4×4 wrapped grid. */
async function pickFourCasts(page: Page) {
  await page.goto('/api-image/custom')
  await page.getByLabel('Character description').fill('fire mage')
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  for (const id of ['a801', 'a802', 'a803', 'a804']) await drawer.locator(`[data-action-id="${id}"] .ca-toggle`).click()
  await drawer.getByRole('button', { name: 'Close' }).click()
}

const TWO_CASTS = [{ action: 0, start: 0, count: 4 }, { action: 0, start: 4, count: 2 }, { action: 1, start: 0, count: 4 }, { action: 1, start: 4, count: 2 }]

test('a finished batch shows its frames and a result can be built from the finished batches alone', async ({ page }) => {
  await pickFourCasts(page)
  const first = page.locator('.ca-job[data-job="1"]')
  await first.getByLabel('Import PNG for sheet 1').setInputFiles({ name: 'batch-1.png', mimeType: 'image/png', buffer: await wrappedSheet(page, 4, TWO_CASTS) })
  await expect(first).toHaveAttribute('data-status', 'done')
  await expect(first.getByRole('img', { name: /^Frames of Sheet 1/ })).toBeVisible()
  await expect(first.getByRole('button', { name: 'Original image' })).toBeVisible()
  await expect(page.locator('.ca-job[data-job="2"]')).not.toHaveAttribute('data-status', 'done')

  await page.getByRole('button', { name: 'Build result from 1 of 2 batches' }).click()
  await expect(page.getByRole('heading', { name: 'Result · fire mage' })).toBeVisible()
  // Only the two finished actions are in the result: six 96 px frames wide, two rows high.
  await expect(page.getByRole('button', { name: /Download character layer · 576×192/ })).toBeVisible()
})

test('a quota answer holds the remaining batches back and says why', async ({ page }) => {
  await pickFourCasts(page)
  let requests = 0
  await page.route('**/api/image-agents/generate-with-reference', route => {
    requests++
    return route.fulfill({ status: 429, json: { detail: "Antigravity's image generation quota is used up. It resets in about 13 min." } })
  })
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate 4 actions in 2 batches' }).click()
  const notice = page.locator('[data-quota-paused]')
  await expect(notice).toContainText('quota is used up. It resets in about 13 min.')
  await expect(notice).toContainText('The other batches are on hold')
  await expect(page.locator('.ca-job[data-job="1"]')).toHaveAttribute('data-status', 'failed')
  await expect(page.locator('.ca-job[data-job="2"]')).toHaveAttribute('data-status', 'pending')
  expect(requests).toBe(1)
})

test('a sprite picked from a sheet becomes the appearance reference', async ({ page }) => {
  await page.goto('/api-image/custom')
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 100
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 300, 100)
    for (const [x, color] of [[30, '#a03030'], [130, '#3050a0'], [230, '#30a050']] as const) {
      ctx.fillStyle = '#141414'
      ctx.fillRect(x, 15, 40, 75)
      ctx.fillStyle = color
      ctx.fillRect(x + 2, 17, 36, 71)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  await page.getByRole('button', { name: 'Pick from a sheet' }).click()
  const picker = page.getByRole('dialog', { name: 'Pick a sprite as the appearance reference' })
  await picker.getByLabel('Choose sheet image').setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: sheet })
  await expect(picker.getByRole('button', { name: /^Sprite \d+$/ })).toHaveCount(3)
  await picker.getByRole('button', { name: 'Sprite 2' }).click()
  await expect(picker).toBeHidden()
  await expect(page.getByText(/^reference-sprite\.png · \d+ KB$/)).toBeVisible()
})

test('a reference can be generated first and is then sent with every action sheet', async ({ page }) => {
  await page.goto('/api-image/custom')
  await page.getByRole('button', { name: 'Generate reference' }).click()
  await expect(page.getByText('Describe the character first.')).toBeVisible()
  await page.getByLabel('Character description').fill('fire mage in a red hood')
  await page.getByRole('switch', { name: 'No weapons — cast spells instead' }).click()
  await page.getByRole('button', { name: 'Generate reference' }).click()
  const dialog = page.getByRole('dialog', { name: 'Character reference' })
  const prompt = dialog.getByLabel('Image description')
  await expect(prompt).toHaveValue(/the same character three times in one row/)
  await expect(prompt).toHaveValue(/Left: front view facing the viewer\. Middle: left profile\. Right: back view\./)
  await expect(prompt).toHaveValue(/holds no weapon/)
  await dialog.getByRole('tab', { name: /desktop/i }).click()
  await dialog.locator('input[type=file]').setInputFiles({ name: 'mage-reference.png', mimeType: 'image/png', buffer: await wrappedSheet(page, 3, [{ action: 0, start: 0, count: 3 }]) })
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(/^mage-reference\.png · \d+ KB$/)).toBeVisible()

  await page.getByRole('button', { name: 'Browse all actions' }).click()
  await page.getByRole('button', { name: 'Cast forward', exact: true }).click()
  await page.locator('.ant-drawer').filter({ hasText: 'Action selection' }).getByRole('button', { name: 'Close' }).click()
  await page.locator('.ca-job[data-job="1"]').getByRole('button', { name: 'Generate', exact: true }).click()
  const sheetDialog = page.getByRole('dialog')
  await expect(sheetDialog.getByLabel('Image description')).toHaveValue(/Reference 2 shows the character’s appearance/)
  await expect(sheetDialog.getByText(/mage-reference\.png/)).toBeVisible()
})
