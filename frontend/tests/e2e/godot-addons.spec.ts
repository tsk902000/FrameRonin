// FrameRonin Godot editor add-ons: the terrain brush, the NPC library dock and the parametric building node.
// Export options and ZIP contents are checked in the browser; with FRAMERONIN_GODOT set, Godot 4 runs the add-ons
// headless (brush strokes against the web brush, rebuilt buildings against the web export) and inside a headless
// editor through a test-only plugin (viewport brush input, dock placement, Inspector edits, undo and saving).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { addonPluginPath, enableEditorPlugins, GODOT_ADDON_DIRS, writeGodotAddon, type GodotAddonFiles, type GodotAddonId } from '../../src/lib/godotAddons'
import { applyBrush, generateTerrain, readProject, type Brush, type Terrain } from '../../src/lib/terrain'
import { applyPaint } from '../../src/lib/terrainPaint'
import { controlMapsFromMaterials } from '../../src/lib/terrainSplat'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import { BUILDING_CLASSES, BUILDING_PRESETS, getClass } from '../../src/lib/buildingCatalog'
import { buildBody } from '../../src/lib/townLayout'
import { renderTownScene } from '../../src/lib/buildingScene'
import { defaultBuildingRecipe, recipeForClass } from '../../src/lib/buildingRecipe'
import { buildTown } from '../../src/lib/buildingGenerator'
import type { Town, TownItem } from '../../src/lib/buildingTypes'
import { gridClips, newNpcEntry, type NpcEntry } from '../../src/lib/npcLibrary'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 240_000
const GODOT_ERRORS = /SCRIPT ERROR|Parse Error|Compile Error/
const ADDON_SOURCES = 'src/lib/godotAddons'
const SELFTEST_PLUGIN = 'res://addons/addon_selftest/plugin.cfg'
const hasGodot = () => !!GODOT && existsSync(GODOT)
/** The end of a Godot log, enough to show the failure without flooding the report. */
const tail = (output: string) => output.slice(-6000)

/** Fails with the first Godot error of the whole log and what follows it. */
function expectNoGodotErrors(output: string, label: string): void {
  const at = output.search(GODOT_ERRORS)
  expect(at < 0 ? '' : output.slice(at, at + 3000), label).toBe('')
}

// ---------- helpers ----------

async function readAddon(id: GodotAddonId): Promise<GodotAddonFiles> {
  const dir = join(ADDON_SOURCES, GODOT_ADDON_DIRS[id])
  const names = await readdir(dir)
  return Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(join(dir, name), 'utf8')] as const)))
}

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(done => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
    done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function extractZip(zip: JSZip, dir: string): Promise<void> {
  const root = resolve(dir)
  for (const file of Object.values(zip.files)) {
    const target = resolve(root, file.name)
    if (!target.startsWith(root)) throw new Error('Unsafe path in ZIP: ' + file.name)
    if (file.dir) continue
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

async function importProject(dir: string, label: string): Promise<void> {
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expectNoGodotErrors(imported.output, `${label} import`)
  expect(imported.code, `${label} import: ${tail(imported.output)}`).toBe(0)
}

/** Adds the test-only editor plugin, imports the project, then runs the editor with the self-test task. */
async function runEditorSelftest(dir: string, config: Record<string, unknown>, label: string): Promise<void> {
  await cp('tests/fixtures/godot/addon_selftest', join(dir, 'addons', 'addon_selftest'), { recursive: true })
  const project = await readFile(join(dir, 'project.godot'), 'utf8')
  await writeFile(join(dir, 'project.godot'), project.replace(/enabled=PackedStringArray\(([^)]*)\)/, (_, list: string) => `enabled=PackedStringArray(${list}, "${SELFTEST_PLUGIN}")`))
  await importProject(dir, label)
  await writeFile(join(dir, 'selftest.json'), JSON.stringify(config))
  const run = await runGodot(['--headless', '--editor', '--path', dir])
  expect(tail(run.output), label).toContain('Add-on editor self-test: OK')
  expectNoGodotErrors(run.output, label)
  expect(run.code, `${label}: ${tail(run.output)}`).toBe(0)
}

async function download(page: Page, click: () => Promise<void>): Promise<JSZip> {
  const pending = page.waitForEvent('download')
  await click()
  return JSZip.loadAsync(await readFile(await (await pending).path()))
}

/** Pixels of an 8-bit RGBA PNG (any row filter). */
function decodeRgbaPng(bytes: Buffer): { width: number; height: number; pixels: Uint8Array } {
  let offset = 8, width = 0, height = 0
  const data: Buffer[] = []
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8)
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); expect([body[8], body[9]]).toEqual([8, 6]) }
    if (type === 'IDAT') data.push(body)
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(data)), stride = width * 4, pixels = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x], i = y * stride + x
      const a = x >= 4 ? pixels[i - 4] : 0, b = y ? pixels[i - stride] : 0, c = x >= 4 && y ? pixels[i - stride - 4] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]
      pixels[i] = (value + predictor) & 255
    }
  }
  return { width, height, pixels }
}

// ---------- NPC library fixture ----------

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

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

function npc(id: string, displayName: string): NpcEntry {
  const clips = gridClips(96, 160, 4, ['idle', 'walk', 'run', 'attack', 'hit'], 8)
  return { ...newNpcEntry({ id, displayName, role: 'talker', sheet: { width: 96, height: 160 }, clips }), dialogue: { lines: [`${displayName} waves.`], voiceLang: 'en-US' } }
}

async function libraryZip(): Promise<Buffer> {
  const zip = new JSZip()
  for (const [id, name] of [['hero', 'Hero'], ['bandit', 'Bandit'], ['monk', 'Monk']]) {
    zip.file(`Library/village/${id}/npc.json`, JSON.stringify(npc(id, name)))
    zip.file(`Library/village/${id}/sprite.png`, sheetPng(96, 160, [180, 90, 60]))
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function openNpcLibrary(page: Page): Promise<void> {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'NPC plugin', exact: true }).click()
  await page.getByLabel('Import library ZIP').setInputFiles({ name: 'library.zip', mimeType: 'application/zip', buffer: await libraryZip() })
  await expect(page.getByText('Imported 3 of 3 entries.')).toBeVisible()
  await page.getByRole('button', { name: 'Select all shown' }).click()
}

async function exportNpcs(page: Page, withAddon: boolean): Promise<JSZip> {
  await page.getByRole('checkbox', { name: 'Include Godot editor add-on (NPC Library dock)' }).setChecked(withAddon)
  return download(page, () => page.getByRole('button', { name: 'Export 3 selected to Godot' }).click())
}

async function exportBuildings(page: Page): Promise<JSZip> {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Building generator', exact: true }).click()
  await page.getByRole('switch', { name: 'Editable buildings (Godot add-on)' }).click()
  await expect(page.getByText('Each building becomes a FrameRoninBuilding node', { exact: false })).toBeVisible()
  return download(page, () => page.getByRole('button', { name: 'Export Godot scene' }).click())
}

// ---------- terrain plan ----------

interface Stroke { kind: 'sculpt' | 'paint'; brush?: Brush; points: [number, number][]; radius: number; strength: number; target: number; slot: number }

const PLAN: Stroke[] = [
  { kind: 'sculpt', brush: 'raise', points: [[12, 12], [20, 14], [22, 20]], radius: 4, strength: 0.25, target: 0, slot: 0 },
  { kind: 'sculpt', brush: 'smooth', points: [[16, 16], [18, 18]], radius: 5, strength: 0.6, target: 0, slot: 0 },
  { kind: 'sculpt', brush: 'flatten', points: [[8, 24], [10, 24]], radius: 3, strength: 0.8, target: 0.3, slot: 0 },
  { kind: 'sculpt', brush: 'lower', points: [[24, 8]], radius: 3.5, strength: 0.4, target: 0, slot: 0 },
  { kind: 'paint', points: [[6, 6], [14, 6]], radius: 2.5, strength: 1, target: 0, slot: 5 },
]

/** The web editor's dabs between two pointer positions: half a radius apart, the start left out. */
function dabs(from: [number, number], to: [number, number], radius: number): [number, number][] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(1, radius / 2)))
  return Array.from({ length: steps }, (_, i) => [from[0] + (to[0] - from[0]) * (i + 1) / steps, from[1] + (to[1] - from[1]) * (i + 1) / steps])
}

/** The plan applied with the web Terrain Editor's own brush functions. */
function applyPlan(t: Terrain & { paint: NonNullable<Terrain['paint']> }): { heights: Float32Array; material: Uint8Array } {
  const field = { ...t, heights: t.heights.slice() }
  const paint = { ...t.paint, material: t.paint.material.slice() }
  for (const stroke of PLAN) {
    stroke.points.forEach((point, k) => {
      for (const [x, z] of k ? dabs(stroke.points[k - 1], point, stroke.radius) : [point]) {
        if (stroke.kind === 'paint') applyPaint(paint, t.side, x, z, 'material', stroke.radius, 1, { slot: stroke.slot, color: [0, 0, 0], erase: false })
        else applyBrush(field, x, z, stroke.brush!, stroke.radius, stroke.strength, stroke.target)
      }
    })
  }
  return { heights: field.heights, material: paint.material }
}

const SAMPLES: [number, number][] = [[12, 12], [16, 16], [20, 14], [9, 24], [24, 8], [16, 10]]

function samples(t: Terrain, heights: Float32Array) {
  const step = t.span / (t.side - 1)
  return SAMPLES.map(([gx, gz]) => ({ x: gx * step - t.span / 2, z: gz * step - t.span / 2, y: heights[gz * t.side + gx] * t.relief }))
}

// ---------- building towns ----------

/** One building per preset in a grid, each with its own seed and yaw (no streets, landmarks or walls). */
function presetTown(presets: typeof BUILDING_PRESETS): Town {
  const buildings = presets.map((preset, i): TownItem => {
    const seed = 1000 + i * 7919
    const body = buildBody(getClass(preset.classId)!, preset.params, seed)
    return { id: `b${i + 1}`, kind: 'building', ...body, x: (i % 12) * 40, y: 0, z: Math.floor(i / 12) * 40, rotY: (i * 37) % 360, seed }
  })
  return { buildings, props: [], streets: [], bounds: { minX: 0, maxX: 480, minZ: 0, maxZ: 480 }, night: false }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

// ---------- tests: library code ----------

test('enables add-ons in project.godot and writes only checked add-on folders', async () => {
  const fresh = enableEditorPlugins('config_version=5\n[application]\nconfig/name="X"\n', ['terrain'])
  expect(fresh).toContain(`[editor_plugins]\n\nenabled=PackedStringArray("${addonPluginPath('terrain')}")`)
  const merged = enableEditorPlugins(enableEditorPlugins('[editor_plugins]\n\nenabled=PackedStringArray("res://addons/other/plugin.cfg")\n\n[rendering]\nx=1\n', ['npc']), ['npc', 'building'])
  expect(merged).toContain(`enabled=PackedStringArray("res://addons/other/plugin.cfg", "${addonPluginPath('npc')}", "${addonPluginPath('building')}")`)
  expect(merged.match(/enabled=/g)).toHaveLength(1)
  expect(merged).toContain('[rendering]\nx=1')
  const inserted = enableEditorPlugins('[editor_plugins]\n\n[rendering]\nx=1\n', ['building'])
  expect(inserted.indexOf('enabled=')).toBeLessThan(inserted.indexOf('[rendering]'))
  for (const id of ['terrain', 'npc', 'building'] as const) {
    const files = await readAddon(id)
    expect(files['plugin.cfg']).toContain('script="plugin.gd"')
    expect(Object.keys(files)).toContain('plugin.gd')
    for (const [name, text] of Object.entries(files)) if (name.endsWith('.gd')) expect(text.startsWith('@tool'), name).toBe(true)
    const zip = new JSZip()
    writeGodotAddon(zip, id, files)
    expect(Object.keys(zip.files).filter(name => !zip.files[name].dir).every(name => name.startsWith(`addons/${GODOT_ADDON_DIRS[id]}/`))).toBe(true)
  }
  expect(() => writeGodotAddon(new JSZip(), 'npc', { 'npc_dock.gd': '@tool' })).toThrow('plugin.cfg')
  expect(() => writeGodotAddon(new JSZip(), 'npc', { 'plugin.cfg': '', '../evil.gd': '' })).toThrow('Unexpected add-on file name')
})

test('writes editable buildings as FrameRoninBuilding nodes with their recipe parameters', () => {
  const recipe = { ...recipeForClass(defaultBuildingRecipe, 'wx-inn'), layout: 'lane' as const, count: 6, center: 'well' as const }
  const town = buildTown(recipe)
  const baked = renderTownScene(town, { dayNight: true, curvedEaves: true })
  const editable = renderTownScene(town, { dayNight: true, curvedEaves: true, editableBuildings: true })
  expect(editable).toContain(`[ext_resource type="Script" path="res://addons/${GODOT_ADDON_DIRS.building}/building_node.gd" id="FrameRoninBuilding"]`)
  expect(editable.match(/script = ExtResource\("FrameRoninBuilding"\)/g)).toHaveLength(town.buildings.length)
  const first = town.buildings[0]
  for (const line of [`class_id = "${first.classId}"`, `detail_seed = ${first.seed}`, `floors = ${first.params!.floors}`, `roof = "${first.params!.roof}"`, 'curved_eaves = true', 'glow = true'])
    expect(editable).toContain(line)
  expect(editable).not.toMatch(/type="MeshInstance3D" parent="Buildings\//)
  expect(baked).toMatch(/type="MeshInstance3D" parent="Buildings\//)
  expect(editable).toMatch(/parent="Props\//)
  expect(Number(editable.match(/load_steps=(\d+)/)![1])).toBe(editable.match(/^\[(ext|sub)_resource /gm)!.length + 1)
  // Standalone preview lighting and editable buildings combine in one scene.
  const lit = renderTownScene(town, { dayNight: true, curvedEaves: true, editableBuildings: true, environment: { ambient: 0.4 } })
  expect(lit).toContain('[node name="WorldEnvironment" type="WorldEnvironment" parent="."]')
  expect(lit.match(/script = ExtResource\("FrameRoninBuilding"\)/g)).toHaveLength(town.buildings.length)
  expect(Number(lit.match(/load_steps=(\d+)/)![1])).toBe(lit.match(/^\[(ext|sub)_resource /gm)!.length + 1)
})

// ---------- tests: export options in the tools ----------

test('Terrain Editor exports an editable terrain with the add-on, or the add-on alone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Terrain Editor', { exact: true }).click()
  await page.getByText('Include Godot editor add-on (sculpt and paint in Godot)').click()
  await expect(page.getByText('The terrain becomes a FrameRoninTerrain node', { exact: false })).toBeVisible()
  // The environment options still apply to an editable terrain.
  await page.getByLabel('Starting weather').selectOption('rain')
  await page.getByLabel('Water level (% of height)').fill('25')
  const zip = await download(page, () => page.getByRole('button', { name: 'Export Godot 4 terrain' }).click())
  for (const name of ['plugin.cfg', 'plugin.gd', 'terrain_node.gd', 'terrain_brush.gd', 'README.txt']) expect(zip.file(`addons/frameronin_terrain/${name}`), name).toBeTruthy()
  expect(await zip.file('project.godot')!.async('string')).toContain(addonPluginPath('terrain'))
  const scene = await zip.file('terrain/terrain.tscn')!.async('string')
  expect(scene).toContain('res://addons/frameronin_terrain/terrain_node.gd')
  expect(scene).toContain('data_path = "res://terrain/terrain.project.json"')
  expect(scene).not.toContain('terrain.glb')
  for (const node of ['[node name="Sea" type="MeshInstance3D"', '[node name="Navigation" type="NavigationRegion3D"', 'mesh_path = NodePath("..")'])
    expect(scene, node).toContain(node)
  expect(await zip.file('terrain/environment.tscn')!.async('string')).toContain('weather = "rain"')
  expect(await zip.file('main.tscn')!.async('string')).toContain('res://terrain/environment.tscn')
  for (const name of ['terrain/water.gdshader', 'terrain/navigation.gd', 'terrain/terrain_splat.tres']) expect(zip.file(name), name).toBeTruthy()
  expect(await zip.file('terrain/README.txt')!.async('string')).toContain('Editable terrain')
  const only = await download(page, () => page.getByRole('button', { name: 'Download terrain add-on only' }).click())
  const names = Object.keys(only.files).filter(name => !only.files[name].dir)
  expect(names.length).toBeGreaterThan(5)
  expect(names.every(name => name.startsWith('addons/frameronin_terrain/'))).toBe(true)
})

test('NPC library exports both scenes of every NPC with the dock add-on', async ({ page }) => {
  await openNpcLibrary(page)
  const plain = await exportNpcs(page, false)
  expect(plain.file('addons/frameronin_npc_library/plugin.cfg')).toBeNull()
  expect(plain.file('npcs/hero/hero.2d.tscn')).toBeNull()
  const zip = await exportNpcs(page, true)
  for (const id of ['hero', 'bandit', 'monk']) for (const scene of [`${id}.2d.tscn`, `${id}.3d.tscn`, 'npc.json', 'sprite.png']) expect(zip.file(`npcs/${id}/${scene}`), scene).toBeTruthy()
  for (const name of ['plugin.cfg', 'plugin.gd', 'npc_dock.gd', 'npc_scan.gd', 'npc_list.gd']) expect(zip.file(`addons/frameronin_npc_library/${name}`), name).toBeTruthy()
  expect(await zip.file('project.godot')!.async('string')).toContain(addonPluginPath('npc'))
  expect(await zip.file('main.tscn')!.async('string')).toContain('npcs/hero/hero.3d.tscn')
  expect(await zip.file('README.txt')!.async('string')).toContain('NPC Library dock')
  // Runtime proxies and the dock add-on combine: proxies point at the chosen dimension, both scenes still ship.
  await page.getByRole('checkbox', { name: 'Load enemies, merchants and talkers through runtime proxies' }).check()
  const both = await exportNpcs(page, true)
  expect(await both.file('main.tscn')!.async('string')).toContain('path="res://npc_runtime/npc_proxy_3d.gd" id="proxy"')
  expect(both.file('npcs/bandit/bandit.2d.tscn')).toBeTruthy()
  expect(await both.file('project.godot')!.async('string')).toContain(addonPluginPath('npc'))
  const only = await download(page, () => page.getByRole('button', { name: 'Download NPC dock add-on only' }).click())
  expect(Object.keys(only.files).filter(name => !only.files[name].dir).every(name => name.startsWith('addons/frameronin_npc_library/'))).toBe(true)
})

test('Building Generator exports editable buildings with the add-on, or the add-on alone', async ({ page }) => {
  const zip = await exportBuildings(page)
  const scene = await zip.file('settlement.tscn')!.async('string')
  expect(scene).toContain('script = ExtResource("FrameRoninBuilding")')
  expect(scene).toContain('class_id = "wx-inn"')
  for (const name of ['plugin.cfg', 'plugin.gd', 'building_node.gd', 'building_catalog.gd', 'building_inspector.gd']) expect(zip.file(`addons/frameronin_building/${name}`), name).toBeTruthy()
  const only = await download(page, () => page.getByRole('button', { name: 'Download building add-on only' }).click())
  expect(Object.keys(only.files).filter(name => !only.files[name].dir).every(name => name.startsWith('addons/frameronin_building/'))).toBe(true)
})

// ---------- tests: Godot (set FRAMERONIN_GODOT to a Godot 4 console binary) ----------

test('terrain add-on in Godot: strokes match the web brush and save back to the project files', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const { blob } = await terrainGodotProject(generateTerrain('addon-parity', 33), 0, undefined, { addon: await readAddon('terrain') })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const start = readProject(await zip.file('terrain/terrain.project.json')!.async('string'))
  if (!start.paint) throw new Error('the export has no paint layers')
  const expected = applyPlan({ ...start, paint: start.paint })
  const dir = test.info().outputPath('terrain-addon')
  await extractZip(zip, dir)
  await cp('tests/fixtures/godot/terrain_addon_smoke.gd', join(dir, 'terrain_addon_smoke.gd'))
  await writeFile(join(dir, 'addon_expect.json'), JSON.stringify({ scene: 'res://main.tscn', terrain: 'Terrain', side: start.side,
    before: samples(start, start.heights), strokes: PLAN, after: samples(start, expected.heights) }))
  await importProject(dir, 'terrain add-on')
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://terrain_addon_smoke.gd'])
  expect(tail(smoke.output)).toContain('Terrain add-on smoke: OK')
  expectNoGodotErrors(smoke.output, 'smoke')
  const saved = readProject(await readFile(join(dir, 'terrain', 'terrain.project.json'), 'utf8'))
  saved.heights.forEach((h, i) => expect(Math.abs(h - expected.heights[i]), `height ${i}`).toBeLessThan(1e-5))
  expect(Array.from(saved.paint!.material)).toEqual(Array.from(expected.material))
  for (const key of ['tint', 'wetness', 'holes'] as const) expect(Array.from(saved.paint![key])).toEqual(Array.from(start.paint[key]))
  expect(saved.paint!.slots).toEqual(start.paint.slots)
  const maps = controlMapsFromMaterials(expected.material, start.side, start.paint.slots.length)
  for (const [k, file] of ['control.png', 'control2.png'].entries()) {
    const png = decodeRgbaPng(await readFile(join(dir, 'terrain', file)))
    expect([png.width, png.height]).toEqual([start.side, start.side])
    expect(Buffer.from(png.pixels).equals(Buffer.from(maps[k])), file).toBe(true)
  }
})

test('building add-on in Godot: every class rebuilds exactly like the web export and reacts to edits', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const dir = test.info().outputPath('building-addon')
  const zip = new JSZip()
  writeGodotAddon(zip, 'building', await readAddon('building'))
  await extractZip(zip, dir)
  // Every class in all five classic variants plus a deterministic sample of the seasonal looks (all 4,275 would be slow).
  const classic = BUILDING_PRESETS.filter(p => p.look === 'classic'), looks = BUILDING_PRESETS.filter((p, i) => p.look !== 'classic' && i % 37 === 0)
  expect(new Set(classic.map(p => p.classId)).size).toBe(BUILDING_CLASSES.length)
  expect(new Set(looks.map(p => p.look)).size).toBe(4)
  const curved = presetTown([...classic, ...looks]), straight = presetTown(classic.filter(p => p.variant === 0))
  const scenes = {
    static_curved: renderTownScene(curved, { dayNight: true, curvedEaves: true }),
    editable_curved: renderTownScene(curved, { dayNight: true, curvedEaves: true, editableBuildings: true }),
    static_straight: renderTownScene(straight, { dayNight: true }),
    editable_straight: renderTownScene(straight, { dayNight: true, editableBuildings: true }),
  }
  for (const [name, text] of Object.entries(scenes)) await writeFile(join(dir, `${name}.tscn`), text)
  await writeFile(join(dir, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Building add-on"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
  await cp('tests/fixtures/godot/building_addon_smoke.gd', join(dir, 'building_addon_smoke.gd'))
  const total = curved.buildings.length + straight.buildings.length
  await writeFile(join(dir, 'addon_expect.json'), JSON.stringify({
    pairs: [{ static: 'res://static_curved.tscn', editable: 'res://editable_curved.tscn' }, { static: 'res://static_straight.tscn', editable: 'res://editable_straight.tscn' }],
    buildings: total, webRecipe: JSON.stringify(recipeForClass(defaultBuildingRecipe, 'wx-pagoda')), webClass: 'wx-pagoda',
  }))
  await importProject(dir, 'building add-on')
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://building_addon_smoke.gd'])
  expect(tail(smoke.output)).toContain(`Building add-on smoke: OK (${total} buildings)`)
  expectNoGodotErrors(smoke.output, 'smoke')
  expect(smoke.code, tail(smoke.output)).toBe(0)
})

test('terrain add-on in the Godot editor: viewport brush input, undo and saving the scene', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const { blob } = await terrainGodotProject(generateTerrain('addon-editor', 33), 0, undefined, { addon: await readAddon('terrain') })
  const dir = test.info().outputPath('terrain-editor')
  await extractZip(await JSZip.loadAsync(await blob.arrayBuffer()), dir)
  // A second scene to switch to: terrain edits left in the hidden main.tscn tab must still be saved.
  await writeFile(join(dir, 'other.tscn'), '[gd_scene format=3]\n\n[node name="Other" type="Node3D"]\n')
  await runEditorSelftest(dir, { task: 'terrain', slot: 4 }, 'terrain editor')
})

test('NPC dock in the Godot editor: lists the library, drags and places NPCs, saves the scene', async ({ page }) => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const dir = test.info().outputPath('npc-editor')
  await openNpcLibrary(page)
  await extractZip(await exportNpcs(page, true), dir)
  await runEditorSelftest(dir, { task: 'npc', count: 3 }, 'NPC dock')
})

test('building add-on in the Godot editor: Inspector edits rebuild, recipes paste with undo, scenes save parameters only', async ({ page }) => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const dir = test.info().outputPath('building-editor')
  await extractZip(await exportBuildings(page), dir)
  await writeFile(join(dir, 'project.godot'), enableEditorPlugins('config_version=5\n[application]\nconfig/name="Building editor"\n', ['building']))
  const pasteRecipe = JSON.stringify(recipeForClass(defaultBuildingRecipe, 'wx-pagoda'))
  await runEditorSelftest(dir, { task: 'building', pasteRecipe, pasteClass: 'wx-pagoda' }, 'building editor')
})
