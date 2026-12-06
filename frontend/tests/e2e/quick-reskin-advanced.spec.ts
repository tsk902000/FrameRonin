import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Route } from '@playwright/test'
import JSZip from 'jszip'

type Rect = { x: number; y: number; w: number; h: number; color: string }
type Rgb = [number, number, number]
type Reply = Buffer | 'fail' | 'hold'

interface Call { kind: 'design' | 'sequence' | 'repair'; prompt: string; references: Buffer[] }

async function png(page: Page, width: number, height: number, rects: Rect[]): Promise<Buffer> {
  return Buffer.from(await page.evaluate(([w, h, list]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    for (const r of list) { ctx.fillStyle = r.color; ctx.fillRect(r.x, r.y, r.w, r.h) }
    return canvas.toDataURL().split(',')[1]
  }, [width, height, rects] as const), 'base64')
}

async function pixels(page: Page, data: Buffer, points: [number, number][]): Promise<number[][]> {
  return page.evaluate(async ([encoded, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return list.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  }, [data.toString('base64'), points] as const)
}

/** The fixture agent: every drawn pixel of the first reference becomes one solid colour. */
async function recolor(page: Page, data: Buffer, rgb: Rgb): Promise<Buffer> {
  return Buffer.from(await page.evaluate(async ([encoded, color]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3] > 0) image.data.set([...color, 255], i)
    }
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  }, [data.toString('base64'), rgb] as const), 'base64')
}

const RED = '#ff0000', BLUE = '#0000ff'
const GREEN: Rgb = [0, 255, 0], NAVY: Rgb = [0, 0, 255], ORANGE: Rgb = [255, 128, 0]
const CLEAR = [0, 0, 0, 0]
const rgba = (rgb: Rgb) => [...rgb, 255]

/** Four 8 × 8 frames in a 32 × 8 strip: a red body that moves right and a blue marker in each top-left corner. */
async function sourceSheet(page: Page): Promise<Buffer> {
  const rects = [0, 1, 2, 3].flatMap(i => [{ x: i * 8 + 1 + i, y: 2, w: 3, h: 5, color: RED }, { x: i * 8, y: 0, w: 1, h: 1, color: BLUE }])
  return png(page, 32, 8, rects)
}

/** Fixture provider for the local bridge; `reply` decides the image (or a failure / a request that never answers). */
class Agent {
  calls: Call[] = []
  private held: (() => void)[] = []
  private readonly page: Page
  private readonly reply: (call: Call, index: number) => Promise<Reply>
  constructor(page: Page, reply: (call: Call, index: number) => Promise<Reply>) {
    this.page = page
    this.reply = reply
  }

  async install(): Promise<void> {
    await this.page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
    await this.page.route('**/api/image-agents/concurrency', route => route.fulfill({ json: { limit: 1 } }))
    await this.page.route('**/api/image-agents/generate-with-reference', route => this.handle(route))
  }

  release(): void { this.held.splice(0).forEach(resolve => resolve()) }

  sequenceCount(upTo: number): number {
    return this.calls.slice(0, upTo).filter(call => call.kind === 'sequence').length
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request()
    const form = await new Response(request.postDataBuffer(), { headers: { 'Content-Type': request.headers()['content-type'] } }).formData()
    const prompt = String(form.get('prompt'))
    const references = await Promise.all((form.getAll('reference') as File[]).map(async file => Buffer.from(await file.arrayBuffer())))
    const kind = prompt.startsWith('Design a new character') ? 'design' : prompt.startsWith('Repair problem frames') ? 'repair' : 'sequence'
    this.calls.push({ kind, prompt, references })
    const answer = await this.reply(this.calls[this.calls.length - 1], this.calls.length)
    if (answer === 'hold') {
      await new Promise<void>(resolve => this.held.push(resolve))
      await route.abort().catch(() => undefined)
      return
    }
    if (answer === 'fail') return route.fulfill({ status: 500, json: { detail: 'Fixture renderer offline' } })
    await route.fulfill({ contentType: 'image/png', body: answer })
  }
}

async function chooseOption(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).first().click()
  await page.locator(`.ant-select-item-option[title="${option}"]`).click()
}

const selectNamed = (page: Page, label: string) => page.locator('.ant-select').filter({ has: page.getByRole('combobox', { name: label }) })

/** Open Quick Reskin from the home page; after a reload the app may already be showing it. */
async function reopen(page: Page) {
  const launcher = page.getByRole('button', { name: 'Quick Reskin', exact: true })
  const tabs = page.getByText('Advanced projects', { exact: true })
  await expect(launcher.or(tabs).first()).toBeVisible()
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  if (!await tabs.isVisible()) await launcher.click()
  await expect(tabs).toBeVisible()
}

async function openAdvanced(page: Page) {
  await page.goto('/')
  await reopen(page)
  await page.getByText('Advanced projects', { exact: true }).click()
  await expect(page.getByText(/Projects save automatically in this browser\./)).toBeVisible()
}

async function createProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Project name').fill(name)
  await page.getByRole('button', { name: 'Create project' }).click()
  await expect(page.getByRole('button', { name: 'Choose source sheet' })).toBeVisible()
  await expect(selectNamed(page, 'Current project')).toContainText(name)
}

async function uploadSheet(page: Page) {
  await chooseOption(page, 'Slicing method', 'Horizontal strip')
  await page.getByLabel('Columns', { exact: true }).fill('4')
  await page.getByLabel('Columns', { exact: true }).press('Tab')
  await page.locator('input[type=file][aria-label="Choose source sheet"]').setInputFiles({ name: 'walk.png', mimeType: 'image/png', buffer: await sourceSheet(page) })
  await expect(page.getByText('4 frames · 32 × 8 px sheet')).toBeVisible()
}

async function connectAgent(page: Page) {
  await page.getByLabel('Local connection token').fill('advanced-fixture-token-0123456789')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Codex detected locally.')).toBeVisible()
}

async function clearDock(page: Page) {
  const clear = page.getByRole('region', { name: 'Background image jobs' }).getByRole('button', { name: 'Clear finished' })
  if (await clear.isVisible() && await clear.isEnabled()) await clear.click()
}

async function setFramesPerRequest(page: Page, value: string) {
  await page.getByLabel('Frames per request').fill(value)
  await page.getByLabel('Frames per request').press('Tab')
}

/** Project with a sheet, keyframes 1 and 3, a described character and an adopted design. */
async function adoptedDesign(page: Page, agent: Agent) {
  await openAdvanced(page)
  await createProject(page, 'Knight')
  await connectAgent(page)
  await uploadSheet(page)
  await page.getByLabel('Select keyframes by number').fill('1, 3')
  await page.getByRole('button', { name: 'Apply' }).first().click()
  await expect(page.getByText('Keyframes: 1, 3').first()).toBeVisible()
  await page.getByLabel('Character description').fill('Knight in green armour')
  await page.getByLabel('Character description').press('Tab')
  await chooseOption(page, 'Cape', 'Long cape')
  await page.getByLabel('Cape color').fill('crimson')
  await page.getByLabel('Cape color').press('Tab')
  await page.getByRole('button', { name: 'Generate character design' }).click()
  const candidate = page.getByRole('group', { name: 'Design candidates 1' })
  await candidate.getByRole('button', { name: 'Adopt this design' }).click()
  await expect(candidate.getByText('Adopted')).toBeVisible()
  expect(agent.calls[0].kind).toBe('design')
  await clearDock(page)
}

async function downloadResult(page: Page): Promise<JSZip> {
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download result (ZIP)' }).click()
  return JSZip.loadAsync(await readFile(await (await event).path()))
}

async function frame(page: Page, zip: JSZip, n: number, points: [number, number][]): Promise<number[][]> {
  return pixels(page, await zip.file(`frames/frame_000${n}.png`)!.async('nodebuffer'), points)
}

const runCard = (page: Page, title: string) => page.getByRole('region', { name: title })
const versionCount = (page: Page) => page.getByRole('list', { name: 'Versions' }).getByRole('listitem')

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

test('projects persist across reloads and can be renamed, switched and deleted', async ({ page }) => {
  test.setTimeout(120000)
  await openAdvanced(page)
  await expect(page.getByText('No local projects yet. Create one to start.')).toBeVisible()
  await createProject(page, 'Alpha')
  await uploadSheet(page)
  await page.getByLabel('Select keyframes by number').fill('2')
  await page.getByRole('button', { name: 'Apply' }).first().click()
  await expect(page.getByText('Keyframes: 2').first()).toBeVisible()
  await page.getByLabel('Character description').fill('Persisted hero')
  await page.getByLabel('Character description').press('Tab')
  await chooseOption(page, 'Helmet', 'Horned helmet')
  await expect(selectNamed(page, 'Helmet')).toContainText('Horned helmet')

  await page.reload()
  await reopen(page)
  await expect(page.getByText('4 frames · 32 × 8 px sheet')).toBeVisible()
  await expect(page.getByText('Keyframes: 2').first()).toBeVisible()
  await expect(page.getByLabel('Character description')).toHaveValue('Persisted hero')
  await expect(selectNamed(page, 'Helmet')).toContainText('Horned helmet')

  await createProject(page, 'Beta')
  await chooseOption(page, 'Current project', 'Alpha · 4')
  await expect(page.getByText('Keyframes: 2').first()).toBeVisible()
  await page.getByRole('button', { name: 'Rename project' }).click()
  await page.getByLabel('Project name').fill('Alpha renamed')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(selectNamed(page, 'Current project')).toContainText('Alpha renamed')

  await page.reload()
  await reopen(page)
  await expect(page.getByText('4 frames · 32 × 8 px sheet')).toBeVisible()
  await expect(selectNamed(page, 'Current project')).toContainText('Alpha renamed')
  await chooseOption(page, 'Current project', 'Beta · 0')
  await expect(page.getByRole('button', { name: 'Choose source sheet' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete project' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('4 frames · 32 × 8 px sheet')).toBeVisible()
  await page.getByRole('combobox', { name: 'Current project' }).click()
  await expect(page.locator('.ant-select-item-option[title="Beta · 0"]')).toHaveCount(0)
  await expect(page.locator('.ant-select-item-option[title="Alpha renamed · 4"]')).toBeVisible()
})

test('design and full-sequence candidates are adopted per frame, repaired with the copy brush and restored from versions', async ({ page }) => {
  test.setTimeout(180000)
  const agent: Agent = new Agent(page, async (call, index) => {
    if (call.kind === 'design') return recolor(page, call.references[0], GREEN)
    if (call.kind === 'repair') return recolor(page, call.references[0], ORANGE)
    return recolor(page, call.references[0], agent.sequenceCount(index) <= 2 ? GREEN : NAVY)
  })
  await agent.install()
  await adoptedDesign(page, agent)
  const design = agent.calls[0]
  expect(design.prompt).toContain('a long cape that reaches the calves in crimson')
  expect(design.prompt).toContain('source frames 1, 3')
  // Keyframes 1 and 3 are packed side by side: each blue corner marker starts its own 8 px cell.
  expect(await pixels(page, design.references[0], [[0, 0], [8, 0], [4, 0]])).toEqual([[0, 0, 255, 255], [0, 0, 255, 255], CLEAR])

  await setFramesPerRequest(page, '2')
  await chooseOption(page, 'Draws', '2')
  await page.getByRole('button', { name: 'Generate full sequence' }).click()
  for (const title of ['#1 · Full sequence · draw 1', '#2 · Full sequence · draw 2']) {
    await expect(runCard(page, title).getByText('Complete', { exact: true })).toBeVisible()
    await expect(runCard(page, title)).toContainText('4/4 frames')
  }
  const sequence = agent.calls.filter(call => call.kind === 'sequence')
  expect(sequence).toHaveLength(4)
  expect(sequence[0].prompt).toContain('part 1 of 2')
  expect(sequence[0].prompt).toContain('drawn over source frames 1, 3')
  expect(sequence[0].references).toHaveLength(2)
  await clearDock(page)

  await runCard(page, '#1 · Full sequence · draw 1').getByRole('button', { name: 'Adopt all frames' }).click()
  await expect(versionCount(page)).toHaveCount(1)
  const second = runCard(page, '#2 · Full sequence · draw 2')
  await second.getByRole('button', { name: 'View candidate' }).click()
  await second.getByLabel('Select candidate frames by number').fill('2')
  await second.getByRole('button', { name: 'Apply' }).click()
  await second.getByRole('button', { name: 'Adopt selected frames' }).click()
  await expect(versionCount(page)).toHaveCount(2)

  let zip = await downloadResult(page)
  expect(await frame(page, zip, 1, [[2, 3], [0, 0], [7, 7]])).toEqual([rgba(GREEN), rgba(GREEN), CLEAR])
  expect(await frame(page, zip, 2, [[3, 3]])).toEqual([rgba(NAVY)])
  expect(await frame(page, zip, 3, [[4, 3]])).toEqual([rgba(GREEN)])
  const layout = JSON.parse(await zip.file('frames.json')!.async('text'))
  expect(layout).toMatchObject({ source: 'walk.png', width: 32, height: 8, version: 2 })
  expect(layout.frames).toHaveLength(4)
  expect(layout.frames[1]).toEqual({ index: 2, x: 8, y: 0, width: 8, height: 8, file: 'frames/frame_0002.png' })

  // The eraser on the result (right) clears part of the body; the copy brush on the original (left) brings back the blue marker.
  await page.getByLabel('Select frames to repair by number').fill('1')
  await page.getByRole('button', { name: 'Apply' }).last().click()
  await page.getByRole('button', { name: 'Edit frames' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit frames' })
  const eraser = editor.getByLabel('Result frame eraser')
  await expect(eraser).toHaveAttribute('aria-busy', 'false')
  // Each source pixel is shown as a `cell` × `cell` block (the canvas is 8 frame pixels wide).
  const cell = Number(await eraser.getAttribute('width')) / 8
  const centre = (x: number, y: number) => ({ position: { x: x * cell + cell / 2, y: y * cell + cell / 2 } })
  await eraser.click(centre(2, 3))
  await expect.poll(() => eraser.evaluate((canvas: HTMLCanvasElement, at) => canvas.getContext('2d')!.getImageData(at.x, at.y, 1, 1).data[3],
    centre(2, 3).position)).toBe(0)
  await editor.getByLabel('Original frame copy brush').click(centre(0, 0))
  await editor.getByRole('button', { name: 'Save edits' }).click()
  await expect(editor).toBeHidden()
  await expect(versionCount(page)).toHaveCount(3)
  zip = await downloadResult(page)
  expect(await frame(page, zip, 1, [[2, 3], [1, 3], [3, 5], [0, 0]])).toEqual([CLEAR, CLEAR, rgba(GREEN), [0, 0, 255, 255]])

  await page.getByRole('button', { name: 'Restore Version 2' }).click()
  await expect(versionCount(page).filter({ hasText: 'Version 2' }).getByText('Current')).toBeVisible()
  zip = await downloadResult(page)
  expect(await frame(page, zip, 1, [[2, 3], [0, 0]])).toEqual([rgba(GREEN), rgba(GREEN)])

  // A repair run is tied to the version it was generated from.
  await page.getByLabel('Select frames to repair by number').fill('4')
  await page.getByRole('button', { name: 'Apply' }).last().click()
  await page.getByLabel('What should be fixed? (optional)').fill('Fix the arm')
  await page.getByRole('button', { name: 'Repair problem frames' }).click()
  const repair = runCard(page, '#3 · Repair')
  await expect(repair.getByText('Complete', { exact: true })).toBeVisible()
  await expect(repair).toContainText('1/1 frames')
  const repairCall = agent.calls.find(call => call.kind === 'repair')!
  expect(repairCall.prompt).toContain('What to fix: Fix the arm')
  expect(repairCall.references).toHaveLength(3)
  await clearDock(page)
  await page.getByRole('button', { name: 'Restore Version 1' }).click()
  await repair.getByRole('button', { name: 'Adopt all frames' }).click()
  await expect(page.getByText('The base version has changed. Restore the matching version before adopting.')).toBeVisible()
  await page.getByRole('button', { name: 'Restore Version 2' }).click()
  await repair.getByRole('button', { name: 'Adopt all frames' }).click()
  await expect(versionCount(page)).toHaveCount(4)
  zip = await downloadResult(page)
  expect(await frame(page, zip, 4, [[5, 3]])).toEqual([rgba(ORANGE)])
  expect(await frame(page, zip, 2, [[3, 3]])).toEqual([rgba(NAVY)])
})

test('an interrupted run continues, and a job lost to a reload can be marked as failed and completed', async ({ page }) => {
  test.setTimeout(180000)
  let mode: 'failSecond' | 'hold' | 'ok' = 'failSecond'
  const agent: Agent = new Agent(page, async (call, index) => {
    if (call.kind === 'design') return recolor(page, call.references[0], GREEN)
    if (mode === 'hold') return 'hold'
    if (mode === 'failSecond' && agent.sequenceCount(index) === 2) return 'fail'
    return recolor(page, call.references[0], GREEN)
  })
  await agent.install()
  await adoptedDesign(page, agent)
  await setFramesPerRequest(page, '2')
  await page.getByRole('button', { name: 'Generate full sequence' }).click()
  const first = runCard(page, '#1 · Full sequence · draw 1')
  await expect(first.getByText('Generation is incomplete. Would you like to continue?')).toBeVisible()
  await expect(first).toContainText('Missing frames: 3-4')
  await expect(first).toContainText('2/4 frames')
  mode = 'ok'
  await first.getByRole('button', { name: 'Continue generation' }).click()
  await expect(first.getByText('Complete', { exact: true })).toBeVisible()
  await expect(first).toContainText('4/4 frames')
  await clearDock(page)

  mode = 'hold'
  await setFramesPerRequest(page, '4')
  await page.getByRole('button', { name: 'Generate full sequence' }).click()
  const tasks = page.getByRole('region', { name: 'Generation tasks' })
  await expect(tasks.getByText('The job was accepted and is generating.')).toBeVisible()
  await page.reload()
  agent.release()
  await reopen(page)
  await expect(tasks.getByText(/Submission is unconfirmed/)).toBeVisible()
  for (let i = 0; i < 3; i++) await tasks.getByRole('button', { name: 'Check again' }).click()
  await expect(tasks.getByText('The job was not found after repeated checks. Local checks ended.')).toBeVisible()
  await expect(tasks.getByRole('button', { name: 'Check again' })).toHaveCount(0)
  await tasks.getByRole('button', { name: 'Mark as failed' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  const second = runCard(page, '#2 · Full sequence · draw 1')
  await expect(second.getByText('Generation is incomplete. Would you like to continue?')).toBeVisible()
  await expect(second).toContainText('Missing frames: 1-4')
  await expect(tasks.getByText('Marked as failed in this project because the job could not be confirmed.')).toBeVisible()
  mode = 'ok'
  await connectAgent(page)
  await second.getByRole('button', { name: 'Continue generation' }).click()
  await expect(second.getByText('Complete', { exact: true })).toBeVisible()
  await expect(second).toContainText('4/4 frames')
})
