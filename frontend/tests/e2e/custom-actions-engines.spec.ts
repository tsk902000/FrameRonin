import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'

// Set SPRITEBOOK_UNITY_DATA to a Unity 2022.3 Editor/Data folder to compile the editor script with Unity's own Roslyn.
const UNITY_DATA = process.env.SPRITEBOOK_UNITY_DATA ?? ''
const CELL = 96

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/**
 * A wrapped 4×4 sheet of two six-frame actions; red tells the action (120, 160), green the frame (30 + 10 × frame).
 * A blue mark in each sprite's upper left shows which way it faces.
 */
async function twoActionSheet(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const cell = 100
    const canvas = document.createElement('canvas')
    canvas.width = 4 * cell
    canvas.height = 4 * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const lines = [[0, 0, 4], [0, 4, 2], [1, 0, 4], [1, 4, 2]]
    lines.forEach(([action, start, count], line) => {
      for (let k = 0; k < count; k++) {
        ctx.fillStyle = `rgb(${120 + action * 40}, ${30 + (start + k) * 10}, 40)`
        ctx.fillRect(k * cell + cell * 0.3, line * cell + cell * 0.25, cell * 0.4, cell * 0.65)
        ctx.fillStyle = 'rgb(20, 40, 220)'
        ctx.fillRect(k * cell + cell * 0.32, line * cell + cell * 0.28, cell * 0.12, cell * 0.12)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
}

/** The colour at the middle of each listed frame of a PNG made of `CELL`-pixel frames. */
function frameColours(page: Page, png: Buffer, frames: readonly (readonly [number, number])[]) {
  return page.evaluate(async ({ b64, frames, cell }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const colours = frames.map(([column, row]) => [...ctx.getImageData(column * cell + cell / 2, row * cell + Math.round(cell * 0.6), 1, 1).data])
    return { width: bitmap.width, height: bitmap.height, colours }
  }, { b64: png.toString('base64'), frames, cell: CELL })
}

const near = (actual: number[], expected: readonly number[]) =>
  expect(actual.slice(0, 3).every((value, i) => Math.abs(value - expected[i]) <= 14) && actual[3] > 200, `${actual} ≈ ${expected}`).toBe(true)

/** Idle·down and Walk·down in sheet 1, Walk·left and Sword slash in sheet 2, assembled into a result named "walker". */
async function walkerResult(page: Page) {
  await page.goto('/api-image/custom')
  await page.getByLabel('Character description').fill('walker')
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  for (const id of ['a001', 'a004', 'a005', 'a102']) await drawer.locator(`[data-action-id="${id}"] .ca-toggle`).click()
  await drawer.getByRole('button', { name: 'Close' }).click()
  const sheet = await twoActionSheet(page)
  for (const index of [1, 2]) {
    await page.locator(`.ca-job[data-job="${index}"]`).getByLabel(`Import PNG for sheet ${index}`).setInputFiles({ name: `sheet-${index}.png`, mimeType: 'image/png', buffer: sheet })
  }
  await expect(page.getByRole('heading', { name: 'Result · walker' })).toBeVisible()
}

async function download(page: Page, button: string) {
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  const file = await saving
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

test('RPG Maker MZ walking and battler sheets take the right frames from the result', async ({ page }) => {
  await walkerResult(page)

  const walk = await download(page, 'RPG Maker MZ walking sheet')
  expect(walk.name).toBe('$walker.png')
  const walking = await frameColours(page, walk.bytes, [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 3]])
  expect([walking.width, walking.height]).toEqual([3 * CELL, 4 * CELL])
  // Down: walk steps half a cycle apart around the idle stand. Left: no left idle, so the walk's passing frame stands.
  const [downStep, downStand, downStep2, leftStep, leftStand, leftStep2, rightStep, up] = walking.colours
  near(downStep, [160, 30, 40]); near(downStand, [120, 30, 40]); near(downStep2, [160, 60, 40])
  near(leftStep, [120, 30, 40]); near(leftStand, [120, 50, 40]); near(leftStep2, [120, 60, 40])
  near(rightStep, [120, 30, 40])
  expect(up[3]).toBe(0)
  await expect(page.getByText('No walk or idle action facing Up, so that row is empty.')).toBeVisible()

  const battle = await download(page, 'RPG Maker MZ battler')
  expect(battle.name).toBe('walker_sv.png')
  // Walk is block 1 row 1; swing is block 2 row 2; escape is block 3 row 1 (mirrored walk).
  const battler = await frameColours(page, battle.bytes, [[0, 0], [1, 0], [2, 0], [3, 1], [4, 1], [5, 1], [6, 0]])
  expect([battler.width, battler.height]).toEqual([9 * CELL, 6 * CELL])
  const [walk0, walk1, walk2, swing0, swing1, swing2, escape] = battler.colours
  near(walk0, [120, 30, 40]); near(walk1, [120, 60, 40]); near(walk2, [120, 80, 40])
  near(swing0, [160, 30, 40]); near(swing1, [160, 60, 40]); near(swing2, [160, 80, 40])
  near(escape, [120, 30, 40])
  await expect(page.getByText(/Borrowed from similar actions: .*wait/)).toBeVisible()
  await expect(page.getByText(/Left empty, nothing fits/)).toHaveCount(0)
})

/** Files of a .unitypackage (a gzipped tar of GUID folders) by their Assets path. */
function unpackUnity(bytes: Buffer) {
  const tar = gunzipSync(bytes)
  const members = new Map<string, Buffer>()
  for (let offset = 0; offset + 512 <= tar.length;) {
    const name = tar.subarray(offset, offset + 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(tar.subarray(offset + 124, offset + 136).toString('utf8').replace(/\0.*$/s, '').trim(), 8)
    members.set(name, tar.subarray(offset + 512, offset + 512 + size))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  const files = new Map<string, { asset: Buffer; meta: string }>()
  for (const [name, data] of members) {
    if (!name.endsWith('/pathname')) continue
    const folder = name.slice(0, -'pathname'.length)
    files.set(data.toString('utf8'), { asset: members.get(folder + 'asset')!, meta: members.get(folder + 'asset.meta')!.toString('utf8') })
  }
  return files
}

function compileEditorScript(source: string, folder: string): Promise<{ code: number; output: string }> {
  const dotnet = join(UNITY_DATA, 'NetCoreRuntime', process.platform === 'win32' ? 'dotnet.exe' : 'dotnet')
  const modules = join(UNITY_DATA, 'Managed', 'UnityEngine')
  const references = readdirSync(modules).filter(name => name.endsWith('.dll')).map(name => `-r:${join(modules, name)}`)
  const args = [join(UNITY_DATA, 'DotNetSdkRoslyn', 'csc.dll'), '-nologo', '-noconfig', '-nostdlib', '-target:library', '-langversion:9.0',
    '-warnaserror+', '-define:UNITY_EDITOR', `-out:${join(folder, 'SpriteBookEditor.dll')}`,
    `-r:${join(UNITY_DATA, 'NetStandard', 'ref', '2.1.0', 'netstandard.dll')}`, ...references, source]
  return new Promise(resolve => execFile(dotnet, args, { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` })))
}

test('the Unity package slices one sprite per frame and carries the clip list and the animation builder', async ({ page }, info) => {
  await walkerResult(page)
  const unity = await download(page, 'Unity package')
  expect(unity.name).toBe('walker.unitypackage')
  const files = unpackUnity(unity.bytes)
  expect([...files.keys()].sort()).toEqual([
    'Assets/SpriteBook/Editor/SpriteBookAnimationBuilder.cs', 'Assets/SpriteBook/walker/walker.png', 'Assets/SpriteBook/walker/walker.spritebook.json',
  ])
  const list = JSON.parse(files.get('Assets/SpriteBook/walker/walker.spritebook.json')!.asset.toString('utf8'))
  expect(list).toEqual({
    texture: 'walker.png', fps: 8, clips: [
      { name: 'idle_down', frames: 6, loop: true }, { name: 'walk_down', frames: 6, loop: true },
      { name: 'walk_left', frames: 6, loop: true }, { name: 'sword_slash', frames: 6, loop: false },
    ],
  })
  const texture = files.get('Assets/SpriteBook/walker/walker.png')!
  expect(texture.asset.subarray(1, 4).toString('latin1')).toBe('PNG')
  expect(texture.meta).toContain('spriteMode: 2')
  expect(texture.meta).toContain(`spritePixelsToUnits: ${CELL}`)
  expect(texture.meta.match(/^ {6}name: /gm)).toHaveLength(24)
  // walk_left is the third row from the top of a four-row atlas, so its rect starts one cell above the bottom.
  expect(texture.meta).toMatch(/name: walk_left_0\n {6}rect:\n {8}serializedVersion: 2\n {8}x: 0\n {8}y: 96\n/)
  expect(texture.meta).toContain('      walk_left_5: 1000000017')
  const script = files.get('Assets/SpriteBook/Editor/SpriteBookAnimationBuilder.cs')!
  expect(script.meta).toContain('MonoImporter:')
  expect(script.asset.toString('utf8')).toContain('AnimatorController.CreateAnimatorControllerAtPath')

  test.skip(!UNITY_DATA || !existsSync(join(UNITY_DATA, 'DotNetSdkRoslyn', 'csc.dll')), 'Set SPRITEBOOK_UNITY_DATA to compile the editor script')
  const folder = info.outputPath('unity')
  await mkdir(folder, { recursive: true })
  const source = join(folder, 'SpriteBookAnimationBuilder.cs')
  await writeFile(source, script.asset)
  const compiled = await compileEditorScript(source, folder)
  await writeFile(info.outputPath('csc.log'), compiled.output)
  expect(compiled.code, compiled.output).toBe(0)
})

/** Per row of a result PNG: blue mark pixels left and right of the first frame's centre line. */
function markSides(page: Page, png: Buffer) {
  return page.evaluate(async ({ b64, cell }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return Array.from({ length: bitmap.height / cell }, (_, row) => {
      const { data } = ctx.getImageData(0, row * cell, cell, cell)
      let left = 0, right = 0
      for (let p = 0; p < cell * cell; p++) {
        if (data[p * 4 + 3]! < 200 || data[p * 4 + 2]! < 180 || data[p * 4]! > 80) continue
        if (p % cell < cell / 2) left++
        else right++
      }
      return { left, right }
    })
  }, { b64: png.toString('base64'), cell: CELL })
}

async function resultPng(page: Page) {
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download PNG$/ }).click()
  return readFile((await (await saving).path())!)
}

test('Mirror frames flips the chosen action left-right and leaves the other actions', async ({ page }) => {
  await walkerResult(page)
  const before = await markSides(page, await resultPng(page))
  expect(before).toHaveLength(4)
  for (const row of before) {
    expect(row.left).toBeGreaterThan(20)
    expect(row.right).toBe(0)
  }

  await page.getByLabel('Action', { exact: true }).click()
  await page.locator('.ant-select-item-option[title="Walk · left"]').click()
  await expect(page.getByText('Should face: Left')).toBeVisible()
  await page.getByRole('button', { name: 'Mirror frames' }).click()
  await expect(page.getByText('Mirrored Walk · left.')).toBeVisible()

  const after = await markSides(page, await resultPng(page))
  const flipped = after.flatMap((row, index) => row.left === 0 && row.right > 20 ? [index] : [])
  expect(flipped).toHaveLength(1)
  after.forEach((row, index) => { if (index !== flipped[0]) expect(row).toEqual(before[index]) })
  expect(after[flipped[0]!]!.right).toBe(before[flipped[0]!]!.left)
})
