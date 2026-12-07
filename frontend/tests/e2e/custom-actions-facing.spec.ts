import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const CELL = 96
const SKIN = [240, 190, 150] as const
const CAPE = [170, 30, 40] as const
/** Not grey: long straight grey edges would read as drawn grid lines. */
const BODY = [60, 80, 160] as const

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/**
 * A three-view reference on green: grey body, a face (skin) seen only from the front and a red cape seen only from
 * the back. `sideFacesRight` draws the middle side view backwards, as some models do.
 */
async function threeView(page: Page, sideFacesRight = false) {
  return Buffer.from(await page.evaluate(({ body, skin, cape, sideFacesRight }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 300
    const ctx = canvas.getContext('2d')!
    const rect = (colour: readonly number[], x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = `rgb(${colour.join(',')})`
      ctx.fillRect(x, y, w, h)
    }
    rect([0, 255, 0], 0, 0, 600, 300)
    rect(body, 60, 60, 80, 200)
    rect(skin, 80, 70, 40, 40)
    rect(body, 260, 60, 60, 200)
    rect(skin, sideFacesRight ? 295 : 260, 70, 25, 40)
    rect(cape, sideFacesRight ? 245 : 310, 100, 25, 140)
    rect(body, 460, 60, 80, 200)
    rect(cape, 465, 90, 70, 160)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, { body: BODY, skin: SKIN, cape: CAPE, sideFacesRight }), 'base64')
}

/** A wrapped 4×4 sheet of Idle · left (drawn facing left) and Walk · left (drawn facing right), six frames each. */
async function idleAndWalkSheet(page: Page) {
  return Buffer.from(await page.evaluate(({ body, skin, cape }) => {
    const cell = 100
    const canvas = document.createElement('canvas')
    canvas.width = 4 * cell
    canvas.height = 4 * cell
    const ctx = canvas.getContext('2d')!
    const rect = (colour: readonly number[], x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = `rgb(${colour.join(',')})`
      ctx.fillRect(x, y, w, h)
    }
    rect([0, 255, 0], 0, 0, canvas.width, canvas.height)
    const lines = [[0, 4], [0, 2], [1, 4], [1, 2]]
    lines.forEach(([action, count], line) => {
      const right = action === 1
      for (let k = 0; k < count; k++) {
        const x = k * cell, y = line * cell
        rect(body, x + 38, y + 15 + (k % 2), 24, 78)
        rect(skin, x + (right ? 52 : 38), y + 19, 10, 16)
        rect(cape, x + (right ? 28 : 62), y + 32, 10, 54)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]!
  }, { body: BODY, skin: SKIN, cape: CAPE }), 'base64')
}

/** Per result row: whether the face sits left of the body's middle in every drawn frame. */
function facesLeft(page: Page, png: Buffer) {
  return page.evaluate(async ({ b64, cell, skin }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const rows: boolean[] = []
    for (let row = 0; row < height / cell; row++) {
      const frames: boolean[] = []
      for (let column = 0; column < width / cell; column++) {
        let body = 0, bodyCount = 0, face = 0, faceCount = 0
        for (let y = row * cell; y < (row + 1) * cell; y++) for (let x = column * cell; x < (column + 1) * cell; x++) {
          const i = (y * width + x) * 4
          if (data[i + 3]! < 128) continue
          body += x
          bodyCount++
          if (Math.abs(data[i]! - skin[0]) + Math.abs(data[i + 1]! - skin[1]) + Math.abs(data[i + 2]! - skin[2]) < 40) { face += x; faceCount++ }
        }
        if (bodyCount && faceCount) frames.push(face / faceCount < body / bodyCount)
      }
      rows.push(frames.length > 0 && frames.every(Boolean))
    }
    return rows
  }, { b64: png.toString('base64'), cell: CELL, skin: SKIN })
}

async function importBatch(page: Page, reference: Buffer) {
  await page.goto('/api-image/custom')
  await page.getByLabel('Character description').fill('caped hero')
  await page.getByLabel('Appearance reference').setInputFiles({ name: 'hero-reference.png', mimeType: 'image/png', buffer: reference })
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  for (const id of ['a002', 'a005']) await drawer.locator(`[data-action-id="${id}"] .ca-toggle`).click()
  await drawer.getByRole('button', { name: 'Close' }).click()
  const job = page.locator('.ca-job[data-job="1"]')
  await job.getByLabel('Import PNG for sheet 1').setInputFiles({ name: 'sheet-1.png', mimeType: 'image/png', buffer: await idleAndWalkSheet(page) })
  await expect(page.getByRole('heading', { name: 'Result · caped hero' })).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download PNG$/ }).click()
  return { job, png: await readFile((await (await saving).path())!) }
}

test('a side-view action drawn facing right is turned to face left, judged from the three-view reference', async ({ page }) => {
  const { job, png } = await importBatch(page, await threeView(page))
  await expect(job.locator('[data-facing-notes]')).toHaveText(/^Turned to face left: Walk · left\./)
  expect(await facesLeft(page, png)).toEqual([true, true])
})

test('the facing check still works when the reference side view itself was drawn backwards', async ({ page }) => {
  const { job, png } = await importBatch(page, await threeView(page, true))
  await expect(job.locator('[data-facing-notes]')).toHaveText(/^Turned to face left: Walk · left\./)
  expect(await facesLeft(page, png)).toEqual([true, true])
})

test('only side-view rows with most frames facing right are turned; front views and unclear rows are left alone', async ({ page }) => {
  await page.goto('/')
  const turned = await page.evaluate(async ({ body, skin, cape }) => {
    const path = '/src/lib/customActions/facing.ts'
    const { rowsFacingRight } = await import(path)
    const cell = 64
    /** Draws on a transparent canvas; `faces` puts the face on that side and the cape on the other. */
    const sprite = (ctx: CanvasRenderingContext2D, x: number, y: number, faces: 'left' | 'right' | 'none') => {
      const rect = (colour: readonly number[], rx: number, ry: number, w: number, h: number) => {
        ctx.fillStyle = `rgb(${colour.join(',')})`
        ctx.fillRect(x + rx, y + ry, w, h)
      }
      rect(body, 24, 8, 16, 52)
      if (faces === 'none') return
      rect(skin, faces === 'left' ? 24 : 34, 10, 6, 10)
      rect(cape, faces === 'left' ? 38 : 18, 20, 8, 36)
    }
    const image = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      draw(ctx)
      return ctx.getImageData(0, 0, width, height)
    }
    const rect = (colour: readonly number[], x: number, y: number, w: number, h: number) => (ctx: CanvasRenderingContext2D) => {
      ctx.fillStyle = `rgb(${colour.join(',')})`
      ctx.fillRect(x, y, w, h)
    }
    const views = {
      front: image(80, 200, ctx => { rect(body, 0, 0, 80, 200)(ctx); rect(skin, 20, 10, 40, 40)(ctx) }),
      profile: image(75, 200, ctx => { rect(body, 0, 0, 60, 200)(ctx); rect(skin, 0, 10, 25, 40)(ctx); rect(cape, 50, 40, 25, 140)(ctx) }),
      back: image(80, 200, ctx => { rect(body, 0, 0, 80, 200)(ctx); rect(cape, 5, 30, 70, 160)(ctx) }),
    }
    const rows = [
      { id: 'a002', faces: ['left', 'left', 'left', 'left', 'left', 'left'] },
      { id: 'a005', faces: ['right', 'left', 'right', 'left', 'right', 'left'] },
      { id: 'a008', faces: ['right', 'right', 'right', 'left', 'right', 'right'] },
      { id: 'a001', faces: ['right', 'right', 'right', 'right', 'right', 'right'] },
      { id: 'a102', faces: ['none', 'none', 'none', 'none', 'none', 'none'] },
    ] as const
    const sheet = image(6 * cell, rows.length * cell, ctx => rows.forEach((row, r) => row.faces.forEach((faces, k) => sprite(ctx, k * cell, r * cell, faces))))
    return rowsFacingRight(views, sheet, rows.map(row => ({ id: row.id, frames: row.faces.length })), cell)
  }, { body: BODY, skin: SKIN, cape: CAPE })
  // Run · left (five of six frames backwards) is turned; the even Walk · left, the front-facing Idle · down and the
  // faceless Sword slash are not.
  expect(turned).toEqual([2])
})

test('without a three-view reference nothing is turned', async ({ page }) => {
  const plain = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#806040'
    ctx.fillRect(0, 0, 64, 64)
    return canvas.toDataURL('image/png').split(',')[1]!
  }), 'base64')
  const { job, png } = await importBatch(page, plain)
  await expect(job).toHaveAttribute('data-status', 'done')
  await expect(job.locator('[data-facing-notes]')).toHaveCount(0)
  expect(await facesLeft(page, png)).toEqual([true, false])
})
