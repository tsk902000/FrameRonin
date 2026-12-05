// Godot exports of the World Generator and the Terrain Editor: cloud sky and shadows, weather switching, water,
// painted vegetation with collision, navigation and the writable terrain API (checked headless in Godot when
// FRAMERONIN_GODOT points at a Godot 4 console binary).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { generateTerrain, withPaint, type Terrain } from '../../src/lib/terrain'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import { applyPaint, forStroke, type TerrainPaint } from '../../src/lib/terrainPaint'
import { paintPlants, type PlantInstance } from '../../src/lib/terrainPlants'
import { splatShader } from '../../src/lib/terrainSplat'
import { SceneText, worldScene } from '../../src/lib/worldGodotScene'
import { addNavigation, MAX_NAVIGATION_COLUMNS, MAX_NAVIGATION_LAYERS } from '../../src/lib/worldNavigation'
import { scaleWorld } from '../../src/lib/worldSample'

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

/** Deterministic random numbers for the plant brush. */
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

function withPlants(t: Terrain, plants: PlantInstance[]): Terrain & { paint: TerrainPaint } {
  const painted = withPaint(t)
  return { ...painted, paint: { ...painted.paint, plants } }
}

const localXZ = (t: Terrain, gx: number, gz: number) => ({ x: gx / (t.side - 1) * t.span - t.span / 2, z: gz / (t.side - 1) * t.span - t.span / 2 })

// ---------- plant brush ----------

test('the plant brush settles at its density, keeps out of holes, and erases one kind or every kind', () => {
  const t = withPaint({ ...generateTerrain('Plants', 65), span: 128 })
  const holes = t.paint.holes.slice()
  holes[32 * 65 + 32] = 1
  const grid = { side: 65, span: 128, holes }
  const random = seeded(7)
  let plants: PlantInstance[] = []
  for (let k = 0; k < 6; k++) plants = paintPlants(plants, grid, 32, 32, 8, { kind: 'mixed', density: 4, erase: false }, random)
  const area = Math.PI * (8 * 2) ** 2
  expect(plants.length).toBeGreaterThan(area * 4 / 100 * 0.45)
  expect(plants.length).toBeLessThan(area * 4 / 100 * 1.3)
  expect(new Set(plants.map(p => p.kind)).size).toBeGreaterThanOrEqual(3)
  for (const p of plants) {
    expect(Math.hypot(p.u * 64 - 32, p.v * 64 - 32)).toBeLessThanOrEqual(8 + 1e-9)
    expect(holes[Math.round(p.v * 64) * 65 + Math.round(p.u * 64)]).toBe(0)
  }
  const before = plants.slice()
  const again = paintPlants(plants, grid, 32, 32, 8, { kind: 'mixed', density: 4, erase: false }, random)
  expect(again.length - plants.length, 'a saturated area takes few more plants').toBeLessThan(plants.length * 0.2)
  expect(plants, 'the input list is not changed').toEqual(before)
  const rocks = plants.filter(p => p.kind === 'rock').length
  const noRocks = paintPlants(plants, grid, 32, 32, 9, { kind: 'rock', density: 4, erase: true })
  expect(noRocks.length).toBe(plants.length - rocks)
  expect(paintPlants(plants, grid, 32, 32, 9, { kind: 'mixed', density: 4, erase: true })).toEqual([])
})

// ---------- exports ----------

test('splat shaders darken the ground under drifting clouds without an extra sampler', () => {
  const input = { slots: [{ name: 'Grass', color: [90, 140, 70] as const, tile: 8 }], controls: [new Uint8Array(4)] }
  const plain = splatShader(input)
  const cloudy = splatShader({ ...input, clouds: { cover: 0.5, scale: 0.01 } })
  expect(plain).not.toContain('cloud_density')
  expect(cloudy).toContain('ALBEDO *= 1.0 - cloud_shadow * cloud_density(world_xz);')
  expect(cloudy.match(/sampler2D/g)?.length).toBe(plain.match(/sampler2D/g)?.length)
})

/** A 65 × 65 terrain with rock and tree plants, material layers and water at 30 %. */
function plantedTerrain(): Terrain & { paint: TerrainPaint } {
  const base = withPaint({ ...generateTerrain('Runtime', 65), span: 96, relief: 12 })
  const random = seeded(3)
  let plants: PlantInstance[] = []
  plants = paintPlants(plants, { side: 65, span: 96 }, 12, 12, 6, { kind: 'broadleaf', density: 3, erase: false }, random)
  plants = paintPlants(plants, { side: 65, span: 96 }, 50, 14, 5, { kind: 'rock', density: 3, erase: false }, random)
  plants = paintPlants(plants, { side: 65, span: 96 }, 14, 50, 5, { kind: 'shrub', density: 3, erase: false }, random)
  const paint = forStroke(base.paint, 'material')
  applyPaint(paint, 65, 44, 44, 'material', 4, 1, { slot: 4, color: [0, 0, 0], erase: false })
  return withPlants({ ...base, paint }, plants)
}

test('a terrain export ships the shared environment, water, painted vegetation, navigation and the editable terrain API', async () => {
  const testInfo = test.info()
  test.setTimeout(8 * 60_000)
  const t = plantedTerrain()
  const trees = t.paint.plants.filter(p => p.kind === 'broadleaf').length, rocks = t.paint.plants.filter(p => p.kind === 'rock').length
  expect(trees).toBeGreaterThan(3)
  expect(rocks).toBeGreaterThan(3)
  const { blob, summary } = await terrainGodotProject(t, 0, undefined, { weather: 'rain', waterLevel: 30 })
  expect(summary.plants).toBe(t.paint.plants.length)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const text = (name: string) => zip.file(name)!.async('string')
  for (const name of ['terrain/environment.tscn', 'terrain/environment.gd', 'terrain/sky.gdshader', 'terrain/water.gdshader',
    'terrain/navigation.gd', 'terrain/vegetation.gd', 'terrain/terrain_layers.gd', 'terrain/terrain_data.gd']) expect(zip.file(name), name).not.toBeNull()
  expect(await text('main.tscn')).toContain('res://terrain/environment.tscn')
  const environment = await text('terrain/environment.tscn')
  expect(environment).toContain('weather = "rain"')
  expect(environment).toMatch(/\[node name="Rain" type="CPUParticles3D" parent="Weather"\]\nvisible = true\nemitting = true/)
  expect(environment).toMatch(/\[node name="Snow" type="CPUParticles3D" parent="Weather"\]\nvisible = false\nemitting = false/)
  expect(await text('terrain/sky.gdshader')).toMatch(/shader_type sky;[\s\S]*cloud_density/)
  expect(await text('terrain/terrain_splat.gdshader')).toContain('cloud_shadow')
  const scene = await text('terrain/terrain.tscn')
  expect(scene).toContain('[node name="Sea" type="MeshInstance3D" parent="."]')
  expect(scene).toContain('[node name="Navigation" type="NavigationRegion3D" parent="."]')
  expect(scene).toContain('mesh_path = NodePath("../Mesh")')
  expect(scene).toMatch(/metadata\/kind = "trunk"\nmetadata\/colliders = PackedFloat32Array\(/)
  const layers = await text('terrain/terrain_layers.gd')
  for (const api of ['func paint_material(', 'func set_hole(']) expect(layers).toContain(api)
  for (const api of ['func set_height(', 'func deform(', 'func flatten(', 'signal terrain_changed']) expect(await text('terrain/terrain_data.gd')).toContain(api)

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const walk = (gx: number, gz: number) => localXZ(t, gx, gz)
  await runtimeSmoke(zip, testInfo.outputPath('godot-terrain-runtime'), {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', environment: 'Environment', colliders: trees + rocks,
    nav: { from: walk(20, 30), to: walk(40, 34) }, deform: { ...walk(30, 30), radius: 6, amount: 2 },
    paint: { ...walk(20, 44), slot: 5, name: 'Soil' }, hole: { ...walk(36, 22), radius: 3 },
  }, 'Terrain runtime')
})

/** The baked grid of a scene's NavigationMesh: columns, height voxels and whether the agent sizes sit on the voxel grid. */
function navigationGrid(scene: string) {
  const value = (key: string) => Number(scene.match(new RegExp(`^${key} = ([\\d.]+)$`, 'm'))![1])
  const [, , , sx, sy, sz] = scene.match(/^filter_baking_aabb = AABB\(([^)]*)\)$/m)![1].split(', ').map(Number)
  const cell = value('cell_size'), layer = value('cell_height')
  const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6
  return {
    cell, layer, columns: Math.round(sx / cell) * Math.round(sz / cell), layers: sy / layer, span: sx,
    onGrid: whole(value('agent_height') / layer) && whole(value('agent_max_climb') / layer) && whole(value('agent_radius') / cell),
  }
}

test('navigation stays within the Godot and Recast bake limits up to export scale 16', () => {
  const sizes: [number, number][] = []
  for (const exportScale of [1, 4, 16]) {
    const world = scaleWorld(generateWorld({ seed: 'Wide plains', side: 65, span: 1024, exportScale }), exportScale)
    const grid = navigationGrid(worldScene(world, { water: false, roads: false }))
    expect(grid.span).toBeCloseTo(world.terrain.span + 2, 3)
    expect(grid.columns, `scale ${exportScale}`).toBeLessThanOrEqual(MAX_NAVIGATION_COLUMNS ** 2)
    expect(grid.layers, `scale ${exportScale}`).toBeLessThan(MAX_NAVIGATION_LAYERS)
    expect(grid.onGrid).toBe(true)
    sizes.push([grid.cell, grid.layer])
  }
  expect(sizes[0], 'export scale 1 keeps the fine grid').toEqual([1, 0.25])
  // A refined terrain may rise 1024 m; at scale 16 that needs taller voxels.
  const scene = new SceneText()
  addNavigation(scene, { dir: 'world', parent: '.', span: 16384, relief: 16384, waterLevel: 400 })
  const tall = navigationGrid(scene.toString())
  expect(tall.columns).toBeLessThanOrEqual(MAX_NAVIGATION_COLUMNS ** 2)
  expect(tall.layers).toBeLessThan(MAX_NAVIGATION_LAYERS)
  expect(tall.onGrid).toBe(true)
})

test('a world export bakes navigation, collides with trunks and rocks, and accepts run-time terrain edits', async () => {
  const testInfo = test.info()
  test.setTimeout(8 * 60_000)
  const world = generateWorld({ seed: 'Runtime coast', side: 65, span: 192, density: 70, weather: 'snow' })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toContain('[node name="Navigation" type="NavigationRegion3D" parent="."]')
  expect(scene).toContain('collision_path = NodePath("../Ground/Shape")')
  expect(await zip.file('world/environment.tscn')!.async('string')).toContain('weather = "snow"')
  expect(zip.file('world/sky.gdshader')).not.toBeNull()
  const colliders = world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length
  expect(colliders).toBeGreaterThan(0)

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0]
  const entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  await runtimeSmoke(zip, testInfo.outputPath('godot-world-runtime'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment', colliders,
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } },
    deform: { x: site.x, z: site.z, radius: 5, amount: 1.5 },
  }, 'World runtime')
})
