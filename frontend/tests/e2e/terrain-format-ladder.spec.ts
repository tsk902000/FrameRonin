// One version ladder for Terrain Editor projects (frameronin-terrain-1 to -5): -4 adds flowers and plant assets, -5 adds
// 17 to 32 material slots on top of everything -4 holds. The writer picks the lowest version that holds a project; the
// web reader and the Godot Terrain add-on both apply the limits of the file's own version. Also: an editable (add-on)
// world export is one terrain and never region-tiled, and the World Generator says so. Godot runs need FRAMERONIN_GODOT.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { GODOT_ADDON_DIRS, type GodotAddonFiles } from '../../src/lib/godotAddons'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { makePlantAsset, type PlantAssets } from '../../src/lib/plantAssets'
import { generateTerrain, readProject, withPaint, type Terrain } from '../../src/lib/terrain'
import { addSlot, LEGACY_MAX_SLOTS, MAX_SLOTS, type TerrainPaint } from '../../src/lib/terrainPaint'
import type { PlantInstance } from '../../src/lib/terrainPlants'
import {
  ASSET_TERRAIN_FORMAT, FORMAT_RULES, LEGACY_TERRAIN_FORMAT, MAX_PROJECT_BYTES, MAX_WIDE_PROJECT_BYTES, PAINT_TERRAIN_FORMAT, TERRAIN_FORMAT,
  terrainFormat, terrainProjectJson, WIDE_TERRAIN_FORMAT,
} from '../../src/lib/terrainProject'
import { worldRegionPlan, writeGodotWorld } from '../../src/lib/worldGodotExport'
import { worldScene } from '../../src/lib/worldGodotScene'
import { encodePng } from '../../src/lib/worldRasters'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/
const hasGodot = () => Boolean(GODOT) && existsSync(GODOT)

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

async function terrainAddon(): Promise<GodotAddonFiles> {
  const dir = join('src/lib/godotAddons', GODOT_ADDON_DIRS.terrain)
  return Object.fromEntries(await Promise.all((await readdir(dir)).map(async name => [name, await readFile(join(dir, name), 'utf8')] as const)))
}

// ---------- fixtures: one file per rung of the ladder ----------

const plant = (kind: PlantInstance['kind'], u: number): PlantInstance => ({ kind, u, v: 0.5, scale: 1, rotation: 0.25 })

function spriteAsset(): PlantAssets {
  const png = encodePng(8, 8, 6, 8, new Uint8Array(8 * 8 * 4).fill(180))
  return { flower: makePlantAsset('flower', 'sprite', 'flower.png', png) }
}

function widened(paint: TerrainPaint, count: number): TerrainPaint {
  let out = paint
  while (out.slots.length < count) out = addSlot(out, `Material ${out.slots.length + 1}`)
  return out
}

/** A 33 x 33 painted terrain with the given slot count, plants and plant assets. */
function terrainWith(slots: number, plants: PlantInstance[], plantAssets?: PlantAssets): Terrain & { paint: TerrainPaint } {
  const base = withPaint({ ...generateTerrain('Ladder', 33), span: 64, relief: 12 })
  const paint = widened(base.paint, slots)
  const material = paint.material.map((_, i) => (i * 7) % slots)
  return { ...base, paint: { ...paint, material, plants }, ...(plantAssets ? { plantAssets } : {}) }
}

const PLANTS_3 = [plant('conifer', 0.2), plant('rock', 0.4)]
const PLANTS_4 = [...PLANTS_3, plant('flower', 0.6)]

interface LadderFile { name: string; text: string; format: string; slots: number; plants: number; assets: boolean }

/** Valid files of every version: name, JSON text, and what a reader must find in it. */
function validFiles(): LadderFile[] {
  const v3 = terrainWith(8, PLANTS_3)
  const v3Doc = JSON.parse(terrainProjectJson(v3))
  const v1 = { format: LEGACY_TERRAIN_FORMAT, side: v3.side, seed: v3.seed, span: v3.span, relief: v3.relief, heights: Array.from(v3.heights) }
  const v2 = { ...v3Doc, format: PAINT_TERRAIN_FORMAT, paint: { ...v3Doc.paint, plants: undefined } }
  return [
    { name: 'v1', text: JSON.stringify(v1), format: LEGACY_TERRAIN_FORMAT, slots: 0, plants: 0, assets: false },
    { name: 'v2', text: JSON.stringify(v2), format: PAINT_TERRAIN_FORMAT, slots: 8, plants: 0, assets: false },
    { name: 'v3', text: terrainProjectJson(v3), format: TERRAIN_FORMAT, slots: 8, plants: 2, assets: false },
    { name: 'v4_flowers', text: terrainProjectJson(terrainWith(LEGACY_MAX_SLOTS, PLANTS_4)), format: ASSET_TERRAIN_FORMAT, slots: 16, plants: 3, assets: false },
    { name: 'v4_assets', text: terrainProjectJson(terrainWith(12, PLANTS_3, spriteAsset())), format: ASSET_TERRAIN_FORMAT, slots: 12, plants: 2, assets: true },
    { name: 'v5_wide', text: terrainProjectJson(terrainWith(20, PLANTS_3)), format: WIDE_TERRAIN_FORMAT, slots: 20, plants: 2, assets: false },
    { name: 'v5_wide_flowers', text: terrainProjectJson(terrainWith(MAX_SLOTS, PLANTS_4, spriteAsset())), format: WIDE_TERRAIN_FORMAT, slots: 32, plants: 3, assets: true },
  ]
}

/** Files that break the slot limit of the version they claim (both readers refuse them). */
function slotViolations(): { name: string; text: string; limit: number }[] {
  const wide = JSON.parse(terrainProjectJson(terrainWith(20, PLANTS_3)))
  const full = JSON.parse(terrainProjectJson(terrainWith(MAX_SLOTS, PLANTS_3)))
  const extra = { ...full, paint: { ...full.paint, slots: [...full.paint.slots, { ...full.paint.slots[0], name: 'Slot 33' }] } }
  return [
    { name: 'v3_wide', text: JSON.stringify({ ...wide, format: TERRAIN_FORMAT }), limit: LEGACY_MAX_SLOTS },
    { name: 'v4_wide', text: JSON.stringify({ ...wide, format: ASSET_TERRAIN_FORMAT }), limit: LEGACY_MAX_SLOTS },
    { name: 'v5_33', text: JSON.stringify(extra), limit: MAX_SLOTS },
  ]
}

// ---------- the web reader ----------

test('the writer picks the lowest version: 3 plain, 4 with flowers or plant assets, 5 above 16 slots with or without them', () => {
  expect([...FORMAT_RULES.keys()]).toEqual(['frameronin-terrain-1', 'frameronin-terrain-2', 'frameronin-terrain-3', 'frameronin-terrain-4', 'frameronin-terrain-5'])
  expect(terrainFormat(terrainWith(LEGACY_MAX_SLOTS, PLANTS_3))).toBe(TERRAIN_FORMAT)
  expect(terrainFormat(terrainWith(8, PLANTS_4))).toBe(ASSET_TERRAIN_FORMAT)
  expect(terrainFormat(terrainWith(8, [], spriteAsset()))).toBe(ASSET_TERRAIN_FORMAT)
  expect(terrainFormat(terrainWith(LEGACY_MAX_SLOTS + 1, []))).toBe(WIDE_TERRAIN_FORMAT)
  expect(terrainFormat(terrainWith(MAX_SLOTS, PLANTS_4, spriteAsset()))).toBe(WIDE_TERRAIN_FORMAT)
  expect(FORMAT_RULES.get(ASSET_TERRAIN_FORMAT)).toEqual({ slots: 16, plantKinds: 5, assets: true, bytes: MAX_PROJECT_BYTES })
  expect(FORMAT_RULES.get(WIDE_TERRAIN_FORMAT)).toEqual({ slots: 32, plantKinds: 5, assets: true, bytes: MAX_WIDE_PROJECT_BYTES })
  // A wide project with flowers and a plant asset round-trips exactly.
  const wide = terrainWith(MAX_SLOTS, PLANTS_4, spriteAsset())
  expect(readProject(terrainProjectJson(wide))).toEqual(wide)
})

test('the web reader loads every version with the limits of its own version', () => {
  const valid = validFiles()
  for (const file of valid) {
    expect(JSON.parse(file.text).format, file.name).toBe(file.format)
    const t = readProject(file.text)
    expect(t.paint?.slots.length ?? 0, file.name).toBe(file.slots)
    expect(t.paint?.plants.length ?? 0, file.name).toBe(file.plants)
    expect(Boolean(t.plantAssets?.flower), file.name).toBe(file.assets)
  }
  for (const file of slotViolations()) expect(() => readProject(file.text), file.name).toThrow(/slot or region count/)
  // Flowers (plant kind 4) and plant assets came with version 4: a version 3 file cannot hold a flower, and a plant
  // asset block in it is not read.
  const flowered = JSON.parse(terrainProjectJson(terrainWith(8, PLANTS_4, spriteAsset())))
  expect(() => readProject(JSON.stringify({ ...flowered, format: TERRAIN_FORMAT })), 'a flower in a version 3 file').toThrow(/plant/)
  const assetsIn3 = { ...flowered, format: TERRAIN_FORMAT, paint: { ...flowered.paint, plants: flowered.paint.plants.slice(0, 2) } }
  expect(readProject(JSON.stringify(assetsIn3)).plantAssets).toBeUndefined()
  expect(() => readProject(JSON.stringify({ ...flowered, format: 'frameronin-terrain-6' }))).toThrow('Invalid terrain project')
  // File size: versions 1 to 4 end at MAX_PROJECT_BYTES, version 5 at MAX_WIDE_PROJECT_BYTES.
  const pad = 'x'.repeat(MAX_PROJECT_BYTES)
  const small = JSON.parse(valid[2].text), wide = JSON.parse(valid[5].text)
  expect(() => readProject(JSON.stringify({ ...small, pad })), 'a version 3 file over 100 MB').toThrow('Project too large')
  expect(readProject(JSON.stringify({ ...wide, pad })).paint!.slots, 'a version 5 file of the same size').toHaveLength(20)
  expect(() => readProject('x'.repeat(MAX_WIDE_PROJECT_BYTES + 1))).toThrow('Project too large')
})

// ---------- the Godot Terrain add-on reader ----------

const LADDER_GD = `extends SceneTree
## Reads every ladder file with the Terrain add-on's terrain_file.gd, writes the valid ones back with one changed
## height and material sample, and checks the per-version size limits on parsed documents.
const TerrainFile := preload("res://addons/frameronin_terrain/terrain_file.gd")

func _initialize() -> void:
	var names: Array = JSON.parse_string(FileAccess.get_file_as_string("res://ladder/names.json"))
	var rows := []
	for name in names:
		var state := TerrainFile.read("res://ladder/%s.json" % name)
		var row := {"name": name}
		if state.has("error"):
			row["error"] = str(state["error"])
		else:
			var slots: int = (state["slot_names"] as PackedStringArray).size()
			var heights: PackedFloat32Array = state["heights"]
			var materials: PackedByteArray = state["materials"]
			row["side"] = state["side"]
			row["slots"] = slots
			row["materials"] = materials.size()
			heights[0] = 0.5
			if not materials.is_empty():
				materials[0] = slots - 1
			row["written"] = TerrainFile.write("res://ladder/%s.saved.json" % name, TerrainFile.updated(state["doc"], heights, materials)) == OK
		rows.append(row)
	var sizes := {}
	for name in ["v3", "v5_wide"]:
		var doc: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://ladder/%s.json" % name))
		for size in [100000000, 100000001, 140000000, 140000001]:
			sizes["%s@%d" % [name, size]] = not TerrainFile.parse(doc, size).has("error")
	print("LADDER " + JSON.stringify({"rows": rows, "sizes": sizes}))
	quit(0)
`

test('the Godot Terrain add-on reads every version with the same limits and writes each back in its own version', async () => {
  test.setTimeout(5 * 60_000)
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = test.info().outputPath('godot-ladder')
  const addonDir = join(dir, 'addons', GODOT_ADDON_DIRS.terrain)
  await mkdir(addonDir, { recursive: true })
  for (const [name, body] of Object.entries(await terrainAddon())) await writeFile(join(addonDir, name), body)
  const valid = validFiles(), invalid = slotViolations()
  await mkdir(join(dir, 'ladder'), { recursive: true })
  for (const file of [...valid, ...invalid]) await writeFile(join(dir, 'ladder', file.name + '.json'), file.text)
  await writeFile(join(dir, 'ladder', 'unknown.json'), JSON.stringify({ ...JSON.parse(valid[2].text), format: 'frameronin-terrain-6' }))
  await writeFile(join(dir, 'ladder', 'names.json'), JSON.stringify([...valid, ...invalid].map(f => f.name).concat('unknown')))
  await writeFile(join(dir, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Ladder"\n')
  await writeFile(join(dir, 'ladder_check.gd'), LADDER_GD)
  const run = await runGodot(['--headless', '--path', dir, '--script', 'res://ladder_check.gd'])
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  const line = run.output.split('\n').find(l => l.startsWith('LADDER '))
  expect(line, run.output).toBeTruthy()
  const report = JSON.parse(line!.slice('LADDER '.length)) as { rows: Record<string, unknown>[]; sizes: Record<string, boolean> }
  const row = (name: string) => report.rows.find(r => r.name === name)!
  for (const file of valid) {
    expect(row(file.name), file.name).toMatchObject({ side: 33, slots: file.slots, materials: file.slots ? 33 * 33 : 0, written: true })
    // What the add-on wrote keeps its version, plants and plant assets, and the web reader opens it.
    const saved = await readFile(join(dir, 'ladder', file.name + '.saved.json'), 'utf8')
    expect(JSON.parse(saved).format, file.name).toBe(file.format)
    const back = readProject(saved)
    expect(back.heights[0], file.name).toBeCloseTo(0.5, 6)
    expect(back.paint?.slots.length ?? 0, file.name).toBe(file.slots)
    if (file.slots) expect(back.paint!.material[0], file.name).toBe(file.slots - 1)
    expect(back.paint?.plants.length ?? 0, file.name).toBe(file.plants)
    expect(Boolean(back.plantAssets?.flower), file.name).toBe(file.assets)
  }
  for (const file of invalid) expect(String(row(file.name).error), file.name).toContain(`1 to ${file.limit} material slots`)
  expect(String(row('unknown').error)).toContain('Not a FrameRonin terrain project')
  expect(report.sizes).toEqual({
    'v3@100000000': true, 'v3@100000001': false, 'v3@140000000': false, 'v3@140000001': false,
    'v5_wide@100000000': true, 'v5_wide@100000001': true, 'v5_wide@140000000': true, 'v5_wide@140000001': false,
  })
})

// ---------- editable (add-on) worlds are one terrain ----------

test('an editable world export is one terrain even when its settings would tile it, and runs in Godot', async () => {
  test.setTimeout(8 * 60_000)
  const world = generateWorld({ seed: 'Editable ridge', side: 65, span: 384, heightmapSize: 2048, density: 40, regionTiles: 4 })
  expect(worldRegionPlan(world), 'the plain export tiles this world').toMatchObject({ count: 4, detail: true })
  expect(worldRegionPlan(world, true), 'the editable export does not').toBeNull()
  expect(() => worldScene(world, { water: false, roads: false, editable: true, regions: { detail: true } })).toThrow('cannot be region-tiled')
  const addon = await terrainAddon()
  expect(await writeGodotWorld(new JSZip(), world, { addon })).toBeNull()
  const zip = await JSZip.loadAsync(await (await worldProject(world, { addon })).arrayBuffer())
  const text = (name: string) => zip.file(name)!.async('string')
  expect(Object.keys(zip.files).some(name => name.startsWith('world/regions/'))).toBe(false)
  const scene = await text('world/world.tscn')
  expect(scene).toContain('res://addons/frameronin_terrain/terrain_node.gd')
  expect(scene).not.toContain('terrain_regions.gd')
  expect(await text('overview.tscn')).not.toContain('load_all')
  expect(await text('world/README.txt')).toContain('editable FrameRoninTerrain; one mesh, never region-tiled')
  const project = readProject(await text('world/terrain.project.json'))
  expect(project.paint!.slots).toHaveLength(12)
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = test.info().outputPath('godot-editable-untiled')
  await extractZip(zip, dir)
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'import').not.toMatch(GODOT_ERRORS)
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '120'])
  expect(run.output, 'main scene').not.toMatch(GODOT_ERRORS)
  expect(run.code, run.output).toBe(0)
})

async function openWorldGenerator(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByText('World Generator DLC', { exact: true }).click()
}

test('the World Generator turns Terrain regions off, with a notice, while the editor add-on is included', async ({ page }) => {
  await openWorldGenerator(page)
  const regions = page.getByLabel('Terrain regions')
  const plan = page.getByTestId('region-plan')
  await regions.selectOption('4')
  await expect(plan).toContainText('4 × 4 regions')
  await page.getByText('Include Godot editor add-on (sculpt and paint in Godot)').click()
  await expect(regions).toBeDisabled()
  await expect(page.getByTestId('region-addon')).toContainText('Terrain regions is off for this export')
  await expect(plan).toContainText('The terrain exports as one mesh')
  await page.getByText('Include Godot editor add-on (sculpt and paint in Godot)').click()
  await expect(regions).toBeEnabled()
  await expect(page.getByTestId('region-addon')).toHaveCount(0)
  await expect(plan).toContainText('4 × 4 regions')
})
