// Run-time terrain edits in Godot exports: plants follow set_height, deform and flatten (crowns, trunks, detail levels
// and trunk collision), save_edits() writes the edited terrain as a project in the lowest format to user:// (res://
// only from the editor build or with allow_res_save, unsafe paths refused), and restore_saved loads it back.
// The written file is read with the web Terrain Editor's reader. Needs SPRITEBOOK_GODOT for the Godot part.
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'
import { generateTerrain, readProject, withPaint, type Terrain } from '../../src/lib/terrain'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import type { TerrainPaint } from '../../src/lib/terrainPaint'
import { paintPlants, type PlantInstance } from '../../src/lib/terrainPlants'
import { TERRAIN_FORMAT } from '../../src/lib/terrainProject'
import { TERRAIN_DATA_GD } from '../../src/lib/worldGodotScripts'
import { terrainLayersScript } from '../../src/lib/terrainGodotScripts'
import { extractZip, GODOT_TIMEOUT_MS, hasGodot, importProject, runScript, seeded } from './godotTerrainKit'

const SPAN = 96
const SIDE = 65

function plantedTerrain(): Terrain & { paint: TerrainPaint } {
  const base = withPaint({ ...generateTerrain('Runtime save', SIDE), span: SPAN })
  const random = seeded(41)
  let plants: PlantInstance[] = []
  plants = paintPlants(plants, { side: SIDE, span: SPAN }, 20, 20, 6, { kind: 'broadleaf', density: 2, erase: false }, random)
  plants = paintPlants(plants, { side: SIDE, span: SPAN }, 44, 44, 5, { kind: 'rock', density: 3, erase: false }, random)
  return { ...base, paint: { ...base.paint, plants } }
}

test('terrain_data.gd and terrain_layers.gd carry the save API, path checks and plant re-grounding', () => {
  for (const api of ['func save_edits(path := "") -> Error:', 'func check_save_path(path: String) -> Error:', 'static func saved_format(doc: Dictionary) -> String:',
    '@export var restore_saved := false', '@export var allow_res_save := false', 'func _reground_plants(rect: Rect2i) -> void:', 'signal edits_saved(path: String)']) {
    expect(TERRAIN_DATA_GD, api).toContain(api)
  }
  const layers = terrainLayersScript('world')
  for (const api of ['func _saved_doc() -> Dictionary:', 'func _restore_layers(layer_side: int) -> void:']) expect(layers, api).toContain(api)
  // The saved copy goes to user:// unless the game asks for another path.
  expect(TERRAIN_DATA_GD).toContain('var save_path := "user://spritebook/terrain.project.json"')
})

test('Godot: plants follow run-time deform, save_edits writes a readable project, restore_saved loads it', async () => {
  test.skip(!hasGodot(), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const t = plantedTerrain()
  const tree = t.paint.plants.find(p => p.kind === 'broadleaf')!
  const { blob } = await terrainGodotProject(t, 0)
  const dir = test.info().outputPath('terrain-save')
  await extractZip(await JSZip.loadAsync(await blob.arrayBuffer()), dir)
  await copyFile('tests/fixtures/godot/terrain_save_smoke.gd', join(dir, 'terrain_save_smoke.gd'))
  const local = (gx: number, gz: number) => [gx / (SIDE - 1) * SPAN - SPAN / 2, gz / (SIDE - 1) * SPAN - SPAN / 2]
  await writeFile(join(dir, 'save_expect.json'), JSON.stringify({
    scene: 'res://main.tscn', data: 'Terrain/TerrainData', vegetation: 'Terrain/Vegetation',
    tree: [(tree.u - 0.5) * SPAN, (tree.v - 0.5) * SPAN], paint: local(48, 16), hole: local(16, 48), slot: 2, format: TERRAIN_FORMAT,
  }))
  await importProject(dir, 'terrain save')
  await runScript(dir, 'terrain_save_smoke.gd', 'Terrain save smoke', 'terrain save')
  const result = JSON.parse(await readFile(join(dir, 'save_result.json'), 'utf8')) as { cell: number; height: number; paint_cell: number; hole_cell: number }
  // What the game wrote to res:// opens in the web Terrain Editor with the run-time edits.
  const text = await readFile(join(dir, 'terrain', 'runtime.project.json'), 'utf8')
  expect(JSON.parse(text).format).toBe(TERRAIN_FORMAT)
  const saved = readProject(text)
  expect(saved.heights[result.cell]).toBeCloseTo(result.height, 5)
  expect(saved.heights[result.cell]).toBeGreaterThan(t.heights[result.cell])
  expect(saved.paint!.material[result.paint_cell]).toBe(2)
  expect(saved.paint!.holes[result.hole_cell]).toBe(1)
  expect(saved.paint!.plants).toHaveLength(t.paint.plants.length)
})
