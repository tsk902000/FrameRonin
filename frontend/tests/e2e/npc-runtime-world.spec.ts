import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import {
  defaultGameplay, effectiveEmotes, gridClips, newNpcEntry, NPC_EMOTES, NPC_SCHEMA, splitDialogueEmote,
  type NpcEntry, type NpcRole,
} from '../../src/lib/npcLibrary'
import { readNpcEntry, validateNpcEntry } from '../../src/lib/npcLibraryValidate'
import { clipDirection, fitDirections, guessDirections, withDirectionClip } from '../../src/lib/npcDirections'
import { emoteStrip } from '../../src/lib/npcEmoteArt'
import type { NpcRecord } from '../../src/lib/npcLibraryArchive'
import { buildNpcGodotProject } from '../../src/lib/npcGodotProject'
import { buildNpcTileWorldProject, worldCast, worldPlaces } from '../../src/lib/npcTileWorld'

// ---------- fixtures ----------
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

/** RGBA PNG with a coloured body in each 24×32 cell on a transparent background. */
function sheetPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const body = x % 24 >= 8 && x % 24 < 16 && y % 32 >= 6 && y % 32 < 28
    raw.set([...rgb, body ? 255 : 0], y * (width * 4 + 1) + 1 + x * 4)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const STANDARD_ROWS = ['idle', 'walk', 'run', 'attack', 'hit']
const WALKER_ROWS = ['idle_down', 'idle_up', 'idle_left', 'idle_down_left', 'walk_down', 'walk_up', 'walk_left', 'walk_down_left', 'attack', 'hit']

function entry(id: string, role: NpcRole, rows: readonly string[] = STANDARD_ROWS, extra: Partial<NpcEntry> = {}): NpcEntry {
  const height = rows.length * 32
  const base = newNpcEntry({ id, displayName: id[0].toUpperCase() + id.slice(1), role, sheet: { width: 96, height }, clips: gridClips(96, height, 4, rows, 8) })
  return { ...base, dialogue: { lines: [`${id} says hello.`], voiceLang: '' }, ...extra }
}

/** A record whose sprite is a Node buffer: JSZip in Node writes buffers but not Blobs, and the exporters only pass the sprite to JSZip. */
function record(npc: NpcEntry): NpcRecord {
  return { npc, pack: 'fixture', sprite: sheetPng(npc.sheet.width, npc.sheet.height, [200, 80, 60]) as unknown as Blob, savedAt: 1 }
}

function walker(): NpcEntry {
  const base = entry('walker', 'talker', WALKER_ROWS)
  return { ...base, directions: guessDirections(Object.keys(base.clips)) }
}

/** An enemy whose attack clip is named "slash", with a directional attack set (down: slash, up: slash_up). */
function brute(): NpcEntry {
  const base = entry('brute', 'enemy', ['idle', 'walk', 'run', 'slash', 'slash_up', 'hit'])
  const gameplay = { ...defaultGameplay('enemy'), attackClip: 'slash' }
  return { ...base, gameplay, directions: { mode: 4, clips: { attack: { down: 'slash', up: 'slash_up' } } } }
}

const cast = (): NpcRecord[] => [
  record(entry('hero', 'player')), record(entry('ally', 'party')), record(walker()), record(entry('trader', 'merchant')),
  record(entry('bandit', 'enemy')), record(brute()), record(entry('raider', 'enemy')),
]

// ---------- schema ----------
test('frameronin-npc/2 adds directional sets and emotes, and version 1 entries upgrade unchanged', () => {
  const v1 = { ...entry('old', 'talker'), schema: 'frameronin-npc/1' }
  const upgraded = readNpcEntry(JSON.parse(JSON.stringify(v1)))
  expect(upgraded).toEqual({ ...v1, schema: NPC_SCHEMA })
  expect(validateNpcEntry({ ...v1, emotes: { greet: 'happy' } }).issues.map(i => `${i.code}:${i.path}`)).toEqual(['field:$.emotes'])
  const w = walker()
  expect(w.directions).toEqual({ mode: 8, clips: {
    idle: { down: 'idle_down', up: 'idle_up', left: 'idle_left', down_left: 'idle_down_left' },
    walk: { down: 'walk_down', up: 'walk_up', left: 'walk_left', down_left: 'walk_down_left' },
  } })
  const full = { ...w, emotes: { greet: 'love' as const, hurt: 'none' as const } }
  expect(readNpcEntry(JSON.parse(JSON.stringify(full)))).toEqual(full)
  const bad = { ...w, directions: { mode: 4, clips: { walk: { down_left: 'walk_down_left', up: 'missing' }, jump: { up: 'walk_up' } } }, emotes: { greet: 'shout', wave: 'happy' } }
  expect(validateNpcEntry(bad).issues.map(i => `${i.code}:${i.path}`).sort()).toEqual([
    'clip:directions.clips.walk.up', 'enum:emotes.greet', 'field:directions.clips.jump', 'field:directions.clips.walk.down_left', 'field:emotes.wave',
  ])
  expect(validateNpcEntry({ ...w, directions: { mode: 6, clips: {} } }).issues.map(i => i.path)).toEqual(['directions.mode'])
})

test('direction names are read from English, Chinese and compass clip names and fit 4- or 8-direction sets', () => {
  expect(['walk_down', 'run-up', 'attack_ne', '奔跑_朝左', '行走_正面', 'walkDownRight', 'idle_s', 'hit_back_left', 'strike'].map(clipDirection))
    .toEqual(['down', 'up', 'up_right', 'left', 'down', 'down_right', 'down', 'up_left', null])
  expect(guessDirections(['walk_right', 'walk_left', 'run_right', 'idle'])).toEqual({ mode: 4, clips: { walk: { right: 'walk_right', left: 'walk_left' } } })
  expect(guessDirections(['walk_right', 'idle', 'attack'])).toBeUndefined()
  const w = walker()
  const four = fitDirections(w.directions, 4, Object.keys(w.clips))!
  expect(four.clips.walk).toEqual({ down: 'walk_down', up: 'walk_up', left: 'walk_left' })
  expect(fitDirections(w.directions, 8, ['idle_up'])).toEqual({ mode: 8, clips: { idle: { up: 'idle_up' } } })
  const set = withDirectionClip(undefined, 4, 'run', 'right', 'walk_left')
  expect(set).toEqual({ mode: 4, clips: { run: { right: 'walk_left' } } })
  expect(withDirectionClip(set, 4, 'run', 'right', '')).toBeUndefined()
})

test('emotes come from role defaults, entry choices and dialogue tags; the runtime strip holds one bubble per emote', () => {
  expect(effectiveEmotes({ gameplay: defaultGameplay('enemy') })).toMatchObject({ aggro: 'alert', hurt: 'angry', greet: 'none' })
  expect(effectiveEmotes({ gameplay: defaultGameplay('merchant'), emotes: { trade: 'music' } })).toMatchObject({ greet: 'happy', trade: 'music' })
  expect(splitDialogueEmote('[love] Thank you!')).toEqual({ emote: 'love', text: 'Thank you!' })
  expect(splitDialogueEmote('[shout] Hey')).toEqual({ emote: null, text: '[shout] Hey' })
  const strip = emoteStrip()
  expect([strip.width, strip.height]).toEqual([24 * NPC_EMOTES.length, 24])
  expect(Buffer.from(strip.png.subarray(1, 4)).toString()).toBe('PNG')
  const alpha = (x: number, y: number) => strip.pixels[(y * strip.width + x) * 4 + 3]
  for (let i = 0; i < NPC_EMOTES.length; i++) expect([alpha(i * 24, 0), alpha(i * 24 + 12, 10), alpha(i * 24 + 12, 20)], NPC_EMOTES[i]).toEqual([0, 255, 255])
})

test('library exports write directions, emotes, the emote strip and runtime proxies; the tile world places the cast', async () => {
  const zip = await JSZip.loadAsync(await (await buildNpcGodotProject(cast(), '3d', { proxies: true })).arrayBuffer())
  const main = await zip.file('main.tscn')!.async('string')
  expect(main).toContain('[ext_resource type="Script" path="res://npc_runtime/npc_proxy_3d.gd" id="proxy"]')
  expect(main.match(/script = ExtResource\("proxy"\)/g)).toHaveLength(5)
  expect(main).toMatch(/\[node name="bandit" type="Node3D" parent="NPCs"\]\ntransform = [^\n]+\nscript = ExtResource\("proxy"\)\nscene = ExtResource\("npc_\d"\)\nrole = "enemy"/)
  expect(main).toContain('[node name="hero" parent="NPCs" instance=')
  expect(main).toContain('[node name="ally" parent="NPCs" instance=')
  const scene = await zip.file('npcs/walker/walker.3d.tscn')!.async('string')
  expect(scene).toContain('direction_clips = {"idle": {"down": "idle_down", "up": "idle_up", "left": "idle_left", "down_left": "idle_down_left"}, "walk": {')
  expect(scene).toContain('emotes = {"greet": "dots", "aggro": "none", "hurt": "angry", "defeat": "sad", "join": "none", "trade": "none", "victory": "none"}')
  expect(readNpcEntry(JSON.parse(await zip.file('npcs/walker/npc.json')!.async('string'))).schema).toBe('frameronin-npc/2')
  for (const path of ['npc_runtime/emotes.png', 'npc_runtime/npc_proxy_2d.gd', 'npc_runtime/npc_proxy_3d.gd']) expect(zip.file(path), path).toBeTruthy()
  const plain = await JSZip.loadAsync(await (await buildNpcGodotProject(cast(), '2d')).arrayBuffer())
  expect(await plain.file('main.tscn')!.async('string')).not.toContain('ExtResource("proxy")')

  expect(worldCast([record(entry('a', 'talker')), record(entry('b', 'enemy'))]).map(r => r.npc.gameplay.role)).toEqual(['player', 'enemy'])
  const places = worldPlaces(['player', 'enemy', 'enemy', 'enemy', 'talker'])
  expect(places[0]).toEqual({ x: 0, z: 0 })
  expect(places.slice(1, 4).map(p => Math.round(Math.hypot(p.x, p.z)))).toEqual([14, 26, 38])
  const mixed = worldPlaces(['player', 'party', 'party', 'talker', 'merchant', 'talker', 'merchant', 'enemy', 'enemy', 'talker', 'merchant', 'enemy'])
  expect(new Set(mixed.map(p => `${p.x},${p.z}`)).size).toBe(mixed.length)
  const gaps = mixed.flatMap((a, i) => mixed.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.z - b.z)))
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1.5)
  const world = await JSZip.loadAsync(await (await buildNpcTileWorldProject(cast(), { seed: 3 })).arrayBuffer())
  const worldMain = await world.file('main.tscn')!.async('string')
  for (const text of ['[node name="Ground" type="TileMapLayer" parent="World"]', 'world_seed = 3', '[node name="YSort" type="Node2D" parent="."]\ny_sort_enabled = true',
    'props_path = NodePath("../YSort/Props")', '[node name="hero" parent="YSort/Actors" instance=', 'path="res://npc_runtime/npc_proxy_2d.gd" id="proxy"']) expect(worldMain).toContain(text)
  expect(worldMain.match(/script = ExtResource\("proxy"\)/g)).toHaveLength(5)
  expect(await world.file('world/world.gd')!.async('string')).toContain('func update_chunks() -> void:')
  for (const path of ['world/tiles.png', 'world/props.png', 'project.godot', 'README.txt', 'npcs/hero/hero.2d.tscn']) expect(world.file(path), path).toBeTruthy()
})

// ---------- Godot headless (set FRAMERONIN_GODOT to a Godot 4 console binary) ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function extractZip(zip: JSZip, dir: string): Promise<void> {
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

async function smoke(blob: Blob, dir: string, script: string, okText: string): Promise<void> {
  await extractZip(await JSZip.loadAsync(await blob.arrayBuffer()), dir)
  await copyFile(`tests/fixtures/godot/${script}`, join(dir, script))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const run = await runGodot(['--headless', '--path', dir, '--script', `res://${script}`])
  expect(run.output, run.output).toContain(okText)
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(run.code, run.output).toBe(0)
}

test('Godot runs emotes, the quick-action bar, directional clips and proxies in 2D and 3D exports', async () => {
  const testInfo = test.info()
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(6 * GODOT_TIMEOUT_MS)
  for (const dimension of ['2d', '3d'] as const) {
    await smoke(await buildNpcGodotProject(cast(), dimension, { proxies: true }), testInfo.outputPath(`runtime-${dimension}`), 'npc_runtime_smoke.gd', 'NPC runtime smoke: OK')
  }
})

test('Godot streams the tile world around the camera and loads proxied NPCs only nearby', async () => {
  const testInfo = test.info()
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(4 * GODOT_TIMEOUT_MS)
  await smoke(await buildNpcTileWorldProject(cast(), { seed: 7 }), testInfo.outputPath('tile-world'), 'npc_world_smoke.gd', 'NPC world smoke: OK')
})

// ---------- 2D navigation ----------

const WALL_PIXELS = [-144, -162 - 14.4, 288, 28.8]

test('2D exports bake a NavigationRegion2D: the demo level around its stone wall, the tile world around the camera', async () => {
  const level = await JSZip.loadAsync(await (await buildNpcGodotProject(cast(), '2d')).arrayBuffer())
  const main = await level.file('main.tscn')!.async('string')
  expect(main).toContain('[ext_resource type="Script" path="res://npc_runtime/npc_navigation_2d.gd" id="nav2d"]')
  expect(main).toMatch(/\[sub_resource type="NavigationPolygon" id="NavigationPolygon2D"\]\nparsed_geometry_type = 1\nsource_geometry_mode = 1\nsource_geometry_group_name = &"frameronin_navigation_2d"/)
  expect(main).toMatch(/\[node name="Navigation" type="NavigationRegion2D" parent="\."\]\nnavigation_polygon = SubResource\("NavigationPolygon2D"\)\nscript = ExtResource\("nav2d"\)\nbake_rect = Rect2\(/)
  expect(main).toContain('[node name="Wall" type="StaticBody2D" parent="Obstacles"]\nposition = Vector2(0, -162)')
  expect(Number(main.match(/load_steps=(\d+)/)![1])).toBe(main.match(/^\[(ext|sub)_resource /gm)!.length + 1)
  const script = await level.file('npc_runtime/npc_navigation_2d.gd')!.async('string')
  for (const part of ['extends NavigationRegion2D', 'func rebake() -> void:', 'bake_navigation_polygon(true)']) expect(script).toContain(part)
  const role = await level.file('npc_runtime/npc_role.gd')!.async('string')
  for (const part of ['NavigationAgent2D.new()', 'func steer_toward(target: Vector2) -> Vector2:', 'return offset.normalized()']) expect(role).toContain(part)
  const world = await JSZip.loadAsync(await (await buildNpcTileWorldProject(cast(), { seed: 3 })).arrayBuffer())
  const worldMain = await world.file('main.tscn')!.async('string')
  expect(worldMain).toMatch(/script = ExtResource\("nav2d"\)\nfollow_camera = true\nfollow_size = Vector2\(2304, 2304\)/)
  expect(Number(worldMain.match(/load_steps=(\d+)/)![1])).toBe(worldMain.match(/^\[(ext|sub)_resource /gm)!.length + 1)
})

const NAV2D_SCENE = '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://npc_nav2d_smoke.gd" id="1"]\n\n[node name="Smoke" type="Node"]\nscript = ExtResource("1")\n'

/** Runs npc_nav2d_smoke.gd as the main scene (the navigation server syncs regions in a normal main loop). */
async function navigationSmoke(blob: Blob, dir: string, expectations: Record<string, unknown>): Promise<void> {
  await extractZip(await JSZip.loadAsync(await blob.arrayBuffer()), dir)
  await copyFile('tests/fixtures/godot/npc_nav2d_smoke.gd', join(dir, 'npc_nav2d_smoke.gd'))
  await writeFile(join(dir, 'nav2d_main.tscn'), NAV2D_SCENE)
  await writeFile(join(dir, 'nav2d_expect.json'), JSON.stringify(expectations))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const run = await runGodot(['--headless', '--path', dir, 'res://nav2d_main.tscn'])
  expect(run.output, run.output).toContain('NPC 2D navigation smoke: OK')
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(run.code, run.output).toBe(0)
}

test('Godot: 2D NPCs path around obstacles with NavigationAgent2D in the demo level and the tile world', async () => {
  const testInfo = test.info()
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(6 * GODOT_TIMEOUT_MS)
  await navigationSmoke(await buildNpcGodotProject(cast(), '2d'), testInfo.outputPath('nav2d-level'),
    { kind: 'level', enemy: 'NPCs/bandit', player: 'NPCs/hero', wall: WALL_PIXELS })
  await navigationSmoke(await buildNpcTileWorldProject(cast(), { seed: 7 }), testInfo.outputPath('nav2d-tile-world'),
    { kind: 'tile', follower: 'YSort/Actors/ally' })
})

// ---------- studio UI ----------
async function openStudio(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'NPC plugin', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'NPC library studio' })).toBeVisible()
}

async function libraryZip(): Promise<Buffer> {
  const zip = new JSZip()
  const plain = { ...walker(), schema: 'frameronin-npc/1' } as Record<string, unknown>
  delete plain.directions
  for (const npc of [plain, entry('bandit', 'enemy'), entry('hero', 'player')]) {
    const id = String(npc.id), sheet = npc.sheet as { width: number; height: number }
    zip.file(`Library/town/${id}/npc.json`, JSON.stringify(npc))
    zip.file(`Library/town/${id}/sprite.png`, sheetPng(sheet.width, sheet.height, [90, 120, 200]))
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('the editor detects direction sets, sets emotes and exports proxies and the tile-world sample', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await openStudio(page)
  await page.getByLabel('Import library ZIP').setInputFiles({ name: 'library.zip', mimeType: 'application/zip', buffer: await libraryZip() })
  await expect(page.getByText('Imported 3 of 3 entries.')).toBeVisible()
  await page.getByRole('button', { name: 'Open Walker' }).click()
  await expect(page.getByLabel('Direction sets')).toHaveValue('0')
  await page.getByRole('button', { name: 'Detect from clip names' }).click()
  await expect(page.getByLabel('Direction sets')).toHaveValue('8')
  await expect(page.getByLabel('Walk clip facing Down-left')).toHaveValue('walk_down_left')
  await page.getByLabel('Run clip facing Up', { exact: true }).selectOption('walk_up')
  await page.getByLabel('Emote: Greeted').selectOption('love')
  await expect(page.getByRole('img', { name: 'Love', exact: true })).toBeVisible()
  await page.getByLabel('Emote: Hurt').selectOption('none')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved to the library')).toBeVisible()
  const folder = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download NPC folder ZIP' }).click()
  const saved = await JSZip.loadAsync(await readFile((await (await folder).path())!))
  const npc = readNpcEntry(JSON.parse(await saved.file(/npc\.json$/)[0].async('string')))
  expect(npc).toMatchObject({ schema: 'frameronin-npc/2', emotes: { greet: 'love', hurt: 'none' }, directions: { mode: 8, clips: { run: { up: 'walk_up' }, walk: { down_left: 'walk_down_left' } } } })
  await page.getByLabel('Direction sets').selectOption('4')
  await expect(page.getByLabel('Walk clip facing Down-left')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Select all shown' }).click()
  await page.getByText('Load enemies, merchants and talkers through runtime proxies').click()
  const godot = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export 3 selected to Godot' }).click()
  const project = await JSZip.loadAsync(await readFile((await (await godot).path())!))
  expect((await project.file('main.tscn')!.async('string')).match(/script = ExtResource\("proxy"\)/g)).toHaveLength(2)
  const world = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export tile-world sample' }).click()
  const sample = await world
  expect(sample.suggestedFilename()).toBe('frameronin-npc-tile-world.zip')
  const files = Object.keys((await JSZip.loadAsync(await readFile((await sample.path())!))).files)
  expect(files).toEqual(expect.arrayContaining(['world/world.gd', 'world/tiles.png', 'npc_runtime/npc_proxy_2d.gd', 'npcs/walker/walker.2d.tscn']))
})
