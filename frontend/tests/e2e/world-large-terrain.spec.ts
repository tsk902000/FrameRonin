// Large terrain: the world generator on the 513/1025 detail grid (large output) with stage progress and time and
// memory guards, refined worlds tiled on the detail grid, the near-region preview in the Godot editor, tiled navigation,
// shadow-only impostors for far vegetation levels, and GLB plant assets that keep Godot's automatic mesh LODs.
// Godot runs need FRAMERONIN_GODOT (a Godot 4 console binary).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { defaultWorld, generateWorld, readWorldOptions, readWorldRecipe, worldProject, worldRecipeJson } from '../../src/lib/godotWorld'
import { makePlantAsset, withAsset, type PlantAssets } from '../../src/lib/plantAssets'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import { PLANT_GLB_IMPORT } from '../../src/lib/vegetationGodot'
import { createWorldGeneratorClient, WorldSupersededError } from '../../src/lib/worldGeneratorClient'
import { worldRegionPlan } from '../../src/lib/worldGodotExport'
import {
  assertGeneratorMemory, generationBudget, generatorMegabytes, generatorMemoryLimit, LARGE_GENERATION_MS, WORLD_STAGES, WorldMemoryError,
  WorldTimeoutError, type WorldProgress,
} from '../../src/lib/worldLargeGrid'
import { landformGridWorld } from '../../src/lib/worldLargeRefine'
import { tileCellSize } from '../../src/lib/worldNavigationTiles'
import { finishRefinement, startRefinement } from '../../src/lib/worldRefine'
import { regionPlanForOptions } from '../../src/lib/worldRegionPlan'
import { regionGrid, resampleNearest } from '../../src/lib/worldRegions'
import { ROAD_NONE, WATER_SEA, type GeneratedWorld } from '../../src/lib/worldTypes'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/
const hasGodot = () => Boolean(GODOT) && existsSync(GODOT)
const tail = (output: string) => output.slice(-6000)

const LARGE = { seed: 'Large ridge', side: 65, span: 384, heightmapSize: 2048, detailGenerator: true, density: 60, siteCount: 5 } as const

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
  expect(run.code, `${label} main scene: ${tail(run.output)}`).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, 'res://smoke_main.tscn'])
  expect(tail(smoke.output), label).toContain('World terrain smoke: OK')
  expect(smoke.output, label).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, tail(smoke.output)).toBe(0)
}

const localXZ = (side: number, span: number, gx: number, gz: number) => ({ x: gx / (side - 1) * span - span / 2, z: gz / (side - 1) * span - span / 2 })

/** Mesh-grid samples (with heights) on region borders and inside regions, for the collision checks. */
function groundPoints(world: GeneratedWorld, side: number, heights: Float32Array, cells: number) {
  const { span, relief } = world.terrain
  return [[cells, cells], [cells, cells + 3], [cells * 2 - 5, cells], [cells + 7, cells * 2 - 9], [5, 6]].map(([gx, gz]) => ({
    ...localXZ(side, span, gx, gz), y: heights[gz * side + gx] * relief,
  }))
}

const regionOf = (x: number, z: number, span: number, count: number) =>
  `${Math.min(count - 1, Math.floor((x / span + 0.5) * count))},${Math.min(count - 1, Math.floor((z / span + 0.5) * count))}`

/** A dense UV sphere (positions, normals, indices) of `rows` × `cols` quads standing on y = 0. */
function sphere(rows: number, cols: number, radius: number) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const t = i / rows * Math.PI, f = j / cols * Math.PI * 2
    const x = Math.sin(t) * Math.cos(f), y = Math.cos(t), z = Math.sin(t) * Math.sin(f)
    positions.push(x * radius, y * radius + radius, z * radius)
    normals.push(x, y, z)
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1
    indices.push(a, b, a + 1, a + 1, b, b + 1)
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) }
}

/**
 * A tree GLB with two artist levels, each made of two mesh nodes (a crown raised above the origin and a trunk), dense
 * enough for Godot to generate automatic LODs on import.
 */
async function denseTreeGlb(): Promise<Uint8Array> {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Tree')
  const parts: [string, number, number, number, number][] = [['Crown_LOD0', 48, 64, 1.6, 2], ['Trunk_LOD0', 24, 32, 0.3, 0], ['Crown_LOD1', 32, 40, 1.6, 2], ['Trunk_LOD1', 16, 20, 0.3, 0]]
  for (const [name, rows, cols, radius, lift] of parts) {
    const s = sphere(rows, cols, radius)
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(s.positions).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(s.normals).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(s.indices).setBuffer(buffer))
      .setMaterial(doc.createMaterial(name).setBaseColorFactor([0.2, 0.45, 0.25, 1]))
    scene.addChild(doc.createNode(name).setTranslation([0, lift, 0]).setMesh(doc.createMesh(name).addPrimitive(prim)))
  }
  return new NodeIO().writeBinary(doc)
}

const seaShare = (world: GeneratedWorld) => world.water.reduce((n, w) => n + (w === WATER_SEA ? 1 : 0), 0) / world.water.length

// ---------- large output: the generator on the detail grid ----------

test('large output runs rivers, roads, pads, climate and vegetation on the 513 detail grid and reports every stage', () => {
  const progress: WorldProgress[] = []
  const world = generateWorld(LARGE, undefined, { onProgress: step => progress.push(step) })
  expect(progress.map(p => p.stage), 'stages in pipeline order').toEqual([...WORLD_STAGES])
  expect(progress.map(p => p.done)).toEqual(WORLD_STAGES.map((_, k) => k))
  const { terrain } = world
  expect(terrain.side).toBe(513)
  expect(world.step).toBeCloseTo(384 / 512, 6)
  expect(world.detail, 'the generator grid is the detail grid, so there is no second one').toBeUndefined()
  for (const grid of [world.biomes, world.water, world.roadMask, world.temperature, world.moisture, world.landform]) expect(grid.length).toBe(513 * 513)
  expect(world.sites.length).toBeGreaterThan(1)
  for (const site of world.sites) {
    expect(site.gridX * world.step - 192).toBeCloseTo(site.x, 4)
    expect(Math.abs(site.y - world.heightAt(site.x, site.z)), 'town pads are carved on the fine grid').toBeLessThan(0.05)
  }
  expect(world.roads.length).toBeGreaterThan(0)
  for (const road of world.roads) for (const cell of road.cells) expect(world.roadMask[cell]).not.toBe(ROAD_NONE)
  expect(world.vegetation.length).toBeGreaterThan(200)
  for (const plant of world.vegetation.slice(0, 200)) expect(Math.abs(plant.y - world.heightAt(plant.x, plant.z))).toBeLessThan(1e-3)
  const standard = generateWorld({ ...LARGE, detailGenerator: false })
  expect(standard.terrain.side).toBe(65)
  expect(standard.detail!.side, 'without large output the detail grid only refines the export heights').toBe(513)
  expect(Math.abs(seaShare(world) - seaShare(standard)), 'the same seed keeps its coasts').toBeLessThan(0.05)
  expect(worldRegionPlan(world)).toMatchObject({ count: 8, cells: 64, side: 513, detail: false })
})

test('65/129/257 grids are unchanged: large output needs a 2048 or 4096 heightmap and never applies to refined terrains', () => {
  for (const side of [65, 129, 257] as const) {
    const plain = generateWorld({ seed: 'Same as before', side, span: 256 })
    const asked = generateWorld({ seed: 'Same as before', side, span: 256, detailGenerator: true })
    expect(asked.terrain.side).toBe(side)
    expect(Array.from(asked.terrain.heights)).toEqual(Array.from(plain.terrain.heights))
    expect(asked.roads).toEqual(plain.roads)
    expect(asked.vegetation).toEqual(plain.vegetation)
  }
  const source = generateWorld({ seed: 'Refined stays', side: 65, span: 256 })
  const session = startRefinement(source)
  const refined = finishRefinement(session, session.terrain, { ...source.options, heightmapSize: 2048, detailGenerator: true })
  const world = generateWorld(refined.options, refined.terrain)
  expect(world.terrain.side, 'a refined terrain keeps its grid').toBe(65)
  expect(world.detail!.side).toBe(513)
})

test('large output has a time budget and a memory guard, and recipes keep the switch', () => {
  expect(() => generateWorld(LARGE, undefined, { budgetMs: -1 })).toThrow(WorldTimeoutError)
  expect(generationBudget(readWorldOptions(LARGE))).toBe(LARGE_GENERATION_MS)
  expect(generationBudget(readWorldOptions({ ...LARGE, detailGenerator: false }))).toBeUndefined()
  expect(generatorMegabytes(1025)).toBe(181)
  expect(() => assertGeneratorMemory(1025, 100)).toThrow(WorldMemoryError)
  expect(() => assertGeneratorMemory(257, 1), 'standard grids are never refused').not.toThrow()
  expect(generatorMemoryLimit(2)).toBe(512)
  expect(generatorMemoryLimit(undefined)).toBe(1024)
  expect(() => readWorldOptions({ detailGenerator: 'yes' } as never)).toThrow('Invalid world parameters')
  const options = readWorldOptions(LARGE)
  expect(readWorldRecipe(worldRecipeJson(options))).toEqual(options)
  const legacy = JSON.parse(worldRecipeJson(defaultWorld))
  delete legacy.options.detailGenerator
  expect(readWorldRecipe(JSON.stringify(legacy)).detailGenerator, 'older recipes generate as before').toBe(false)
})

test('large-output worlds tile on their own fine grid and reach the Terrain Editor on the landform grid', () => {
  expect(regionPlanForOptions(readWorldOptions(LARGE))).toMatchObject({ count: 8, cells: 64, side: 513, detail: false })
  expect(regionPlanForOptions(readWorldOptions({ ...LARGE, span: 1024, heightmapSize: 4096 }))).toMatchObject({ count: 16, cells: 64, side: 1025, detail: false })
  expect(regionPlanForOptions(readWorldOptions({ ...LARGE, regionTiles: 'off' })), 'off keeps one mesh').toBeNull()
  const world = generateWorld(LARGE)
  const coarse = landformGridWorld(world)
  expect(coarse.terrain.side).toBe(65)
  expect(coarse.biomes.length).toBe(65 * 65)
  expect(coarse.terrain.heights[32 * 65 + 32]).toBeCloseTo(world.terrain.heights[256 * 513 + 256], 6)
  expect(coarse.roadMask.some(code => code !== ROAD_NONE), 'narrow roads survive the move to the coarse grid').toBe(true)
  const session = startRefinement(coarse)
  expect(session.terrain.side).toBe(65)
  expect(session.terrain.paint.plants.length).toBe(world.vegetation.length)
  const standard = generateWorld({ ...LARGE, detailGenerator: false })
  expect(landformGridWorld(standard), 'a standard world goes to the editor as it is').toBe(standard)
})

test('a newer preview request replaces waiting ones, exports are never dropped, and stages reach the caller', async () => {
  // Without a Web Worker (as here) the client runs the jobs on the main thread one at a time, in request order.
  const client = createWorldGeneratorClient()
  const options = (seed: string) => readWorldOptions({ seed, side: 65, span: 128 })
  const stages: string[] = []
  const first = client.generate(options('First'), undefined, { replaceable: true, onProgress: step => stages.push(step.stage) })
  const stale = client.generate(options('Stale'), undefined, { replaceable: true })
  const exported = client.generate(options('Export'))
  const latest = client.generate(options('Latest'), undefined, { replaceable: true })
  await expect(stale).rejects.toBeInstanceOf(WorldSupersededError)
  expect((await first).options.seed).toBe('First')
  expect((await exported).options.seed, 'an export request is never replaced').toBe('Export')
  expect((await latest).options.seed).toBe('Latest')
  expect(stages).toEqual([...WORLD_STAGES])
  const closed = client.generate(options('Closed'), undefined, { replaceable: true })
  client.dispose()
  await expect(closed).rejects.toThrow('World generator closed')
})

// ---------- refined worlds on the detail grid ----------

test('a refined world with a 2048 heightmap tiles on the detail grid with its holes where TerrainData finds them', () => {
  const source = generateWorld({ seed: 'Holed detail', side: 65, span: 256, density: 50 })
  const session = startRefinement(source)
  const holes = session.terrain.paint.holes.slice()
  for (let z = 12; z <= 14; z++) for (let x = 12; x <= 14; x++) holes[z * 65 + x] = 1
  const refined = finishRefinement(session, { ...session.terrain, paint: { ...session.terrain.paint, holes } }, { ...source.options, heightmapSize: 2048, regionTiles: 2 })
  const world = generateWorld(refined.options, refined.terrain)
  const plan = worldRegionPlan(world)!
  expect(plan).toMatchObject({ count: 2, cells: 256, side: 513, detail: true })
  const grid = regionGrid(world, plan)
  expect(grid.holes!.length).toBe(513 * 513)
  // Godot's nearest resize takes source sample floor(i * 65 / 513).
  for (const i of [0, 94, 95, 104, 118, 119, 512]) expect(grid.holes![i * 513 + 104], `detail sample ${i}`).toBe(holes[Math.floor(i * 65 / 513) * 65 + 13])
  expect(Array.from(resampleNearest(Uint8Array.from([1, 2, 3, 4]), 2, 4))).toEqual([1, 1, 2, 2, 1, 1, 2, 2, 3, 3, 4, 4, 3, 3, 4, 4])
})

// ---------- export structure ----------

test('tiled exports carry the editor preview, tiled navigation, impostor metadata and GLB import settings with LODs', async () => {
  test.setTimeout(180_000)
  const world = generateWorld({ ...LARGE, regionTiles: 4 })
  const assets = withAsset({}, makePlantAsset('conifer', 'mesh', 'tree.glb', await denseTreeGlb()))
  const zip = await JSZip.loadAsync(await (await worldProject(world, { vegetation: { assets, shadowImpostors: true } })).arrayBuffer())
  const loader = await zip.file('world/terrain_regions.gd')!.async('string')
  expect(loader.startsWith('@tool\nextends Node3D')).toBe(true)
  expect(loader).toContain('@export var editor_preview := true')
  expect(zip.file('world/navigation_tiles.gd')).not.toBeNull()
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toMatch(/\[node name="Navigation" type="Node3D" parent="\."\]\nscript = ExtResource\("\d+"\)\nnavigation_mesh = SubResource\("NavigationMesh"\)/)
  expect(scene).toContain('res://world/navigation_tiles.gd')
  expect(scene, 'tiles keep their edges on the region borders').toContain('edge_max_error = 1.0')
  expect(scene).toContain('metadata/shadow_impostor = true')
  expect(await zip.file('world/vegetation/conifer.glb.import')!.async('string')).toBe(PLANT_GLB_IMPORT)
  expect(PLANT_GLB_IMPORT).toContain('meshes/generate_lods=true')
  const readme = await zip.file('world/README.txt')!.async('string')
  for (const line of ['navigation_tiles.gd Tiled navigation', 'editor_preview', 'meshes/generate_lods', 'the web Terrain Editor opens']) expect(readme).toContain(line)
  const plain = await JSZip.loadAsync(await (await worldProject(generateWorld({ seed: 'One mesh', side: 65, span: 256 }))).arrayBuffer())
  expect(plain.file('world/navigation_tiles.gd'), 'single-mesh worlds keep navigation.gd').toBeNull()
  expect(await plain.file('world/world.tscn')!.async('string')).toContain('[node name="Navigation" type="NavigationRegion3D" parent="."]')
  expect(await plain.file('world/README.txt')!.async('string'), 'standard grids open in the Terrain Editor').not.toContain('the web Terrain Editor opens')
  expect(tileCellSize(384) * 64, 'tile voxels are whole 64ths of a metre').toBe(26)
  // Terrain Editor exports offer the impostors too.
  const terrain = startRefinement(generateWorld({ seed: 'Terrain impostors', side: 65, span: 256, density: 70 })).terrain
  const { blob } = await terrainGodotProject(terrain, 0, undefined, { shadowImpostors: true })
  expect(await (await JSZip.loadAsync(await blob.arrayBuffer())).file('terrain/terrain.tscn')!.async('string')).toContain('metadata/shadow_impostor = true')
})

// ---------- World Generator page ----------

async function openWorldGenerator(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByText('World Generator DLC', { exact: true }).click()
}

test('the World Generator runs large output in the background with progress and keeps it in recipes', async ({ page }) => {
  test.setTimeout(240_000)
  await openWorldGenerator(page)
  await expect(page.getByTestId('large-output')).toHaveCount(0)
  await page.getByLabel('16-bit heightmap size').selectOption('4096')
  const large = page.getByLabel(/Large output: generate rivers, roads, towns, climate and plants on the 1025 × 1025 detail grid/)
  await expect(large).not.toBeChecked()
  await large.check()
  const progress = page.getByTestId('large-progress')
  await expect(progress).toContainText('Generating the large world')
  await expect(progress).toBeHidden({ timeout: 200_000 })
  await expect(page.getByTestId('region-plan')).toContainText('16 × 16 regions of 64 × 64 cells on the 1025 × 1025 generator grid')
  await expect(page.getByLabel(/Region meshes and collision use/)).toBeDisabled()
  await expect(page.getByText(/of 4 town sites/)).toBeVisible()
  await expect(page.getByText(/The Terrain Editor opens a large world on its landform grid/)).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save world recipe' }).click()
  const recipePath = (await (await saving).path())!
  const recipe = readWorldRecipe((await readFile(recipePath)).toString())
  expect(recipe).toMatchObject({ heightmapSize: 4096, detailGenerator: true })
  await page.getByText('Include Godot editor add-on (sculpt and paint in Godot)').click()
  await expect(large).toBeDisabled()
  await expect(large).not.toBeChecked()
  // A recipe with large output loaded next to the add-on still generates on the landform grid (one editable mesh).
  const seed = page.getByLabel('Seed', { exact: true })
  await seed.fill('Before the recipe')
  await page.getByLabel('Load world recipe').setInputFiles(recipePath)
  await expect(seed).toHaveValue(recipe.seed)
  await expect(page.locator('main [aria-busy]').first()).toHaveAttribute('aria-busy', 'false', { timeout: 120_000 })
  await expect(page.getByText(/The Terrain Editor opens a large world on its landform grid/)).toHaveCount(0)
  await expect(large).not.toBeChecked()
})

test('a large world opens in the Terrain Editor on its landform grid and comes back to tile on the detail grid', async ({ page }) => {
  test.setTimeout(180_000)
  await openWorldGenerator(page)
  await page.getByLabel('Height samples').selectOption('65')
  await page.getByLabel('16-bit heightmap size').selectOption('2048')
  await page.getByLabel(/Large output: generate rivers/).check()
  const plan = page.getByTestId('region-plan')
  await expect(plan).toContainText('8 × 8 regions of 64 × 64 cells on the 513 × 513 generator grid')
  await expect(page.getByText(/The Terrain Editor opens a large world on its landform grid/)).toBeVisible({ timeout: 120_000 })
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await expect(page.getByText(/\d+ plant\(s\) painted/)).toBeVisible()
  await page.getByRole('button', { name: 'Apply to World Generator' }).click()
  await expect(page.getByRole('heading', { name: 'World Generator', exact: true })).toBeVisible()
  await expect(page.getByText(/uses the terrain refined in the Terrain Editor/)).toBeVisible()
  await expect(page.getByLabel(/Large output: generate rivers/)).toBeDisabled()
  await expect(page.getByText(/A refined terrain is generated on its own grid/)).toBeVisible()
  await expect(plan).toContainText('8 × 8 regions of 64 × 64 cells on the 513 × 513 detail grid')
  await expect(page.getByLabel(/Region meshes and collision use/)).toBeEnabled()
})

// ---------- Godot ----------

test('Godot runs a large-output world: fine-grid regions, tiled navigation across regions, impostors and GLB LODs', async () => {
  test.setTimeout(15 * 60_000)
  const world = generateWorld({ ...LARGE, regionTiles: 4 })
  const plan = worldRegionPlan(world)!
  expect(plan).toMatchObject({ count: 4, cells: 128, side: 513, detail: false })
  const sites = world.sites
  const pair = sites.flatMap(a => sites.filter(b => regionOf(a.x, a.z, 384, 4) !== regionOf(b.x, b.z, 384, 4)).map(b => [a, b] as const))[0]
  expect(pair, 'two towns in different regions').toBeTruthy()
  const assets: PlantAssets = withAsset({}, makePlantAsset('conifer', 'mesh', 'tree.glb', await denseTreeGlb()))
  expect(world.vegetation.some(v => v.kind === 'conifer')).toBe(true)
  const zip = await JSZip.loadAsync(await (await worldProject(world, { vegetation: { assets, shadowImpostors: true } })).arrayBuffer())
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = sites[0], entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  const [a, b] = pair!
  await runtimeSmoke(zip, test.info().outputPath('godot-large-output'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    regions: { count: 4, cells: 128, ground: groundPoints(world, 513, world.terrain.heights, 128) },
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } },
    nav_tiles: { from: { x: a.x, z: a.z }, to: { x: b.x, z: b.z } },
    deform: { x: site.x, z: site.z, radius: 5, amount: 1.5 },
    levels: { far_shadows: true, asset_levels: { conifer: 2 }, sprite: false, shadow_proxy: false, impostor: true, asset_lods: true },
  }, 'Large-output world')
})

test('Godot streams a 4096 large-output world generated on the 1025 grid, with navigation tiles that follow the regions', async () => {
  test.setTimeout(25 * 60_000)
  const world = generateWorld({ seed: 'Wide large', side: 129, span: 1024, heightmapSize: 4096, detailGenerator: true, density: 40 })
  expect(world.terrain.side).toBe(1025)
  expect(worldRegionPlan(world)).toMatchObject({ count: 16, cells: 64, side: 1025, detail: false })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  expect(zip.file('world/regions/heights.f32'), 'the generator grid is the mesh grid, so TerrainData reads terrain.project.json').toBeNull()
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0], entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  await runtimeSmoke(zip, test.info().outputPath('godot-large-4096'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    regions: { count: 16, cells: 64, ground: groundPoints(world, 1025, world.terrain.heights, 64), stream: { from: { x: -400, z: -400 }, to: { x: 400, z: 400 } } },
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } }, deform: { x: site.x, z: site.z, radius: 4, amount: 1 },
  }, 'Large-output 4096 world')
})

test('Godot runs a refined world on the detail grid: holes cut where TerrainData finds them, tiled navigation, edits', async () => {
  test.setTimeout(12 * 60_000)
  const source = generateWorld({ seed: 'Holed detail', side: 65, span: 256, density: 50 })
  const session = startRefinement(source)
  const holes = session.terrain.paint.holes.slice()
  for (let z = 12; z <= 14; z++) for (let x = 12; x <= 14; x++) holes[z * 65 + x] = 1
  const refined = finishRefinement(session, { ...session.terrain, paint: { ...session.terrain.paint, holes } }, { ...source.options, heightmapSize: 2048, regionTiles: 2 })
  const world = generateWorld(refined.options, refined.terrain)
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const manifest = JSON.parse(await zip.file('world/regions/regions.json')!.async('string'))
  expect(manifest).toMatchObject({ count: 2, cells: 256, side: 513, detail: true })
  expect(manifest.regions.map((r: { holes: boolean }) => r.holes)).toEqual([true, false, false, false])
  expect(zip.file('world/regions/heights.f32')).not.toBeNull()
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0], entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  await runtimeSmoke(zip, test.info().outputPath('godot-refined-detail'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    regions: { count: 2, cells: 256, ground: groundPoints(world, 513, world.detail!.heights, 256), holes: [localXZ(65, 256, 13, 13)] },
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } }, deform: { x: site.x, z: site.z, radius: 4, amount: 1 },
    paint: { ...localXZ(65, 256, 50, 18), slot: 4, name: 'Forest floor' }, hole: { ...localXZ(65, 256, 48, 48), radius: 3 },
  }, 'Refined detail world')
})

test('the Godot editor shows the near terrain regions around its camera without saving them', async () => {
  test.setTimeout(10 * 60_000)
  // No vegetation: opening a scene with MultiMeshes in the headless editor logs a known Godot 4.5.1 reload error.
  const world = generateWorld({ seed: 'Preview ridge', side: 65, span: 1024, density: 0, regionTiles: 8 })
  expect(worldRegionPlan(world)).toMatchObject({ count: 8, cells: 8 })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = test.info().outputPath('godot-region-preview')
  await extractZip(zip, dir)
  await cp('tests/fixtures/godot/region_preview_selftest', join(dir, 'addons', 'region_preview_selftest'), { recursive: true })
  const project = await readFile(join(dir, 'project.godot'), 'utf8')
  await writeFile(join(dir, 'project.godot'), project + '[editor_plugins]\nenabled=PackedStringArray("res://addons/region_preview_selftest/plugin.cfg")\n')
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'import').not.toMatch(GODOT_ERRORS)
  await writeFile(join(dir, 'preview_selftest.json'), '{}')
  const run = await runGodot(['--headless', '--editor', '--path', dir])
  expect(tail(run.output)).toContain('Region preview self-test: OK')
  expect(run.output).not.toMatch(GODOT_ERRORS)
  expect(run.code, tail(run.output)).toBe(0)
})
