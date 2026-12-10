/**
 * Background Studio's page: scene and layer setup, a sheet cut into layers, the scrolling preview, own layer images,
 * recent results, and the ZIP, Godot and Unity exports.
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { near, pixels, unpackUnity, type Rgb } from './assetStudioHelpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

const SKY: Rgb = [90, 150, 230], FAR: Rgb = [120, 140, 170], MID: Rgb = [60, 120, 80], NEAR: Rgb = [30, 70, 40]
const CLOUD: Rgb = [240, 240, 250], FRONT: Rgb = [20, 30, 25]

/**
 * What a strip of a fake sheet shows: a backdrop that fills it; a standing layer whose outline climbs from left to
 * right (its ends cannot meet), waves twice (its ends meet), is level, or is level and low; two floating blocks; or
 * nothing but the screen colour.
 */
type Shape = 'fill' | 'ramp' | 'wave' | 'flat' | 'low' | 'cloud' | 'empty'
interface Strip { shape: Shape; colour: Rgb }

const FOUR: Strip[] = [{ shape: 'fill', colour: SKY }, { shape: 'ramp', colour: FAR }, { shape: 'wave', colour: MID }, { shape: 'flat', colour: NEAR }]
const SIX: Strip[] = [
  { shape: 'fill', colour: SKY }, { shape: 'cloud', colour: CLOUD }, { shape: 'flat', colour: FAR }, { shape: 'wave', colour: MID },
  { shape: 'flat', colour: NEAR }, { shape: 'low', colour: FRONT },
]
const LABELS = ['Backdrop', 'Far', 'Middle', 'Near']
/** Engine checks run only when these are set: a Godot 4.3+ console binary, and a dotnet executable ("dotnet" when it is on the path). */
const GODOT = process.env.SPRITEBOOK_GODOT ?? ''
const DOTNET = process.env.SPRITEBOOK_DOTNET ?? ''

function run(command: string, args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(command, args, { timeout: 240_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: [stdout, stderr].join('\n') })))
}

/** A fake generated sheet: one strip per layer, drawn with hard edges on the screen colour. */
async function stripSheet(page: Page, strips: Strip[], width = 800, stripHeight = 200, screen = '#ff00ff') {
  return Buffer.from(await page.evaluate(({ strips, width, stripHeight, screen }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = stripHeight * strips.length
    const ctx = canvas.getContext('2d')!
    strips.forEach(({ shape, colour }, index) => {
      const top = index * stripHeight
      const paint = `rgb(${colour.join(',')})`
      ctx.fillStyle = shape === 'fill' ? paint : screen
      ctx.fillRect(0, top, width, stripHeight)
      if (shape === 'fill' || shape === 'empty') return
      ctx.fillStyle = paint
      if (shape === 'cloud') {
        for (const left of [0.1, 0.6]) ctx.fillRect(Math.round(width * left), top + Math.round(stripHeight * 0.35), Math.round(width * 0.3), Math.round(stripHeight * 0.3))
        return
      }
      for (let x = 0; x < width; x++) {
        const share = shape === 'ramp' ? 0.8 - 0.5 * x / width : shape === 'wave' ? 0.55 + 0.1 * Math.sin(x / width * Math.PI * 4) : shape === 'low' ? 0.85 : 0.7
        const from = Math.round(stripHeight * share)
        ctx.fillRect(x, top + from, 1, stripHeight - from)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]!
  }, { strips, width, stripHeight, screen }), 'base64')
}

/** A layer image of one's own: a colour below `emptyRows` rows that are transparent (or the given screen colour). */
async function layerImage(page: Page, width: number, height: number, colour: Rgb, emptyRows = 0, screen?: string) {
  return Buffer.from(await page.evaluate(({ width, height, colour, emptyRows, screen }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (screen) {
      ctx.fillStyle = screen
      ctx.fillRect(0, 0, width, height)
    }
    ctx.fillStyle = `rgb(${colour.join(',')})`
    ctx.fillRect(0, emptyRows, width, height - emptyRows)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, { width, height, colour, emptyRows, screen }), 'base64')
}

async function openStudio(page: Page) {
  await page.goto('/background-studio')
  await expect(page.getByRole('heading', { name: 'Background Studio', level: 3 })).toBeVisible()
}

function importSheet(page: Page, buffer: Buffer, name = 'sheet.png') {
  return page.getByLabel('Import sheet PNG').setInputFiles({ name, mimeType: 'image/png', buffer })
}

/** Opens the studio and imports a sheet with the default four layers. */
async function withResult(page: Page) {
  await openStudio(page)
  await importSheet(page, await stripSheet(page, FOUR))
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(4)
}

const row = (page: Page, slug: string) => page.locator(`.bg-layers tr[data-layer="${slug}"]`)
const rowSlugs = (page: Page) => page.locator('.bg-layers tbody tr').evaluateAll(rows => rows.map(item => item.getAttribute('data-layer')))
const view = (page: Page) => page.locator('canvas.bg-view')
const camera = async (page: Page) => Number(await view(page).getAttribute('data-camera'))
const order = (page: Page) => page.locator('.bg-layer').evaluateAll(items => items.map(item => item.getAttribute('data-layer')))
const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)]

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="${option}"]`).click()
}

/**
 * Picks a scene by typing its name into the list, which shows only the scenes around the one picked before. A click
 * on an option now and then closes the list without picking, so the pick is tried until the list shows the scene.
 */
async function chooseScene(page: Page, name: string) {
  const list = page.getByLabel('Scene', { exact: true })
  await expect(async () => {
    await list.click()
    await list.fill(name)
    await page.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="${name}"]`).click({ timeout: 3000 })
    await expect(page.locator('.ant-select').filter({ has: list })).toHaveText(name, { timeout: 3000 })
  }).toPass()
}

/** Types a number into one of the page's number fields and leaves it, as a user does. */
async function setNumber(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByLabel(label, { exact: true }).blur()
}

async function download(page: Page, name: RegExp) {
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const file = await saving
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

/** Colour of one pixel of the preview as it is drawn now. */
function viewPixel(page: Page, x: number, y: number) {
  return view(page).evaluate((canvas: HTMLCanvasElement, at) => [...canvas.getContext('2d')!.getImageData(at.x, at.y, 1, 1).data], { x, y })
}

// ---- Finding the studio ----

test('Start here, the home group and the tool search all lead to Background Studio at its own address', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('region', { name: 'Start here' }).getByRole('button', { name: 'Background Studio' }).click()
  await expect(page).toHaveURL(/\/background-studio$/)
  await expect(page.getByRole('heading', { name: 'Background Studio', level: 3 })).toBeVisible()
  await page.getByRole('button', { name: 'Back to home' }).click()
  await expect(page).toHaveURL(/\/$/)

  await expect(page.getByRole('button', { name: /^Weapons, objects, effects & backgrounds/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#home-group-assets .home-tile')).toHaveCount(4)
  await page.getByRole('searchbox', { name: 'Find a tool' }).fill('parallax')
  await expect(page.getByRole('status').filter({ hasText: 'matching tool' })).toHaveText('1 matching tool')
  await page.locator('[data-home-tool="backgroundStudio"]').getByRole('button').first().click()
  await expect(page).toHaveURL(/\/background-studio$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Background Studio', level: 3 })).toBeVisible()
})

// ---- Scene and layers ----

test('the studio starts with the forest scene: four layers from the back to the front, on one square sheet', async ({ page }) => {
  await openStudio(page)
  await expect(page.locator('.bg-layer')).toHaveCount(4)
  expect(await order(page)).toEqual(['back', 'far', 'mid', 'near'])
  for (const [index, name] of LABELS.entries()) await expect(page.getByLabel(`Name of layer ${index + 1}`)).toHaveValue(name)
  await expect(page.getByLabel('What Far shows')).toHaveValue('distant rolling forested hills in hazy blue-green')
  await expect(page.getByLabel('Height of Far (%)')).toHaveValue('60')
  await expect(page.getByLabel('Height of Backdrop (%)')).toHaveCount(0)
  await expect(page.locator('.ca-job')).toContainText('4 strips, one per layer · 1:1 image')
  await expect(page.locator('.ca-job')).toContainText('Backdrop · Far · Middle · Near')
  await expect(page.locator('.ant-select').filter({ has: page.getByLabel('Game view') })).toContainText('480×270')
  await expect(page.getByRole('button', { name: 'Generate background (4 layers)' })).toBeDisabled() // no agent token yet
})

test('another scene replaces the layers; clouds, a foreground and own layers are added up to six', async ({ page }) => {
  await openStudio(page)
  await chooseScene(page, 'Desert')
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(page.getByLabel('What Far shows')).toHaveValue('distant mesas and buttes in faded orange')

  await page.getByRole('button', { name: 'Add clouds' }).click()
  expect(await order(page)).toEqual(['back', 'clouds', 'far', 'mid', 'near'])
  await expect(page.locator('.ca-job')).toContainText('5 strips, one per layer · 4:5 image')
  await expect(page.getByLabel('Height of Clouds (%)')).toHaveCount(0) // floating layers have no height
  await page.getByRole('button', { name: 'Add foreground' }).click()
  expect(await order(page)).toEqual(['back', 'clouds', 'far', 'mid', 'near', 'front'])
  await expect(page.locator('.ca-job')).toContainText('6 strips, one per layer · 2:3 image')
  for (const name of ['Add clouds', 'Add foreground', 'Add a layer']) await expect(page.getByRole('button', { name })).toBeDisabled()
  await expect(page.getByText('A background holds up to 6 layers.')).toBeVisible()

  await page.getByRole('button', { name: 'Remove Clouds' }).click()
  await page.getByRole('button', { name: 'Add a layer' }).click()
  expect(await order(page)).toEqual(['back', 'far', 'mid', 'near', 'front', 'custom'])
  await expect(page.getByLabel('Name of layer 6')).toHaveValue('Layer 6')
  await expect(page.getByText('Describe every layer.')).toBeVisible()
  await expect(page.locator('.ca-job').getByRole('button', { name: 'Generate' })).toBeDisabled()
  await page.getByLabel('What Layer 6 shows').fill('a row of street lamps')
  await expect(page.getByText('Describe every layer.')).toHaveCount(0)
  await expect(page.locator('.ca-job').getByRole('button', { name: 'Generate' })).toBeEnabled()
})

test('layers can be renamed, retyped, moved and removed, and the page says when none is left', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('Name of layer 2').fill('Castle')
  await expect(page.getByLabel('What Castle shows')).toHaveValue('distant rolling forested hills in hazy blue-green')
  await expect(page.locator('.ca-job')).toContainText('Backdrop · Castle · Middle · Near')

  await choose(page, 'Type of Castle', 'Floating')
  await expect(page.getByLabel('Height of Castle (%)')).toHaveCount(0)
  await choose(page, 'Type of Castle', 'Standing')
  await setNumber(page, 'Height of Castle (%)', '75')
  await expect(page.getByLabel('Height of Castle (%)')).toHaveValue('75')

  await expect(page.getByRole('button', { name: 'Move Backdrop back' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Move Near forward' })).toBeDisabled()
  await page.getByRole('button', { name: 'Move Castle forward' }).click()
  expect(await order(page)).toEqual(['back', 'mid', 'far', 'near'])
  await page.getByRole('button', { name: 'Move Castle back' }).click()
  expect(await order(page)).toEqual(['back', 'far', 'mid', 'near'])

  for (const name of ['Backdrop', 'Castle', 'Middle', 'Near']) await page.getByRole('button', { name: `Remove ${name}` }).click()
  await expect(page.locator('.bg-layer')).toHaveCount(0)
  await expect(page.getByText('Add at least one layer.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import sheet PNG' })).toBeDisabled()
})

test('a scene brings the screen colour its palette stays away from, and a colour of one’s own is kept', async ({ page }) => {
  await openStudio(page)
  await page.getByText('Advanced settings', { exact: true }).click()
  const colour = page.getByLabel('Background colour', { exact: true })
  await expect(colour).toHaveValue('#FF00FF')
  await expect(page.getByText('and sets the background colour to one the scene’s palette stays away from')).toBeVisible()

  // A night city is drawn in purples, so it stands on green.
  await chooseScene(page, 'City at night')
  await expect(colour).toHaveValue('#FF00FF') // choosing in the list changes nothing until the scene is used
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(colour).toHaveValue('#00FF00')
  const guide = await download(page, /Layout guide$/)
  // Four strips: the far layer is the second, and its top rows are screen.
  const [width, height] = pngSize(guide.bytes)
  const [farTop] = await pixels(page, guide.bytes, [[width! / 2, height! / 4 + 4]])
  near(farTop!, [0, 255, 0, 255], 2)

  // Another scene swaps one scene's colour for its own.
  await chooseScene(page, 'Forest')
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(colour).toHaveValue('#FF00FF')

  // A colour of one's own is no scene's: it stays when a layer is added and when another scene is used.
  await colour.fill('cyan')
  await page.getByRole('button', { name: 'Add clouds' }).click()
  await expect(colour).toHaveValue('cyan')
  await chooseScene(page, 'City at night')
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(page.getByLabel('What Far shows')).toHaveValue('a distant skyline of skyscrapers with tiny lit windows')
  await expect(colour).toHaveValue('cyan')

  // Text that is no colour is replaced, and so is a scene colour typed by name.
  await colour.fill('neon')
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(colour).toHaveValue('#00FF00')
  await colour.fill('green')
  await chooseScene(page, 'Forest')
  await page.getByRole('button', { name: 'Use this scene' }).click()
  await expect(colour).toHaveValue('#FF00FF')
})

test('the layout guide shows one strip per layer: grey for a backdrop, the screen colour around the others', async ({ page }) => {
  await openStudio(page)
  await page.getByRole('button', { name: 'Add clouds' }).click()
  const guide = await download(page, /Layout guide$/)
  expect(guide.name).toBe('layout-guide-5-strips.png')
  expect(pngSize(guide.bytes)).toEqual([768, 960]) // 4:5, five strips of 192 rows
  const [backdrop, cloudsCorner, cloudsShape, farTop, farBottom, nearTop] = await pixels(page, guide.bytes, [[10, 96], [2, 194], [96, 290], [384, 390], [384, 570], [384, 800]])
  near(backdrop!, [138, 138, 138, 255], 2)
  near(cloudsCorner!, [255, 0, 255, 255], 2)
  near(cloudsShape!, [170, 170, 170, 255], 2) // the magenta screen is dark, so the shapes are light grey
  near(farTop!, [255, 0, 255, 255], 2)
  near(farBottom!, [170, 170, 170, 255], 2)
  near(nearTop!, [255, 0, 255, 255], 2)
})

// ---- From a sheet to a background ----

test('an imported sheet becomes a background: every layer as tall as the view, joined the way that suits it', async ({ page }) => {
  await withResult(page)
  await expect(page.locator('.ca-job')).toHaveAttribute('data-status', 'done')
  await expect(page.locator('.ca-job img')).toBeVisible()
  await expect(page.getByText('4 layers · 480×270 px view')).toBeVisible()
  await expect(view(page)).toHaveAttribute('width', '480')
  await expect(view(page)).toHaveAttribute('height', '270')
  expect(await rowSlugs(page)).toEqual(['backdrop', 'far', 'middle', 'near'])

  // The backdrop, the waving and the level layers already repeat; the climbing one gets its ends overlapped.
  for (const [slug, size] of [['backdrop', '1080×270'], ['far', '864×270'], ['middle', '1080×270'], ['near', '1080×270']] as const) {
    await expect(row(page, slug).locator('[data-size]')).toHaveText(size)
  }
  for (const slug of ['backdrop', 'middle', 'near']) {
    await expect(row(page, slug).locator('.ant-select')).toContainText('As drawn')
    await expect(row(page, slug).locator('[data-seam]')).toHaveAttribute('data-seam', 'none')
  }
  await expect(row(page, 'far').locator('.ant-select')).toContainText('Overlap ends')
  await expect(row(page, 'far').locator('[data-seam]')).toHaveText('Seam shows')
  for (const [index, speed] of ['0.05', '0.20', '0.45', '0.75'].entries()) await expect(page.getByLabel(`Speed of ${LABELS[index]}`)).toHaveValue(speed)
  for (const label of LABELS) await expect(page.getByLabel(`Drift of ${label}`)).toHaveValue('0')
})

test('a layer whose ends cannot meet is mirrored instead: twice as wide and without a seam', async ({ page }) => {
  await withResult(page)
  await choose(page, 'Repeat of Far', 'Mirror')
  await expect(row(page, 'far').locator('[data-size]')).toHaveText('2160×270')
  await expect(row(page, 'far').locator('[data-seam]')).toHaveText('No seam')
  await choose(page, 'Repeat of Far', 'As drawn')
  await expect(row(page, 'far').locator('[data-size]')).toHaveText('1080×270')
  await expect(row(page, 'far').locator('[data-seam]')).toHaveText('Seam shows')
})

test('the preview scrolls, stops, starts over and follows the camera speed', async ({ page }) => {
  await withResult(page)
  await expect(view(page)).toHaveAttribute('data-playing', 'true')
  await expect.poll(() => camera(page)).toBeGreaterThan(20)
  await page.getByRole('button', { name: /Pause$/ }).click()
  await expect(view(page)).toHaveAttribute('data-playing', 'false')
  const stopped = await camera(page)
  await page.waitForTimeout(300)
  expect(await camera(page)).toBe(stopped)

  await page.getByRole('button', { name: /Back to start$/ }).click()
  await expect(view(page)).toHaveAttribute('data-camera', '0')
  // At the start the sky shows at the top and the near layer along the bottom.
  near(await viewPixel(page, 5, 5), [...SKY, 255], 1)
  near(await viewPixel(page, 5, 265), [...NEAR, 255], 1)
  near(await viewPixel(page, 475, 265), [...NEAR, 255], 1)

  await setNumber(page, 'Camera speed (px/s)', '-300')
  await page.getByRole('button', { name: /Play$/ }).click()
  await expect.poll(() => camera(page)).toBeLessThan(-40)
})

test('people who ask for less motion get a still preview until they press Play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withResult(page)
  await expect(view(page)).toHaveAttribute('data-playing', 'false')
  await expect(view(page)).toHaveAttribute('data-camera', '0')
  await expect(page.getByRole('button', { name: /Play$/ })).toBeVisible()
  near(await viewPixel(page, 5, 5), [...SKY, 255], 1)
  await page.getByRole('button', { name: /Play$/ }).click()
  await expect.poll(() => camera(page)).toBeGreaterThan(10)
})

test('a layer faster than the world goes in front of the game; speed, drift and name are kept in recent results', async ({ page }) => {
  await withResult(page)
  await expect(page.locator('.bg-layers').getByText('In front of the game')).toHaveCount(0) // the hint under the table says it too
  await setNumber(page, 'Speed of Near', '1.3')
  await expect(row(page, 'near').getByText('In front of the game')).toBeVisible()
  await setNumber(page, 'Drift of Backdrop', '-8')
  await choose(page, 'Repeat of Far', 'Mirror')
  await page.getByLabel('Result name').fill('Forest at dusk')
  await page.getByLabel('Result name').blur()
  await expect(page.getByRole('heading', { name: 'Forest at dusk', level: 4 })).toBeVisible()

  const recent = page.getByRole('region', { name: 'Recent results' })
  await expect(recent.getByText('Forest at dusk')).toBeVisible()
  await expect(recent).toContainText('4 layers · 480×270')
  await page.reload()
  await expect(page.locator('.bg-layers')).toHaveCount(0)
  await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Open' }).click()
  await expect(page.getByLabel('Speed of Near')).toHaveValue('1.30')
  await expect(page.getByLabel('Drift of Backdrop')).toHaveValue('-8')
  await expect(row(page, 'far').locator('[data-size]')).toHaveText('2160×270')
  await expect(row(page, 'near').getByText('In front of the game')).toBeVisible()

  await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('region', { name: 'Recent results' }).getByText('No saved results yet.')).toBeVisible()
})

test('the background is named after its name field, then its theme, then the studio', async ({ page }) => {
  await openStudio(page)
  const sheet = await stripSheet(page, FOUR)
  await importSheet(page, sheet)
  await expect(page.getByRole('heading', { name: 'Background Studio', level: 4 })).toBeVisible()
  await page.getByLabel('Theme and palette').fill('late autumn at dusk')
  await importSheet(page, sheet)
  await expect(page.getByRole('heading', { name: 'late autumn at dusk', level: 4 })).toBeVisible()
  await page.getByLabel('Background name').fill('Autumn hills')
  await importSheet(page, sheet)
  await expect(page.getByRole('heading', { name: 'Autumn hills', level: 4 })).toBeVisible()
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(4)
  expect((await download(page, /Download layers ZIP$/)).name).toBe('Autumn_hills.zip')
})

test('another view size cuts the same sheet again instead of asking for a new one', async ({ page }) => {
  await withResult(page)
  await choose(page, 'Game view', '640×360')
  await expect(page.getByText('4 layers · 640×360 px view')).toBeVisible()
  await expect(row(page, 'backdrop').locator('[data-size]')).toHaveText('1440×360')
  await expect(view(page)).toHaveAttribute('height', '360')
  await expect(page.locator('.ca-job')).toHaveAttribute('data-status', 'done')
  await expect(page.getByRole('region', { name: 'Recent results' }).locator('[data-recent]')).toHaveCount(2)
})

test('strips the model left empty or drew without a see-through part are named', async ({ page }) => {
  await openStudio(page)
  await importSheet(page, await stripSheet(page, [{ shape: 'fill', colour: SKY }, { shape: 'flat', colour: FAR }, { shape: 'empty', colour: MID }, { shape: 'fill', colour: NEAR }]))
  await expect(page.locator('[data-sheet-empty]')).toHaveText('Not drawn: Middle')
  await expect(page.locator('[data-sheet-solid]')).toHaveText('No see-through part, so the layers behind are hidden: Near')
  await expect(page.locator('.bg-layers tbody tr')).toHaveCount(4)
})

test('a file that is no image or too small is refused on the sheet, and a good one clears the message', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('Import sheet PNG').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]) })
  await expect(page.locator('.ca-job').getByRole('alert')).toHaveText('The image could not be read.')
  await expect(page.locator('.ca-job')).toHaveAttribute('data-status', 'failed')
  await importSheet(page, await layerImage(page, 8, 8, SKY))
  await expect(page.locator('.ca-job').getByRole('alert')).toHaveText('The image is too small for this grid.')
  await expect(page.locator('.bg-layers')).toHaveCount(0)
  await importSheet(page, await stripSheet(page, FOUR))
  await expect(page.locator('.ca-job')).toHaveAttribute('data-status', 'done')
  await expect(page.locator('.ca-job').getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Discard generated sheets' }).click()
  await expect(page.locator('.ca-job')).toHaveAttribute('data-status', 'pending')
  await expect(page.locator('.bg-layers tbody tr')).toHaveCount(4) // the background that was built stays open
})

// ---- Own layer images ----

test('own images become a background in file-name order, at one scale, with speeds rising to the front', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('Import layer images').setInputFiles([
    { name: '10-front.png', mimeType: 'image/png', buffer: await layerImage(page, 320, 40, FRONT, 10) },
    { name: '2-hills.png', mimeType: 'image/png', buffer: await layerImage(page, 320, 180, MID, 120, '#ff00ff') },
    { name: '1-sky.png', mimeType: 'image/png', buffer: await layerImage(page, 320, 180, SKY) },
  ])
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(3)
  expect(await rowSlugs(page)).toEqual(['1_sky', '2_hills', '10_front'])
  for (const [slug, size, speed, label] of [['1_sky', '480×270', '0.05', '1-sky'], ['2_hills', '480×270', '0.40', '2-hills'], ['10_front', '480×60', '0.75', '10-front']] as const) {
    await expect(row(page, slug).locator('[data-size]')).toHaveText(size)
    await expect(page.getByLabel(`Speed of ${label}`)).toHaveValue(speed)
    await expect(row(page, slug).locator('[data-seam]')).toHaveAttribute('data-seam', 'none')
  }
  await page.getByRole('button', { name: /Pause$/ }).click()
  await page.getByRole('button', { name: /Back to start$/ }).click()
  await expect(view(page)).toHaveAttribute('data-camera', '0')
  near(await viewPixel(page, 100, 100), [...SKY, 255], 1) // the hills image's screen colour was cut out
  near(await viewPixel(page, 100, 200), [...MID, 255], 1)
  near(await viewPixel(page, 100, 240), [...FRONT, 255], 1) // the low strip stands on the bottom edge

  const zip = await JSZip.loadAsync((await download(page, /Download layers ZIP$/)).bytes)
  const manifest = JSON.parse(await zip.file('parallax.json')!.async('string'))
  expect(manifest.layers.map((layer: { name: string; kind: string; top: number; height: number }) => [layer.name, layer.kind, layer.top, layer.height]))
    .toEqual([['1_sky', 'fill', 0, 270], ['2_hills', 'ground', 0, 270], ['10_front', 'ground', 210, 60]])
})

test('more images than a background holds, or one that cannot be read, are refused with a message', async ({ page }) => {
  await openStudio(page)
  const image = await layerImage(page, 64, 32, SKY)
  await page.getByLabel('Import layer images').setInputFiles(Array.from({ length: 11 }, (_, index) => ({ name: `layer-${index}.png`, mimeType: 'image/png', buffer: image })))
  await expect(page.getByText('A background holds up to 10 images.')).toBeVisible()
  await page.getByLabel('Import layer images').setInputFiles([
    { name: 'sky.png', mimeType: 'image/png', buffer: image }, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([9, 9, 9]) },
  ])
  await expect(page.getByText('The image could not be read.')).toBeVisible()
  await expect(page.locator('.bg-layers')).toHaveCount(0)
})

// ---- Exports ----

test('the layers ZIP holds one PNG per layer, a flat picture, the manifest and a note', async ({ page }) => {
  await withResult(page)
  const file = await download(page, /Download layers ZIP$/)
  expect(file.name).toBe('Background_Studio.zip')
  const zip = await JSZip.loadAsync(file.bytes)
  expect(Object.keys(zip.files).filter(name => !name.endsWith('/')).sort()).toEqual([
    'README.txt', 'flat.png', 'layers/01_backdrop.png', 'layers/02_far.png', 'layers/03_middle.png', 'layers/04_near.png', 'parallax.json',
  ])
  const manifest = JSON.parse(await zip.file('parallax.json')!.async('string'))
  expect(manifest).toMatchObject({ format: 'spritebook-parallax', version: 1, name: 'Background Studio', view: { width: 480, height: 270 } })
  expect(manifest.layers).toEqual([
    { name: 'backdrop', label: 'Backdrop', file: 'layers/01_backdrop.png', kind: 'fill', width: 1080, height: 270, top: 0, speed: 0.05, drift: 0, repeat: 'asDrawn', inFront: false },
    { name: 'far', label: 'Far', file: 'layers/02_far.png', kind: 'ground', width: 864, height: 270, top: 0, speed: 0.2, drift: 0, repeat: 'overlap', inFront: false },
    { name: 'middle', label: 'Middle', file: 'layers/03_middle.png', kind: 'ground', width: 1080, height: 270, top: 0, speed: 0.45, drift: 0, repeat: 'asDrawn', inFront: false },
    { name: 'near', label: 'Near', file: 'layers/04_near.png', kind: 'ground', width: 1080, height: 270, top: 0, speed: 0.75, drift: 0, repeat: 'asDrawn', inFront: false },
  ])
  for (const layer of manifest.layers as { file: string; width: number; height: number }[]) {
    expect(pngSize(await zip.file(layer.file)!.async('nodebuffer')), layer.file).toEqual([layer.width, layer.height])
  }
  // The near layer is see-through above its outline (70% down) and solid below; no screen colour is left anywhere.
  const nearPng = await zip.file('layers/04_near.png')!.async('nodebuffer')
  const [above, below, corner] = await pixels(page, nearPng, [[500, 100], [500, 230], [0, 0]])
  expect(above![3]).toBe(0)
  near(below!, [...NEAR, 255], 1)
  expect(corner![3]).toBe(0)
  // The layers repeat at different widths, so the flat picture is one view wide.
  expect(pngSize(await zip.file('flat.png')!.async('nodebuffer'))).toEqual([480, 270])
  expect(await zip.file('README.txt')!.async('string')).toContain('camera × speed − drift × seconds')
})

test('when every layer repeats at one width the flat picture is that wide and loops as a single background', async ({ page }) => {
  await withResult(page)
  await choose(page, 'Repeat of Far', 'As drawn')
  await expect(row(page, 'far').locator('[data-size]')).toHaveText('1080×270')
  const zip = await JSZip.loadAsync((await download(page, /Download layers ZIP$/)).bytes)
  const flat = await zip.file('flat.png')!.async('nodebuffer')
  expect(pngSize(flat)).toEqual([1080, 270])
  const [sky, ground] = await pixels(page, flat, [[900, 5], [900, 265]])
  near(sky!, [...SKY, 255], 1)
  near(ground!, [...NEAR, 255], 1)
})

test('the Godot scene has one Parallax2D per layer with its speed, width, drift and place among the game', async ({ page }, testInfo) => {
  await openStudio(page)
  await page.getByRole('button', { name: 'Add clouds' }).click()
  await page.getByRole('button', { name: 'Add foreground' }).click()
  await page.getByLabel('Background name').fill('Forest at dusk')
  await importSheet(page, await stripSheet(page, SIX, 600, 150))
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(6)
  await expect(page.locator('.bg-layers [data-seam="none"]')).toHaveCount(6)
  const file = await download(page, /Download for Godot$/)
  expect(file.name).toBe('Forest_at_dusk-godot.zip')
  const zip = await JSZip.loadAsync(file.bytes)
  expect(Object.keys(zip.files).filter(name => !name.endsWith('/')).sort()).toEqual([
    'Forest_at_dusk.tscn', 'Forest_at_dusk_demo.tscn', 'README.txt', 'layers/01_backdrop.png', 'layers/02_clouds.png', 'layers/03_far.png',
    'layers/04_middle.png', 'layers/05_near.png', 'layers/06_foreground.png',
  ])
  const scene = await zip.file('Forest_at_dusk.tscn')!.async('string')
  expect(scene).toContain('[gd_scene load_steps=7 format=3]')
  expect(scene).toContain('[ext_resource type="Texture2D" path="layers/02_clouds.png" id="layer_2"]')
  expect(scene).toContain('[node name="ForestAtDusk" type="Node2D"]\ntexture_filter = 1')
  expect(scene).toContain('[node name="Backdrop" type="Parallax2D" parent="."]\nz_index = -100\nscroll_scale = Vector2(0.05, 0)\nrepeat_size = Vector2(1080, 0)\n\n')
  expect(scene).toContain('[node name="Clouds" type="Parallax2D" parent="."]\nz_index = -99\nscroll_scale = Vector2(0.1, 0)\nrepeat_size = Vector2(1080, 0)\nautoscroll = Vector2(-4, 0)\n\n')
  expect(scene).toContain('[node name="Near" type="Parallax2D" parent="."]\nz_index = -96\nscroll_scale = Vector2(0.75, 0)')
  expect(scene).toContain('[node name="Foreground" type="Parallax2D" parent="."]\nz_index = 100\nscroll_scale = Vector2(1.3, 0)')
  expect(scene).toContain('[node name="Sprite" type="Sprite2D" parent="Foreground"]\ntexture = ExtResource("layer_6")\ncentered = false')
  expect(scene.match(/type="Parallax2D"/g)).toHaveLength(6)
  expect(scene.match(/type="Sprite2D"/g)).toHaveLength(6)
  expect(scene).not.toContain('repeat_times') // every layer is wider than the two view widths its copies must cover

  const demo = await zip.file('Forest_at_dusk_demo.tscn')!.async('string')
  expect(demo).toContain('[ext_resource type="PackedScene" path="Forest_at_dusk.tscn" id="background"]')
  expect(demo).toContain('extends Camera2D')
  expect(demo).toContain('get_viewport_rect().size.y / 270.0')
  expect(demo).toContain('[node name="Camera" type="Camera2D" parent="."]\nanchor_mode = 0\nscript = SubResource("pan")')
  const note = await zip.file('README.txt')!.async('string')
  expect(note).toContain('Forest_at_dusk.tscn')
  expect(note).toContain('480×270 px view')
  expect(note).not.toContain('{')

  // In Godot itself: the scene loads, and its layers sit where the preview's rule says as a camera moves.
  test.skip(!GODOT || !existsSync(GODOT), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(300_000)
  const dir = testInfo.outputPath('godot-background')
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue
    const target = join(dir, entry.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await entry.async('nodebuffer'))
  }
  await writeFile(join(dir, 'project.godot'), ['config_version=5', '', '[application]', 'config/name="parallax-smoke"', ''].join('\n'))
  await copyFile('tests/fixtures/godot/parallax_smoke.gd', join(dir, 'parallax_smoke.gd'))
  const imported = await run(GODOT, ['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await run(GODOT, ['--headless', '--path', dir, '--fixed-fps', '60', '--script', 'res://parallax_smoke.gd'])
  expect(smoke.output).toContain('Parallax smoke: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})

test('a layer narrower than the view is repeated often enough in Godot, and a low one hangs at its height', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('Import layer images').setInputFiles([
    { name: 'a-sky.png', mimeType: 'image/png', buffer: await layerImage(page, 320, 180, SKY) },
    { name: 'b-grass.png', mimeType: 'image/png', buffer: await layerImage(page, 64, 40, MID, 10) },
  ])
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(2)
  await expect(row(page, 'b_grass').locator('[data-size]')).toHaveText('96×60')
  const zip = await JSZip.loadAsync((await download(page, /Download for Godot$/)).bytes)
  const scene = await zip.file('Background_Studio.tscn')!.async('string')
  expect(scene).toContain('[node name="ASky" type="Parallax2D" parent="."]\nz_index = -100\nscroll_scale = Vector2(0.05, 0)\nrepeat_size = Vector2(480, 0)\nrepeat_times = 2')
  // 480 px of view, covered twice over by a 96 px layer, takes 10 copies.
  expect(scene).toContain('[node name="BGrass" type="Parallax2D" parent="."]\nz_index = -99\nscroll_scale = Vector2(0.75, 0)\nrepeat_size = Vector2(96, 0)\nrepeat_times = 10')
  expect(scene).toContain('[node name="Sprite" type="Sprite2D" parent="BGrass"]\nposition = Vector2(0, 210)\ntexture = ExtResource("layer_2")')
})

test('the Unity package holds point-filtered sprites, a prefab wired to the parallax component, and the script', async ({ page }, testInfo) => {
  await withResult(page)
  await setNumber(page, 'Speed of Near', '1.2')
  await setNumber(page, 'Drift of Backdrop', '-6')
  await expect(row(page, 'near').getByText('In front of the game')).toBeVisible()
  const file = await download(page, /Unity package$/)
  expect(file.name).toBe('Background_Studio.unitypackage')
  const files = unpackUnity(file.bytes)
  const folder = 'Assets/SpriteBook/Background_Studio/'
  expect([...files.keys()].sort()).toEqual([
    folder + 'Background_Studio.prefab', folder + 'README.txt', folder + 'layers/01_backdrop.png', folder + 'layers/02_far.png',
    folder + 'layers/03_middle.png', folder + 'layers/04_near.png', 'Assets/SpriteBook/Scripts/SpriteBookParallax.cs',
  ].sort())

  const script = files.get('Assets/SpriteBook/Scripts/SpriteBookParallax.cs')!
  expect(script.asset.toString('utf8')).toContain('public class SpriteBookParallax : MonoBehaviour')
  const scriptGuid = /guid: ([0-9a-f]{32})/.exec(script.meta)![1]!
  const texture = files.get(folder + 'layers/04_near.png')!
  expect(pngSize(texture.asset)).toEqual([1080, 270])
  for (const setting of ['filterMode: 0', 'spritePixelsToUnits: 1', 'spritePivot: {x: 0, y: 1}', 'enableMipMap: 0']) expect(texture.meta).toContain(setting)

  const prefab = files.get(folder + 'Background_Studio.prefab')!.asset.toString('utf8')
  expect(prefab).toContain(`m_Script: {fileID: 11500000, guid: ${scriptGuid}, type: 3}`)
  expect(prefab).toContain('  viewHeight: 270\n  fitToCamera: 1\n  layers:\n')
  const layers = [...prefab.matchAll(/ {2}- tile: \{fileID: (\d+)\}\n {4}width: ([\d.]+)\n {4}speed: ([\d.]+)\n {4}drift: (-?[\d.]+)/g)]
  expect(layers.map(match => match.slice(2).map(Number))).toEqual([[1080, 0.05, -6], [864, 0.2, 0], [1080, 0.45, 0], [1080, 1.2, 0]])
  // Every layer entry points at the SpriteRenderer of its own tile, which shows that layer's texture.
  const renderers = new Map([...prefab.matchAll(/--- !u!212 &(\d+)\nSpriteRenderer:[\s\S]*?m_SortingOrder: (-?\d+)\n {2}m_Sprite: \{fileID: 21300000, guid: ([0-9a-f]{32}), type: 3\}/g)]
    .map(match => [match[1]!, { order: Number(match[2]), guid: match[3]! }]))
  expect(renderers.size).toBe(4)
  const slugs = ['01_backdrop', '02_far', '03_middle', '04_near']
  expect(layers.map(match => renderers.get(match[1]!)!.order)).toEqual([-100, -99, -98, 100]) // the fast near layer sorts in front of the game
  layers.forEach((match, index) => {
    expect(files.get(`${folder}layers/${slugs[index]}.png`)!.meta).toContain(`guid: ${renderers.get(match[1]!)!.guid}`)
  })
  expect(prefab.match(/m_Name: 'Tile'/g)).toHaveLength(4)
  for (const name of ['backdrop', 'far', 'middle', 'near', 'Background_Studio']) expect(prefab).toContain(`m_Name: '${name}'`)
  const note = files.get(folder + 'README.txt')!.asset.toString('utf8')
  expect(note).toContain('Background_Studio.prefab')
  expect(note).not.toContain('{')

  // The component compiles and its camera maths holds, against stand-ins for Unity's classes (not Unity itself).
  test.skip(!DOTNET, 'Set SPRITEBOOK_DOTNET to a dotnet executable to compile the component and run its camera maths')
  test.setTimeout(300_000)
  const dir = testInfo.outputPath('unity-parallax')
  await mkdir(dir, { recursive: true })
  for (const name of ['Stubs.cs', 'Program.cs', 'sim.csproj']) await copyFile(join('tests/fixtures/unity/parallax', name), join(dir, name))
  await writeFile(join(dir, 'SpriteBookParallax.cs'), script.asset)
  const simulated = await run(DOTNET, ['run', '-c', 'Release', '--project', dir])
  expect(simulated.output).toContain('ALL CHECKS PASSED')
  expect(simulated.code, simulated.output).toBe(0)
})

// ---- Names and languages ----

test('the page, its layers and its exports read in Chinese', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'zh'))
  await page.goto('/background-studio')
  await expect(page.getByRole('heading', { name: '背景工作室', level: 3 })).toBeVisible()
  for (const [index, name] of ['背景', '远景', '中景', '近景'].entries()) await expect(page.getByLabel(`图层 ${index + 1} 的名称`)).toHaveValue(name)
  await page.getByLabel('导入图集 PNG').setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: await stripSheet(page, FOUR) })
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(4)
  await expect(page.getByText('4 个图层 · 480×270 像素画面')).toBeVisible()
  await expect(page.getByLabel('远景 的速度')).toHaveValue('0.20')
  await expect(row(page, 'far').locator('[data-seam]')).toHaveText('有接缝')
  // Chinese layer names keep their English export names, so files and nodes stay ASCII.
  const zip = await JSZip.loadAsync((await download(page, /下载图层 ZIP$/)).bytes)
  const manifest = JSON.parse(await zip.file('parallax.json')!.async('string'))
  expect(manifest.layers.map((layer: { name: string; label: string }) => [layer.name, layer.label])).toEqual([['backdrop', '背景'], ['far', '远景'], ['middle', '中景'], ['near', '近景']])
  expect(await zip.file('README.txt')!.async('string')).toContain('镜头位置 × 速度')
})

test('a renamed layer takes its export name from the new name, and a name that is not ASCII gets a numbered one', async ({ page }) => {
  await openStudio(page)
  await page.getByLabel('Name of layer 2').fill('Old Castle!')
  await page.getByLabel('Name of layer 3').fill('森')
  await page.getByLabel('Name of layer 4').fill('Old castle')
  await importSheet(page, await stripSheet(page, FOUR))
  await expect(page.locator('.bg-layers [data-seam]')).toHaveCount(4)
  expect(await rowSlugs(page)).toEqual(['backdrop', 'old_castle', 'layer_3', 'old_castle_2'])
  await expect(page.getByLabel('Speed of 森')).toHaveValue('0.45')
})
