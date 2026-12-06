import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { generateWorld } from '../../src/lib/godotWorld'
import { BIOMES } from '../../src/lib/worldTypes'
import { placeholderSheet, PLACEHOLDER_FRAME } from '../../src/lib/wuxiaPlaceholderArt'
import {
  defaultWuxiaProject, readWuxiaDraft, readWuxiaProject, seedNumber, withDirection, withSeed, withTownLayout, wuxiaProjectJson, MAX_WUXIA_PROJECT_BYTES,
  type WuxiaProject,
} from '../../src/lib/wuxiaProject'
import { rosterRecords } from '../../src/lib/wuxiaRoster'
import { padForTown, placeTown, localGround, toLocal, toWorld } from '../../src/lib/wuxiaTown'
import { CATALOGUE_WAVE, LEGACY_CATALOGUE_WAVE, renderTownScene } from '../../src/lib/buildingGenerator'
import { wuxiaMainScene, WUXIA_NIGHT_START } from '../../src/lib/wuxiaGodot'
import { wuxiaHints } from '../../src/lib/wuxiaGodotScript'
import { footprintCorners } from '../../src/lib/buildingMath'

// ---------- helpers ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 180_000
const GODOT_ERRORS = /SCRIPT ERROR|ERROR:|Parse Error/

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) =>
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

/** Imports a project, runs its main scene for 120 frames and fails on any Godot error line. */
async function importAndRun(dir: string, label: string): Promise<void> {
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, `${label} import: ${imported.output}`).toBe(0)
  expect(imported.output, `${label} import`).not.toMatch(GODOT_ERRORS)
  // Every exported GLB names its default scene, so the glTF importer has nothing to warn about.
  expect(imported.output, `${label} import`).not.toContain('load-time scene is not defined')
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '120'])
  expect(run.output, `${label} main scene`).not.toMatch(GODOT_ERRORS)
  expect(run.code, `${label} main scene: ${run.output}`).toBe(0)
}

function decodePng(bytes: Buffer): { width: number; height: number; pixels: Buffer } {
  expect(bytes.readUInt32BE(0)).toBe(0x89504e47)
  let offset = 8, width = 0, height = 0
  const data: Buffer[] = []
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8)
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); expect([body[8], body[9]]).toEqual([8, 6]) }
    if (type === 'IDAT') data.push(body)
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(data)), row = width * 4 + 1
  return { width, height, pixels: Buffer.concat(Array.from({ length: height }, (_, y) => raw.subarray(y * row + 1, (y + 1) * row))) }
}

const SEED = 'Godot Valley'

function project(seed = SEED): WuxiaProject {
  return withSeed(defaultWuxiaProject('en'), seed)
}

// ---------- project model ----------
test('one seed drives the world and the town, and the project JSON round-trips with strict validation', () => {
  const base = project()
  expect(base.world.seed).toBe(SEED)
  expect(base.town.recipe.seed).toBe(seedNumber(SEED))
  expect(base.world.exportScale).toBe(1)
  expect(base.town.recipe.style).toBe('wuxia')
  expect(base.roster.map(a => [a.slot, a.gameplay.role])).toEqual([['hero', 'player'], ['companion', 'party'], ['rival', 'enemy'], ['merchant', 'merchant']])
  const sect = withDirection(base, 'sect')
  expect(sect).toMatchObject({ direction: 'sect', seed: SEED, world: { climate: 'cold', seed: SEED }, town: { recipe: { layout: 'cluster', classId: 'wx-temple', enclosure: 'wall' } } })
  expect(sect.roster).toEqual(base.roster)

  const edited: WuxiaProject = { ...base, town: { ...base.town, facing: 'pad', entrance: 2, siteId: 'Site2', overrides: { b1: { rotY: 30 } } },
    roster: base.roster.map(a => a.slot === 'hero' ? { ...a, source: 'library', npcId: 'lin-feng', name: 'Lin Feng', lines: ['Hello', 'Again'] } : a) }
  expect(readWuxiaProject(wuxiaProjectJson(edited))).toEqual(edited)

  const doc = JSON.parse(wuxiaProjectJson(base))
  const bad = (change: (d: Record<string, unknown>) => unknown) => () => readWuxiaProject(JSON.stringify(change(structuredClone(doc))))
  expect(bad(d => ({ ...d, format: 'other' }))).toThrow('Not a Wuxia Dream project')
  // Version 3 is a refined terrain with more than 16 material slots (world-terrain-scale.spec.ts), 4 adds pinned sites
  // and plant assets (wuxia-asset-dock.spec.ts); 5 does not exist.
  expect(bad(d => ({ ...d, version: 5 }))).toThrow('Unsupported Wuxia project version')
  expect(bad(d => ({ ...d, version: 2, terrain: { side: 129, relief: 50, heights: 'AAAA' } }))).toThrow('Invalid Wuxia project: terrain')
  expect(bad(d => ({ ...d, world: { ...(d.world as object), seed: 'drifted' } }))).toThrow('Invalid Wuxia project: world')
  expect(bad(d => ({ ...d, world: { ...(d.world as object), exportScale: 2 } }))).toThrow('Invalid Wuxia project: world')
  expect(bad(d => ({ ...d, roster: (d.roster as unknown[]).slice(0, 3) }))).toThrow('roster')
  expect(bad(d => ({ ...d, roster: (d.roster as Record<string, unknown>[]).map((a, i) => i === 2 ? { ...a, gameplay: { ...(a.gameplay as object), hp: -5 } } : a) }))).toThrow(/roster\.rival/)
  expect(bad(d => ({ ...d, roster: (d.roster as Record<string, unknown>[]).map((a, i) => i === 0 ? { ...a, gameplay: { role: 'enemy' } } : a) }))).toThrow(/roster\.hero/)
  expect(bad(d => ({ ...d, roster: (d.roster as Record<string, unknown>[]).map((a, i) => i === 1 ? { ...a, source: 'library', npcId: '../evil' } : a) }))).toThrow(/npcId/)
  expect(bad(d => ({ ...d, town: { ...(d.town as object), siteId: 'Site1; rm' } }))).toThrow('town.siteId')
  expect(() => readWuxiaProject(' '.repeat(MAX_WUXIA_PROJECT_BYTES + 1))).toThrow('too large')
  expect(() => readWuxiaProject('{')).toThrow('not JSON')
})

test('a browser draft keeps unfinished roster edits readable, and the town always follows the shared seed', () => {
  const base = project()
  type Doc = { town: { recipe: Record<string, unknown> }; world: Record<string, unknown>; roster: Record<string, unknown>[] }
  const doc = JSON.parse(wuxiaProjectJson(base)) as Doc
  // A file whose town seed drifted from the shared seed is rejected; a draft is realigned and drops that town's per-building edits.
  const drifted = JSON.stringify({ ...doc, town: { ...doc.town, recipe: { ...doc.town.recipe, seed: 7 }, overrides: { b1: { rotY: 30 } } } })
  expect(() => readWuxiaProject(drifted)).toThrow('town.recipe.seed')
  expect(readWuxiaDraft(drifted, 'en')).toEqual({ project: base, repaired: true })

  // A cleared name and a cleared shop item make the file invalid, but the draft refills them with the slot's defaults.
  const unfinished: WuxiaProject = { ...base, roster: base.roster.map(a => a.slot === 'hero' ? { ...a, name: '', lines: ['Still here'] }
    : a.gameplay.role === 'merchant' ? { ...a, gameplay: { ...a.gameplay, items: a.gameplay.items.map((item, i) => i === 1 ? { ...item, name: '', price: 9 } : item) } } : a) }
  expect(() => readWuxiaProject(wuxiaProjectJson(unfinished))).toThrow(/roster\.hero/)
  const draft = readWuxiaDraft(wuxiaProjectJson(unfinished), 'en')
  expect(draft.repaired).toBe(true)
  expect(draft.project.roster[0]).toMatchObject({ name: 'Young Hero', lines: ['Still here'] })
  expect(draft.project.roster[3].gameplay).toMatchObject({ items: [{ name: 'Hot tea' }, { name: 'Steamed bun', price: 9 }, { name: 'Wound salve' }] })
  expect(readWuxiaProject(wuxiaProjectJson(draft.project))).toEqual(draft.project)
  // Anything else wrong with an actor resets that slot only; an intact draft comes back unchanged; a broken world still rejects the draft.
  const brokenRival = JSON.stringify({ ...doc, roster: doc.roster.map((a, i) => i === 2 ? { ...a, gameplay: { role: 'enemy' } } : a) })
  expect(readWuxiaDraft(brokenRival, 'en').project.roster).toEqual(base.roster)
  expect(readWuxiaDraft(wuxiaProjectJson(base), 'en')).toEqual({ project: base, repaired: false })
  expect(() => readWuxiaDraft(JSON.stringify({ ...doc, world: { ...doc.world, seed: 'drifted' } }), 'en')).toThrow('world')

  // An imported building layout takes the shared seed; its per-building edits only stay when it was made with that seed.
  const layout = { recipe: { ...base.town.recipe, layout: 'cluster' as const }, overrides: { b1: { rotY: 15 } } }
  expect(withTownLayout(base, layout).town).toMatchObject({ recipe: { layout: 'cluster', seed: seedNumber(SEED) }, overrides: { b1: { rotY: 15 } } })
  const foreign = withTownLayout(base, { ...layout, recipe: { ...layout.recipe, seed: (seedNumber(SEED) + 1) % 1_000_000 } })
  expect(foreign.town.recipe).toMatchObject({ layout: 'cluster', seed: seedNumber(SEED) })
  expect(foreign.town.overrides).toEqual({})
  // A layout from an older catalogue wave keeps its wave with the shared seed; re-seeded, it mixes from the whole catalogue.
  const pinned = { ...layout, recipe: { ...layout.recipe, catalogue: LEGACY_CATALOGUE_WAVE } }
  expect(withTownLayout(base, pinned).town.recipe.catalogue).toBe(LEGACY_CATALOGUE_WAVE)
  expect(withTownLayout(base, { ...pinned, recipe: { ...pinned.recipe, seed: (seedNumber(SEED) + 1) % 1_000_000 } }).town.recipe.catalogue).toBe(CATALOGUE_WAVE)
  const old = { ...base, town: { ...base.town, recipe: pinned.recipe } }
  expect(withSeed(old, SEED).town.recipe.catalogue).toBe(LEGACY_CATALOGUE_WAVE)
  expect(withSeed(old, `${SEED} again`).town.recipe.catalogue).toBe(CATALOGUE_WAVE)
  expect(withDirection(old, 'sect').town.recipe.catalogue).toBe(CATALOGUE_WAVE)
})

// ---------- town on terrain ----------
test('places the town on its site: main street toward the road, flattened ground, cleared vegetation and grounded actors', () => {
  const plan = project()
  const world = generateWorld(plan.world)
  const original = Float32Array.from(world.terrain.heights)
  const placed = placeTown(world, plan.town)!
  expect(world.terrain.heights).toEqual(original)
  expect(placed.world.terrain.heights.some((h, i) => Math.abs(h - original[i]) > 1e-4)).toBe(true)
  expect(placed).not.toBeNull()
  const { frame, site, town } = placed
  expect(site.id).toBe(world.sites[0].id)
  expect(placed.entrances.length).toBeGreaterThan(0)
  expect(frame.yaw).toBeCloseTo(placed.entrances[0].bearing, 6)
  // The entrance lies on local +x, and the main street runs from that end inwards.
  const entrance = toLocal(frame, placed.entrances[0].x, placed.entrances[0].z)
  expect(Math.abs(entrance.z)).toBeLessThan(0.01)
  expect(entrance.x).toBeGreaterThan(0)
  expect(placed.mainStreet[0].x).toBeGreaterThan(placed.mainStreet[placed.mainStreet.length - 1].x)
  // Flat under every building and street point; the original world keeps its own terrain.
  const b = town.bounds
  for (const item of [...town.buildings, ...town.props]) {
    const p = toWorld(frame, item.x, item.z)
    expect(placed.world.heightAt(p.x, p.z)).toBeCloseTo(frame.y, 2)
  }
  for (const street of town.streets.filter(s => s.id !== 'approach')) for (const point of street.points) {
    const p = toWorld(frame, point.x, point.z)
    expect(placed.world.heightAt(p.x, p.z)).toBeCloseTo(frame.y, 2)
  }
  expect(placed.world.water).toEqual(world.water)
  const inside = placed.world.vegetation.filter(v => { const l = toLocal(frame, v.x, v.z); return l.x > b.minX && l.x < b.maxX && l.z > b.minZ && l.z < b.maxZ })
  expect(inside).toEqual([])
  for (const v of placed.world.vegetation.slice(0, 200)) expect(Math.abs(v.y - placed.world.heightAt(v.x, v.z))).toBeLessThan(0.5)
  // Roster spots stand on the ground, clear of every building.
  expect(placed.spots.map(s => s.slot)).toEqual(['hero', 'companion', 'rival', 'merchant'])
  for (const spot of placed.spots) {
    expect(spot.y).toBeCloseTo(placed.world.heightAt(spot.x, spot.z), 6)
    for (const item of town.buildings) {
      const l = toLocal(frame, spot.x, spot.z), c = Math.cos(item.rotY * Math.PI / 180), s = Math.sin(item.rotY * Math.PI / 180)
      const dx = l.x - item.x, dz = l.z - item.z, u = c * dx - s * dz, w = s * dx + c * dz
      expect(Math.abs(u) > item.footprint.w / 2 || Math.abs(w) > item.footprint.d / 2, `${spot.slot} inside ${item.id}`).toBe(true)
    }
  }
  // Facing the pad turns the town to the pad's long side instead.
  const padFacing = placeTown(world, { ...plan.town, facing: 'pad' })!
  expect(padFacing.frame.yaw).toBeCloseTo(site.footprint.rotation, 6)
  const pad = padForTown(town, plan.world.span)
  expect(pad.padShape).toBe('rect')
  expect(pad.padRadius * 2).toBeGreaterThanOrEqual(Math.min(80, Math.max(b.maxX - b.minX, b.maxZ - b.minZ)))
  expect(BIOMES).toContain(placed.world.biomeAt(frame.x, frame.z))
})

test('a moved, turned and raised building stays on the flattened terrain, with a footing down to the ground in the export', () => {
  const plan = project()
  const world = generateWorld(plan.world)
  const before = placeTown(world, plan.town)!
  const b1 = before.town.buildings.find(b => b.id === 'b1')!
  const moved = { x: b1.x + 6, z: b1.z - 4, rotY: b1.rotY + 90, y: 1 }
  const placed = placeTown(world, { ...plan.town, overrides: { b1: moved } })!
  const item = placed.town.buildings.find(b => b.id === 'b1')!
  expect(item).toMatchObject({ ...moved, overridden: true })
  // The flattened box grows with the layout, so the ground is flat at the town height under every corner of the moved building.
  for (const [x, z] of footprintCorners(item)) {
    const p = toWorld(placed.frame, x, z)
    expect(placed.world.heightAt(p.x, p.z)).toBeCloseTo(placed.frame.y, 2)
  }
  const scene = renderTownScene(placed.town, { heightAt: localGround(placed), dayNight: true, curvedEaves: true })
  const at = scene.indexOf('[node name="B1_')
  expect(at).toBeGreaterThan(-1)
  const origin = /transform = Transform3D\(([^)]*)\)/.exec(scene.slice(at))![1].split(',').map(Number).slice(9)
  expect(origin[0]).toBeCloseTo(moved.x, 3)
  expect(origin[1]).toBeCloseTo(1, 2)
  expect(origin[2]).toBeCloseTo(moved.z, 3)
  const footing = /\[node name="Footing" type="MeshInstance3D" parent="Buildings\/B1_[^"]+"\]\ntransform = Transform3D\(([^)]*)\)/.exec(scene)
  expect(footing).not.toBeNull()
  const centre = footing![1].split(',').map(Number)[10]
  expect(centre).toBeLessThan(-0.5)
})

test('every creative direction places a complete town with actors on a site', () => {
  for (const direction of ['wanderer', 'sect', 'retreat'] as const) {
    const plan = withDirection(project('Direction check'), direction)
    const placed = placeTown(generateWorld(plan.world), plan.town)!
    expect(placed, direction).not.toBeNull()
    expect(placed.town.buildings.length, direction).toBeGreaterThanOrEqual(4)
    expect(placed.mainStreet.length, direction).toBeGreaterThanOrEqual(2)
    expect(new Set(placed.spots.map(s => `${s.x.toFixed(1)},${s.z.toFixed(1)}`)).size, direction).toBe(4)
    // A night town (the retreat) starts the world clock at night, so its lamps are lit when the game starts.
    const main = wuxiaMainScene(placed, [], wuxiaHints('en', { companion: 'A', rival: 'B', merchant: 'C' }), plan.town.recipe.night)
    const environment = /\[node name="Environment" parent="\." instance=ExtResource\("\d+"\)\]\n?([^[]*)/.exec(main)![1]
    expect(environment.includes(`time_of_day = ${WUXIA_NIGHT_START}`), direction).toBe(plan.town.recipe.night)
  }
  expect(withDirection(project('Direction check'), 'retreat').town.recipe.night).toBe(true)
  // A single building has no street: the roster stands in front of it on the levelled ground.
  const single = project('Lone inn')
  const placed = placeTown(generateWorld(single.world), { ...single.town, recipe: { ...single.town.recipe, layout: 'single' } })!
  expect(placed.town.buildings).toHaveLength(1)
  expect(placed.mainStreet).toEqual([])
  const inn = placed.town.buildings[0]
  for (const spot of placed.spots) {
    const l = toLocal(placed.frame, spot.x, spot.z)
    expect(l.z, spot.slot).toBeGreaterThan(inn.z + inn.footprint.d / 2)
    expect(spot.y, spot.slot).toBeCloseTo(placed.frame.y, 2)
  }
})

// ---------- roster records and placeholder art ----------
test('built-in placeholder figures are original sheets with front and back rows and the roster maps to unique role records', async () => {
  for (const slot of ['hero', 'companion', 'rival', 'merchant'] as const) {
    const sheet = placeholderSheet(slot)
    const png = decodePng(Buffer.from(sheet.png))
    expect([png.width, png.height]).toEqual([PLACEHOLDER_FRAME.w * 4, PLACEHOLDER_FRAME.h * 9])
    expect(Object.keys(sheet.clips)).toEqual(['idle', 'walk', 'run', 'attack', 'hit', 'idle_down', 'walk_down', 'idle_up', 'walk_up'])
    expect(png.pixels[3]).toBe(0)
    for (let row = 0; row < 9; row++) for (let col = 0; col < 4; col++) {
      let opaque = 0
      for (let y = row * 48; y < row * 48 + 48; y++) for (let x = col * 32; x < col * 32 + 32; x++) if (png.pixels[(y * png.width + x) * 4 + 3] === 255) opaque++
      expect(opaque, `${slot} frame ${row}:${col}`).toBeGreaterThan(150)
    }
    // Feet touch the bottom row of each frame, where the pivot is.
    expect(png.pixels[((47) * png.width + 16) * 4 + 3] + png.pixels[((47) * png.width + 18) * 4 + 3]).toBeGreaterThan(0)
  }
  const base = project()
  const library = rosterRecords(base.roster, [], 'en')
  const lin = { ...library[0].record, npc: { ...library[0].record.npc, id: 'lin-feng', clips: { idle: library[0].record.npc.clips.idle } } }
  const roster = base.roster.map(a => a.slot === 'hero' || a.slot === 'rival' ? { ...a, source: 'library' as const, npcId: 'lin-feng' } : a)
  const records = rosterRecords(roster, [lin], 'zh')
  expect(records.map(r => [r.slot, r.record.npc.id, r.record.npc.gameplay.role, r.placeholder])).toEqual([
    ['hero', 'hero-lin-feng', 'player', false], ['companion', 'companion', 'party', true], ['rival', 'rival-lin-feng', 'enemy', false], ['merchant', 'merchant', 'merchant', true]])
  // A library sprite without an attack clip makes the rival attack with a clip it has.
  expect(records[2].record.npc.gameplay).toMatchObject({ role: 'enemy', attackClip: 'idle' })
  expect(records[1].record.npc.dialogue.voiceLang).toBe('zh-CN')
})

// ---------- page ----------
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

const DRAFT_KEY = 'frameronin.wuxiaDream.project'

async function enterWuxia(page: Page) {
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wuxia Dream', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Wuxia Dream' })).toBeVisible()
}

/** Opens the page; `draft` is stored as this browser's draft first. */
async function openWuxia(page: Page, draft?: string) {
  await page.goto('/')
  if (draft !== undefined) await page.evaluate(([key, text]) => localStorage.setItem(key, text), [DRAFT_KEY, draft] as const)
  await page.locator('.migration-notice-secondary').click()
  await enterWuxia(page)
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
}

/** Leaves with the B shortcut in one browser task, well inside the draft delay after the last edit. */
async function leaveWithB(page: Page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', key: 'b' }))
  })
  await expect(page.getByRole('heading', { level: 1, name: 'Wuxia Dream' })).toBeHidden()
}

const storedDraft = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), DRAFT_KEY)

test('the browser draft survives a trip to another tool: the last edit is kept, cleared fields are refilled and Save refuses an invalid roster', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await openWuxia(page)
  await page.getByLabel('Shared seed').fill('Draft trip')
  await page.getByRole('button', { name: 'Next step' }).click()
  // The town seed comes from the shared seed, so the building panel does not offer its own.
  await expect(page.getByRole('spinbutton', { name: 'Buildings', exact: true })).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Seed', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Next step' }).click()
  await page.getByLabel('Hero · player Name', { exact: true }).fill('')
  await page.getByLabel('Item 2', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Save project JSON' }).click()
  await expect(page.getByRole('alert').filter({ hasText: /Fix these fields before saving the project: Hero · player: .+; Shopkeeper · shop: / })).toBeVisible()
  expect(downloads).toEqual([])

  await page.getByRole('article', { name: 'Rival · combat' }).getByLabel('Aggro radius (m)').fill('9')
  await leaveWithB(page)
  const stored = await storedDraft(page)
  expect([stored.seed, stored.roster[0].name, stored.roster[2].gameplay.aggroRadius]).toEqual(['Draft trip', '', 9])

  await enterWuxia(page)
  await expect(page.getByRole('alert').filter({ hasText: 'were reset to their defaults' })).toBeVisible()
  await expect(page.getByLabel('Shared seed')).toHaveValue('Draft trip')
  await page.getByRole('button', { name: 'Next step' }).click()
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(page.getByLabel('Hero · player Name', { exact: true })).toHaveValue('Young Hero')
  await expect(page.getByLabel('Item 2', { exact: true })).toHaveValue('Steamed bun')
  await expect(page.getByRole('article', { name: 'Rival · combat' }).getByLabel('Aggro radius (m)')).toHaveValue(/^9(\.0)?$/)
  const saved = JSON.parse(await downloadText(page, 'Save project JSON'))
  expect([saved.seed, saved.roster[0].name, saved.town.recipe.seed]).toEqual(['Draft trip', 'Young Hero', seedNumber('Draft trip')])
})

test('an unreadable draft is set aside and offered for download instead of being overwritten', async ({ page }) => {
  const broken = JSON.stringify({ format: 'frameronin-wuxia-dream', version: 1, seed: 'Lost town', world: { seed: 'elsewhere' } })
  await openWuxia(page, broken)
  await expect(page.getByRole('alert').filter({ hasText: 'could not be read' })).toBeVisible()
  await expect(page.getByLabel('Shared seed')).toHaveValue('青石镇')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download old draft' }).click()
  expect(await readFile(await (await downloading).path(), 'utf8')).toBe(broken)
  // New work is drafted as usual; the old text stays in its own key.
  await page.getByLabel('Shared seed').fill('Fresh start')
  await expect.poll(async () => (await storedDraft(page)).seed).toBe('Fresh start')
  expect(await page.evaluate(() => localStorage.getItem('frameronin.wuxiaDream.unreadableDraft'))).toBe(broken)
})

/** Centre of the dashed selection outline the town editor draws around the selected building. */
function outlineCentre(canvas: Locator) {
  return canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let x = 0, y = 0, n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 190 && d[i + 1] < 225 && d[i + 2] < 110) { x += (i / 4) % c.width; y += Math.floor(i / 4 / c.width); n++ }
    const r = c.getBoundingClientRect()
    return n ? { x: r.left + x / n * r.width / c.width, y: r.top + y / n * r.height / c.height, n } : null
  })
}

test('the town step arranges buildings with the Building Generator interaction: drag, R, height, undo and redo, kept on the terrain', async ({ page }) => {
  test.setTimeout(3 * 60_000)
  await openWuxia(page)
  await page.getByLabel('Shared seed').fill(SEED)
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible()
  await page.getByRole('button', { name: 'Next step' }).click()
  const editor = page.getByRole('region', { name: 'Arrange buildings' })
  const canvas = editor.getByLabel('Town layout editor')
  await expect(canvas).toHaveAttribute('data-edited', '0')
  const map = page.getByRole('img', { name: 'Wuxia Dream map' })
  const mapPixels = () => map.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 40 === 0)))
  const mapBefore = await mapPixels()
  await editor.getByLabel('Building', { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByTitle(/^b1 · /).click()
  await canvas.scrollIntoViewIfNeeded()
  const start = await outlineCentre(canvas)
  expect(start).not.toBeNull()
  await page.mouse.move(start!.x, start!.y)
  await page.mouse.down()
  await page.mouse.move(start!.x + 30, start!.y + 20, { steps: 6 })
  await page.mouse.up()
  await expect(canvas).toHaveAttribute('data-edited', '1')
  await page.getByRole('heading', { level: 2, name: 'Wuxia Dream workbench' }).click()
  const rotation = editor.getByLabel('Rotation (°)')
  const yaw = Number(await rotation.inputValue())
  await page.keyboard.press('r')
  await expect(rotation).not.toHaveValue(String(yaw))
  await editor.getByLabel('Height offset (m)').fill('1')
  await editor.getByLabel('Height offset (m)').press('Tab')
  await expect(editor.getByLabel('Height offset (m)')).toHaveValue(/^1(\.0)?$/)
  await editor.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(editor.getByLabel('Height offset (m)')).toHaveValue(/^0(\.0)?$/)
  await editor.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(editor.getByLabel('Height offset (m)')).toHaveValue(/^1(\.0)?$/)
  // The workbench map shows the moved building on the world.
  await expect.poll(async () => (await mapPixels()).filter((v, i) => v !== mapBefore[i]).length).toBeGreaterThan(20)

  const saved = readWuxiaProject(await downloadText(page, 'Save project JSON'))
  const edit = saved.town.overrides.b1
  expect(edit.y).toBe(1)
  expect(((edit.rotY! - yaw) % 360 + 360) % 360).toBeCloseTo(90, 2)
  expect(Number.isInteger(edit.x! * 2) && Number.isInteger(edit.z! * 2)).toBe(true)
  const world = generateWorld(saved.world)
  const original = placeTown(world, { ...saved.town, overrides: {} })!.town.buildings.find(b => b.id === 'b1')!
  expect(Math.hypot(edit.x! - original.x, edit.z! - original.z)).toBeGreaterThan(1)
  const placed = placeTown(world, saved.town)!
  const item = placed.town.buildings.find(b => b.id === 'b1')!
  for (const [x, z] of footprintCorners(item)) {
    const p = toWorld(placed.frame, x, z)
    expect(placed.world.heightAt(p.x, p.z)).toBeCloseTo(placed.frame.y, 2)
  }
})

test('entry 11 opens the local guide with directions, three steps, four roles and an honest scope note', async ({ page, context }) => {
  const popups: string[] = []
  context.on('page', opened => popups.push(opened.url()))
  await openWuxia(page)
  expect(popups).toEqual([])
  const directions = page.getByRole('article').filter({ has: page.getByRole('button', { name: /direction/ }) })
  await expect(directions).toHaveCount(3)
  await expect(page.getByRole('article', { name: 'Wandering Sword' }).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('article', { name: 'Mountain Sect' }).getByRole('button', { name: 'Use this direction' }).click()
  await expect(page.getByRole('article', { name: 'Mountain Sect' }).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  for (const label of ['01 Shape the world', '02 Build the town', '03 Add the people']) await expect(page.getByText(label, { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Rival · combat' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Rival · combat' })).toContainText('Someone to cross swords with')
  await page.getByRole('tab', { name: 'Rival · combat' }).press('ArrowDown')
  await expect(page.getByRole('tab', { name: 'Companion · party' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText(/Quests, story, martial-arts moves, cultivation, economy and saving are not included/)).toBeVisible()
  const text = await page.locator('main.wuxia-dream').innerText()
  expect(text).not.toMatch(/¥|QQ|\bprice of the plugin|purchase/i)
  await page.getByRole('button', { name: 'Open this step: 03 Add the people' }).click()
  await expect(page.getByRole('article', { name: 'Hero · player' })).toBeVisible()
  // The guide switched the world to the cold sect direction.
  await page.getByRole('button', { name: 'Previous step' }).click()
  await page.getByRole('button', { name: 'Previous step' }).click()
  await expect(page.getByLabel('Climate')).toHaveValue('cold')
})

async function createHeroWithAgent(page: Page) {
  const hero = page.getByRole('article', { name: 'Hero · player' })
  await hero.getByRole('button', { name: 'Create with image agent' }).click()
  const modal = page.getByRole('dialog').filter({ hasText: 'Create an NPC' })
  await modal.getByLabel('NPC name', { exact: true }).fill('Lin Feng')
  await modal.getByLabel('Character description').fill('Young swordsman in a teal robe')
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 96, 160)
    for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
      ctx.fillStyle = ['#3d7770', '#3050c0', '#30a0a0', '#a030a0', '#a0a030'][row]
      ctx.fillRect(col * 24 + 8, row * 32 + 6, 8, 26)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await modal.getByRole('button', { name: 'Generate action sheet with local agent' }).click()
  const generator = page.getByRole('dialog').filter({ has: page.getByLabel('Image description') })
  await expect(generator.getByLabel('Image description')).toHaveValue(/Character: Lin Feng\. Young swordsman[\s\S]*exactly 5 rows and 4 columns/)
  await generator.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await generator.getByLabel('Local connection token').fill('wuxia-dream-fixture-token-1234567890ab')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await generator.getByRole('button', { name: 'Generate image', exact: true }).click()
  await generator.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(modal.getByText('96 × 160 px')).toBeVisible()
  await modal.getByRole('button', { name: 'Save to library' }).click()
  await expect(modal).toBeHidden()
  await expect(hero.getByText('Lin Feng (lin-feng)')).toBeVisible()
}

async function editRoster(page: Page) {
  const hero = page.getByRole('article', { name: 'Hero · player' })
  await hero.getByLabel('Hero · player Name').fill('Lin Feng')
  await hero.getByLabel('Hero · player Dialogue lines').fill('The road brought me here.\n\nI am looking for an old friend.')
  const companion = page.getByRole('article', { name: 'Companion · party' })
  await companion.getByText('From my NPC library', { exact: true }).click()
  await expect(companion.getByText('Lin Feng (lin-feng)')).toBeVisible()
  await companion.getByLabel('Companion · party Name').fill('Su Yan')
  const merchant = page.getByRole('article', { name: 'Shopkeeper · shop' })
  await merchant.getByRole('button', { name: 'Add item' }).click()
  await merchant.getByLabel('Item 4').fill('Plum wine')
  await merchant.getByLabel('Price 4').fill('4')
  await page.getByRole('article', { name: 'Rival · combat' }).getByLabel('Aggro radius (m)').fill('9')
}

async function downloadText(page: Page, button: string): Promise<string> {
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  return readFile(await (await downloading).path(), 'utf8')
}

test('builds world, town and roster on one seed, saves and reloads the project, and exports a walkable Godot project', async ({ page }, testInfo) => {
  test.setTimeout(10 * 60_000)
  await openWuxia(page)
  await page.getByLabel('Shared seed').fill(SEED)
  const status = page.getByRole('status').filter({ hasText: /Town on Site \d/ })
  await expect(status).toContainText(/\d+ buildings · \d+ streets/)
  const map = page.getByRole('img', { name: 'Wuxia Dream map' })
  await expect(map).toHaveAttribute('data-actors', '4')
  await expect.poll(() => map.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data, seen = new Set<number>()
    for (let i = 0; i < data.length; i += 16) seen.add(data[i] >> 3 << 10 | data[i + 1] >> 3 << 5 | data[i + 2] >> 3)
    return seen.size
  })).toBeGreaterThan(40)
  const buildings = Number(await map.getAttribute('data-buildings'))
  expect(buildings).toBeGreaterThanOrEqual(4)
  await page.getByRole('tab', { name: '3D preview' }).click()
  const view = page.getByRole('img', { name: 'Wuxia Dream 3D preview' })
  await expect(view).toHaveAttribute('data-decor', /^\d+$/)
  expect(Number(await view.getAttribute('data-decor'))).toBeGreaterThanOrEqual(buildings + 4)

  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(page.getByLabel('Town site')).toBeVisible()
  await page.getByText('the long side of the pad', { exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Road entrance' })).toBeDisabled()
  await page.getByText('the road entrance', { exact: true }).click()
  // Raise one building in the town editor: the export keeps it on the ground with a footing.
  const editor = page.getByRole('region', { name: 'Arrange buildings' })
  await editor.getByLabel('Building', { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByTitle(/^b1 · /).click()
  await editor.getByLabel('Height offset (m)').fill('1')
  await editor.getByLabel('Height offset (m)').press('Tab')
  await expect(editor.getByLabel('Town layout editor')).toHaveAttribute('data-edited', '1')
  await page.getByRole('button', { name: 'Next step' }).click()
  await createHeroWithAgent(page)
  await editRoster(page)

  const saved = JSON.parse(await downloadText(page, 'Save project JSON'))
  expect(saved).toMatchObject({ format: 'frameronin-wuxia-dream', version: 1, seed: SEED, world: { seed: SEED, exportScale: 1 }, town: { facing: 'road', recipe: { seed: seedNumber(SEED) }, overrides: { b1: { y: 1 } } } })
  expect(saved.roster.map((a: { source: string; npcId: string; name: string }) => [a.source, a.npcId, a.name])).toEqual([
    ['library', 'lin-feng', 'Lin Feng'], ['library', 'lin-feng', 'Su Yan'], ['placeholder', '', 'Rival'], ['placeholder', '', 'Innkeeper']])
  expect(saved.roster[0].lines).toEqual(['The road brought me here.', 'I am looking for an old friend.'])
  expect(saved.roster[3].gameplay.items.at(-1)).toEqual({ name: 'Plum wine', price: 4, heal: 1 })
  expect(saved.roster[2].gameplay.aggroRadius).toBe(9)
  const { format, ...body } = saved
  expect(format).toBe('frameronin-wuxia-dream')
  expect(readWuxiaProject(JSON.stringify(saved))).toEqual(body)

  // Change things, reject a broken file, then load the saved project back.
  await page.getByLabel('Shared seed').fill('Somewhere else')
  await page.getByRole('article', { name: 'Hero · player' }).getByLabel('Hero · player Name').fill('Nobody')
  await page.getByLabel('Load project JSON').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"frameronin-wuxia-dream","version":9}') })
  await expect(page.getByRole('alert').filter({ hasText: 'This file is not a valid Wuxia Dream project.' })).toBeVisible()
  await page.getByLabel('Load project JSON').setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) })
  await expect(page.getByLabel('Shared seed')).toHaveValue(SEED)
  await expect(page.getByLabel('Hero · player Name')).toHaveValue('Lin Feng')
  await expect(status).toContainText(/Town on Site \d/)

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 4 project' }).click()
  const file = testInfo.outputPath('wuxia.zip')
  await (await downloading).saveAs(file)
  await expect(page.getByRole('status').filter({ hasText: /Exported the town on Site \d+ · \w+; 2 role\(s\) use the built-in figure/ })).toBeVisible()
  const zip = await JSZip.loadAsync(await readFile(file))
  await checkExport(zip, saved)

  if (!GODOT || !existsSync(GODOT)) { testInfo.annotations.push({ type: 'godot', description: 'Set FRAMERONIN_GODOT to run the export in Godot' }); return }
  const dir = testInfo.outputPath('godot-wuxia')
  await extractZip(zip, dir)
  await importAndRun(dir, 'Wuxia Dream')
  await copyFile('tests/fixtures/godot/wuxia_smoke.gd', join(dir, 'wuxia_smoke.gd'))
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://wuxia_smoke.gd'])
  expect(smoke.output).toContain('Wuxia smoke: OK')
  expect(smoke.output).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, smoke.output).toBe(0)
})

async function checkExport(zip: JSZip, saved: Record<string, unknown>): Promise<void> {
  const text = (name: string) => { const entry = zip.file(name); expect(entry, name).not.toBeNull(); return entry!.async('string') }
  expect(await text('project.godot')).toContain('run/main_scene="res://main.tscn"')
  const main = await text('main.tscn')
  for (const part of ['[node name="World" parent="." instance=', '[node name="Environment" parent="."', '[node name="Actors" type="Node3D" parent="."]',
    '[node name="Hero" parent="Actors"', '[node name="Companion" parent="Actors"', '[node name="Rival" parent="Actors"', '[node name="Merchant" parent="Actors"',
    '[node name="HUD" parent="."', '[node name="Message" type="Label" parent="Hint"]', '[editable path="World"]', 'res://wuxia/wuxia_main.gd',
    'res://actors/hero-lin-feng/hero-lin-feng.3d.tscn', 'res://actors/companion-lin-feng/companion-lin-feng.3d.tscn', 'res://actors/rival/rival.3d.tscn']) {
    expect(main, part).toContain(part)
  }
  expect(main).toMatch(/\[node name="Town" parent="World\/Sites\/Site\d+" instance=ExtResource\("\d+"\)\]\nrotation = Vector3\(0, -?[\d.]+, 0\)/)
  const street = /street = PackedVector3Array\(([^)]*)\)/.exec(main)![1].split(',').map(Number)
  expect(street.length).toBeGreaterThanOrEqual(6)
  expect(street.every(Number.isFinite)).toBe(true)
  const town = await text('town/settlement.tscn')
  expect(town).toContain('[node name="Settlement" type="Node3D"]')
  expect((town.match(/parent="Buildings"\]/g) ?? []).length).toBeGreaterThanOrEqual(3)
  // Lamps and window glow follow the world clock; eaves are curved ArrayMesh surfaces; the raised b1 stands on a footing.
  expect(town).toContain('[node name="TownLights" type="Node" parent="."]\nscript = SubResource("TownLightsScript")')
  expect(town).toMatch(/type="OmniLight3D" parent="Lights"/)
  expect(town).toContain('[sub_resource type="ArrayMesh"')
  expect(town).toMatch(/\[node name="Footing" type="MeshInstance3D" parent="Buildings\/B1_/)
  expect(await text('world/environment.gd')).toContain('add_to_group("frameronin_environment")')
  expect(await text('world/world.tscn')).toContain('up_vector_enabled = false')
  for (const glb of ['world/terrain.glb', 'world/roads.glb']) {
    const bytes = await zip.file(glb)!.async('nodebuffer')
    expect(JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))).scene, glb).toBe(0)
  }
  const hero = await text('actors/hero-lin-feng/hero-lin-feng.3d.tscn')
  expect(hero).toContain('res://npc_runtime/roles/npc_player.gd')
  expect(hero).toContain('display_name = "Lin Feng"')
  expect(hero).toContain('"The road brought me here.", "I am looking for an old friend."')
  expect(await text('actors/companion-lin-feng/companion-lin-feng.3d.tscn')).toContain('npc_party.gd')
  const rival = await text('actors/rival/rival.3d.tscn')
  expect(rival).toContain('npc_enemy.gd')
  expect(rival).toContain('aggro_radius = 9.0')
  expect(await text('actors/merchant/merchant.3d.tscn')).toContain('{"name": "Plum wine", "price": 4, "heal": 1}')
  for (const sprite of ['actors/hero-lin-feng/sprite.png', 'actors/rival/sprite.png', 'actors/merchant/sprite.png']) {
    expect((await zip.file(sprite)!.async('nodebuffer')).readUInt32BE(0), sprite).toBe(0x89504e47)
  }
  expect(await text('wuxia/wuxia_main.gd')).toContain('func place_on_ground(actor: Node3D) -> void:')
  expect(await text('npc_runtime/npc_hud.tscn')).toContain('npc_hud.gd')
  const embedded = readWuxiaProject(await text('wuxia/project.wuxia.json'))
  expect(embedded.seed).toBe(saved.seed)
  expect(embedded.roster.map(a => a.name)).toEqual(['Lin Feng', 'Su Yan', 'Rival', 'Innkeeper'])
}

test('a plain World Generator export imports and runs in Godot without errors', async ({ page }, testInfo) => {
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(6 * 60_000)
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  // Entry 17 opens the terrain plugin view; the World Generator DLC is one switch away.
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'town sites' })).toBeVisible()
  await page.getByLabel('Seed', { exact: true }).fill('Godot smoke')
  await page.getByLabel('Weather').selectOption('rain')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 4 world' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const dir = testInfo.outputPath('godot-world')
  await extractZip(zip, dir)
  await importAndRun(dir, 'World Generator')
})
