// Refining a generated world in the Terrain Editor and bringing it back (World Generator and Wuxia Dream), the
// terrain plugin route and view switch, plants in projects, high-resolution heightmaps, the slot texture array and
// the building night ambient control. Godot runs need FRAMERONIN_GODOT (a Godot 4 console binary).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { applyBrush, readProject, type Terrain } from '../../src/lib/terrain'
import { applyPaint, forStroke } from '../../src/lib/terrainPaint'
import { PAINT_TERRAIN_FORMAT, terrainProjectJson } from '../../src/lib/terrainProject'
import { heightmap16, resampleHeights } from '../../src/lib/worldRasters'
import { finishRefinement, startRefinement } from '../../src/lib/worldRefine'
import { WATER_SEA } from '../../src/lib/worldTypes'
import { defaultWuxiaProject, readWuxiaProject, withRefinedTerrain, withSeed, wuxiaProjectJson } from '../../src/lib/wuxiaProject'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/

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

const SMOKE_SCENE = '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://world_terrain_smoke.gd" id="1"]\n\n[node name="Smoke" type="Node"]\nscript = ExtResource("1")\n'

/** Imports the project, runs its main scene, then the run-time smoke scene; every step must be free of Godot errors. */
async function runtimeSmoke(zip: JSZip, dir: string, expectations: Record<string, unknown>, label: string): Promise<void> {
  await extractZip(zip, dir)
  await writeFile(join(dir, 'smoke_expect.json'), JSON.stringify(expectations))
  await writeFile(join(dir, 'smoke_main.tscn'), SMOKE_SCENE)
  await copyFile('tests/fixtures/godot/world_terrain_smoke.gd', join(dir, 'world_terrain_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, `${label} import`).not.toMatch(GODOT_ERRORS)
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '120'])
  expect(run.output, `${label} main scene`).not.toMatch(GODOT_ERRORS)
  expect(run.code, `${label} main scene: ${run.output}`).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, 'res://smoke_main.tscn'])
  expect(smoke.output, label).toContain('World terrain smoke: OK')
  expect(smoke.output, label).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, smoke.output).toBe(0)
}

/** A copy of a terrain with a hill raised by the editor's brush around grid point (gx, gz). */
function raised(t: Terrain, gx: number, gz: number): Terrain {
  const copy = { ...t, heights: t.heights.slice() }
  for (let k = 0; k < 6; k++) applyBrush(copy, gx, gz, 'raise', 6, 1, 0)
  return copy
}

// ---------- project files ----------

test('version 3 projects keep painted plants, version 2 loads without them, and bad plants are rejected', () => {
  const world = generateWorld({ seed: 'Plant file', side: 65, span: 192 })
  const { terrain } = startRefinement(world)
  expect(terrain.paint.plants.length).toBe(world.vegetation.length)
  const text = terrainProjectJson(terrain)
  const back = readProject(text)
  expect(back.paint!.plants.length).toBe(terrain.paint.plants.length)
  back.paint!.plants.forEach((p, i) => {
    expect(p.kind).toBe(terrain.paint.plants[i].kind)
    expect(p.u).toBeCloseTo(terrain.paint.plants[i].u, 4)
  })
  const parsed = JSON.parse(text)
  expect(readProject(JSON.stringify({ ...parsed, format: PAINT_TERRAIN_FORMAT, paint: { ...parsed.paint, plants: undefined } })).paint!.plants).toEqual([])
  for (const bad of [[[9, 0.5, 0.5, 1, 0]], [[0, 1.5, 0.5, 1, 0]], [[0, 0.5, 0.5, 1]], 'trees']) {
    expect(() => readProject(JSON.stringify({ ...parsed, paint: { ...parsed.paint, plants: bad } }))).toThrow(/plant/)
  }
})

// ---------- refinement ----------

test('an unedited refinement regenerates the same world; edits move the ground, re-run water and roads, and keep paint and plants', () => {
  const world = generateWorld({ seed: 'Refine valley', side: 65, span: 256 })
  const session = startRefinement(world)
  const same = finishRefinement(session, session.terrain, world.options)
  const again = generateWorld(same.options, same.terrain)
  expect(Array.from(again.terrain.heights)).toEqual(Array.from(world.terrain.heights))
  expect(again.sites.map(s => [s.gridX, s.gridZ])).toEqual(world.sites.map(s => [s.gridX, s.gridZ]))
  expect(again.vegetation.length).toBe(world.vegetation.length)
  expect(again.terrain.paint!.slots.map(s => s.name)).toEqual(['Grass', 'Rock', 'Snow', 'Sand'])

  const site = world.sites[0], far = world.sites.at(-1)!
  const gx = Math.round((far.gridX + site.gridX) / 2), gz = Math.round((far.gridZ + site.gridZ) / 2)
  const edited = raised(session.terrain, gx, gz)
  const hole = forStroke(edited.paint!, 'hole')
  applyPaint(hole, 65, 4, 60, 'hole', 1.5, 1, { slot: 0, color: [0, 0, 0], erase: false })
  const refined = finishRefinement(session, { ...edited, paint: hole }, world.options)
  const changed = generateWorld(refined.options, refined.terrain)
  const i = gz * 65 + gx
  expect(changed.landform[i], 'the edit is laid on the landform').toBeGreaterThan(world.landform[i] + 0.02)
  expect(changed.terrain.paint!.holes[60 * 65 + 4]).toBe(1)
  for (const v of changed.vegetation) {
    const cell = Math.round((v.z / 256 + 0.5) * 64) * 65 + Math.round((v.x / 256 + 0.5) * 64)
    expect(changed.water[cell], 'plants stay out of water').toBe(0)
    expect(changed.roadMask[cell], 'plants stay off roads').toBe(0)
  }
  expect(changed.sites.length).toBeGreaterThan(0)
  expect(changed.water.some(w => w === WATER_SEA)).toBe(true)
})

test('Wuxia projects save a refined terrain as version 2 and a new seed drops it', () => {
  const base = defaultWuxiaProject('en', 'Refined town')
  expect(JSON.parse(wuxiaProjectJson(base)).version).toBe(1)
  const world = generateWorld(base.world)
  const session = startRefinement(world)
  const project = withRefinedTerrain(base, finishRefinement(session, raised(session.terrain, 30, 30), base.world))
  const json = JSON.parse(wuxiaProjectJson(project))
  expect(json.version).toBe(2)
  expect(json.terrain.side).toBe(base.world.side)
  const back = readWuxiaProject(JSON.stringify(json))
  expect(back.terrain!.heights.length).toBe(base.world.side ** 2)
  back.terrain!.heights.forEach((h, k) => { if (k % 97 === 0) expect(h).toBeCloseTo(project.terrain!.heights[k], 4) })
  expect(back.terrain!.paint!.plants.length).toBe(project.terrain!.paint!.plants.length)
  expect(withSeed(project, project.seed).terrain, 'the same seed keeps it').toBeDefined()
  expect(withSeed(project, 'Another town').terrain).toBeUndefined()
})

test('a refined Wuxia world exports navigation for its NPCs: the rival paths to the hero with a NavigationAgent3D', async ({ page }) => {
  const testInfo = test.info()
  test.setTimeout(10 * 60_000)
  const base = defaultWuxiaProject('en', 'Navigation town')
  const world = generateWorld(base.world)
  const session = startRefinement(world)
  const project = withRefinedTerrain(base, finishRefinement(session, session.terrain, base.world))
  // The saved form keeps 16-bit heights; generate from it, as the browser export below does.
  const loaded = readWuxiaProject(wuxiaProjectJson(project))
  const refinedWorld = generateWorld(loaded.world, loaded.terrain)
  // The placeholder actors are Blob sprites, which JSZip only reads in a browser: export the same project there.
  await page.goto('/')
  const exported = await page.evaluate(async (json: string) => {
    const wuxia = await import('/src/lib/wuxiaProject.ts')
    const worlds = await import('/src/lib/godotWorld.ts')
    const godot = await import('/src/lib/wuxiaGodot.ts')
    const loaded = wuxia.readWuxiaProject(json)
    const { blob } = await godot.exportWuxiaProject({ project: loaded, world: worlds.generateWorld(loaded.world, loaded.terrain), library: [], lang: 'en', curvedEaves: false })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
  }, wuxiaProjectJson(project))
  const zip = await JSZip.loadAsync(Buffer.from(exported, 'base64'))
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toContain('res://world/terrain_layers.gd')
  expect(zip.file('world/terrain_layers.gd')).not.toBeNull()
  expect(await zip.file('world/terrain_layers.gd')!.async('string')).toContain('extends "res://world/terrain_data.gd"')
  expect(await zip.file('npc_runtime/npc_role.gd')!.async('string')).toContain('func steer_toward(target: Vector2) -> Vector2:')

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = refinedWorld.sites.find(s => s.id === (project.town.siteId || refinedWorld.sites[0].id)) ?? refinedWorld.sites[0]
  // Roads are flattened, open ground: a path between two of their points must exist.
  const road = refinedWorld.roads.find(r => r.kind === 'main' && !r.bridges.length)?.points ?? refinedWorld.roads[0].points
  await runtimeSmoke(zip, testInfo.outputPath('godot-wuxia-navigation'), {
    scene: 'res://main.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: refinedWorld.vegetation.filter(v => v.kind !== 'shrub').length,
    nav: { from: road[1], to: road[Math.min(road.length - 1, 6)] },
    chase: { enemy: 'Actors/Rival', target: 'Actors/Hero' },
    deform: { x: site.x + site.footprint.width, z: site.z, radius: 4, amount: 1 },
  }, 'Wuxia navigation')
})

// ---------- high-resolution heightmaps ----------

test('2048 and 4096 heightmaps come from a finer generated grid, not an upsample, and stay flat on town pads', async () => {
  const world = generateWorld({ seed: 'Detail ridge', side: 129, heightmapSize: 2048 })
  expect(world.detail!.side).toBe(513)
  expect(generateWorld({ seed: 'Detail ridge', side: 65, heightmapSize: 4096 }).detail!.side).toBe(1025)
  expect(generateWorld({ seed: 'Detail ridge', side: 129, heightmapSize: 1024 }).detail).toBeUndefined()
  const upsampled = resampleHeights(world.terrain.heights, 129, 513)
  let largest = 0
  world.detail!.heights.forEach((h, i) => { largest = Math.max(largest, Math.abs(h - upsampled[i])) })
  expect(largest * world.terrain.relief, 'detail adds metres of relief the 129 grid cannot hold').toBeGreaterThan(0.5)
  const pad = world.sites[0]
  const at = (gx: number, gz: number) => Math.round(gz) * 513 + Math.round(gx)
  const centre = at((pad.gridX / 128) * 512, (pad.gridZ / 128) * 512)
  expect(world.detail!.heights[centre] * world.terrain.relief).toBeCloseTo(pad.y, 2)
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const r16 = await zip.file('world/heightmap.r16')!.async('uint8array')
  const plain = heightmap16(world.terrain.heights, 129, 2048).r16
  expect(r16.length).toBe(2048 * 2048 * 2)
  let differs = 0
  for (let k = 0; k < r16.length; k += 2 * 4099) if (r16[k] !== plain[k] || r16[k + 1] !== plain[k + 1]) differs++
  expect(differs).toBeGreaterThan(50)
  expect(await zip.file('world/README.txt')!.async('string')).toContain('from a 513x513 detail grid')
})

// ---------- browser: texture array, routes and round trips ----------

async function home(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function openTerrainPlugin(page: Page) {
  await home(page)
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  return readFile((await (await pending).path())!)
}

/** Clicks the relief map at grid sample (gx, gz) of a side × side terrain. */
async function clickSample(page: Page, gx: number, gz: number, side: number) {
  const relief = page.getByLabel('Terrain relief')
  const box = (await relief.boundingBox())!
  await relief.click({ position: { x: gx / (side - 1) * box.width, y: gz / (side - 1) * box.height } })
}

test('entry 17 and /terrain-plugin open the Terrain Editor, with a switch to the World Generator DLC and back', async ({ page }) => {
  await openTerrainPlugin(page)
  await expect(page).toHaveURL(/\/terrain-plugin$/)
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'World Generator', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/world-generator$/)
  await page.getByText('Terrain plugin', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await page.goto('/terrain-plugin')
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
})

test('the plant brush paints and erases trees and rocks, keeps them in the project and exports them as MultiMesh', async ({ page }) => {
  await openTerrainPlugin(page)
  await page.getByLabel('Brush', { exact: true }).selectOption('plant')
  await page.getByLabel('Radius (cells)').fill('8')
  for (const [gx, gz] of [[20, 20], [24, 22], [40, 40]]) await clickSample(page, gx, gz, 65)
  const count = page.getByText(/\d+ plant\(s\) painted/)
  await expect(count).toBeVisible()
  const painted = Number((await count.textContent())!.match(/\d+/)![0])
  expect(painted).toBeGreaterThan(10)
  await page.getByLabel('Plant kind').selectOption('mixed')
  await page.getByRole('checkbox', { name: 'Erase' }).check()
  await clickSample(page, 40, 40, 65)
  await expect.poll(async () => Number((await count.textContent())!.match(/\d+/)![0])).toBeLessThan(painted)
  const project = JSON.parse((await download(page, 'Save project')).toString())
  expect(project.format).toBe('frameronin-terrain-3')
  expect(project.paint.plants.length).toBeGreaterThan(5)
  await page.getByLabel('Starting weather').selectOption('snow')
  await page.getByLabel('Water level (% of height)').fill('20')
  const zip = await JSZip.loadAsync(await download(page, 'Export Godot 4 terrain'))
  await expect(page.getByRole('status').filter({ hasText: 'Exported' })).toContainText('painted plant(s) export as MultiMesh')
  const scene = await zip.file('terrain/terrain.tscn')!.async('string')
  expect(scene).toContain('type="MultiMeshInstance3D" parent="Vegetation"')
  expect(scene).toContain('[node name="Sea" type="MeshInstance3D" parent="."]')
  expect(await zip.file('terrain/environment.tscn')!.async('string')).toContain('weather = "snow"')
})

test('more textured slots than separate samplers export as one Texture2DArray that Godot imports', async ({ page }) => {
  const testInfo = test.info()
  test.setTimeout(8 * 60_000)
  await home(page)
  const result = await page.evaluate(async () => {
    const terrainLib = await import('/src/lib/terrain.ts')
    const paintLib = await import('/src/lib/terrainPaint.ts')
    const textures = await import('/src/lib/terrainTexture.ts')
    const godot = await import('/src/lib/terrainGodot.ts')
    let t = terrainLib.withPaint(terrainLib.generateTerrain('Array', 65))
    let paint = t.paint
    while (paint.slots.length < 12) paint = paintLib.addSlot(paint, 'Extra ' + paint.slots.length)
    paint = { ...paint, slots: paint.slots.map((s, i) => ({ ...s, color: [40 + i * 15, 120, 200 - i * 10] as [number, number, number], texture: textures.noiseTextureUrl([40 + i * 15, 120, 200 - i * 10], s.name) })) }
    t = { ...t, paint }
    const { blob, summary } = await godot.terrainGodotProject(t, 0)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { summary, zip: btoa(binary) }
  })
  expect(result.summary).toMatchObject({ slots: 12, textures: 12, droppedTextures: 0, textureArray: true })
  const zip = await JSZip.loadAsync(Buffer.from(result.zip, 'base64'))
  const shader = await zip.file('terrain/terrain_splat.gdshader')!.async('string')
  expect(shader).toContain('uniform sampler2DArray slot_textures')
  expect(shader.match(/uniform sampler2D(Array)? /g)!.length).toBeLessThanOrEqual(7)
  expect(await zip.file('terrain/materials/slot_array.png.import')!.async('string')).toContain('slices/vertical=12')
  const library = JSON.parse(await zip.file('terrain/materials/library.json')!.async('string'))
  expect(library.slots[11].arrayLayer).toBe(11)

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  await runtimeSmoke(zip, testInfo.outputPath('godot-texture-array'), {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', environment: 'Environment', colliders: 0, array_layers: 12,
    nav: { from: { x: -10, z: -5 }, to: { x: 10, z: 5 } }, deform: { x: 0, z: 0, radius: 6, amount: 1 },
  }, 'Texture array')
})

test('a World Generator terrain is refined in the Terrain Editor and applied back with its options', async ({ page }) => {
  test.setTimeout(120_000)
  await openTerrainPlugin(page)
  await page.getByText('World Generator DLC', { exact: true }).click()
  const status = page.getByRole('status').filter({ hasText: 'town sites' })
  await expect(status).toBeVisible()
  await page.getByLabel('Seed', { exact: true }).fill('Refined pass')
  await page.getByLabel('Height samples').selectOption('65')
  await expect(status).toBeVisible()
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await expect(page.getByText(/\d+ plant\(s\) painted/)).toBeVisible()
  await page.getByLabel('Brush', { exact: true }).selectOption('raise')
  for (let k = 0; k < 4; k++) await clickSample(page, 32, 32, 65)
  await page.getByRole('button', { name: 'Apply to World Generator' }).click()
  await expect(page.getByRole('heading', { name: 'World Generator', exact: true })).toBeVisible()
  await expect(page.getByText(/uses the terrain refined in the Terrain Editor/)).toBeVisible()
  await expect(page.getByLabel('Seed', { exact: true })).toHaveValue('Refined pass')
  await expect(page.getByLabel('Height samples')).toHaveCount(0)
  await expect(status).toBeVisible()
  const zip = await JSZip.loadAsync(await download(page, 'Export Godot 4 world'))
  expect(await zip.file('world/world.tscn')!.async('string')).toContain('res://world/terrain_layers.gd')
  const exported = JSON.parse(await zip.file('world/terrain.project.json')!.async('string'))
  expect(exported.paint.plants.length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Discard refined terrain' }).click()
  await expect(page.getByText(/uses the terrain refined in the Terrain Editor/)).toHaveCount(0)
  await expect(page.getByLabel('Height samples')).toBeVisible()
})

test('Wuxia Dream sends its terrain to the Terrain Editor and keeps the refined terrain in its project', async ({ page }) => {
  test.setTimeout(150_000)
  await home(page)
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wuxia Dream', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Refine terrain in the Terrain Editor' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await page.getByLabel('Brush', { exact: true }).selectOption('lower')
  await clickSample(page, 10, 10, 129)
  await page.getByRole('button', { name: 'Apply to Wuxia Dream' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Wuxia Dream' })).toBeVisible()
  await expect(page.getByText(/The world uses the terrain refined in the Terrain Editor/)).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toBeVisible({ timeout: 30_000 })
  const project = JSON.parse((await download(page, 'Save project JSON')).toString())
  expect(project.version).toBe(2)
  expect(project.terrain.side).toBe(project.world.side)
  expect(project.terrain.paint.plants.length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Discard refined terrain' }).click()
  await expect(page.getByText(/The world uses the terrain refined in the Terrain Editor/)).toHaveCount(0)
  expect(JSON.parse((await download(page, 'Save project JSON')).toString()).version).toBe(1)
})

test('the night preview has an ambient brightness control that also lights the exported settlement', async ({ page }) => {
  await home(page)
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Building generator', exact: true }).click()
  const slider = page.getByLabel('Ambient brightness')
  await expect(slider).toHaveCount(0)
  await page.getByRole('radiogroup', { name: 'Time of day' }).getByText('Night', { exact: true }).click()
  await expect(slider).toBeVisible()
  const brightness = () => page.getByLabel('Building preview').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]
    return sum / (d.length / 4)
  })
  const dim = await brightness()
  await slider.fill('90')
  await expect.poll(brightness).toBeGreaterThan(dim * 1.1)
  const scene = (await download(page, 'Export Godot scene')).toString()
  expect(scene).toContain('[node name="WorldEnvironment" type="WorldEnvironment" parent="."]')
  expect(scene).toContain('ambient_light_energy = 1.35')
  expect(scene).toContain('night = true')
})
