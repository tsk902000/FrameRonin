// Editable world exports and the vegetation Asset Dock: the FrameRonin Terrain add-on in World Generator and Wuxia
// Dream exports, run-time paint and holes in every world export, flowers, tree detail levels, far shadows and plant
// assets (GLB meshes, sprite billboards). With FRAMERONIN_GODOT set, Godot 4 runs the exports headless and drives the
// add-on in a headless editor.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { addonPluginPath, GODOT_ADDON_DIRS, type GodotAddonFiles, type GodotAddonId } from '../../src/lib/godotAddons'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { assetPackJson, makePlantAsset, MAX_ASSET_TOTAL_BYTES, MAX_MESH_BYTES, MAX_SPRITE_BYTES, readAssetPack, withAsset, type PlantAssets } from '../../src/lib/plantAssets'
import { generateTerrain, readProject, withPaint } from '../../src/lib/terrain'
import { terrainGodotProject } from '../../src/lib/terrainGodot'
import {
  ASSET_TERRAIN_FORMAT, formatRules, MAX_PROJECT_BYTES, MAX_TEXTURE_CHARS, MAX_WIDE_PROJECT_BYTES, PNG_DATA_URL, TERRAIN_FORMAT, terrainProjectJson,
  WIDE_TERRAIN_FORMAT,
} from '../../src/lib/terrainProject'
import { LEGACY_MAX_SLOTS, MAX_SLOTS } from '../../src/lib/terrainPaint'
import { controlFileName } from '../../src/lib/terrainSplat'
import { vegetationRanges } from '../../src/lib/vegetationGodot'
import { partsGLB } from '../../src/lib/worldMeshes'
import { WORLD_SLOTS, worldControls } from '../../src/lib/worldPaint'

const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/
const hasGodot = () => !!GODOT && existsSync(GODOT)
const tail = (output: string) => output.slice(-6000)

// ---------- helpers ----------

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

async function readAddon(id: GodotAddonId): Promise<GodotAddonFiles> {
  const dir = join('src/lib/godotAddons', GODOT_ADDON_DIRS[id])
  const names = await readdir(dir)
  return Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(join(dir, name), 'utf8')] as const)))
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

/** An RGBA PNG: a pink blossom on a stem, on a transparent background. */
function spritePng(width: number, height: number): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = Math.hypot(x - width / 2, y - height / 3) < width / 3 || (Math.abs(x - width / 2) < 2 && y > height / 3)
    raw.set([200, 80, 140, inside ? 255 : 0], y * (width * 4 + 1) + 1 + x * 4)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** A PNG signature and IHDR chunk padded with zero bytes to `total` bytes (headers are all the validators read). */
function paddedPng(total: number, width: number, height: number): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  const head = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header)])
  return Buffer.concat([head, Buffer.alloc(total - head.length)])
}

/** A self-contained GLB of exactly `total` bytes: one mesh and a binary chunk of padding. */
function paddedGlb(total: number): Uint8Array {
  const sized = (bin: number) => {
    const json = JSON.stringify({ asset: { version: '2.0' }, meshes: [{ primitives: [] }], buffers: [{ byteLength: bin }] })
    return json + ' '.repeat((4 - json.length % 4) % 4)
  }
  const json = sized(total - 28 - sized(total).length)
  const bin = total - 28 - json.length
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true)
  view.setUint32(12, json.length, true); view.setUint32(16, 0x4e4f534a, true)
  out.set(new TextEncoder().encode(json), 20)
  view.setUint32(20 + json.length, bin, true); view.setUint32(24 + json.length, 0x004e4942, true)
  return out
}

/** A cone of `segments` sides standing on the origin (metres). */
function cone(segments: number, radius: number, height: number) {
  const positions = [0, height, 0, 0, 0, 0]
  for (let k = 0; k < segments; k++) positions.push(Math.cos(k / segments * Math.PI * 2) * radius, 0, Math.sin(k / segments * Math.PI * 2) * radius)
  const indices: number[] = []
  for (let k = 0; k < segments; k++) {
    const a = 2 + k, b = 2 + (k + 1) % segments
    indices.push(0, b, a, 1, a, b)
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

/** A tree GLB with two artist-made detail levels (nodes Pine_LOD0 and Pine_LOD1). */
async function treeGlb(): Promise<Uint8Array> {
  const glb = await partsGLB([
    { name: 'Pine_LOD0', mesh: cone(12, 1.4, 5), color: [0.15, 0.4, 0.2, 1], roughness: 0.9 },
    { name: 'Pine_LOD1', mesh: cone(4, 1.4, 5), color: [0.15, 0.4, 0.2, 1], roughness: 0.9 },
  ])
  if (!glb) throw new Error('no GLB')
  return glb
}

/** A rock GLB with three artist-made detail levels (Rock_LOD0 to Rock_LOD2); rocks have a single exported range. */
async function rockGlb(): Promise<Uint8Array> {
  const glb = await partsGLB([12, 6, 3].map((segments, level) =>
    ({ name: `Rock_LOD${level}`, mesh: cone(segments, 0.7, 0.8), color: [0.45, 0.43, 0.4, 1] as [number, number, number, number], roughness: 1 })))
  if (!glb) throw new Error('no GLB')
  return glb
}

async function testAssets(): Promise<PlantAssets> {
  let assets: PlantAssets = {}
  assets = withAsset(assets, makePlantAsset('conifer', 'mesh', 'pine.glb', await treeGlb(), 1.2))
  assets = withAsset(assets, makePlantAsset('flower', 'sprite', 'daisy.png', new Uint8Array(spritePng(16, 32))))
  return assets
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
  expect(smoke.output, label).toContain('World terrain smoke: OK')
  expect(smoke.output, label).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, tail(smoke.output)).toBe(0)
}

async function download(page: Page, click: () => Promise<void>): Promise<JSZip> {
  const pending = page.waitForEvent('download')
  await click()
  return JSZip.loadAsync(await readFile(await (await pending).path()))
}

const WORLD = { seed: 'Editable coast', side: 65 as const, span: 192, density: 80 }

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

// ---------- library ----------

test('every world export carries paint layers, so terrain_layers.gd offers paint_material and set_hole', async () => {
  const world = generateWorld(WORLD)
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  const text = (name: string) => zip.file(name)!.async('string')
  const scene = await text('world/world.tscn')
  expect(scene).toContain('path="res://world/terrain_layers.gd"')
  expect(scene).toContain('data_path = "res://world/terrain.project.json"')
  expect(scene).toContain('collision_path = NodePath("../Ground/Shape")')
  expect(scene).toContain('path="res://world/terrain.glb"')
  const layers = await text('world/terrain_layers.gd')
  for (const api of ['extends "res://world/terrain_data.gd"', 'func paint_material(', 'func set_hole(']) expect(layers).toContain(api)
  const project = readProject(await text('world/terrain.project.json'))
  expect(project.paint!.slots.map(s => s.name)).toEqual(WORLD_SLOTS.map(s => s.name))
  // The default paint keeps the world's look: each sample's strongest splat channel, over the same control maps the
  // plain export writes (one per four slots), so paint_material's slot names match the control channels.
  const controls = worldControls(world)
  expect(controls).toHaveLength(Math.ceil(WORLD_SLOTS.length / 4))
  controls.forEach((_, map) => expect(zip.file('world/' + controlFileName(map)), controlFileName(map)).not.toBeNull())
  expect(zip.file('world/' + controlFileName(controls.length))).toBeNull()
  for (const i of [0, 700, 2100, 65 * 65 - 1]) {
    const weights = WORLD_SLOTS.map((_, slot) => controls[slot >> 2][i * 4 + (slot & 3)])
    expect(project.paint!.material[i]).toBe(weights.indexOf(Math.max(...weights)))
  }
  expect(project.paint!.holes.every(h => h === 0)).toBe(true)
  // The plain export keeps its smooth splat weights (no painted tint map).
  expect(zip.file('world/tint.png')).toBeNull()
  expect(await text('world/README.txt')).toContain('paint_material(pos, radius, slot)')
  expect(zip.file('addons/frameronin_terrain/plugin.cfg')).toBeNull()
})

test('an editable world export makes the terrain a FrameRoninTerrain and enables the Terrain add-on', async () => {
  const world = generateWorld(WORLD)
  const zip = await JSZip.loadAsync(await (await worldProject(world, { addon: await readAddon('terrain') })).arrayBuffer())
  const text = (name: string) => zip.file(name)!.async('string')
  expect(await text('project.godot')).toContain(addonPluginPath('terrain'))
  for (const name of ['plugin.cfg', 'plugin.gd', 'terrain_node.gd', 'terrain_file.gd']) expect(zip.file(`addons/frameronin_terrain/${name}`), name).not.toBeNull()
  const scene = await text('world/world.tscn')
  expect(scene).toContain('path="res://addons/frameronin_terrain/terrain_node.gd"')
  expect(scene).toMatch(/\[node name="Terrain" type="Node3D" parent="\."\]\nscript = ExtResource\("\d+"\)\ndata_path = "res:\/\/world\/terrain.project.json"\nmaterial = ExtResource/)
  expect(scene).not.toContain('[node name="Ground"')
  expect(scene).not.toContain('res://world/terrain.glb')
  expect(scene).toContain('collision_path = NodePath("../Terrain/TerrainBody/Shape")')
  for (const node of ['[node name="Sea"', '[node name="Navigation" type="NavigationRegion3D"', '[node name="Vegetation"', '[node name="Sites"', '[node name="RoadPaths"'])
    expect(scene, node).toContain(node)
  // The editable terrain blends its paint layers, with the biome colour as a half-strength tint.
  expect(zip.file('world/tint.png')).not.toBeNull()
  const project = JSON.parse(await text('world/terrain.project.json'))
  expect(project.paint.slots.map((s: { tile: number }) => s.tile)).toEqual(WORLD_SLOTS.map(() => 8))
  expect(await text('world/README.txt')).toContain('Editable terrain')
  // At export scale 8 the map is 1536 m wide; the add-on accepts the scaled project and the slot tiling follows.
  const scaled = await JSZip.loadAsync(await (await worldProject(generateWorld({ ...WORLD, exportScale: 8 }), { addon: await readAddon('terrain') })).arrayBuffer())
  const big = JSON.parse(await scaled.file('world/terrain.project.json')!.async('string'))
  expect(big.span).toBeCloseTo(192 * 8, 3)
  expect(big.paint.slots[0].tile).toBe(64)
  expect(await readFile('src/lib/godotAddons/frameronin_terrain/terrain_file.gd', 'utf8')).toContain('const MAX_SPAN := 16384.0')
})

test('vegetation has flowers, tree detail levels that end, optional far shadows and bundled plant assets', async () => {
  const world = generateWorld(WORLD)
  expect(world.vegetation.some(v => v.kind === 'flower')).toBe(true)
  for (const part of ['conifer', 'broadleaf', 'trunk', 'shrub', 'rock', 'flower'] as const) {
    const ranges = vegetationRanges(part, 192)
    expect(ranges.every((r, i) => r > 0 && (i === 0 || r > ranges[i - 1])), part).toBe(true)
  }
  expect(vegetationRanges('conifer', 192)).toHaveLength(3)
  const zip = await JSZip.loadAsync(await (await worldProject(world, { vegetation: { assets: await testAssets(), farShadows: false } })).arrayBuffer())
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toMatch(/\[node name="Broadleaf_\d_\d" type="MultiMeshInstance3D" parent="Vegetation"\]\nmultimesh = SubResource\("[^"]+"\)\nvisibility_range_end = [\d.]+\nvisibility_range_end_margin = 8.0\nmetadata\/lod_ranges = PackedFloat32Array\([\d., ]+\)\nmetadata\/lod_meshes = \[SubResource\("Mesh_broadleaf_lod1"\), SubResource\("Mesh_broadleaf_lod2"\)\]\nmetadata\/far_shadows = false/)
  expect(scene).toMatch(/metadata\/asset = "res:\/\/world\/vegetation\/conifer.glb"\nmetadata\/fallback_mesh = SubResource\("Mesh_conifer"\)/)
  expect(scene).toContain('path="res://world/vegetation/flower.png"')
  expect(scene).toMatch(/\[sub_resource type="QuadMesh" id="Sprite_flower"\]\nmaterial = SubResource\("SpriteMaterial_flower"\)\nsize = Vector2\(0.25, 0.5\)/)
  // Conifers use the GLB (which brings its own trunk); broadleaf trees keep their trunk part.
  const trunks = [...scene.matchAll(/id="MultiMesh_trunk_[^"]+"\]\ntransform_format = 1\nuse_colors = true\ninstance_count = (\d+)/g)].reduce((sum, m) => sum + Number(m[1]), 0)
  expect(trunks).toBe(world.vegetation.filter(v => v.kind === 'broadleaf').length)
  expect(Buffer.from(await zip.file('world/vegetation/conifer.glb')!.async('uint8array')).toString('ascii', 0, 4)).toBe('glTF')
  expect(zip.file('world/vegetation/flower.png')).not.toBeNull()
  expect(await zip.file('world/README.txt')!.async('string')).toContain('2 plant asset file(s)')
  expect(await zip.file('world/vegetation.gd')!.async('string')).toMatch(/^@tool\nextends Node3D/)
  expect(scene).not.toContain('metadata/shadow_proxy')
  // Shadow proxies: plants with detail levels leave their shadows to vegetation.gd's low-detail ShadowProxy.
  const proxied = await (await JSZip.loadAsync(await (await worldProject(world, { vegetation: { shadowProxies: true } })).arrayBuffer())).file('world/world.tscn')!.async('string')
  expect(proxied).toMatch(/\[node name="Broadleaf_\d_\d" type="MultiMeshInstance3D" parent="Vegetation"\]\nmultimesh = SubResource\("[^"]+"\)\ncast_shadow = 0\nvisibility_range_end = [\d.]+\nvisibility_range_end_margin = 8.0\nmetadata\/lod_ranges = PackedFloat32Array\([\d., ]+\)\nmetadata\/lod_meshes = \[[^\]]+\]\nmetadata\/far_shadows = true\nmetadata\/shadow_proxy = true/)
  expect(proxied).toMatch(/\[node name="Rock_\d_\d" type="MultiMeshInstance3D" parent="Vegetation"\]\nmultimesh = SubResource\("[^"]+"\)\nvisibility_range_end = /)
})

test('plant assets are validated, round-trip in asset packs and make terrain projects version 4', async () => {
  const assets = await testAssets()
  expect(readAssetPack(assetPackJson(assets))).toEqual(assets)
  const glb = await treeGlb()
  // An external buffer URI cannot be bundled; a PNG over 2048 px or a JPEG is not a sprite.
  const json = JSON.stringify({ asset: { version: '2.0' }, meshes: [{}], buffers: [{ uri: 'tree.bin', byteLength: 4 }] })
  const padded = json + ' '.repeat((4 - json.length % 4) % 4)
  const external = new Uint8Array(20 + padded.length)
  const view = new DataView(external.buffer)
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, external.length, true)
  view.setUint32(12, padded.length, true); view.setUint32(16, 0x4e4f534a, true)
  external.set(new TextEncoder().encode(padded), 20)
  expect(() => makePlantAsset('rock', 'mesh', 'rock.glb', external)).toThrow('external files')
  expect(() => makePlantAsset('rock', 'mesh', 'rock.glb', glb.subarray(0, 40))).toThrow('glTF')
  expect(() => makePlantAsset('flower', 'sprite', 'big.png', new Uint8Array(spritePng(2049, 4)))).toThrow('sprite size')
  expect(() => makePlantAsset('flower', 'sprite', 'tree.glb', glb)).toThrow('PNG')
  expect(() => makePlantAsset('flower', 'sprite', 'x.png', new Uint8Array(spritePng(8, 8)), 80)).toThrow('size')
  expect(() => withAsset(assets, { ...assets.conifer!, kind: 'rock', data: new Uint8Array(MAX_ASSET_TOTAL_BYTES) })).toThrow('24 MB')
  expect(() => readAssetPack('{"format":"frameronin-plant-assets-1","assets":[{"kind":"tree","type":"mesh","name":"a","size":1,"data":""}]}')).toThrow()
  // Terrain projects: version 3 without flowers or assets, version 4 with them; version 4 loads its assets back.
  const plain = withPaint(generateTerrain('Assets', 33))
  expect(JSON.parse(terrainProjectJson(plain)).format).toBe(TERRAIN_FORMAT)
  const flowered = { ...plain, paint: { ...plain.paint, plants: [{ kind: 'flower' as const, u: 0.5, v: 0.5, scale: 1, rotation: 0 }] } }
  expect(JSON.parse(terrainProjectJson(flowered)).format).toBe(ASSET_TERRAIN_FORMAT)
  const loaded = readProject(terrainProjectJson({ ...plain, plantAssets: assets }))
  expect(loaded.plantAssets).toEqual(assets)
  // A terrain export bundles the assets beside the scene and leaves them out of its terrain.project.json.
  const { blob, summary } = await terrainGodotProject({ ...flowered, plantAssets: assets }, 0, undefined, { farShadows: false })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  expect(summary.assets).toBe(2)
  expect(zip.file('terrain/vegetation/flower.png')).not.toBeNull()
  const exported = JSON.parse(await zip.file('terrain/terrain.project.json')!.async('string'))
  expect(exported.format).toBe(ASSET_TERRAIN_FORMAT)
  expect(exported.plantAssets).toBeUndefined()
  expect(await zip.file('terrain/terrain.tscn')!.async('string')).toContain('res://terrain/vegetation/flower.png')
})

test('terrain projects at the size limits of versions 4 and 5 (near-limit slot textures, 24 MB of plant assets) save and load back', async () => {
  test.setTimeout(300_000)
  // The add-on reads the same ladder with the same per-version limits.
  const addonReader = await readFile('src/lib/godotAddons/frameronin_terrain/terrain_file.gd', 'utf8')
  expect(addonReader).toContain(`"${ASSET_TERRAIN_FORMAT}", "${WIDE_TERRAIN_FORMAT}"]`)
  expect(addonReader).toContain(`const FORMAT_SLOTS: PackedInt32Array = [0, ${LEGACY_MAX_SLOTS}, ${LEGACY_MAX_SLOTS}, ${LEGACY_MAX_SLOTS}, ${MAX_SLOTS}]`)
  expect(addonReader).toContain(`const FORMAT_BYTES: PackedInt64Array = [${Array(4).fill(MAX_PROJECT_BYTES).join(', ')}, ${MAX_WIDE_PROJECT_BYTES}]`)
  expect(addonReader).toMatch(new RegExp(`^const MAX_BYTES := ${MAX_WIDE_PROJECT_BYTES}\\s`, 'm'))
  // Slot textures as large as a project may embed (a PNG header padded to just under MAX_TEXTURE_CHARS).
  const textureBytes = Math.floor((MAX_TEXTURE_CHARS - PNG_DATA_URL.length) / 4) * 3
  const texture = PNG_DATA_URL + paddedPng(textureBytes, 1024, 1024).toString('base64')
  expect(texture.length).toBeLessThanOrEqual(MAX_TEXTURE_CHARS)
  const base = withPaint(generateTerrain('Near limit', 257))
  // Plant assets filling MAX_ASSET_TOTAL_BYTES: a 16 MB GLB and two 4 MB sprites.
  let assets: PlantAssets = withAsset({}, makePlantAsset('conifer', 'mesh', 'big.glb', paddedGlb(MAX_MESH_BYTES)))
  assets = withAsset(assets, makePlantAsset('broadleaf', 'sprite', 'big.png', new Uint8Array(paddedPng(MAX_SPRITE_BYTES, 2048, 2048))))
  assets = withAsset(assets, makePlantAsset('shrub', 'sprite', 'rest.png', new Uint8Array(paddedPng(MAX_ASSET_TOTAL_BYTES - MAX_MESH_BYTES - MAX_SPRITE_BYTES, 512, 512))))
  for (const [count, format] of [[LEGACY_MAX_SLOTS, ASSET_TERRAIN_FORMAT], [MAX_SLOTS, WIDE_TERRAIN_FORMAT]] as const) {
    const slots = Array.from({ length: count }, (_, k) => ({ name: `Slot ${k + 1}`, color: [k * 7, 90, 60] as [number, number, number], tile: 8, texture }))
    const saved = terrainProjectJson({ ...base, paint: { ...base.paint, slots }, plantAssets: assets })
    expect(saved.slice(0, 40), 'the lowest format that holds it').toContain(`{"format":"${format}"`)
    // Larger than the old 48 MB limit, inside the limit of the file's own format (which the loaders check against).
    expect(saved.length, format).toBeGreaterThan(48_000_000)
    expect(saved.length, format).toBeLessThanOrEqual(formatRules(format)!.bytes)
    if (format === ASSET_TERRAIN_FORMAT) expect(saved.length).toBeLessThanOrEqual(MAX_PROJECT_BYTES)
    else expect(saved.length, 'a full version 5 project needs more than the version 4 limit').toBeGreaterThan(MAX_PROJECT_BYTES)
    const loaded = readProject(saved)
    expect(loaded.paint!.slots).toHaveLength(count)
    expect(loaded.paint!.slots.every(slot => slot.texture === texture)).toBe(true)
    for (const kind of ['conifer', 'broadleaf', 'shrub'] as const) {
      const before = assets[kind]!, after = loaded.plantAssets?.[kind]
      expect(after && { ...after, data: undefined }, kind).toEqual({ ...before, data: undefined })
      expect(Buffer.from(after!.data).equals(Buffer.from(before.data)), kind).toBe(true)
    }
  }
})

// ---------- tools ----------

async function openWorldGenerator(page: Page): Promise<void> {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'town sites' })).toBeVisible()
}

test('World Generator: the Asset Dock takes a GLB and a sprite, and the export bundles them with the editable terrain', async ({ page }) => {
  await openWorldGenerator(page)
  await page.getByLabel('GLB mesh for Conifer').setInputFiles({ name: 'pine.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(await treeGlb()) })
  await expect(page.getByRole('group', { name: 'Conifer' })).toContainText('Mesh: pine.glb')
  await page.getByLabel('Sprite PNG for Flowers').setInputFiles({ name: 'daisy.png', mimeType: 'image/png', buffer: spritePng(16, 32) })
  await expect(page.getByRole('group', { name: 'Flowers' })).toContainText('Sprite: daisy.png (16×32)')
  await page.getByLabel('Sprite height (m) for Flowers').fill('0.8')
  await page.getByLabel('Sprite height (m) for Flowers').press('Tab')
  // A broken file is refused with a visible error and the slot keeps its asset.
  await page.getByLabel('GLB mesh for Conifer').setInputFiles({ name: 'bad.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('not a glb at all, sorry') })
  await expect(page.getByRole('alert').filter({ hasText: 'not a self-contained GLB' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Conifer' })).toContainText('Mesh: pine.glb')
  await page.getByText('Include Godot editor add-on (sculpt and paint in Godot)').click()
  await page.getByText('Far detail levels cast shadows').click()
  await page.getByText('Low-detail shadow proxies').click()
  const zip = await download(page, () => page.getByRole('button', { name: 'Export Godot 4 world' }).click())
  expect(zip.file('world/vegetation/conifer.glb')).not.toBeNull()
  expect(zip.file('world/vegetation/flower.png')).not.toBeNull()
  expect(zip.file('addons/frameronin_terrain/terrain_node.gd')).not.toBeNull()
  const scene = await zip.file('world/world.tscn')!.async('string')
  expect(scene).toContain('res://addons/frameronin_terrain/terrain_node.gd')
  expect(scene).toContain('metadata/far_shadows = false\nmetadata/shadow_proxy = true')
  expect(scene).toMatch(/id="Sprite_flower"\]\nmaterial = SubResource\("SpriteMaterial_flower"\)\nsize = Vector2\(0.4, 0.8\)/)
  // The asset pack saves the dock and loads it back after a reset.
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save asset pack' }).click()
  const pack = await readFile(await (await pending).path())
  await page.getByLabel('Use the built-in shape for Conifer').click()
  await expect(page.getByRole('group', { name: 'Conifer' })).toContainText('Built-in shape')
  await page.getByLabel('Load asset pack').setInputFiles({ name: 'pack.json', mimeType: 'application/json', buffer: pack })
  await expect(page.getByRole('group', { name: 'Conifer' })).toContainText('Mesh: pine.glb')
})

test('Terrain Editor: plant assets are saved in a version 4 project, survive the World Generator round trip and reach the export', async ({ page }) => {
  await openWorldGenerator(page)
  await page.getByLabel('Sprite PNG for Rock').setInputFiles({ name: 'stone.png', mimeType: 'image/png', buffer: spritePng(24, 24) })
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  await expect(page.getByRole('group', { name: 'Rock' })).toContainText('Sprite: stone.png (24×24)')
  await page.getByLabel('Sprite PNG for Flowers').setInputFiles({ name: 'daisy.png', mimeType: 'image/png', buffer: spritePng(16, 32) })
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const project = JSON.parse(await readFile(await (await saving).path(), 'utf8'))
  expect(project.format).toBe(ASSET_TERRAIN_FORMAT)
  expect(project.plantAssets.map((a: { kind: string }) => a.kind)).toEqual(['rock', 'flower'])
  await page.getByText('Far detail levels cast shadows').click()
  await page.getByText('Low-detail shadow proxies').click()
  const zip = await download(page, () => page.getByRole('button', { name: 'Export Godot 4 terrain' }).click())
  expect(zip.file('terrain/vegetation/rock.png')).not.toBeNull()
  const terrainScene = await zip.file('terrain/terrain.tscn')!.async('string')
  expect(terrainScene).toContain('res://terrain/vegetation/flower.png')
  expect(terrainScene).toContain('metadata/far_shadows = false\nmetadata/shadow_proxy = true')
  // Applying the terrain hands the assets back to the World Generator's dock.
  await page.getByRole('button', { name: 'Apply to World Generator' }).click()
  await expect(page.getByRole('group', { name: 'Flowers' })).toContainText('Sprite: daisy.png (16×32)')
  await expect(page.getByRole('group', { name: 'Rock' })).toContainText('Sprite: stone.png (24×24)')
})

// ---------- Godot (set FRAMERONIN_GODOT to a Godot 4 console binary) ----------

test('Godot runs a plain world with run-time paint and holes, tree detail levels, GLB assets with their own LODs and a sprite', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(8 * 60_000)
  const world = generateWorld(WORLD)
  expect(world.vegetation.some(v => v.kind === 'rock')).toBe(true)
  // A rock (one exported range) with three artist levels: they must spread over the range, not collapse at its end.
  const assets = withAsset(await testAssets(), makePlantAsset('rock', 'mesh', 'rock.glb', await rockGlb()))
  const zip = await JSZip.loadAsync(await (await worldProject(world, { vegetation: { assets, farShadows: false } })).arrayBuffer())
  const site = world.sites[0]
  const entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  await runtimeSmoke(zip, test.info().outputPath('godot-world-paint'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } },
    deform: { x: site.x, z: site.z, radius: 5, amount: 1.5 },
    paint: { x: site.x + 6, z: site.z, slot: 2, name: 'Snow' }, hole: { x: site.x - 8, z: site.z, radius: 3 },
    levels: { far_shadows: false, asset_levels: { conifer: 2, rock: 3 }, sprite: true, shadow_proxy: false },
  }, 'World paint')
})

test('Godot runs the editable world: FrameRoninTerrain collision, navigation, deform, paint, holes and shadow proxies', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(8 * 60_000)
  const world = generateWorld(WORLD)
  const zip = await JSZip.loadAsync(await (await worldProject(world, { addon: await readAddon('terrain'), vegetation: { shadowProxies: true } })).arrayBuffer())
  const site = world.sites[0]
  const entrance = site.entrances[0] ?? { x: site.x + site.footprint.radius, z: site.z }
  await runtimeSmoke(zip, test.info().outputPath('godot-world-editable'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', environment: 'Environment', collision: 'Terrain/TerrainBody/Shape',
    colliders: world.vegetation.filter(v => v.kind !== 'shrub' && v.kind !== 'flower').length,
    nav: { from: { x: site.x, z: site.z }, to: { x: entrance.x, z: entrance.z } },
    deform: { x: site.x, z: site.z, radius: 5, amount: 1.5 },
    paint: { x: site.x + 6, z: site.z, slot: 1, name: 'Rock' }, hole: { x: site.x - 8, z: site.z, radius: 3 },
    levels: { far_shadows: true, asset_levels: {}, sprite: false, shadow_proxy: true },
  }, 'Editable world')
})

test('the Terrain add-on sculpts, paints and saves the world terrain in the Godot editor', async () => {
  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  const world = generateWorld({ ...WORLD, seed: 'Editable lowland', water: 10 })
  const zip = await JSZip.loadAsync(await (await worldProject(world, { addon: await readAddon('terrain') })).arrayBuffer())
  const dir = test.info().outputPath('godot-world-editor')
  await extractZip(zip, dir)
  await writeFile(join(dir, 'other.tscn'), '[gd_scene format=3]\n\n[node name="Other" type="Node3D"]\n')
  await cp('tests/fixtures/godot/addon_selftest', join(dir, 'addons', 'addon_selftest'), { recursive: true })
  const settings = await readFile(join(dir, 'project.godot'), 'utf8')
  await writeFile(join(dir, 'project.godot'), settings.replace(/enabled=PackedStringArray\(([^)]*)\)/, (_, list: string) => `enabled=PackedStringArray(${list}, "res://addons/addon_selftest/plugin.cfg")`))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'import').not.toMatch(/SCRIPT ERROR|Parse Error|Compile Error/)
  await writeFile(join(dir, 'selftest.json'), JSON.stringify({ task: 'terrain', slot: 3, scene: 'res://world/world.tscn', terrain: 'Terrain' }))
  const run = await runGodot(['--headless', '--editor', '--path', dir])
  // stdout comes first in the output; the editor's own load-time messages on stderr follow it.
  expect(run.output, tail(run.output)).toContain('Add-on editor self-test: OK')
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error|Compile Error/)
  expect(run.code, tail(run.output)).toBe(0)
  const saved = readProject(await readFile(join(dir, 'world', 'terrain.project.json'), 'utf8'))
  expect(saved.paint!.material.some(m => m === 3)).toBe(true)
  // The saved world scene still holds the water, sites, vegetation and navigation around the edited terrain.
  const scene = await readFile(join(dir, 'world', 'world.tscn'), 'utf8')
  for (const node of ['name="Sea"', 'name="Navigation"', 'name="Vegetation"', 'name="Sites"']) expect(scene, node).toContain(node)
})

test('Wuxia Dream exports the editable world with the add-on, the town on its site, and it runs in Godot', async ({ page }) => {
  test.setTimeout(10 * 60_000)
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wuxia Dream', exact: true }).click()
  await page.getByLabel('Shared seed').fill('Godot Valley')
  await expect(page.getByRole('status').filter({ hasText: /Town on Site \d/ })).toContainText(/\d+ buildings/, { timeout: 30_000 })
  const plain = await download(page, () => page.getByRole('button', { name: 'Export Godot 4 project' }).click())
  expect(plain.file('addons/frameronin_terrain/plugin.cfg')).toBeNull()
  expect(await plain.file('world/world.tscn')!.async('string')).toContain('res://world/terrain_layers.gd')
  await page.getByRole('switch', { name: 'Include Godot editor add-on' }).click()
  const zip = await download(page, () => page.getByRole('button', { name: 'Export Godot 4 project' }).click())
  expect(await zip.file('project.godot')!.async('string')).toContain(addonPluginPath('terrain'))
  expect(await zip.file('world/world.tscn')!.async('string')).toContain('res://addons/frameronin_terrain/terrain_node.gd')
  expect(await zip.file('main.tscn')!.async('string')).toMatch(/\[node name="Town" parent="World\/Sites\/Site\d+" instance=/)
  expect(await zip.file('README.txt')!.async('string')).toContain('Editable terrain')

  test.skip(!hasGodot(), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const dir = test.info().outputPath('godot-wuxia-editable')
  await extractZip(zip, dir)
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, 'import').not.toMatch(GODOT_ERRORS)
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '120'])
  expect(run.output, 'main scene').not.toMatch(GODOT_ERRORS)
  expect(run.code, tail(run.output)).toBe(0)
  await copyFile('tests/fixtures/godot/wuxia_smoke.gd', join(dir, 'wuxia_smoke.gd'))
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://wuxia_smoke.gd'])
  expect(smoke.output).toContain('Wuxia smoke: OK')
  expect(smoke.output).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, tail(smoke.output)).toBe(0)
})
