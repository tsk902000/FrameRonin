// Large-terrain production export: 32 material slots (format 5 projects, a control map Texture2DArray, the Terrain
// add-on and Wuxia version 3), the 12-slot biome material library of the World Generator, and region-tiled world
// output (per-region GLB with LOD levels and skirts, HeightMapShape3D chunks, far meshes and a streaming loader) on the
// generator or the 513/1025 detail grid with memory guards. Godot runs need FRAMERONIN_GODOT (a Godot 4 console binary).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { NodeIO } from '@gltf-transform/core'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { GODOT_ADDON_DIRS, type GodotAddonFiles } from '../../src/lib/godotAddons'
import { defaultWorld, generateWorld, readWorldOptions, readWorldRecipe, worldProject, worldRecipeJson } from '../../src/lib/godotWorld'
import { generateTerrain, readProject, withPaint, type Terrain } from '../../src/lib/terrain'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import { addSlot, LEGACY_MAX_SLOTS, MAX_SLOTS, removeLastSlot, type TerrainPaint } from '../../src/lib/terrainPaint'
import { ASSET_TERRAIN_FORMAT, TERRAIN_FORMAT, terrainProjectJson, WIDE_TERRAIN_FORMAT } from '../../src/lib/terrainProject'
import {
  CONTROL_ARRAY_FILE, controlMapsFromMaterials, MAX_SPLAT_SAMPLERS, nameSeed, noiseTexture, splatShader, textureBudget, usesControlArray, writeSplat,
} from '../../src/lib/terrainSplat'
import { worldRegionPlan } from '../../src/lib/worldGodotExport'
import { strongestSlots, WORLD_SLOTS, worldControlMaps } from '../../src/lib/worldMaterials'
import { finishRefinement, startRefinement } from '../../src/lib/worldRefine'
import { patchesGLB, regionPatch, skirtDepth, type PatchMesh } from '../../src/lib/worldRegionMesh'
import {
  assertRegionMemory, MAX_REGION_EXPORT_MB, planRegions, REGION_LOD_STEPS, RegionMemoryError, regionMemoryLimit, regionPlanForOptions,
} from '../../src/lib/worldRegionPlan'
import { regionGrid } from '../../src/lib/worldRegions'
import { ROAD_MAIN, ROAD_TRAIL, WATER_RIVER, WATER_SEA, type GeneratedWorld } from '../../src/lib/worldTypes'
import { defaultWuxiaProject, readWuxiaProject, withRefinedTerrain, wuxiaProjectJson } from '../../src/lib/wuxiaProject'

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
      pixels[i] = (value + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]) & 255
    }
  }
  return { width, height, pixels }
}

/** Grows a paint block to `count` slots (new slots named "Material n"). */
function widened(paint: TerrainPaint, count: number): TerrainPaint {
  let out = paint
  while (out.slots.length < count) out = addSlot(out, `Material ${out.slots.length + 1}`)
  return out
}

/** A 33 × 33 terrain with 32 slots: every column band paints another slot; tint, wetness and three textured slots. */
function wideTerrain(): Terrain & { paint: TerrainPaint } {
  const base = withPaint({ ...generateTerrain('Wide slots', 33), span: 64, relief: 10 })
  const paint = widened(base.paint, MAX_SLOTS)
  const material = paint.material.map((_, i) => Math.min(MAX_SLOTS - 1, Math.floor((i % 33) * MAX_SLOTS / 33)))
  const tint = paint.tint.slice(), wetness = paint.wetness.slice()
  tint.set([200, 60, 40, 180], (5 * 33 + 5) * 4)
  wetness[20 * 33 + 20] = 200
  const texture = (s: number) => 'data:image/png;base64,' + Buffer.from(noiseTexture(paint.slots[s].color, nameSeed(paint.slots[s].name), 16)).toString('base64')
  const slots = paint.slots.map((slot, s) => [0, 17, 31].includes(s) ? { ...slot, texture: texture(s) } : slot)
  return { ...base, paint: { ...paint, slots, material, tint, wetness } }
}

const localXZ = (t: Pick<Terrain, 'side' | 'span'>, gx: number, gz: number) => ({ x: gx / (t.side - 1) * t.span - t.span / 2, z: gz / (t.side - 1) * t.span - t.span / 2 })

// ---------- 32 material slots ----------

test('projects hold up to 32 slots: format 5 above 16 slots, format 3 otherwise, and each format keeps its slot limit', () => {
  const wide = wideTerrain()
  expect(wide.paint.slots).toHaveLength(MAX_SLOTS)
  expect(addSlot(wide.paint, 'One too many'), 'the 33rd slot is refused').toBe(wide.paint)
  const saved = JSON.parse(terrainProjectJson(wide))
  expect(saved.format).toBe(WIDE_TERRAIN_FORMAT)
  expect(readProject(terrainProjectJson(wide))).toEqual(wide)
  expect(() => readProject(JSON.stringify({ ...saved, format: TERRAIN_FORMAT })), 'a format 3 file cannot claim 32 slots').toThrow(/slot or region count/)
  expect(() => readProject(JSON.stringify({ ...saved, format: ASSET_TERRAIN_FORMAT })), 'a format 4 file (flowers, plant assets) holds 16 slots at most').toThrow(/slot or region count/)
  let narrow = wide.paint
  while (narrow.slots.length > LEGACY_MAX_SLOTS) narrow = removeLastSlot(narrow)
  const back = { ...wide, paint: narrow }
  expect(JSON.parse(terrainProjectJson(back)).format, '16 slots stay readable by earlier builds').toBe(TERRAIN_FORMAT)
  expect(Math.max(...back.paint.material)).toBeLessThan(LEGACY_MAX_SLOTS)
  expect(readProject(terrainProjectJson(back))).toEqual(back)
})

test('Wuxia projects with a refined terrain of more than 16 slots save as version 3 (4 with pinned sites) and still validate the slot limit', () => {
  const base = defaultWuxiaProject('en', 'Wide town')
  const session = startRefinement(generateWorld(base.world))
  expect(session.terrain.paint.slots.map(s => s.name)).toEqual(WORLD_SLOTS.map(s => s.name))
  const terrain = { ...session.terrain, paint: widened(session.terrain.paint, 20) }
  const project = withRefinedTerrain(base, finishRefinement(session, terrain, base.world))
  const text = wuxiaProjectJson(project)
  // A refinement pins the town sites, which needs version 4 (world-refine-pins.spec.ts).
  expect(JSON.parse(text).version).toBe(4)
  expect(readWuxiaProject(text).terrain!.paint!.slots).toHaveLength(20)
  expect(() => readWuxiaProject(text.replace('"version": 4', '"version": 2'))).toThrow('Invalid Wuxia project: terrain')
  const unpinned = { ...project, terrain: { ...project.terrain!, sites: undefined } }
  expect(JSON.parse(wuxiaProjectJson(unpinned)).version).toBe(3)
  expect(readWuxiaProject(wuxiaProjectJson(unpinned)).terrain!.paint!.slots).toHaveLength(20)
  const narrow = withRefinedTerrain(base, finishRefinement(session, session.terrain, base.world))
  expect(JSON.parse(wuxiaProjectJson(narrow)).version).toBe(4)
  expect(JSON.parse(wuxiaProjectJson({ ...narrow, terrain: { ...narrow.terrain!, sites: undefined } })).version).toBe(2)
})

test('above 16 slots the splat material reads one control map array and stays within the sampler budget', async () => {
  const t = wideTerrain(), side = t.side
  const controls = controlMapsFromMaterials(t.paint.material, side, MAX_SLOTS)
  expect(controls).toHaveLength(8)
  expect([usesControlArray(16), usesControlArray(17)]).toEqual([false, true])
  expect(textureBudget(16, true, true)).toBe(1)
  expect(textureBudget(MAX_SLOTS, true, true)).toBe(MAX_SPLAT_SAMPLERS - 3)
  const slots = t.paint.slots.map(s => ({ name: s.name, color: s.color, tile: s.tile }))
  const slotArray = { size: 16, layers: slots.map((_, s) => s), png: new Uint8Array(0) }
  const shader = splatShader({ slots: slots.map(s => ({ ...s, texture: new Uint8Array(1) })), controls, tint: t.paint.tint, wetness: t.paint.wetness, slotArray })
  expect(shader).toContain('uniform sampler2DArray control_maps : hint_default_black, filter_linear, repeat_disable;')
  expect(shader).toContain('vec4 w7 = texture(control_maps, vec3(grid_uv, 7.0));')
  expect(shader).not.toContain('control_map_0')
  expect(shader.match(/uniform sampler2D(Array)? /g)).toHaveLength(4)
  const zip = new JSZip()
  writeSplat(zip, { dir: 'terrain', side, slots, controls, vertexColorMix: 0 })
  expect(zip.file('terrain/control.png')).toBeNull()
  const strip = decodeRgbaPng(Buffer.from(await zip.file(`terrain/${CONTROL_ARRAY_FILE}`)!.async('uint8array')))
  expect([strip.width, strip.height]).toEqual([side, side * 8])
  controls.forEach((map, k) => expect(Buffer.from(strip.pixels.subarray(k * map.length, (k + 1) * map.length)).equals(Buffer.from(map)), `layer ${k}`).toBe(true))
  const settings = await zip.file(`terrain/${CONTROL_ARRAY_FILE}.import`)!.async('string')
  for (const line of ['importer="2d_array_texture"', 'compress/mode=0', 'mipmaps/generate=false', 'slices/vertical=8']) expect(settings).toContain(line)
  const library = JSON.parse(await zip.file('terrain/materials/library.json')!.async('string'))
  expect(library.controlArray).toBe(CONTROL_ARRAY_FILE)
  expect(library.slots[21]).toMatchObject({ control: CONTROL_ARRAY_FILE, controlLayer: 5, channel: 'g' })
  expect(await zip.file('terrain/terrain_splat.tres')!.async('string')).toMatch(/type="CompressedTexture2DArray" path="res:\/\/terrain\/control_array\.png"/)
})

test('the Terrain Editor shows slots 17 to 32 in their own section and saves them as format 5', async ({ page }: { page: Page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Terrain Editor', { exact: true }).click()
  await page.getByRole('button', { name: 'Start material layers' }).click()
  const add = page.getByRole('button', { name: 'Add slot', exact: true })
  await expect(page.getByText('8 / 32 slots')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Slots 17–32' })).toHaveCount(0)
  for (let n = 8; n < MAX_SLOTS; n++) await add.click()
  await expect(page.getByText('32 / 32 slots')).toBeVisible()
  await expect(add).toBeDisabled()
  const extended = page.getByRole('region', { name: 'Slots 17–32' })
  await expect(extended.getByRole('group')).toHaveCount(16)
  await expect(extended).toContainText('format 5')
  await expect(extended.getByRole('group', { name: 'Slot 32' })).toBeVisible()
  await page.getByLabel('Brush', { exact: true }).selectOption('material')
  await page.getByLabel('Material slot').selectOption({ label: '25 · Material 25' })
  const relief = page.getByLabel('Terrain relief')
  const box = (await relief.boundingBox())!
  await relief.click({ position: { x: box.width / 2, y: box.height / 2 } })
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project', exact: true }).click()
  const saved = JSON.parse((await readFile((await (await pending).path())!)).toString())
  expect(saved.format).toBe(WIDE_TERRAIN_FORMAT)
  expect(saved.paint.slots).toHaveLength(MAX_SLOTS)
  expect(Buffer.from(saved.paint.material, 'base64').includes(24)).toBe(true)
})

/** The Terrain add-on reads a format 5 project, paints slot 26 into an editable control array and saves the strip. */
async function wideAddonCheck(t: Terrain & { paint: TerrainPaint }): Promise<void> {
  const sources = join('src/lib/godotAddons', GODOT_ADDON_DIRS.terrain)
  const addon: GodotAddonFiles = Object.fromEntries(await Promise.all((await readdir(sources)).map(async name => [name, await readFile(join(sources, name), 'utf8')] as const)))
  const { blob } = await terrainGodotProject(t, 0, undefined, { addon })
  const dir = test.info().outputPath('godot-wide-addon')
  await extractZip(await JSZip.loadAsync(await blob.arrayBuffer()), dir)
  await writeFile(join(dir, 'wide_addon.gd'), [
    'extends SceneTree', '', 'func _initialize() -> void:', '\t_run.call_deferred()', '', 'func _run() -> void:',
    '\tvar main: Node = (load("res://main.tscn") as PackedScene).instantiate()', '\troot.add_child(main)',
    '\tvar terrain := main.get_node("Terrain")', '\tvar wide: bool = terrain.has_paint() and terrain.slot_names.size() == 32 and terrain.uses_control_array()',
    '\tvar painted: bool = terrain.paint(Vector2(8, 8), 3.0, 25)', '\tterrain.end_stroke()',
    '\tvar live: Variant = terrain.get("_live_material")',
    '\tvar editable: bool = live is ShaderMaterial and (live as ShaderMaterial).get_shader_parameter("control_maps") is Texture2DArray',
    '\tvar saved: bool = terrain.save() == OK', '\tprint("Wide add-on: %s %s %s %s" % [wide, painted, editable, saved])', '\tquit(0)', '',
  ].join('\n'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'wide add-on import').not.toMatch(GODOT_ERRORS)
  const run = await runGodot(['--headless', '--path', dir, '--script', 'res://wide_addon.gd'])
  expect(run.output).toContain('Wide add-on: true true true true')
  expect(run.output).not.toMatch(GODOT_ERRORS)
  const saved = readProject(await readFile(join(dir, 'terrain', 'terrain.project.json'), 'utf8'))
  expect(saved.paint!.material[8 * t.side + 8]).toBe(25)
  const strip = decodeRgbaPng(await readFile(join(dir, 'terrain', CONTROL_ARRAY_FILE)))
  const maps = controlMapsFromMaterials(saved.paint!.material, t.side, MAX_SLOTS)
  expect(Buffer.from(strip.pixels).equals(Buffer.concat(maps.map(m => Buffer.from(m)))), 'the add-on saves the repainted control array').toBe(true)
}

test('a 32-slot terrain export imports exactly, repaints its control array at run time, and the Terrain add-on edits it', async () => {
  test.setTimeout(10 * 60_000)
  const t = wideTerrain()
  const { blob, summary } = await terrainGodotProject(t, 0, undefined, { weather: 'clear', waterLevel: 0 })
  expect(summary).toMatchObject({ slots: MAX_SLOTS, textures: 3, droppedTextures: 0, textureArray: false })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  expect(zip.file('terrain/control.png')).toBeNull()
  expect(await zip.file('terrain/README.txt')!.async('string')).toContain('control_array.png, a Texture2DArray')
  expect((await zip.file('terrain/terrain_splat.gdshader')!.async('string')).match(/uniform sampler2D(Array)? /g)!.length).toBeLessThanOrEqual(MAX_SPLAT_SAMPLERS)
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const maps = controlMapsFromMaterials(t.paint.material, t.side, MAX_SLOTS)
  const texel = (layer: number, x: number, z: number) => ({ layer, x, z, rgba: Array.from(maps[layer].subarray((z * t.side + x) * 4, (z * t.side + x) * 4 + 4)) })
  const at = (gx: number, gz: number) => localXZ(t, gx, gz)
  await runtimeSmoke(zip, test.info().outputPath('godot-wide-slots'), {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', environment: 'Environment', colliders: 0,
    control_layers: 8, control_texels: [texel(0, 1, 1), texel(3, 13, 7), texel(4, 17, 30), texel(7, 31, 2), texel(5, 21, 16)],
    nav: { from: at(8, 8), to: at(24, 20) }, deform: { ...at(16, 16), radius: 4, amount: 1.5 },
    paint: { ...at(12, 24), slot: 20, name: 'Material 21' }, hole: { ...at(24, 10), radius: 2 },
  }, 'Wide terrain')
  await wideAddonCheck(t)
})

// ---------- World Generator biome material library ----------

test('the World Generator material library has 12 slots chosen by biome, slope, water and roads', async () => {
  const world = generateWorld({ seed: 'Biome library', shape: 'island', climate: 'cold', side: 65, rivers: 80, density: 60 })
  const cells = world.biomes.length, maps = worldControlMaps(world)
  expect(maps).toHaveLength(3)
  for (let i = 0; i < cells; i += 7) expect(maps.reduce((sum, m) => sum + m[i * 4] + m[i * 4 + 1] + m[i * 4 + 2] + m[i * 4 + 3], 0)).toBe(255)
  const slot = strongestSlots(maps, cells), name = (i: number) => WORLD_SLOTS[slot[i]].name
  const cellsWhere = (keep: (i: number) => boolean) => Array.from({ length: cells }, (_, i) => i).filter(keep)
  const share = (list: number[], wanted: string) => {
    expect(list.length, wanted).toBeGreaterThan(0)
    return list.filter(i => name(i) === wanted).length / list.length
  }
  expect(share(cellsWhere(i => world.roadMask[i] === ROAD_MAIN || world.roadMask[i] === ROAD_TRAIL), 'Road')).toBeGreaterThan(0.95)
  expect(share(cellsWhere(i => world.water[i] === WATER_RIVER && !world.roadMask[i]), 'Riverbed')).toBeGreaterThan(0.95)
  expect(share(cellsWhere(i => world.water[i] === WATER_SEA), 'Seabed')).toBeGreaterThan(0.95)
  expect(new Set(slot).size).toBeGreaterThanOrEqual(6)
  const zip = await JSZip.loadAsync(await (await worldProject({ ...world, options: { ...world.options, regionTiles: 'off' } })).arrayBuffer())
  const library = JSON.parse(await zip.file('world/materials/library.json')!.async('string'))
  expect(library.slots.map((s: { name: string }) => s.name)).toEqual(WORLD_SLOTS.map(s => s.name))
  expect(library.slotArray).toBe('materials/slot_array.png')
  const shader = await zip.file('world/terrain_splat.gdshader')!.async('string')
  expect(shader.match(/uniform sampler2D(Array)? /g)).toHaveLength(4)
  for (const file of ['world/control.png', 'world/control2.png', 'world/control3.png', 'world/materials/slot_array.png.import']) expect(zip.file(file), file).not.toBeNull()
  const strip = decodeRgbaPng(Buffer.from(await zip.file('world/materials/slot_array.png')!.async('uint8array')))
  expect([strip.width, strip.height]).toEqual([128, 128 * 12])
  expect(await zip.file('world/README.txt')!.async('string')).toContain('control3.png scree, riverbed, seabed, road')
})

// ---------- region plan and memory guard ----------

test('region tiling turns on for large exports, picks the grid and the count, and refuses exports over the memory limit', () => {
  expect(regionPlanForOptions(defaultWorld), 'a default world stays one mesh').toBeNull()
  const at4096 = planRegions({ options: readWorldOptions({ heightmapSize: 4096 }), side: 129, detailSide: 1025 })
  expect(at4096).toMatchObject({ count: 16, cells: 64, side: 1025, detail: true })
  expect(at4096!.megabytes).toBeLessThan(MAX_REGION_EXPORT_MB)
  expect(planRegions({ options: readWorldOptions({ heightmapSize: 4096, regionDetail: false }), side: 129, detailSide: 1025 }),
    'without the detail grid a 1024 m world stays one mesh').toBeNull()
  expect(planRegions({ options: readWorldOptions({ heightmapSize: 2048 }), side: 129, detailSide: 513 }), 'refined (painted) worlds tile on the detail grid too')
    .toMatchObject({ count: 8, cells: 64, side: 513, detail: true })
  expect(regionPlanForOptions(readWorldOptions({ span: 1024, exportScale: 4, side: 129 }))).toMatchObject({ count: 2, cells: 64, side: 129, detail: false })
  expect(regionPlanForOptions(readWorldOptions({ side: 65, regionTiles: 16 })), 'at most 8 cells a region').toMatchObject({ count: 8, cells: 8 })
  expect(regionPlanForOptions(readWorldOptions({ span: 1024, exportScale: 16, regionTiles: 'off' }))).toBeNull()
  expect(regionMemoryLimit(2)).toBe(819)
  expect(regionMemoryLimit(undefined)).toBe(MAX_REGION_EXPORT_MB)
  expect(() => assertRegionMemory(at4096!, 64)).toThrow(RegionMemoryError)
  expect(() => assertRegionMemory(at4096!)).not.toThrow()
  expect(() => readWorldOptions({ regionTiles: 3 } as never)).toThrow('Invalid world parameters')
  expect(() => readWorldOptions({ regionDetail: 'yes' } as never)).toThrow('Invalid world parameters')
  const options = readWorldOptions({ regionTiles: 8, regionDetail: false })
  expect(readWorldRecipe(worldRecipeJson(options))).toEqual(options)
  const legacy = JSON.parse(worldRecipeJson(defaultWorld))
  delete legacy.options.regionTiles
  delete legacy.options.regionDetail
  expect(readWorldRecipe(JSON.stringify(legacy)), 'recipes from before region tiles keep one terrain mesh').toMatchObject({ regionTiles: 'off', regionDetail: true })
  expect(defaultWorld.regionTiles, 'new worlds tile large exports').toBe('auto')
})

test('a recipe saved before region tiles with a 4096 heightmap still exports one terrain.glb with Ground collision', async () => {
  const saved = JSON.parse(worldRecipeJson(readWorldOptions({ seed: 'Old recipe', side: 65, span: 256, heightmapSize: 4096 })))
  delete saved.options.regionTiles
  delete saved.options.regionDetail
  const options = readWorldRecipe(JSON.stringify(saved))
  const world = generateWorld(options)
  expect(worldRegionPlan(world), 'the layout the recipe was made with').toBeNull()
  expect(planRegions({ options: { ...options, regionTiles: 'auto' }, side: world.terrain.side, detailSide: world.detail!.side }),
    'auto would have tiled it').toMatchObject({ count: 16, detail: true })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  expect(zip.file('world/terrain.glb')).not.toBeNull()
  expect(Object.keys(zip.files).filter(name => name.startsWith('world/regions/'))).toEqual([])
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toContain('[node name="Terrain" parent="." instance=')
  expect(scene).toMatch(/\[node name="Shape" type="CollisionShape3D" parent="Ground"\][\s\S]*shape = SubResource\("GroundShape"\)/)
  expect(await zip.file('overview.tscn')!.async('string')).not.toContain('load_all')
})

/** Heights of the top (not skirt) vertices of a patch, keyed by x,z. */
function tops(mesh: PatchMesh, cells: number, step: number): Map<string, number> {
  const out = new Map<string, number>(), row = cells / step + 1
  for (let v = 0; v < row * row; v++) out.set(`${mesh.positions[v * 3].toFixed(3)},${mesh.positions[v * 3 + 2].toFixed(3)}`, mesh.positions[v * 3 + 1])
  return out
}

test('region meshes share their edges exactly, hang skirts deeper than any level gap, and write LOD GLBs', async () => {
  const world = generateWorld({ seed: 'Seam ridge', side: 65, span: 512, heightmapSize: 2048 })
  const plan = worldRegionPlan(world)!
  expect(plan).toMatchObject({ count: 8, cells: 64, side: 513, detail: true })
  const grid = regionGrid(world, plan), cells = plan.cells
  const a = tops(regionPatch(grid, cells, 2, 3, 1, 1), cells, 1)
  for (const [rx, rz] of [[3, 3], [2, 4]]) {
    const other = tops(regionPatch(grid, cells, rx, rz, 1, 1), cells, 1)
    const shared = [...a.keys()].filter(key => other.has(key))
    expect(shared, `edge with region ${rx},${rz}`).toHaveLength(cells + 1)
    for (const key of shared) expect(other.get(key)).toBe(a.get(key))
  }
  const skirt = skirtDepth(grid, cells, 2, 3, REGION_LOD_STEPS)
  const near = regionPatch(grid, cells, 2, 3, 1, skirt), far = regionPatch(grid, cells, 2, 3, 4, skirt)
  // Along the top edge the far level's straight segments stay within half the skirt of the full-resolution edge.
  const y = (mesh: PatchMesh, v: number) => mesh.positions[v * 3 + 1]
  for (let k = 0; k <= cells; k++) {
    const coarse = Math.floor(k / 4), t = (k % 4) / 4, line = y(far, coarse) * (1 - t) + y(far, Math.min(cells / 4, coarse + 1)) * t
    expect(Math.abs(y(near, k) - line)).toBeLessThanOrEqual(skirt / 2)
  }
  expect(y(near, (cells + 1) ** 2), 'the first skirt vertex hangs below the edge').toBeCloseTo(y(near, 0) - skirt, 4)
  const glb = await patchesGLB([{ name: 'LOD0', mesh: near }, { name: 'LOD1', mesh: regionPatch(grid, cells, 2, 3, 2, skirt) }])
  const doc = await new NodeIO().readBinary(glb!)
  expect(doc.getRoot().listNodes().map(n => n.getName())).toEqual(['LOD0', 'LOD1'])
  expect(doc.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('POSITION')!.getCount()).toBe(65 * 65 + 4 * 65)
})

// ---------- region-tiled world exports in Godot ----------

/** Mesh-grid samples (with heights) on region borders and inside regions, for the collision checks. */
/**
 * A point of the side × side grid, away from the map edge, at least `clear` metres from every plant, so a downward ray
 * meets only the ground. The scan runs from the first rows, or from the last ones with `fromEnd`.
 */
function clearPoint(world: GeneratedWorld, side: number, clear: number, fromEnd = false): { x: number; z: number } {
  const span = world.terrain.span, margin = side >> 3
  for (let k = margin; k < side - margin; k += 3) for (let gx = margin; gx < side - margin; gx += 3) {
    const p = localXZ({ side, span }, gx, fromEnd ? side - 1 - k : k)
    if (world.vegetation.every(v => Math.hypot(v.x - p.x, v.z - p.z) > clear)) return p
  }
  throw new Error('No point clear of plants')
}

function groundPoints(world: GeneratedWorld, side: number, heights: Float32Array, cells: number) {
  const { span, relief } = world.terrain
  return [[cells, cells], [cells, cells + 3], [cells * 2 - 5, cells], [cells + 7, cells * 2 - 9], [5, 6]].map(([gx, gz]) => ({
    ...localXZ({ side, span }, gx, gz), y: heights[gz * side + gx] * relief,
  }))
}

test('a region-tiled detail-grid world exports chunks with LOD meshes, collides seamlessly and follows edits in Godot', async () => {
  test.setTimeout(12 * 60_000)
  const world = generateWorld({ seed: 'Tiled ridge', side: 65, span: 384, heightmapSize: 2048, density: 60, regionTiles: 4 })
  const plan = worldRegionPlan(world)!
  expect(plan).toMatchObject({ count: 4, cells: 128, side: 513, detail: true })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const files = Object.keys(zip.files)
  expect(files.filter(name => /^world\/regions\/r_\d+_\d+\.tscn$/.test(name))).toHaveLength(16)
  expect(files.filter(name => /^world\/regions\/r_\d+_\d+\.glb$/.test(name))).toHaveLength(16)
  expect(zip.file('world/terrain.glb'), 'tiled worlds have no single terrain mesh').toBeNull()
  const scene = await zip.file('world/world.tscn')!.async('string')
  for (const part of ['res://world/terrain_regions.gd', 'res://world/regions/far.glb', 'regions_path = NodePath("../Terrain")', 'height_path = "res://world/regions/heights.f32"']) expect(scene).toContain(part)
  expect(scene).not.toContain('HeightMapShape3D')
  expect(await zip.file('world/regions/r_1_2.tscn')!.async('string')).toMatch(/type="HeightMapShape3D"[\s\S]*map_width = 129/)
  const manifest = JSON.parse(await zip.file('world/regions/regions.json')!.async('string'))
  expect(manifest).toMatchObject({ format: 'frameronin-world-regions-1', count: 4, cells: 128, side: 513, detail: true })
  expect(manifest.lod0End).toBeLessThan(manifest.lod1End)
  expect(manifest.loadRadius).toBeGreaterThan(manifest.lod1End)
  const heights = new Float32Array((await zip.file('world/regions/heights.f32')!.async('uint8array')).slice().buffer)
  expect(Array.from(heights.subarray(0, 2000))).toEqual(Array.from(world.detail!.heights.subarray(0, 2000)))
  expect(await zip.file('world/README.txt')!.async('string')).toContain('4x4 regions of 128x128 cells on a 513x513 grid')
  expect(await zip.file('overview.tscn')!.async('string'), 'the overview camera is far from the ground, so it loads every region')
    .toContain('[node name="Terrain" parent="World"]\nload_all = true')
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0], entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  // A sample on the border of regions 0,0 and 1,0 that LOD1 and LOD2 skip: moving it 4 m opens a 4 m level gap.
  const border = { gx: 128, gz: 65 }, borderHeight = world.detail!.heights[border.gz * 513 + border.gx]
  await runtimeSmoke(zip, test.info().outputPath('godot-tiled-detail'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    regions: {
      count: 4, cells: 128, ground: groundPoints(world, 513, world.detail!.heights, 128),
      edge: { ...localXZ({ side: 513, span: world.terrain.span }, border.gx, border.gz), amount: borderHeight > 0.5 ? -4 : 4 },
    },
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } }, deform: { x: site.x, z: site.z, radius: 5, amount: 1.5 },
    // Every world export carries the seeded paint layers (65 x 65); TerrainData resamples them onto the 513 detail grid,
    // so run-time paint and holes work on the region-tiled terrain as well.
    paint: { ...clearPoint(world, 513, 6), slot: 4, name: 'Forest floor' }, hole: { ...clearPoint(world, 513, 8, true), radius: 3 },
  }, 'Tiled detail world')
})

test('a 4096 world exports 16 x 16 regions on the 1025 detail grid that load and meet in Godot', async () => {
  test.setTimeout(15 * 60_000)
  const world = generateWorld({ seed: 'Sixteen squared', side: 65, span: 1024, heightmapSize: 4096, density: 40 })
  expect(worldRegionPlan(world)).toMatchObject({ count: 16, cells: 64, side: 1025, detail: true })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  expect(Object.keys(zip.files).filter(name => /^world\/regions\/r_\d+_\d+\.tscn$/.test(name))).toHaveLength(256)
  const far = await new NodeIO().readBinary(new Uint8Array(await zip.file('world/regions/far.glb')!.async('uint8array')))
  expect(far.getRoot().listNodes()).toHaveLength(256)
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0]
  await runtimeSmoke(zip, test.info().outputPath('godot-tiled-4096'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    // The loader first streams around a moving target (worker-thread loads, frees behind it), then loads everything.
    regions: { count: 16, cells: 64, ground: groundPoints(world, 1025, world.detail!.heights, 64), stream: { from: { x: -400, z: -400 }, to: { x: 400, z: 400 } } },
    deform: { x: site.x, z: site.z, radius: 4, amount: 1 },
  }, 'Tiled 4096 world')
})

test('a refined world with holes tiles on its own grid: trimesh chunks at holes, run-time holes and paint in Godot', async () => {
  test.setTimeout(12 * 60_000)
  const source = generateWorld({ seed: 'Holed regions', side: 65, span: 256, density: 50 })
  const session = startRefinement(source)
  const holes = session.terrain.paint.holes.slice()
  for (let z = 12; z <= 14; z++) for (let x = 12; x <= 14; x++) holes[z * 65 + x] = 1
  const refined = finishRefinement(session, { ...session.terrain, paint: { ...session.terrain.paint, holes } }, { ...source.options, regionTiles: 2 })
  const world = generateWorld(refined.options, refined.terrain)
  expect(worldRegionPlan(world)).toMatchObject({ count: 2, cells: 32, side: 65, detail: false })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const manifest = JSON.parse(await zip.file('world/regions/regions.json')!.async('string'))
  expect(manifest.regions.map((r: { holes: boolean }) => r.holes)).toEqual([true, false, false, false])
  expect(zip.file('world/regions/heights.f32')).toBeNull()
  expect(await zip.file('world/world.tscn')!.async('string')).toContain('res://world/terrain_layers.gd')
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const site = world.sites[0], entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  const t = { side: 65, span: world.terrain.span }
  await runtimeSmoke(zip, test.info().outputPath('godot-tiled-holes'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    regions: { count: 2, cells: 32, ground: groundPoints(world, 65, world.terrain.heights, 32), holes: [localXZ(t, 13, 13)] },
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } }, deform: { x: site.x, z: site.z, radius: 4, amount: 1 },
    paint: { ...localXZ(t, 50, 18), slot: 4, name: 'Forest floor' }, hole: { ...localXZ(t, 48, 48), radius: 3 },
  }, 'Tiled refined world')
})

// ---------- World Generator settings ----------

test('the World Generator shows the region plan, switches the detail grid and keeps the settings in recipes', async ({ page }: { page: Page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByText('World Generator DLC', { exact: true }).click()
  const plan = page.getByTestId('region-plan')
  await expect(plan).toContainText('The terrain exports as one mesh')
  await page.getByLabel('16-bit heightmap size').selectOption('4096')
  await expect(plan).toContainText('16 × 16 regions of 64 × 64 cells on the 1025 × 1025 detail grid')
  await page.getByLabel(/Region meshes and collision use/).uncheck()
  await expect(plan).toContainText('The terrain exports as one mesh')
  await page.getByLabel('Terrain regions').selectOption('8')
  await expect(plan).toContainText('8 × 8 regions of 16 × 16 cells on the 129 × 129 generator grid')
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save world recipe' }).click()
  const recipe = readWorldRecipe((await readFile((await (await saving).path())!)).toString())
  expect(recipe).toMatchObject({ regionTiles: 8, regionDetail: false, heightmapSize: 4096 })
})
