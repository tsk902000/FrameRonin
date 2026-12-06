// Directional NPCs from the two direction tools: Action Pack jobs and Perfect Eight Directions results are packed into
// one sprite sheet with 4- or 8-direction clip sets, saved to the NPC library, previewed per direction in the NPC
// studio and, with FRAMERONIN_GODOT set, played by the exported Godot 2D and 3D bodies with the same picks.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { defaultGameplay, frameDuration, NPC_DIRECTIONS_8, type NpcDirection, type NpcEntry } from '../../src/lib/npcLibrary'
import { readNpcEntry } from '../../src/lib/npcLibraryValidate'
import { directionalPick } from '../../src/lib/npcDirections'
import { planDirectionalSheet, sampleFrames, type DirectionalSource } from '../../src/lib/npcDirectionalSheet'
import type { NpcRecord } from '../../src/lib/npcLibraryArchive'
import { buildNpcGodotProject } from '../../src/lib/npcGodotProject'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

async function home(page: Page): Promise<void> {
  await page.goto('/')
  const dismiss = page.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
}

/** A PNG of equal square cells; every cell holds a figure standing on the cell floor that shifts by frame. */
async function atlas(page: Page, columns: number, rows: number, size: number): Promise<Buffer> {
  const base64 = await page.evaluate(({ columns, rows, size }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * size
    canvas.height = rows * size
    const ctx = canvas.getContext('2d')!
    for (let i = 0; i < columns * rows; i++) {
      ctx.fillStyle = `rgb(${40 + i},90,160)`
      const w = Math.max(2, Math.floor(size / 3)), h = Math.max(3, Math.floor(size * 0.6))
      ctx.fillRect(i % columns * size + Math.floor((size - w) / 2) + i % 3, Math.floor(i / columns) * size + size - h - 1, w, h)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, rows, size })
  return Buffer.from(base64, 'base64')
}

/** The stored library record (npc.json and sprite bytes) of one NPC, read from the browser's IndexedDB. */
async function storedRecord(page: Page, id: string): Promise<{ npc: NpcEntry; sprite: Buffer }> {
  const stored = await page.evaluate(async key => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const open = indexedDB.open('frameronin-npc-library')
      open.onsuccess = () => done(open.result)
      open.onerror = () => fail(open.error)
    })
    const row = await new Promise<{ npc: unknown; sprite: Blob } | undefined>((done, fail) => {
      const request = db.transaction('npcs').objectStore('npcs').get(key)
      request.onsuccess = () => done(request.result)
      request.onerror = () => fail(request.error)
    })
    db.close()
    if (!row) return null
    return { npc: row.npc, sprite: [...new Uint8Array(await row.sprite.arrayBuffer())] }
  }, id)
  expect(stored, `${id} in the NPC library`).toBeTruthy()
  return { npc: readNpcEntry(JSON.parse(JSON.stringify(stored!.npc))), sprite: Buffer.from(stored!.sprite) }
}

/** Pixel colours of a PNG at the given points. */
async function pixelsAt(page: Page, bytes: Buffer, points: readonly [number, number][]): Promise<number[][]> {
  return page.evaluate(async ({ data, points }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data])
  }, { data: [...bytes], points })
}

async function register(page: Page, name: string, cell: number, frames?: number): Promise<void> {
  await page.getByLabel('Library name').fill(name)
  await page.getByLabel('Cell size (px)').selectOption(String(cell))
  if (frames) await page.getByLabel('Frames per clip').selectOption(String(frames))
  await page.getByRole('button', { name: 'Register in NPC library' }).click()
}

// ---------- Action Pack ----------

type PackAction = 'Walk' | 'Run' | 'Idle' | 'Attack'
const PACK_ACTIONS: readonly PackAction[] = ['Walk', 'Run', 'Idle', 'Attack']

/** Runs a mirrored (five-direction) pack of the given actions; attacks get a 6 × 4 atlas, the loops 6 × 6. */
async function finishActionPack(page: Page, actions: readonly PackAction[] = ['Walk', 'Idle']): Promise<void> {
  await home(page)
  await page.getByRole('button', { name: /eight.direction action pack/i }).click()
  const compass = await atlas(page, 3, 3, 8)
  const loop = await atlas(page, 6, 6, 64), strike = await atlas(page, 6, 4, 64)
  let calls = 0
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    calls++
    const attack = (route.request().postDataBuffer()?.toString('latin1') ?? '').includes(' attack action')
    await route.fulfill({ contentType: 'image/png', body: attack ? strike : loop })
  })
  await page.getByLabel('Turnaround PNG').setInputFiles({ name: 'compass.png', mimeType: 'image/png', buffer: compass })
  for (const action of PACK_ACTIONS.filter(a => !actions.includes(a))) await page.getByRole('checkbox', { name: action, exact: true }).uncheck()
  await page.getByRole('button', { name: `Prepare jobs (${actions.length * 5})` }).click()
  await page.getByLabel('Local connection token').fill('fixture')
  await page.getByRole('button', { name: 'Run pending jobs' }).click()
  const last = PACK_ACTIONS.filter(a => actions.includes(a)).at(-1)
  await expect(page.getByText(`${last} · backLeft · done`)).toBeVisible({ timeout: 90_000 })
  expect(calls).toBe(actions.length * 5)
}

/** [planar x, planar z, clip, mirrored] for every screen direction, as the studio preview picks the walk clip. */
function walkCases(npc: NpcEntry): [number, number, string, boolean][] {
  const vector: Record<NpcDirection, [number, number]> = {
    down: [0, 2], up: [0, -2], left: [-2, 0], right: [2, 0], down_left: [-1.5, 1.5], down_right: [1.5, 1.5], up_left: [-1.5, -1.5], up_right: [1.5, -1.5],
  }
  return NPC_DIRECTIONS_8.map(direction => {
    const pick = directionalPick(npc.directions?.clips.walk, direction, clip => Object.hasOwn(npc.clips, clip))!
    return [...vector[direction], pick.clip, pick.mirrored]
  })
}

test('Action Pack registers a directional NPC that the studio previews per direction', async ({ page }) => {
  test.setTimeout(240_000)
  await finishActionPack(page)
  await register(page, 'Walker', 64, 6)
  await expect(page.getByText('Saved “Walker”: 16 clips, 8 directions.', { exact: false }).first()).toBeVisible({ timeout: 30_000 })

  // The three right-hand sides Action Pack fills by mirroring are stored as flipped frames, so every direction has a real clip.
  const { npc, sprite } = await storedRecord(page, 'walker')
  expect(Object.keys(npc.clips).sort()).toEqual(['idle', 'walk'].flatMap(action => NPC_DIRECTIONS_8.map(d => `${action}_${d}`)).sort())
  expect(npc.sheet).toEqual({ width: 6 * 64, height: 16 * 64 })
  expect(npc.directions?.mode).toBe(8)
  expect(npc.directions?.clips.walk).toEqual(Object.fromEntries(NPC_DIRECTIONS_8.map(d => [d, `walk_${d}`])))
  expect(walkCases(npc).every(([, , , mirrored]) => !mirrored)).toBe(true)
  for (const [copy, source] of [['walk_right', 'walk_left'], ['idle_down_right', 'idle_down_left'], ['walk_up_right', 'walk_up_left']]) {
    expect(npc.clips[copy].frames.map(frame => frame.duration)).toEqual(npc.clips[source].frames.map(frame => frame.duration))
    // The fixture figure spans x 21..41 of its 64 px cell; the flipped copy spans 22..42 with the same colours.
    const at = (clip: string, x: number): [number, number] => [npc.clips[clip].frames[1].x + x, npc.clips[clip].frames[1].y + 50]
    const [sourceLeft, sourceRight, copyLeft, copyRight] = await pixelsAt(page, sprite, [at(source, 21), at(source, 42), at(copy, 21), at(copy, 42)])
    expect([sourceLeft[3], sourceRight[3], copyLeft[3], copyRight[3]], copy).toEqual([255, 0, 0, 255])
    expect(copyRight, copy).toEqual(sourceLeft)
  }
  // 36 frames of 100 ms sampled to 6 keep the 3.6 s loop: each frame carries 600 ms, fps 2 is only the rounded fallback.
  expect(npc.clips.walk_down).toMatchObject({ fps: 2, loop: true })
  expect(npc.clips.walk_down.frames).toHaveLength(6)
  expect(npc.clips.walk_down.frames.map(frame => frame.duration)).toEqual(Array(6).fill(0.6))
  expect(npc.clips.walk_down.frames.reduce((total, frame) => total + frameDuration(npc.clips.walk_down, frame), 0)).toBeCloseTo(3.6, 6)
  expect(sampleFrames(36, 6)).toEqual([0, 6, 12, 18, 24, 30])
  expect(npc.meta).toMatchObject({ style: 'directional', category: 'action-pack' })
  expect(npc.pivot.x).toBe(32)
  expect(npc.pivot.y).toBeGreaterThan(48)
  const [first] = await pixelsAt(page, sprite, [[npc.clips.walk_up.frames[0].x + 32, npc.clips.walk_up.frames[0].y + 50]])
  expect(first[3]).toBe(255)

  // Turning the copies off registers only the generated sides, as before: the right-hand sides play mirrored.
  await page.getByRole('checkbox', { name: 'Store mirrored sides as frames' }).uncheck()
  await register(page, 'Mirrored legacy', 64, 6)
  await expect(page.getByText('Saved “Mirrored legacy”: 10 clips, 8 directions.', { exact: false }).first()).toBeVisible({ timeout: 30_000 })
  const legacy = await storedRecord(page, 'mirrored-legacy')
  const facings = ['down', 'up', 'left', 'down_left', 'up_left']
  expect(Object.keys(legacy.npc.clips).sort()).toEqual(['idle', 'walk'].flatMap(action => facings.map(d => `${action}_${d}`)).sort())
  expect(legacy.npc.sheet).toEqual({ width: 6 * 64, height: 10 * 64 })
  expect(legacy.npc.directions?.clips.walk).toEqual(Object.fromEntries(facings.map(d => [d, `walk_${d}`])))

  // NPC studio: the editor's direction pad and the gallery's wandering preview play the directional clips.
  await home(page)
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'NPC plugin', exact: true }).click()
  const pad = page.getByRole('group', { name: 'Direction preview' })
  await page.getByRole('button', { name: 'Open Walker', exact: true }).click()
  await page.getByLabel('Preview action').selectOption('walk')
  await pad.getByRole('button', { name: 'Right', exact: true }).click()
  await expect(page.getByText('Plays walk_right', { exact: true })).toBeVisible()
  await pad.getByRole('button', { name: 'Up-left', exact: true }).click()
  await expect(page.getByText('Plays walk_up_left', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open Mirrored legacy', exact: true }).click()
  await page.getByLabel('Preview action').selectOption('walk')
  await pad.getByRole('button', { name: 'Right', exact: true }).click()
  await expect(page.getByText('Plays walk_left mirrored')).toBeVisible()
  await page.getByRole('tab', { name: 'Gallery', exact: true }).click()
  const wanderer = (name: string) => page.getByRole('img', { name: `${name} wandering preview`, exact: true }).locator('.npc-lib-wander-walker')
  for (const [name, cases] of [
    ['Walker', [['down', 'walk_down', 'false'], ['right', 'walk_right', 'false'], ['up', 'walk_up', 'false']]],
    ['Mirrored legacy', [['down', 'walk_down', 'false'], ['right', 'walk_left', 'true'], ['up', 'walk_up', 'false']]],
  ] as const) {
    for (const [direction, clip, mirrored] of cases) {
      await expect(wanderer(name)).toHaveAttribute('data-direction', direction, { timeout: 10_000 })
      await expect(wanderer(name).locator('.npc-lib-direction-view')).toHaveAttribute('data-clip', clip)
      await expect(wanderer(name).locator('.npc-lib-direction-view')).toHaveAttribute('data-mirrored', mirrored)
    }
  }

  if (!GODOT || !existsSync(GODOT)) {
    test.info().annotations.push({ type: 'godot', description: 'Godot run skipped: set FRAMERONIN_GODOT to a Godot 4 console binary' })
    return
  }
  const walkerRecord: NpcRecord = { npc, pack: 'action-pack', sprite: sprite as unknown as Blob, savedAt: 1 }
  const legacyRecord: NpcRecord = { npc: legacy.npc, pack: 'action-pack', sprite: legacy.sprite as unknown as Blob, savedAt: 1 }
  const hero: NpcRecord = { ...walkerRecord, npc: { ...npc, id: 'hero', meta: { ...npc.meta, displayName: 'Hero' }, gameplay: defaultGameplay('player') } }
  const checks = [{ npc: 'walker', cases: walkCases(npc) }, { npc: 'mirrored-legacy', cases: walkCases(legacy.npc) }]
  for (const dimension of ['2d', '3d'] as const) {
    const dir = test.info().outputPath(`action-pack-${dimension}`)
    await godotSmoke(await buildNpcGodotProject([hero, walkerRecord, legacyRecord], dimension), dir, { checks })
  }
})

test('mirrored copies that would break the sheet limits are left out, and only those', () => {
  const load = async (): Promise<readonly HTMLCanvasElement[]> => []
  const sources: DirectionalSource[] = (['walk', 'run', 'idle', 'attack'] as const).flatMap(action => {
    const frameCount = action === 'attack' ? 24 : 36
    const real = (['down', 'up', 'left', 'down_left', 'up_left'] as const).map(direction => ({ action, direction, loop: true, frameMs: 100, frameCount, load }))
    const copies = (['right', 'down_right', 'up_right'] as const).map(direction => ({ action, direction, loop: true, frameMs: 100, frameCount, load, mirrored: true }))
    return [...real, ...copies]
  })
  // 32 rows of 128 px with 24 columns fit (3072 × 4096 px).
  const small = planDirectionalSheet([...sources, sources[0]], { cell: 128, maxFrames: 24 })
  expect(small).toMatchObject({ droppedMirrors: 0, layout: { columns: 24, width: 3072, height: 4096 } })
  expect(small.sources).toHaveLength(32)
  // 32 rows of 256 px would be 6144 × 8192 px (over 32 MP); the 20 generated rows still fit (6144 × 5120).
  const large = planDirectionalSheet(sources, { cell: 256, maxFrames: 24 })
  expect(large).toMatchObject({ droppedMirrors: 12, layout: { width: 6144, height: 5120 } })
  expect(large.sources.every(source => !source.mirrored)).toBe(true)
  expect(large.sources).toHaveLength(20)
  // When even the generated rows break a limit, registering fails with the readable size error.
  expect(() => planDirectionalSheet(sources, { cell: 256, maxFrames: 36 })).toThrow('The sheet would be 9216×5120 px')
  expect(() => planDirectionalSheet(sources.filter(source => !source.mirrored), { cell: 256, maxFrames: 36 })).toThrow('9216×5120')
})

test('Action Pack tells the user when flipped copies do not fit and keeps mirrored playback for them', async ({ page }) => {
  test.setTimeout(300_000)
  await finishActionPack(page, PACK_ACTIONS)
  // 32 rows of 256 px cells with 24 frames would be 6144 × 8192 px (over 32 MP): the 12 copies are left out.
  await register(page, 'Big walker', 256, 24)
  await expect(page.getByText('Saved “Big walker”: 20 clips, 8 directions.', { exact: false }).first()).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('12 mirrored sides did not fit the sheet limits, so they play mirrored.', { exact: false }).first()).toBeVisible()
  const big = (await storedRecord(page, 'big-walker')).npc
  expect(big.sheet).toEqual({ width: 24 * 256, height: 20 * 256 })
  expect(Object.keys(big.clips).filter(name => /_(right|down_right|up_right)$/.test(name))).toEqual([])
  expect(directionalPick(big.directions?.clips.attack, 'right', clip => Object.hasOwn(big.clips, clip))).toEqual({ clip: 'attack_left', mirrored: true })
  // A smaller cell fits all 32 rows: every side of every action is stored as frames.
  await register(page, 'Small walker', 64, 24)
  await expect(page.getByText('Saved “Small walker”: 32 clips, 8 directions.', { exact: false }).first()).toBeVisible({ timeout: 90_000 })
  const small = (await storedRecord(page, 'small-walker')).npc
  expect(small.sheet).toEqual({ width: 24 * 64, height: 32 * 64 })
  for (const action of ['walk', 'run', 'idle', 'attack'] as const) {
    expect(directionalPick(small.directions?.clips[action], 'up_right', clip => Object.hasOwn(small.clips, clip))).toEqual({ clip: `${action}_up_right`, mirrored: false })
  }
  expect(small.clips.attack_right).toMatchObject({ loop: false })
  expect(small.clips.attack_right.frames).toHaveLength(24)
})

// ---------- Perfect Eight Directions ----------

const cellColor = (index: number): number[] => [20 * (index + 1), 40, 120]

async function finishDirections(page: Page): Promise<void> {
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await home(page)
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  const source = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(200,40,40)'
    ctx.fillRect(2, 1, 4, 6)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('Choose character image').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: Buffer.from(source, 'base64') })
  await page.getByLabel('Background color').fill('#00ff00')
  const generated = await page.evaluate(colors => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'rgb(0,255,0)'
    ctx.fillRect(0, 0, 24, 24)
    for (const index of [0, 1, 2, 3, 5, 6, 7, 8]) {
      ctx.fillStyle = `rgb(${colors[index].join(',')})`
      ctx.fillRect((index % 3) * 8 + 2, Math.floor(index / 3) * 8 + 1, 4, 6)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, Array.from({ length: 9 }, (_, i) => cellColor(i)))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(generated, 'base64') }))
  await page.getByRole('button', { name: 'Generate directions', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Character Turnaround' })
  await dialog.getByLabel('Local connection token').fill('directions-fixture-token-0123456789')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: /^Generate image/ }).click()
  await dialog.getByRole('button', { name: 'Use in this tool', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('Perfect Eight Directions registers every view as an 8-direction idle set', async ({ page }) => {
  test.setTimeout(120_000)
  await finishDirections(page)
  await register(page, 'Turnaround hero', 64)
  await expect(page.getByText('Saved “Turnaround hero”: 8 clips, 8 directions.', { exact: false }).first()).toBeVisible({ timeout: 30_000 })
  const { npc, sprite } = await storedRecord(page, 'turnaround-hero')
  expect(Object.keys(npc.clips).sort()).toEqual(NPC_DIRECTIONS_8.map(d => `idle_${d}`).sort())
  expect(npc.directions).toEqual({ mode: 8, clips: { idle: Object.fromEntries(NPC_DIRECTIONS_8.map(d => [d, `idle_${d}`])) } })
  expect(npc.sheet).toEqual({ width: 64, height: 8 * 64 })
  for (const clip of Object.values(npc.clips)) expect(clip).toMatchObject({ fps: 1, loop: true, frames: [{ w: 64, h: 64 }] })
  expect(npc.clipMap?.idle).toBeTruthy()
  expect(npc.meta.category).toBe('perfect-directions')
  // 10 px direction cells are not scaled up: each sits bottom-centred in its 64 px cell, front = grid cell 7.
  const at = (clip: string): [number, number] => [npc.clips[clip].frames[0].x + 27 + 5, npc.clips[clip].frames[0].y + 54 + 5]
  const [front, back, left] = await pixelsAt(page, sprite, [at('idle_down'), at('idle_up'), at('idle_left')])
  expect([front, back, left]).toEqual([[...cellColor(7), 255], [...cellColor(1), 255], [...cellColor(3), 255]])
})

// ---------- Godot headless ----------

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(done => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

type DirectionCheck = { npc: string; cases: [number, number, string, boolean][] }

async function godotSmoke(blob: Blob, dir: string, expectation: { checks: DirectionCheck[] }): Promise<void> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const root = resolve(dir)
  for (const file of Object.values(zip.files)) {
    const target = resolve(root, file.name)
    if (!target.startsWith(root)) throw new Error('Unsafe path in ZIP: ' + file.name)
    if (file.dir) continue
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/npc_direction_smoke.gd', join(dir, 'npc_direction_smoke.gd'))
  await writeFile(join(dir, 'direction_expect.json'), JSON.stringify(expectation))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const run = await runGodot(['--headless', '--path', dir, '--script', 'res://npc_direction_smoke.gd'])
  expect(run.output, run.output).toContain('NPC direction smoke: OK')
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(run.code, run.output).toBe(0)
}
