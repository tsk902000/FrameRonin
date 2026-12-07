// SpriteBook Terrain add-on in Godot: the plant brush (paint and erase into the exported vegetation MultiMeshes and
// the project's plant list), tint, wetness, hole and region editing, plants, markers and paths that follow the
// sculpted ground, and saving in the lowest project format, checked against the web reader. With SPRITEBOOK_GODOT
// set, Godot 4 runs the add-on headless and inside a headless editor through the test-only plugin.
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { generateTerrain, readProject, withPaint, type Terrain } from '../../src/lib/terrain'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import type { TerrainPaint } from '../../src/lib/terrainPaint'
import { paintPlants, plantsFromVegetation, type PlantInstance } from '../../src/lib/terrainPlants'
import { ASSET_TERRAIN_FORMAT } from '../../src/lib/terrainProject'
import {
  extractZip, GODOT_TIMEOUT_MS, hasGodot, importProject, readAddon, runEditorSelftest, runScript, seeded,
} from './godotTerrainKit'

const SPAN = 96
const SIDE = 65

/** A 65 × 65 painted terrain with broadleaf trees, rocks and shrubs in three corners. */
function plantedTerrain(): Terrain & { paint: TerrainPaint } {
  const base = withPaint({ ...generateTerrain('Layers', SIDE), span: SPAN })
  const random = seeded(23), grid = { side: SIDE, span: SPAN }
  let plants: PlantInstance[] = []
  plants = paintPlants(plants, grid, 12, 12, 6, { kind: 'broadleaf', density: 3, erase: false }, random)
  plants = paintPlants(plants, grid, 50, 14, 5, { kind: 'rock', density: 3, erase: false }, random)
  plants = paintPlants(plants, grid, 14, 50, 5, { kind: 'shrub', density: 3, erase: false }, random)
  return { ...base, paint: { ...base.paint, plants } }
}

async function editableTerrainZip(t: Terrain): Promise<JSZip> {
  const { blob } = await terrainGodotProject(t, 0, undefined, { addon: await readAddon('terrain') })
  return JSZip.loadAsync(await blob.arrayBuffer())
}

const EXPECT = {
  mode: 'terrain', scene: 'res://main.tscn', terrain: 'Terrain', vegetation: 'Terrain/Vegetation',
  flowers: [32, 32], erase: [12, 12], tint: [40, 40], wet: [24, 40], hole: [45, 28], cut: [14, 50], raise: [50, 14],
}

/** Runs the layers smoke in "keep" mode on terrain/terrain.tscn after `edit` changed the unpacked export. */
async function keepCheck(label: string, edit: (dir: string) => Promise<void>, paint: boolean): Promise<{ plants: unknown[] }> {
  const dir = test.info().outputPath(label)
  await extractZip(await editableTerrainZip(plantedTerrain()), dir)
  await edit(dir)
  await copyFile('tests/fixtures/godot/terrain_layers_smoke.gd', join(dir, 'terrain_layers_smoke.gd'))
  await writeFile(join(dir, 'layers_expect.json'), JSON.stringify({ mode: 'keep', scene: 'res://terrain/terrain.tscn', terrain: '.', vegetation: 'Vegetation', paint, flowers: [32, 32] }))
  await importProject(dir, label)
  await runScript(dir, 'terrain_layers_smoke.gd', 'Terrain layers smoke', label)
  return JSON.parse(await readFile(join(dir, 'terrain', 'terrain.project.json'), 'utf8')).paint
}

async function editProject(dir: string, change: (plants: unknown[]) => unknown[]): Promise<void> {
  const path = join(dir, 'terrain', 'terrain.project.json')
  const project = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...project, paint: { ...project.paint, plants: change(project.paint.plants) } }))
}

test('an editable export always ships the tint and wetness maps and vegetation.gd, and lists the plants it shows', async () => {
  const t = { ...withPaint({ ...generateTerrain('Bare', 33), span: 48 }) }
  const zip = await editableTerrainZip(t)
  for (const name of ['terrain/tint.png', 'terrain/wetness.png', 'terrain/vegetation.gd', 'addons/spritebook_terrain/terrain_plants.gd',
    'addons/spritebook_terrain/terrain_paint.gd', 'addons/spritebook_terrain/terrain_ground.gd']) expect(zip.file(name), name).not.toBeNull()
  const scene = await zip.file('terrain/terrain.tscn')!.async('string')
  expect(scene).toMatch(/\[node name="Vegetation" type="Node3D" parent="\."\]\nscript = ExtResource\("\d+"\)\nmetadata\/spritebook_plant_list = true/)
  // A plain export of the same terrain keeps its maps to what is painted, and its vegetation is not stamped.
  const plain = await JSZip.loadAsync(await (await terrainGodotProject(t, 0)).blob.arrayBuffer())
  expect(plain.file('terrain/tint.png')).toBeNull()
  expect(plain.file('terrain/vegetation.gd')).toBeNull()
  expect(await plain.file('terrain/terrain.tscn')!.async('string')).not.toContain('spritebook_plant_list')
  // An editable world lists exactly the vegetation it shows (the add-on rebuilds the Vegetation node from it).
  const world = generateWorld({ seed: 'Layer world', side: 65, span: 192, density: 70 })
  const worldZip = await JSZip.loadAsync(await (await worldProject(world, { addon: await readAddon('terrain') })).arrayBuffer())
  const project = readProject(await worldZip.file('world/terrain.project.json')!.async('string'))
  const shown = plantsFromVegetation(world.vegetation, world.terrain.span)
  expect(project.paint!.plants).toHaveLength(shown.length)
  project.paint!.plants.forEach((p, i) => {
    expect(p.kind).toBe(shown[i].kind)
    expect(p.u).toBeCloseTo(shown[i].u, 4)
  })
  expect(worldZip.file('world/wetness.png')).not.toBeNull()
})

test('Godot: the add-on paints and erases plants, tint, wetness, holes and regions, re-grounds and saves the lowest format', async () => {
  test.skip(!hasGodot(), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const t = plantedTerrain()
  const dir = test.info().outputPath('terrain-layers')
  await extractZip(await editableTerrainZip(t), dir)
  await copyFile('tests/fixtures/godot/terrain_layers_smoke.gd', join(dir, 'terrain_layers_smoke.gd'))
  await writeFile(join(dir, 'layers_expect.json'), JSON.stringify(EXPECT))
  await importProject(dir, 'terrain layers')
  await runScript(dir, 'terrain_layers_smoke.gd', 'Terrain layers smoke', 'terrain layers')
  const result = JSON.parse(await readFile(join(dir, 'layers_result.json'), 'utf8')) as { tint: number; wet: number; hole: number; counts: number[] }
  // The file the add-on wrote opens in the web Terrain Editor with the edited values, as version 4 (flowers).
  const text = await readFile(join(dir, 'terrain', 'terrain.project.json'), 'utf8')
  expect(JSON.parse(text).format).toBe(ASSET_TERRAIN_FORMAT)
  const saved = readProject(text)
  const paint = saved.paint!
  expect(paint.tint[result.tint * 4 + 3]).toBeGreaterThan(200)
  expect(paint.tint[result.tint * 4]).toBeGreaterThan(200)
  expect(paint.wetness[result.wet]).toBeGreaterThan(200)
  expect(paint.holes[result.hole]).toBe(1)
  expect(paint.regions.map(r => r.name)).toEqual(['Camp East'])
  const counts = ['conifer', 'broadleaf', 'shrub', 'rock', 'flower'].map(kind => paint.plants.filter(p => p.kind === kind).length)
  expect(counts).toEqual(result.counts)
  expect(counts[4]).toBeGreaterThan(0)
  expect(counts[1]).toBeLessThan(t.paint.plants.filter(p => p.kind === 'broadleaf').length)
  expect(saved.heights.every((h, i) => Math.abs(h - t.heights[i]) < 1e-5), 'restoring the sculpt left the heights as exported').toBe(true)
})

test('Godot: vegetation the project file does not list survives opening and saving, and painting only adds', async () => {
  test.skip(!hasGodot(), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(4 * GODOT_TIMEOUT_MS)
  // A vegetation node made from the plant list whose file now lists no plants keeps its instances.
  const empty = await keepCheck('keep-empty-list', dir => editProject(dir, () => []), false)
  expect(empty.plants).toEqual([])
  // Vegetation the export did not make from the list (no stamp) is never rebuilt: half the plants listed, flowers added.
  const total = plantedTerrain().paint.plants.length
  const half = await keepCheck('keep-unstamped', async dir => {
    await editProject(dir, plants => plants.slice(0, Math.floor(plants.length / 2)))
    const scene = join(dir, 'terrain', 'terrain.tscn')
    const text = await readFile(scene, 'utf8')
    expect(text).toContain('metadata/spritebook_plant_list = true')
    await writeFile(scene, text.replace('metadata/spritebook_plant_list = true\n', ''))
  }, true)
  const kinds = (half.plants as number[][]).map(p => p[0])
  expect(kinds.filter(k => k !== 4)).toHaveLength(Math.floor(total / 2))
  expect(kinds.filter(k => k === 4).length).toBeGreaterThan(0)
})

test('Godot editor: the plant, tint, hole and region tools take viewport strokes, undo and save the scene', async () => {
  test.skip(!hasGodot(), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const dir = test.info().outputPath('terrain-layers-editor')
  await extractZip(await editableTerrainZip(plantedTerrain()), dir)
  await runEditorSelftest(dir, { task: 'terrain_layers', scene: 'res://main.tscn', terrain: 'Terrain' }, 'terrain layers editor')
  const saved = readProject(await readFile(join(dir, 'terrain', 'terrain.project.json'), 'utf8'))
  expect(saved.paint!.regions.map(r => r.name)).toEqual(['Pass North'])
  expect(saved.paint!.plants.some(p => p.kind === 'flower')).toBe(true)
  expect(saved.paint!.tint.some((v, i) => i % 4 === 3 && v > 150)).toBe(true)
  expect(saved.paint!.holes.some(h => h === 1)).toBe(true)
})

test('Godot: an editable world keeps its exported vegetation, and sites, roads and plants follow the sculpted ground', async () => {
  test.skip(!hasGodot(), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const world = generateWorld({ seed: 'Layer world', side: 65, span: 192, density: 70 })
  expect(world.roads.length).toBeGreaterThan(0)
  const zip = await JSZip.loadAsync(await (await worldProject(world, { addon: await readAddon('terrain') })).arrayBuffer())
  const dir = test.info().outputPath('world-layers')
  await extractZip(zip, dir)
  await copyFile('tests/fixtures/godot/terrain_layers_smoke.gd', join(dir, 'terrain_layers_smoke.gd'))
  await writeFile(join(dir, 'layers_expect.json'), JSON.stringify({ mode: 'world', scene: 'res://world/world.tscn', terrain: 'Terrain', vegetation: 'Vegetation' }))
  await importProject(dir, 'world layers')
  await runScript(dir, 'terrain_layers_smoke.gd', 'Terrain layers smoke', 'world layers')
})
