// Wuxia Dream Asset Dock (plant GLB meshes and sprite billboards in version 4 projects, the browser draft and the
// Godot export) and the town editor's undo history kept across reloads. With FRAMERONIN_GODOT set, Godot 4 imports and
// runs the exported project headless and checks the asset plants.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { generateWorld } from '../../src/lib/godotWorld'
import { makePlantAsset, MAX_SPRITE_BYTES, withAsset, type PlantAssets } from '../../src/lib/plantAssets'
import { finishRefinement, startRefinement } from '../../src/lib/worldRefine'
import { partsGLB } from '../../src/lib/worldMeshes'
import {
  defaultWuxiaProject, readWuxiaDraft, readWuxiaProject, refinedProject, replacePlantAssets, withPlantAssets, withRefinedTerrain, withSeed, withoutTerrain,
  wuxiaProjectBytes, wuxiaProjectJson, WuxiaSizeError, MAX_WUXIA_PROJECT_BYTES, type WuxiaProject,
} from '../../src/lib/wuxiaProject'
import { canonicalJson, MAX_TOWN_HISTORY_CHARS, readTownHistory, townHistoryJson } from '../../src/lib/wuxiaTownHistory'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/
const hasGodot = () => !!GODOT && existsSync(GODOT)
const tail = (output: string) => output.slice(-6000)

// ---------- fixtures ----------

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

function pngHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header)])
}

/** An RGBA PNG: a pink blossom on a stem, on a transparent background. */
function spritePng(width: number, height: number): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = Math.hypot(x - width / 2, y - height / 3) < width / 3 || (Math.abs(x - width / 2) < 2 && y > height / 3)
    raw.set([200, 80, 140, inside ? 255 : 0], y * (width * 4 + 1) + 1 + x * 4)
  }
  return Buffer.concat([pngHeader(width, height), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** A PNG signature and IHDR chunk padded to `total` bytes (the validators read headers only; never exported here). */
function paddedPng(total: number): Buffer {
  const head = pngHeader(64, 64)
  return Buffer.concat([head, Buffer.alloc(total - head.length)])
}

/** A cone of `segments` sides standing on the origin (metres). */
function cone(segments: number, radius: number, height: number) {
  const positions = [0, height, 0, 0, 0, 0]
  for (let k = 0; k < segments; k++) positions.push(Math.cos(k / segments * Math.PI * 2) * radius, 0, Math.sin(k / segments * Math.PI * 2) * radius)
  const indices: number[] = []
  for (let k = 0; k < segments; k++) indices.push(0, 2 + (k + 1) % segments, 2 + k, 1, 2 + k, 2 + (k + 1) % segments)
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

/** A rock GLB with three artist-made detail levels (Rock_LOD0 to Rock_LOD2). */
async function rockGlb(): Promise<Uint8Array> {
  const glb = await partsGLB([12, 6, 3].map((segments, level) =>
    ({ name: `Rock_LOD${level}`, mesh: cone(segments, 0.7, 0.8), color: [0.45, 0.43, 0.4, 1] as [number, number, number, number], roughness: 1 })))
  if (!glb) throw new Error('no GLB')
  return glb
}

async function testAssets(): Promise<PlantAssets> {
  const rock = makePlantAsset('rock', 'mesh', 'rock.glb', await rockGlb(), 1.1)
  return withAsset(withAsset({}, rock), makePlantAsset('flower', 'sprite', 'daisy.png', new Uint8Array(spritePng(16, 32))))
}

const project = (seed = 'Asset valley'): WuxiaProject => withSeed(defaultWuxiaProject('en'), seed)

// ---------- project model ----------

test('plant assets make a Wuxia project version 4 that round-trips exactly; earlier versions refuse them', async () => {
  const assets = await testAssets()
  const base = project()
  const withDock = withPlantAssets(base, assets)
  const text = wuxiaProjectJson(withDock)
  const doc = JSON.parse(text)
  expect(doc.version).toBe(4)
  // The assets are one compact line after the indented settings.
  expect(text.split('\n').at(-2)).toMatch(/^ {2}"assets": \[\{"kind":"rock","type":"mesh","name":"rock.glb","size":1.1,"data":"/)
  const back = readWuxiaProject(text)
  expect(Object.keys(back.assets!)).toEqual(['rock', 'flower'])
  expect(Buffer.from(back.assets!.rock!.data).equals(Buffer.from(assets.rock!.data))).toBe(true)
  expect(back.assets!.flower).toMatchObject({ type: 'sprite', width: 16, height: 32 })
  // The browser draft leaves the assets out (they live in IndexedDB) and keeps the lowest version.
  const draft = wuxiaProjectJson(withDock, false)
  expect(JSON.parse(draft).version).toBe(1)
  expect(readWuxiaDraft(draft, 'en').project.assets).toBeUndefined()
  for (const version of [1, 2, 3]) expect(() => readWuxiaProject(JSON.stringify({ ...doc, version })), `version ${version}`).toThrow('Invalid Wuxia project: assets')
  const bad = (assetsJson: unknown) => () => readWuxiaProject(JSON.stringify({ ...doc, assets: assetsJson }))
  expect(bad([{ ...doc.assets[0], data: Buffer.from('not a glb').toString('base64') }])).toThrow('assets')
  expect(bad([doc.assets[1], doc.assets[1]])).toThrow('assets')
  expect(bad([{ ...doc.assets[1], kind: 'cactus' }])).toThrow('assets')
  expect(bad('rock')).toThrow('assets')
  // Removing every asset drops the member and the version again.
  expect(JSON.parse(wuxiaProjectJson(withPlantAssets(withDock, {}))).version).toBe(1)
})

test('plant assets that would pass the 8 MB project file are refused with the size', () => {
  const big = (kind: 'shrub' | 'conifer') => makePlantAsset(kind, 'sprite', `${kind}.png`, new Uint8Array(paddedPng(MAX_SPRITE_BYTES)))
  const one = withPlantAssets(project(), withAsset({}, big('shrub')))
  expect(wuxiaProjectJson(one).length).toBeLessThanOrEqual(MAX_WUXIA_PROJECT_BYTES)
  let refused: unknown = null
  try { withPlantAssets(one, withAsset(one.assets!, big('conifer'))) } catch (error) { refused = error }
  expect(refused).toBeInstanceOf(WuxiaSizeError)
  expect((refused as WuxiaSizeError).bytes).toBeGreaterThan(MAX_WUXIA_PROJECT_BYTES)
})

test('the project size is worked out once without serialising the assets into the file, and matches the file', async () => {
  const assets = await testAssets()
  const base = project('Size town')
  const session = startRefinement(generateWorld(base.world))
  const refined = withRefinedTerrain(base, finishRefinement(session, session.terrain, base.world))
  for (const p of [base, refined, withPlantAssets(base, assets), withPlantAssets(refined, assets)]) {
    expect(wuxiaProjectBytes(p)).toBe(wuxiaProjectJson(p).length)
    expect(wuxiaProjectBytes(p, assets)).toBe(wuxiaProjectJson(replacePlantAssets(p, assets)).length)
    expect(wuxiaProjectBytes(p, {})).toBe(wuxiaProjectJson(replacePlantAssets(p, undefined)).length)
  }
})

test('a refinement too large for 8 MB keeps the project’s own assets, or the old project when the terrain itself cannot fit', () => {
  const big = (kind: 'shrub' | 'conifer', bytes: number) => makePlantAsset(kind, 'sprite', `${kind}.png`, new Uint8Array(paddedPng(bytes)))
  const base = project('Heavy town')
  const session = startRefinement(generateWorld(base.world))
  const refinement = finishRefinement(session, session.terrain, base.world)
  // Assets that fill the file almost to 8 MB without a terrain (50 kB to spare, less than a refined terrain needs).
  const room = MAX_WUXIA_PROJECT_BYTES - wuxiaProjectBytes(base) - 50_000
  const shrub = big('shrub', MAX_SPRITE_BYTES)
  const heavy = withAsset(withAsset({}, shrub), big('conifer', Math.floor((room - Math.ceil(MAX_SPRITE_BYTES / 3) * 4 - 400) * 3 / 4)))
  expect(wuxiaProjectBytes(base, heavy)).toBeLessThanOrEqual(MAX_WUXIA_PROJECT_BYTES)
  // The editor's assets do not fit with the terrain: the terrain is taken with the project's own (none) assets.
  const tooMany = refinedProject(base, { ...refinement, assets: heavy })
  expect(tooMany.refusal).toMatchObject({ part: 'assets' })
  expect(tooMany.refusal!.bytes).toBeGreaterThan(MAX_WUXIA_PROJECT_BYTES)
  expect([tooMany.project!.terrain !== undefined, tooMany.project!.assets]).toEqual([true, undefined])
  // The project's own assets plus the terrain do not fit either: the refinement is refused and the old project stays.
  const full = withPlantAssets(base, heavy)
  const refused = refinedProject(full, { ...refinement, assets: heavy })
  expect([refused.project, refused.refusal?.part]).toEqual([null, 'terrain'])
  expect(refused.refusal!.bytes).toBeGreaterThan(MAX_WUXIA_PROJECT_BYTES)
  // A refinement that fits is taken whole.
  expect(refinedProject(base, refinement)).toEqual({ project: withRefinedTerrain(base, refinement) })
})

test('the assets travel to the Terrain Editor and back, and survive a new seed or a discarded terrain', async () => {
  const assets = await testAssets()
  const base = withPlantAssets(project('Asset refine'), assets)
  const world = generateWorld(base.world)
  const session = startRefinement(world, base.assets)
  expect(session.terrain.plantAssets).toBe(assets)
  const refined = withRefinedTerrain(base, finishRefinement(session, session.terrain, base.world))
  expect(refined.assets).toBe(assets)
  // The editor removed every asset: the project has none either.
  const cleared = withRefinedTerrain(base, finishRefinement(session, { ...session.terrain, plantAssets: undefined }, base.world))
  expect(cleared.assets).toBeUndefined()
  expect(withSeed(refined, 'Another seed').assets).toBe(assets)
  expect(withoutTerrain(refined).assets).toBe(assets)
  const loaded = readWuxiaProject(wuxiaProjectJson(refined))
  expect([loaded.terrain!.sites!.length > 0, Object.keys(loaded.assets!)]).toEqual([true, ['rock', 'flower']])
})

test('the town edit history belongs to one recipe and its current edits, is bounded and validated', () => {
  const { recipe } = project('History town').town
  const steps = [{}, { b1: { x: 2 } }, { b1: { x: 2, rotY: 90 } }]
  const present = { b1: { rotY: 90, x: 2 } }
  const text = townHistoryJson(recipe, present, { past: steps, future: [{ b2: { y: 1 } }] }, 50)!
  // Key order does not matter: the recipe and the edits are compared in canonical form.
  const reordered = Object.fromEntries(Object.entries(recipe).reverse()) as typeof recipe
  expect(canonicalJson(reordered)).toBe(canonicalJson(recipe))
  expect(readTownHistory(text, reordered, { b1: { x: 2, rotY: 90 } }, 50)).toEqual({ past: steps, future: [{ b2: { y: 1 } }] })
  const empty = { past: [], future: [] }
  expect(readTownHistory(text, { ...recipe, seed: recipe.seed + 1 }, present, 50), 'another town').toEqual(empty)
  expect(readTownHistory(text, recipe, {}, 50), 'other current edits').toEqual(empty)
  expect(readTownHistory(text, recipe, present, 2), 'longer than the limit').toEqual(empty)
  expect(readTownHistory('{', recipe, present, 50)).toEqual(empty)
  expect(readTownHistory(text.replace('"x":2', '"x":"far"'), recipe, present, 50), 'invalid step').toEqual(empty)
  expect(readTownHistory(text.replace('"b2"', '"../b2"'), recipe, present, 50), 'invalid building id').toEqual(empty)
  // Bounded: at most `limit` steps each way, and the oldest steps go first to fit the character limit.
  const many = Array.from({ length: 80 }, (_, i) => ({ b1: { x: i } }))
  expect(readTownHistory(townHistoryJson(recipe, present, { past: many, future: many }, 50), recipe, present, 50).past).toEqual(many.slice(-50))
  const wide = Array.from({ length: 50 }, (_, i) => Object.fromEntries(Array.from({ length: 200 }, (_, k) => [`b${k + 1}`, { x: i, z: k, rotY: 45, y: 0.5 }])))
  expect(JSON.stringify(wide).length).toBeGreaterThan(MAX_TOWN_HISTORY_CHARS)
  const trimmed = townHistoryJson(recipe, present, { past: wide, future: [] }, 50)!
  expect(trimmed.length).toBeLessThanOrEqual(MAX_TOWN_HISTORY_CHARS)
  const kept = readTownHistory(trimmed, recipe, present, 50).past
  expect(kept.length).toBeGreaterThan(0)
  expect(kept.length).toBeLessThan(50)
  expect(kept.at(-1)).toEqual(wide.at(-1))
  expect(townHistoryJson(recipe, present, { past: [], future: [] }, 50)).toBeNull()
})

// ---------- pages ----------

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

const DRAFT_KEY = 'frameronin.wuxiaDream.project'

/** Opens Wuxia Dream from a fresh page load; the browser draft (localStorage and IndexedDB) is kept. */
async function openWuxia(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wuxia Dream', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
}

async function downloaded(page: Page, button: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  return readFile((await (await pending).path())!)
}

const storedDraft = (page: Page) => page.evaluate(key => localStorage.getItem(key) ?? '', DRAFT_KEY)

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

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(done => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
    done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

const SMOKE_SCENE = '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://world_terrain_smoke.gd" id="1"]\n\n[node name="Smoke" type="Node"]\nscript = ExtResource("1")\n'

/** Imports and runs the export, then the world run-time smoke (asset plants) and the Wuxia smoke; no Godot errors anywhere. */
async function runInGodot(zip: JSZip, dir: string, expectations: Record<string, unknown>): Promise<void> {
  await extractZip(zip, dir)
  await writeFile(join(dir, 'smoke_expect.json'), JSON.stringify(expectations))
  await writeFile(join(dir, 'smoke_main.tscn'), SMOKE_SCENE)
  await copyFile('tests/fixtures/godot/world_terrain_smoke.gd', join(dir, 'world_terrain_smoke.gd'))
  await copyFile('tests/fixtures/godot/wuxia_smoke.gd', join(dir, 'wuxia_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'import').not.toMatch(GODOT_ERRORS)
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '120'])
  expect(run.output, 'main scene').not.toMatch(GODOT_ERRORS)
  expect(run.code, tail(run.output)).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, 'res://smoke_main.tscn'])
  expect(smoke.output, tail(smoke.output)).toContain('World terrain smoke: OK')
  expect(smoke.output).not.toMatch(GODOT_ERRORS)
  const wuxia = await runGodot(['--headless', '--path', dir, '--script', 'res://wuxia_smoke.gd'])
  expect(wuxia.output, tail(wuxia.output)).toContain('Wuxia smoke: OK')
  expect(wuxia.output).not.toMatch(GODOT_ERRORS)
}

test('the world step Asset Dock keeps plant assets in the draft, the saved project and the Godot export', async ({ page }) => {
  test.setTimeout(12 * 60_000)
  await openWuxia(page)
  await page.getByLabel('Shared seed').fill('Godot Valley')
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('GLB mesh for Rock').setInputFiles({ name: 'rock.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(await rockGlb()) })
  await expect(page.getByRole('group', { name: 'Rock' })).toContainText('Mesh: rock.glb')
  await page.getByLabel('Sprite PNG for Flowers').setInputFiles({ name: 'daisy.png', mimeType: 'image/png', buffer: spritePng(16, 32) })
  await expect(page.getByRole('group', { name: 'Flowers' })).toContainText('Sprite: daisy.png (16×32)')
  // A 4 MB sprite fits once; a second one would pass the 8 MB project file and is refused with the size.
  await page.getByLabel('Sprite PNG for Shrub').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: paddedPng(MAX_SPRITE_BYTES) })
  await expect(page.getByRole('group', { name: 'Shrub' })).toContainText('Sprite: big.png (64×64)')
  await page.getByLabel('Sprite PNG for Conifer').setInputFiles({ name: 'big2.png', mimeType: 'image/png', buffer: paddedPng(MAX_SPRITE_BYTES) })
  await expect(page.getByRole('alert').filter({ hasText: /more than the 8 MB a Wuxia Dream project can hold/ })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Conifer' })).toContainText('Built-in shape')
  await page.getByLabel('Use the built-in shape for Shrub').click()
  await expect(page.getByRole('group', { name: 'Shrub' })).toContainText('Built-in shape')
  // The localStorage draft leaves the asset bytes out; a fresh page load restores them from IndexedDB.
  await expect.poll(async () => JSON.parse(await storedDraft(page)).seed).toBe('Godot Valley')
  expect(await storedDraft(page)).not.toContain('"assets"')
  await openWuxia(page)
  await expect(page.getByRole('group', { name: 'Rock' })).toContainText('Mesh: rock.glb')
  await expect(page.getByRole('group', { name: 'Flowers' })).toContainText('Sprite: daisy.png (16×32)')
  await expect(page.getByRole('group', { name: 'Shrub' })).toContainText('Built-in shape')
  const saved = JSON.parse((await downloaded(page, 'Save project JSON')).toString())
  expect([saved.version, saved.assets.map((a: { kind: string }) => a.kind)]).toEqual([4, ['rock', 'flower']])

  const zip = await JSZip.loadAsync(await downloaded(page, 'Export Godot 4 project'))
  expect(Buffer.from(await zip.file('world/vegetation/rock.glb')!.async('uint8array')).equals(Buffer.from(await rockGlb()))).toBe(true)
  expect(zip.file('world/vegetation/flower.png')).not.toBeNull()
  expect(zip.file('world/vegetation/shrub.png')).toBeNull()
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toContain('res://world/vegetation/flower.png')
  expect(scene).toContain('res://world/vegetation/rock.glb')
  expect(Object.keys(readWuxiaProject(await zip.file('wuxia/project.wuxia.json')!.async('string')).assets!)).toEqual(['rock', 'flower'])

  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const world = generateWorld(readWuxiaProject(JSON.stringify(saved)).world)
  const kinds = new Set(world.vegetation.map(v => v.kind))
  expect(kinds.has('rock') && kinds.has('flower'), 'the world grows rocks and flowers').toBe(true)
  const site = world.sites[0]
  await runInGodot(zip, test.info().outputPath('godot-wuxia-assets'), {
    scene: 'res://main.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    deform: { x: site.x + site.footprint.width, z: site.z, radius: 4, amount: 1 },
    levels: { far_shadows: true, asset_levels: { rock: 3 }, sprite: true, shadow_proxy: false },
  })
})

/** Plant kinds in this browser's IndexedDB draft record (opened as the page's record store opens it). */
const storedAssetKinds = (page: Page) => page.evaluate(() => new Promise<string[]>((done, fail) => {
  const open = indexedDB.open('frameronin-wuxia-draft-assets', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
  open.onerror = () => fail(open.error)
  open.onsuccess = () => {
    const db = open.result
    const get = db.transaction('records').objectStore('records').get('draft')
    get.onsuccess = () => { db.close(); done(((get.result?.assets ?? []) as { kind: string }[]).map(a => a.kind)) }
    get.onerror = () => { db.close(); fail(get.error) }
  }
}))

test('assets removed in the Terrain Editor stay removed, and a fresh draft never takes an older stored record', async ({ page }) => {
  test.setTimeout(3 * 60_000)
  await openWuxia(page)
  await page.getByLabel('Sprite PNG for Flowers').setInputFiles({ name: 'daisy.png', mimeType: 'image/png', buffer: spritePng(16, 32) })
  const flowers = page.getByRole('group', { name: 'Flowers' })
  await expect(flowers).toContainText('Sprite: daisy.png (16×32)')
  await expect.poll(() => storedAssetKinds(page)).toEqual(['flower'])
  // Removed in the editor and applied: the stored record must not come back while the page reads it.
  await page.getByRole('button', { name: 'Refine terrain in the Terrain Editor' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await expect(flowers).toContainText('Sprite: daisy.png (16×32)')
  await page.getByLabel('Use the built-in shape for Flowers').click()
  await page.getByRole('button', { name: 'Apply to Wuxia Dream' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => storedAssetKinds(page)).toEqual([])
  await expect(flowers).toContainText('Built-in shape')
  await openWuxia(page)
  await expect(flowers).toContainText('Built-in shape')
  // A stored record without its draft (the draft was cleared) is removed, not attached to the next draft.
  await page.getByLabel('Sprite PNG for Flowers').setInputFiles({ name: 'daisy.png', mimeType: 'image/png', buffer: spritePng(16, 32) })
  await expect.poll(() => storedAssetKinds(page)).toEqual(['flower'])
  await page.evaluate(key => localStorage.removeItem(key), DRAFT_KEY)
  await openWuxia(page)
  await expect.poll(() => storedAssetKinds(page)).toEqual([])
  await page.getByLabel('Shared seed').fill('Fresh draft')
  await expect.poll(async () => JSON.parse(await storedDraft(page) || '{}').seed).toBe('Fresh draft')
  await openWuxia(page)
  await expect(page.getByLabel('Shared seed')).toHaveValue('Fresh draft')
  await expect(flowers).toContainText('Built-in shape')
})

test('town edits keep their undo history across a reload and between steps; a new seed starts a fresh one', async ({ page }) => {
  test.setTimeout(3 * 60_000)
  await openWuxia(page)
  await page.getByLabel('Shared seed').fill('History town')
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Next step' }).click()
  const editor = page.getByRole('region', { name: 'Arrange buildings' })
  await editor.getByLabel('Building', { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByTitle(/^b1 · /).click()
  await editor.getByLabel('Height offset (m)').fill('1')
  await editor.getByLabel('Height offset (m)').press('Tab')
  const draftEdits = async () => JSON.parse(await storedDraft(page)).town.overrides
  await expect.poll(draftEdits).toEqual({ b1: { y: 1 } })
  expect(await page.evaluate(() => localStorage.getItem('frameronin.wuxiaDream.townHistory'))).toContain('"past":[{}]')

  await openWuxia(page)
  await page.getByRole('button', { name: 'Next step' }).click()
  const undo = editor.getByRole('button', { name: 'Undo', exact: true }), redo = editor.getByRole('button', { name: 'Redo', exact: true })
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect.poll(draftEdits).toEqual({})
  await expect(redo).toBeEnabled()
  // Leaving the step unmounts the editor; its history comes back with it.
  await page.getByRole('button', { name: 'Previous step' }).click()
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(redo).toBeEnabled()
  await redo.click()
  await expect.poll(draftEdits).toEqual({ b1: { y: 1 } })
  await expect(undo).toBeEnabled()
  // A new seed is a new town: its edits and history start empty.
  await page.getByRole('button', { name: 'Previous step' }).click()
  await page.getByLabel('Shared seed').fill('Other town')
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()
})
