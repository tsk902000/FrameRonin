// Character Studio's exports for a character drawn in five views: the three-quarter rows are movement, not skills.
// With SPRITEBOOK_GODOT set to a Godot 4 console binary, the exported keyboard demo is driven in Godot itself.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'

const GODOT = process.env.SPRITEBOOK_GODOT ?? ''

/** Idle and walk in all five drawn views, a run drawn only to the left, and one action for a skill key. */
const ROWS = ['a001', 'a002', 'a003', 'a004', 'a005', 'a006', 'a029', 'a030', 'a031', 'm214', 'a008', 'a101']
/** A sheet drawn the plain way: no three-quarter rows, no run, nothing facing up. */
const PLAIN_ROWS = ['a001', 'a004', 'a005', 'a101']

function run(command: string, args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(command, args, { timeout: 240_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: [stdout, stderr].join('\n') })))
}

/** The composite Godot project the studio exports for a result holding these actions, one flat colour per row. */
async function godotProject(page: Page, rows: readonly string[]): Promise<JSZip> {
  const data = await page.evaluate(async rows => {
    const paths = ['/src/lib/customActions/godot.ts', '/src/lib/customActions/layers.ts', '/src/lib/customActions/result.ts']
    const [{ buildGodotProject }, { buildLayers, canvasFile }, { defaultWeaponConfig }] = await Promise.all(paths.map(path => import(path)))
    const cell = 64, frames = 6
    const atlasRows = rows.map(id => ({ id, frames }))
    const back = document.createElement('canvas')
    back.width = cell * frames
    back.height = cell * rows.length
    const ctx = back.getContext('2d')!
    rows.forEach((_, row) => {
      ctx.fillStyle = `hsl(${row * 31} 70% 50%)`
      for (let frame = 0; frame < frames; frame++) ctx.fillRect(frame * cell + 20, row * cell + 12, 24, 46)
    })
    const weapon = defaultWeaponConfig(atlasRows, false, cell)
    const result = { id: 'directions', createdAt: 0, name: 'eight ways', cell, fps: 8, rows: atlasRows, atlas: await canvasFile(back, 'atlas.png'), weapon }
    const blob: Blob = await buildGodotProject({ kind: 'composite', result, layers: buildLayers(back, atlasRows, cell, weapon), lang: 'en' })
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1]!)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }, rows)
  return JSZip.loadAsync(Buffer.from(data, 'base64'))
}

/**
 * Unpacks an exported project and drives its keyboard demo in Godot itself. The smoke script picks its checks by
 * whether the project has three-quarter rows.
 */
async function driveInGodot(zip: JSZip, dir: string) {
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue
    const target = join(dir, entry.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await entry.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/custom_actions_directions_smoke.gd', join(dir, 'directions_smoke.gd'))
  const imported = await run(GODOT, ['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await run(GODOT, ['--headless', '--path', dir, '--fixed-fps', '60', '--script', 'res://directions_smoke.gd'])
  expect(smoke.output).toContain('Directions smoke: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
}

test('three-quarter rows are exported as diagonal movement: named by view in actions.json and listed as locomotion for Godot', async ({ page }, testInfo) => {
  await page.goto('/')
  const zip = await godotProject(page, ROWS)

  // actions.json says which way each row was drawn; `facing` stays the four-way side it belongs to.
  const manifest = JSON.parse(await zip.file('actions.json')!.async('string')) as { actions: { id: string; name: string; facing: string; view: string }[] }
  expect(manifest.actions.map(action => `${action.id} ${action.name} ${action.facing}/${action.view}`)).toEqual([
    'a001 idle_down down/down', 'a002 idle_left left/left', 'a003 idle_up up/up',
    'a004 walk_down down/down', 'a005 walk_left left/left', 'a006 walk_up up/up',
    'a029 idle_down_left left/down_left', 'a030 idle_up_left up/up_left', 'a031 walk_down_left left/down_left',
    'm214 max_2_walk_up_left up/up_left', 'a008 run_left left/left', 'a101 sword_ready left/left',
  ])

  // In the Godot project they are movement, each under the heading it is played for, and no longer sit on the skill keys.
  const data = await zip.file('game_data.gd')!.async('string')
  const locomotion = JSON.parse(/^const LOCOMOTION := (.*)$/m.exec(data)![1]!) as Record<string, string[]>
  expect(locomotion).toEqual({
    idle_down: ['Skills', 'idle_down', 'down'], idle_left: ['Skills', 'idle_left', 'left'], idle_up: ['Skills', 'idle_up', 'up'],
    walk_down: ['Skills', 'walk_down', 'down'], walk_left: ['Skills', 'walk_left', 'left'], walk_up: ['Skills', 'walk_up', 'up'],
    idle_down_left: ['Skills', 'idle_down_left', 'down_left'], idle_up_left: ['Skills', 'idle_up_left', 'up_left'],
    walk_down_left: ['Skills', 'walk_down_left', 'down_left'], walk_up_left: ['Skills', 'max_2_walk_up_left', 'up_left'],
    run_left: ['Skills', 'run_left', 'left'],
  })
  expect(JSON.parse(/^const SKILLS := (.*)$/m.exec(data)![1]!)).toEqual([['Skills', 'sword_ready', 'Sword ready', 'left']])
  expect(await zip.file('README.txt')!.async('string')).toContain('Two movement keys together move diagonally')

  // In Godot itself: the keyboard demo plays the row for each of the eight headings, mirrored for the right-hand ones.
  test.skip(!GODOT || !existsSync(GODOT), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(300_000)
  await driveInGodot(zip, testInfo.outputPath('godot-directions'))
})

test('a sheet without three-quarter rows still moves four ways, and its other actions keep their skill keys', async ({ page }, testInfo) => {
  await page.goto('/')
  const zip = await godotProject(page, PLAIN_ROWS)
  const data = await zip.file('game_data.gd')!.async('string')
  expect(Object.keys(JSON.parse(/^const LOCOMOTION := (.*)$/m.exec(data)![1]!) as object)).toEqual(['idle_down', 'walk_down', 'walk_left'])
  expect(JSON.parse(/^const SKILLS := (.*)$/m.exec(data)![1]!)).toEqual([['Skills', 'sword_ready', 'Sword ready', 'left']])

  // In Godot itself: diagonal keys borrow the sideways row, and a skill faces the way the character is shown facing.
  test.skip(!GODOT || !existsSync(GODOT), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(300_000)
  await driveInGodot(zip, testInfo.outputPath('godot-four-way'))
})
