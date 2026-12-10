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

type Patch = readonly [colour: 'body' | 'skin' | 'cape', x: number, y: number, w: number, h: number]
type Faces = 'left' | 'right' | 'none'
interface DrawnRow { id: string; faces: readonly Faces[] }

/** A side view that clearly faces left: the face at the left edge, the cape hanging off the back. */
const PROFILE_LEFT: readonly Patch[] = [['body', 0, 0, 60, 200], ['skin', 0, 10, 25, 40], ['cape', 50, 40, 25, 140]]
const SIX_RIGHT: readonly Faces[] = ['right', 'right', 'right', 'right', 'right', 'right']

/**
 * Runs the facing check on rectangles: a three-view reference whose side view is `profile`, and one row of sprites per
 * entry of `rows`, each with its face on the side it faces and its cape on the other.
 */
function turnedInRectangles(page: Page, profile: readonly Patch[], rows: readonly DrawnRow[]): Promise<number[]> {
  return page.evaluate(async ({ colours, profile, rows }) => {
    const path = '/src/lib/customActions/facing.ts'
    const { rowsFacingRight } = await import(path)
    const cell = 64
    const image = (width: number, height: number, patches: readonly Patch[]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      for (const [colour, x, y, w, h] of patches) {
        ctx.fillStyle = `rgb(${colours[colour].join(',')})`
        ctx.fillRect(x, y, w, h)
      }
      return ctx.getImageData(0, 0, width, height)
    }
    const sprite = (x: number, y: number, faces: Faces): Patch[] => [
      ['body', x + 24, y + 8, 16, 52],
      ...(faces === 'none' ? [] : [['skin', x + (faces === 'left' ? 24 : 34), y + 10, 6, 10], ['cape', x + (faces === 'left' ? 38 : 18), y + 20, 8, 36]] as Patch[]),
    ]
    const views = {
      front: image(80, 200, [['body', 0, 0, 80, 200], ['skin', 20, 10, 40, 40]]),
      profile: image(75, 200, profile),
      back: image(80, 200, [['body', 0, 0, 80, 200], ['cape', 5, 30, 70, 160]]),
    }
    const sheet = image(6 * cell, rows.length * cell, rows.flatMap((row, r) => row.faces.flatMap((faces, k) => sprite(k * cell, r * cell, faces))))
    return rowsFacingRight(views, sheet, rows.map(row => ({ id: row.id, frames: row.faces.length })), cell) as number[]
  }, { colours: { body: BODY, skin: SKIN, cape: CAPE }, profile, rows })
}

test('only side-view rows with most frames facing right are turned; front views and unclear rows are left alone', async ({ page }) => {
  await page.goto('/')
  const turned = await turnedInRectangles(page, PROFILE_LEFT, [
    { id: 'a002', faces: ['left', 'left', 'left', 'left', 'left', 'left'] },
    { id: 'a005', faces: ['right', 'left', 'right', 'left', 'right', 'left'] },
    { id: 'a008', faces: ['right', 'right', 'right', 'left', 'right', 'right'] },
    { id: 'a001', faces: SIX_RIGHT },
    { id: 'a102', faces: ['none', 'none', 'none', 'none', 'none', 'none'] },
  ])
  // Run · left (five of six frames backwards) is turned; the even Walk · left, the front-facing Idle · down and the
  // faceless Sword slash are not.
  expect(turned).toEqual([2])
})

test('a side view that only faintly reads as drawn backwards is not trusted, so nothing is judged against it', async ({ page }) => {
  await page.goto('/')
  const walk = [{ id: 'a005', faces: SIX_RIGHT }]
  // The reference prompt asks for a left profile. This one has skin down its right edge and nothing that shows only
  // from the back, so its colours call it right-facing weakly (about −0.16, where the clear one below reads far lower).
  // Read as “drawn backwards”, it would make frames that match it face right, and both cues would agree on a turn that
  // rests on that one weak reading.
  const faintlyRight: readonly Patch[] = [['body', 0, 0, 60, 200], ['skin', 40, 5, 20, 90]]
  expect(await turnedInRectangles(page, faintlyRight, walk)).toEqual([])
  // A side view that clearly faces right is still taken as drawn backwards, and frames facing the same way are turned.
  const clearlyRight: readonly Patch[] = [['body', 15, 0, 60, 200], ['skin', 50, 10, 25, 40], ['cape', 0, 40, 25, 140]]
  expect(await turnedInRectangles(page, clearlyRight, walk)).toEqual([0])
})

/**
 * Runs the facing check on a real strip (one side-view action, one 96-pixel cell per frame) against the character's
 * real three-view reference, both drawn by an image agent. `mirror` flips every frame first, as if the agent had drawn
 * the row facing right.
 */
async function turnedInDrawnStrip(page: Page, name: string, action: string, frames: number, mirror: boolean) {
  const [reference, strip] = await Promise.all([
    readFile(`tests/fixtures/facing/${name.split('-')[0]}-reference.webp`), readFile(`tests/fixtures/facing/${name}.png`),
  ])
  return page.evaluate(async ({ reference, strip, action, frames, mirror }) => {
    const path = '/src/lib/customActions/facing.ts'
    const { readReferenceViews, rowsFacingRight, sideRowCues } = await import(path)
    const blob = async (b64: string, type: string) => (await fetch(`data:${type};base64,${b64}`)).blob()
    const views = await readReferenceViews(new File([await blob(reference, 'image/webp')], 'reference.webp', { type: 'image/webp' }))
    if (!views) throw new Error('The reference fixture was not read as three views.')
    const bitmap = await createImageBitmap(await blob(strip, 'image/png'))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    const cell = bitmap.height
    for (let k = 0; k < frames; k++) {
      ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? (2 * k + 1) * cell : 0, 0)
      ctx.drawImage(bitmap, k * cell, 0, cell, cell, k * cell, 0, cell, cell)
    }
    const sheet = ctx.getImageData(0, 0, bitmap.width, bitmap.height), rows = [{ id: action, frames }]
    const cues = sideRowCues(views, sheet, rows, cell)[0] as { colour: number; head: number }[]
    const mean = (pick: (cue: { colour: number; head: number }) => number) => cues.reduce((sum, cue) => sum + pick(cue), 0) / cues.length
    // `colour` and `head` are the row's two cues, averaged over its frames: below zero says the row faces right.
    return { turned: rowsFacingRight(views, sheet, rows, cell) as number[], colour: mean(cue => cue.colour), head: mean(cue => cue.head) }
  }, { reference: reference.toString('base64'), strip: strip.toString('base64'), action, frames, mirror })
}

/** The colour average below which the check takes a row's colours to say it faces right (FLIP_BELOW in facing.ts). */
const COLOURS_SAY_RIGHT = -0.15

test('rows an agent drew facing left stay as drawn when the character’s colours barely tell front from back', async ({ page }) => {
  await page.goto('/')
  // Both were turned to face right by a check that went by colours alone: a red-bearded, red-haired barbarian in fur,
  // and a scout in one tan from head wrap to trousers. Their colours still say “right”; their heads do not, and a row
  // is turned only when both say so.
  const barbarian = await turnedInDrawnStrip(page, 'barbarian-axe-ready-left', 'a401', 4, false)
  expect(barbarian.colour).toBeLessThan(-0.1)
  expect(barbarian.head).toBeGreaterThan(0)
  expect(barbarian.turned).toEqual([])
  const scout = await turnedInDrawnStrip(page, 'scout-run-left', 'a008', 6, false)
  expect(scout.colour).toBeLessThan(COLOURS_SAY_RIGHT)
  expect(scout.head).toBeGreaterThan(-0.02)
  expect(scout.turned).toEqual([])
})

test('a drawn row is turned when its colours and its head both say it faces right', async ({ page }) => {
  await page.goto('/')
  const drawn = await turnedInDrawnStrip(page, 'knight-walk-left', 'a005', 6, false)
  expect(drawn.turned).toEqual([])
  const mirrored = await turnedInDrawnStrip(page, 'knight-walk-left', 'a005', 6, true)
  expect(mirrored.colour).toBeLessThan(COLOURS_SAY_RIGHT)
  expect(mirrored.head).toBeLessThan(-0.05)
  expect(mirrored.turned).toEqual([0])
  // The head cue is what the mirror image changes: the same frames flipped give the opposite reading.
  expect(Math.sign(mirrored.head)).toBe(-Math.sign(drawn.head))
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
