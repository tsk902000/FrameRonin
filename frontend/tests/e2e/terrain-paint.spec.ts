import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { NodeIO } from '@gltf-transform/core'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { generateWorld, worldProject } from '../../src/lib/godotWorld'
import { WORLD_SLOTS } from '../../src/lib/worldMaterials'
import { generateTerrain, readProject, terrainGLB, terrainTriangles, withHeights, withPaint, type Terrain } from '../../src/lib/terrain'
import { regionNodeNames, terrainGodotProject } from '../../src/lib/terrainGodot'
import {
  addRegion, addSlot, applyPaint, forStroke, paintColors, regionAt, regionRect, removeLastSlot, removeRegion, renameRegion, updateSlot,
  type PaintBrush, type PaintSettings, type TerrainPaint,
} from '../../src/lib/terrainPaint'
import { bytesToBase64, LEGACY_TERRAIN_FORMAT, PNG_DATA_URL, TERRAIN_FORMAT, terrainProjectJson } from '../../src/lib/terrainProject'
import {
  bleedTint, controlMapsFromMaterials, fitTextureBudget, MAX_SPLAT_SAMPLERS, nameSeed, noiseTexture, splatShader, textureBudget, writeSplat, type SplatSlot,
} from '../../src/lib/terrainSplat'
import { blendTileEdges } from '../../src/lib/terrainTexture'
import { heightmap16 } from '../../src/lib/worldRasters'
import { readWorldOptions } from '../../src/lib/worldTypes'

// ---------- helpers ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 240_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|ERROR:|Parse Error/
const SETTINGS: PaintSettings = { slot: 0, color: [200, 40, 40], erase: false }

/** Applies one dab of a paint brush the way the editor does: copy the layer, then write into the copy. */
function dab(t: Terrain, brush: PaintBrush, x: number, z: number, radius: number, settings: Partial<PaintSettings> = {}, strength = 1): Terrain & { paint: TerrainPaint } {
  const painted = withPaint(t)
  const paint = forStroke(painted.paint, brush)
  applyPaint(paint, t.side, x, z, brush, radius, strength, { ...SETTINGS, ...settings })
  return { ...painted, paint }
}

const textureUrl = (rgb: [number, number, number], name: string) => PNG_DATA_URL + bytesToBase64(noiseTexture(rgb, nameSeed(name), 32))

function decodePng(bytes: Uint8Array) {
  const buffer = Buffer.from(bytes)
  let offset = 8, width = 0, height = 0, depth = 0, colorType = 0
  const data: Buffer[] = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset), type = buffer.toString('ascii', offset + 4, offset + 8)
    const body = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; colorType = body[9] }
    if (type === 'IDAT') data.push(body)
    offset += 12 + length
  }
  const rowBytes = width * (colorType === 6 ? 4 : 1) * depth / 8
  const raw = inflateSync(Buffer.concat(data))
  expect(raw.length).toBe((rowBytes + 1) * height)
  return { width, height, depth, colorType, rowBytes, raw }
}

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

/** Imports the project, runs its main scene, then the smoke script; every step must be free of Godot errors. */
async function runInGodot(zip: JSZip, dir: string, expectations: Record<string, unknown>, label: string): Promise<void> {
  await extractZip(zip, dir)
  await writeFile(join(dir, 'smoke_expect.json'), JSON.stringify(expectations))
  await copyFile('tests/fixtures/godot/terrain_smoke.gd', join(dir, 'terrain_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.output, `${label} import`).not.toMatch(GODOT_ERRORS)
  expect(imported.code, `${label} import: ${imported.output}`).toBe(0)
  const dataMaps = Object.keys(zip.files).filter(name => name.endsWith('.png.import'))
  expect(dataMaps.length, `${label} ships import settings for its control maps`).toBeGreaterThan(0)
  for (const name of dataMaps) {
    const settings = await readFile(join(dir, name), 'utf8')
    // Texture arrays (slot and control arrays) use the layered importer and its own lossless settings.
    if (settings.includes('importer="2d_array_texture"')) continue
    for (const kept of ['compress/mode=0', 'process/fix_alpha_border=false', 'detect_3d/compress_to=0']) expect(settings, `${name} after import`).toContain(kept)
  }
  const run = await runGodot(['--headless', '--path', dir, '--quit-after', '90'])
  expect(run.output, `${label} main scene`).not.toMatch(GODOT_ERRORS)
  expect(run.code, `${label} main scene: ${run.output}`).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://terrain_smoke.gd'])
  expect(smoke.output, label).toContain('Terrain smoke: OK')
  expect(smoke.output, label).not.toMatch(GODOT_ERRORS)
  expect(smoke.code, smoke.output).toBe(0)
}

/** World-space position of grid sample (gx, gz) and its height. */
function sample(t: Terrain, gx: number, gz: number) {
  const step = t.span / (t.side - 1)
  return { x: gx * step - t.span / 2, z: gz * step - t.span / 2, y: t.heights[gz * t.side + gx] * t.relief }
}

/** A 33 × 33 terrain with every paint layer used: slot 6 (needs control2), a textured slot, tint, wetness, holes and two regions. */
function paintedTerrain(): Terrain & { paint: TerrainPaint } {
  let t: Terrain = generateTerrain('Godot paint', 33)
  t = dab(t, 'material', 24, 8, 3, { slot: 5 })
  t = dab(t, 'tint', 16, 24, 4)
  t = dab(t, 'wetness', 6, 26, 4)
  t = dab(t, 'hole', 8, 8, 2)
  const painted = withPaint(t)
  let paint = updateSlot(painted.paint, 1, { texture: textureUrl([110, 150, 80], 'Upland') })
  paint = addRegion(paint, regionRect({ x: 2, z: 2 }, { x: 12, z: 12 }, 33), 'Camp "North"')
  paint = addRegion(paint, regionRect({ x: 20, z: 20 }, { x: 10, z: 10 }, 33), 'Lake')
  return { ...painted, paint }
}

// ---------- paint layers ----------
test('paint brushes write their own layer and leave the undo snapshot untouched', () => {
  const base = withPaint(generateTerrain('Brush', 33))
  const snapshot = base.paint.material.slice()
  const rock = dab(base, 'material', 16, 16, 3, { slot: 3 })
  expect(rock.paint.material[16 * 33 + 16]).toBe(3)
  expect(rock.paint.material[16 * 33 + 19]).toBe(snapshot[16 * 33 + 19])
  expect(base.paint.material).toEqual(snapshot)
  expect(rock.paint.tint).toBe(base.paint.tint)

  const tinted = dab(base, 'tint', 16, 16, 4, {}, 0.5)
  const centre = 16 * 33 + 16
  expect(Array.from(tinted.paint.tint.subarray(centre * 4, centre * 4 + 4))).toEqual([200, 40, 40, 128])
  expect(tinted.paint.tint[(16 * 33 + 19) * 4 + 3]).toBeLessThan(64)
  const untinted = dab(tinted, 'tint', 16, 16, 4, { erase: true })
  expect(untinted.paint.tint[centre * 4 + 3]).toBe(0)

  const wet = dab(base, 'wetness', 5, 5, 3)
  expect(wet.paint.wetness[5 * 33 + 5]).toBe(255)
  expect(dab(wet, 'wetness', 5, 5, 3, { erase: true }).paint.wetness[5 * 33 + 5]).toBe(0)
  const holed = dab(base, 'hole', 10, 10, 1.5)
  expect(holed.paint.holes.reduce((n, h) => n + h, 0)).toBe(9)
  expect(dab(holed, 'hole', 10, 10, 1.5, { erase: true }).paint.holes.every(h => h === 0)).toBe(true)

  const colours = paintColors(dab(tinted, 'wetness', 16, 16, 1).paint)
  const slotRed = base.paint.slots[base.paint.material[centre]].color[0]
  expect(colours[centre * 3]).toBeCloseTo((slotRed + (200 - slotRed) * 128 / 255) * 0.55, 3)
})

test('a partial tint dab moves the colour towards the tint and later dabs composite over it', () => {
  const base = withPaint(generateTerrain('Tint', 33))
  const centre = 16 * 33 + 16, rim = 16 * 33 + 19
  const upland: [number, number, number] = [121, 146, 92], tint: [number, number, number] = [0xb0, 0x50, 0x3c]
  const slots = base.paint.slots.map(s => ({ ...s, color: upland }))
  const once = dab({ ...base, paint: { ...base.paint, slots } }, 'tint', 16, 16, 4, { color: tint }, 0.2)
  expect(Array.from(once.paint.tint.subarray(centre * 4, centre * 4 + 4))).toEqual([...tint, 51])
  const colours = paintColors(once.paint)
  const rgb = (i: number) => Array.from(colours.subarray(i * 3, i * 3 + 3))
  expect(rgb(centre).map(Math.round)).toEqual([132, 133, 86])
  for (const i of [centre, rim]) rgb(i).forEach((v, c) => {
    expect(Math.abs(tint[c] - v)).toBeLessThan(Math.abs(tint[c] - upland[c]))
    expect(Math.abs(tint[c] - v) + Math.abs(v - upland[c])).toBeCloseTo(Math.abs(tint[c] - upland[c]), 3)
  })

  const blue: [number, number, number] = [20, 40, 220]
  const twice = paintColors(dab(once, 'tint', 16, 16, 4, { color: blue }, 0.5).paint)
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  for (let c = 0; c < 3; c++) expect(twice[centre * 3 + c]).toBeCloseTo(mix(mix(upland[c], tint[c], 0.2), blue[c], 0.5), 0)

  const map = new Uint8Array(5 * 5 * 4)
  map.set([200, 40, 40, 128], (2 * 5 + 2) * 4)
  const bled = bleedTint(map, 5)
  expect(Array.from(bled.subarray((1 * 5 + 1) * 4, (1 * 5 + 1) * 4 + 4))).toEqual([200, 40, 40, 0])
  expect(Array.from(bled.subarray((2 * 5 + 2) * 4, (2 * 5 + 2) * 4 + 4))).toEqual([200, 40, 40, 128])
  expect(Array.from(bled.subarray(0, 4))).toEqual([0, 0, 0, 0])
})

test('slots and regions update immutably and regions are clamped to the grid', () => {
  const { paint } = withPaint(generateTerrain('Slots', 33))
  expect(paint.slots).toHaveLength(8)
  const more = addSlot(addSlot(paint, 'Moss'), 'Ash')
  expect(more.slots.map(s => s.name).slice(-2)).toEqual(['Moss', 'Ash'])
  expect(paint.slots).toHaveLength(8)
  const painted = { ...more, material: more.material.map((m, i) => i < 10 ? 9 : m) }
  const fewer = removeLastSlot(painted)
  expect(fewer.slots).toHaveLength(9)
  expect(Array.from(fewer.material.subarray(0, 10))).toEqual(new Array(10).fill(0))

  const rect = regionRect({ x: 40.2, z: -3 }, { x: 10.6, z: 5.4 }, 33)
  expect(rect).toEqual({ x0: 11, z0: 0, x1: 32, z1: 5 })
  const one = addRegion(paint, rect, 'Farm')
  const two = addRegion(one, regionRect({ x: 20, z: 2 }, { x: 25, z: 4 }, 33), 'Barn')
  expect(two.regions.map(r => r.id)).toEqual(['r1', 'r2'])
  expect(regionAt(two, 22, 3)).toBe('Barn')
  expect(regionAt(two, 12, 3)).toBe('Farm')
  expect(regionAt(renameRegion(two, 'r2', 'Stable'), 22, 3)).toBe('Stable')
  const left = removeRegion(two, 'r1')
  expect(left.regions.map(r => r.name)).toEqual(['Barn'])
  expect(addRegion(left, rect, 'Next').regions.at(-1)!.id).toBe('r3')
  expect(regionNodeNames([{ ...rect, id: 'r1', name: 'A.b/c' }, { ...rect, id: 'r2', name: 'A.b/c' }])).toEqual(['A_b_c', 'A_b_c_r2'])
})

// ---------- project files ----------
test('version 2 projects round-trip every layer, version 1 loads without paint and bad paint is rejected', () => {
  const t = paintedTerrain()
  const json = terrainProjectJson(t)
  const parsed = JSON.parse(json)
  expect(parsed.format).toBe(TERRAIN_FORMAT)
  expect(readProject(json)).toEqual(t)
  const v1 = { ...parsed, format: LEGACY_TERRAIN_FORMAT, paint: undefined }
  expect(readProject(JSON.stringify(v1)).paint).toBeUndefined()
  const resized = withHeights(t, 65, generateTerrain('Bigger', 65).heights)
  expect(resized.paint!.material).toHaveLength(65 * 65)
  expect(resized.paint!.regions[0]).toMatchObject({ x0: 4, z0: 4, x1: 24, z1: 24 })
  const bad = (paint: Record<string, unknown>) => JSON.stringify({ ...parsed, paint: { ...parsed.paint, ...paint } })
  for (const invalid of [
    bad({ material: 'AAAA' }),
    bad({ holes: bytesToBase64(new Uint8Array(33 * 33).fill(2)) }),
    bad({ material: bytesToBase64(new Uint8Array(33 * 33).fill(8)) }),
    bad({ slots: [] }),
    bad({ slots: Array.from({ length: 17 }, () => parsed.paint.slots[0]) }),
    bad({ slots: [{ ...parsed.paint.slots[0], texture: 'data:image/png;base64,AAAA' }] }),
    bad({ slots: [{ ...parsed.paint.slots[0], color: [0, 0, 300] }] }),
    bad({ regions: [{ id: 'r1', name: 'X', x0: 5, z0: 0, x1: 2, z1: 3 }] }),
    bad({ regions: [{ id: 'r1', name: 'X', x0: 0, z0: 0, x1: 33, z1: 3 }] }),
    bad({ regions: [{ id: 'r1', name: 'X', x0: 0, z0: 0, x1: 1, z1: 1 }, { id: 'r1', name: 'Y', x0: 0, z0: 0, x1: 1, z1: 1 }] }),
    bad({ tint: '!!!!' }),
  ]) expect(() => readProject(invalid)).toThrow()
})

// ---------- exports ----------
test('holes cut GLB triangles while every vertex keeps a unit normal', async () => {
  const t = dab(generateTerrain('Holes', 33), 'hole', 16, 16, 2)
  const kept = terrainTriangles(33, t.paint.holes)
  expect(kept.length).toBeLessThan(32 * 32 * 6)
  const doc = await new NodeIO().readBinary(await terrainGLB(t))
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0]
  const indices = Array.from(prim.getIndices()!.getArray()!)
  expect(indices).toEqual(Array.from(kept))
  expect(indices.some(i => t.paint.holes[i])).toBe(false)
  const normals = prim.getAttribute('NORMAL')!
  for (let i = 0; i < normals.getCount(); i += 37) expect(Math.hypot(...normals.getElement(i, []))).toBeCloseTo(1, 4)
  const colours = prim.getAttribute('COLOR_0')!
  expect(colours.getElement(0, [])).not.toEqual(colours.getElement(32 * 33 + 32, []))
  await expect(terrainGLB(dab(generateTerrain('Holes', 33), 'hole', 16, 16, 40))).rejects.toThrow(/holes/)
})

test('control maps blend slots into weights that sum to 255 and the shader samples only what is painted', () => {
  const t = paintedTerrain()
  const maps = controlMapsFromMaterials(t.paint.material, 33, 8)
  expect(maps).toHaveLength(2)
  for (let i = 0; i < 33 * 33; i++) {
    let sum = 0
    for (let c = 0; c < 4; c++) sum += maps[0][i * 4 + c] + maps[1][i * 4 + c]
    expect(sum).toBe(255)
  }
  expect(maps[1][(8 * 33 + 24) * 4 + 1]).toBe(255)
  const shader = splatShader({ slots: t.paint.slots.map((s, i) => ({ ...s, texture: i === 1 ? new Uint8Array(1) : undefined })), controls: maps, tint: t.paint.tint })
  expect(shader).toContain('uniform sampler2D control_map_1')
  expect(shader).toContain('uniform sampler2D slot_1_texture')
  expect(shader).toContain('uniform vec4 slot_0_color')
  expect(shader).toContain('tint_map')
  expect(shader).not.toContain('wetness_map')
  expect(shader.match(/uniform sampler2D/g)).toHaveLength(4)
})

test('slot textures stay within the Compatibility renderer sampler budget', async () => {
  expect(textureBudget(8, false, false)).toBe(5)
  expect(textureBudget(8, true, true)).toBe(3)
  expect(textureBudget(16, true, true)).toBe(1)
  const textured: SplatSlot[] = Array.from({ length: 8 }, (_, i) => ({ name: 'S' + i, color: [90, 90, 90], tile: 8, texture: new Uint8Array(1) }))
  const fitted = fitTextureBudget(textured, true, true)
  expect(fitted.map(s => !!s.texture)).toEqual([true, true, true, false, false, false, false, false])
  const controls = controlMapsFromMaterials(new Uint8Array(33 * 33), 33, 8), layer = new Uint8Array(33 * 33)
  const full = { slots: fitted, controls, tint: new Uint8Array(33 * 33 * 4), wetness: layer }
  expect(splatShader(full).match(/uniform sampler2D/g)).toHaveLength(MAX_SPLAT_SAMPLERS)
  expect(() => writeSplat(new JSZip(), { ...full, slots: textured, dir: 'terrain', side: 33, vertexColorMix: 0 })).toThrow(/at most 7/)

  let t: Terrain = dab(dab(generateTerrain('Budget', 33), 'tint', 10, 10, 3), 'wetness', 20, 20, 3)
  const painted = withPaint(t)
  t = { ...painted, paint: { ...painted.paint, slots: painted.paint.slots.map(s => ({ ...s, texture: textureUrl(s.color, s.name) })) } }
  const { blob, summary } = await terrainGodotProject(t, 0)
  expect(summary).toMatchObject({ slots: 8, textures: 3, droppedTextures: 5 })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  expect((await zip.file('terrain/terrain_splat.gdshader')!.async('string')).match(/uniform sampler2D/g)).toHaveLength(MAX_SPLAT_SAMPLERS)
  expect(await zip.file('terrain/README.txt')!.async('string')).toContain('5 textured slot(s) over that budget use their colour')
  expect(JSON.parse(await zip.file('terrain/materials/library.json')!.async('string')).slots[3].texture).toBeNull()
})

test('4096 heightmaps encode a matching R16 and a valid 16-bit PNG, and world recipes accept 4096', () => {
  const t = generateTerrain('Large', 65)
  const map = heightmap16(t.heights, 65, 4096)
  expect(map.r16.length).toBe(4096 * 4096 * 2)
  const png = decodePng(map.png)
  expect([png.width, png.height, png.depth, png.colorType]).toEqual([4096, 4096, 16, 0])
  const r16 = Buffer.from(map.r16.buffer)
  for (const [x, z] of [[0, 0], [4095, 0], [1234, 2345], [4095, 4095]]) {
    const row = z * (png.rowBytes + 1)
    expect(png.raw[row]).toBe(0)
    expect(png.raw.readUInt16BE(row + 1 + x * 2)).toBe(r16.readUInt16LE((z * 4096 + x) * 2))
  }
  expect(r16.readUInt16LE(0)).toBe(Math.round(t.heights[0] * 65535))
  expect(r16.readUInt16LE((4096 * 4096 - 1) * 2)).toBe(Math.round(t.heights[65 * 65 - 1] * 65535))
  expect(readWorldOptions({ heightmapSize: 4096 }).heightmapSize).toBe(4096)
  expect(() => readWorldOptions({ heightmapSize: 8192 })).toThrow()
})

test('a painted terrain export imports and runs in Godot with the splat material, trimesh holes, layers and regions', async () => {
  const testInfo = test.info()
  test.setTimeout(8 * 60_000)
  const t = paintedTerrain()
  const { blob, summary } = await terrainGodotProject(t, 512)
  expect(summary).toEqual({ slots: 8, textures: 1, droppedTextures: 0, regions: 2, holes: t.paint.holes.reduce((n, h) => n + h, 0), heightmap: 512, plants: 0, textureArray: false, assets: 0 })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const text = (name: string) => zip.file(name)!.async('string')
  for (const name of ['project.godot', 'main.tscn', 'terrain/terrain.tscn', 'terrain/terrain.glb', 'terrain/control.png', 'terrain/control2.png', 'terrain/tint.png',
    'terrain/wetness.png', 'terrain/materials/library.json', 'terrain/materials/01_upland.png', 'terrain/terrain_splat.gdshader', 'terrain/terrain_splat.tres',
    'terrain/terrain_layers.gd', 'terrain/terrain_data.gd', 'terrain/terrain_material.gd', 'terrain/heightmap.r16', 'terrain/heightmap16.png', 'terrain/README.txt']) {
    expect(zip.file(name), name).not.toBeNull()
  }
  const scene = await text('terrain/terrain.tscn')
  expect(scene, 'Ground keeps a HeightMapShape3D until the mesh trimesh replaces it').toContain('HeightMapShape3D')
  expect(scene).toContain('mesh_path = NodePath("../Mesh")')
  expect(scene).toContain('[node name="Camp _North_" type="Area3D" parent="Regions"]')
  const library = JSON.parse(await text('terrain/materials/library.json'))
  expect(library.slots[5]).toMatchObject({ name: 'Soil', control: 'control2.png', channel: 'g', texture: null })
  expect(readProject(await text('terrain/terrain.project.json'))).toEqual(t)
  const plainTerrain = generateTerrain('Plain', 33)
  const plainZip = await JSZip.loadAsync(await (await terrainGodotProject(plainTerrain, 0)).blob.arrayBuffer())
  const plainScene = await plainZip.file('terrain/terrain.tscn')!.async('string')
  expect(plainScene).toContain('HeightMapShape3D')
  // mesh_path is always set so run-time edits can rebuild the mesh; without holes the collision stays a height map.
  expect(plainScene).toContain('mesh_path = NodePath("../Mesh")')
  expect(plainZip.file('terrain/tint.png')).toBeNull()

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const at = (gx: number, gz: number) => sample(t, gx, gz)
  await runInGodot(zip, testInfo.outputPath('godot-terrain'), {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', shader: 'res://terrain/terrain_splat.gdshader', side: 33,
    uniforms: ['control_map_1', 'tint_map', 'wetness_map', 'slot_1_texture'], textured_slots: [1],
    ground: [at(24, 24), at(20, 6), at(5, 30), at(30, 14)], holes: [at(8, 8), at(9, 8)],
    shape: 'ConcavePolygonShape3D', faces: terrainTriangles(33, t.paint.holes).length,
    materials: [{ ...at(24, 8), name: 'Soil' }], wet: [at(6, 26)],
    regions: [{ ...at(4, 4), name: 'Camp "North"', node: 'Camp _North_' }, { ...at(11, 11), name: 'Lake', node: 'Lake' }],
  }, 'Painted terrain')
  const plain = (gx: number, gz: number) => sample(plainTerrain, gx, gz)
  await runInGodot(plainZip, testInfo.outputPath('godot-terrain-plain'), {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', shader: 'res://terrain/terrain_splat.gdshader', side: 33,
    uniforms: ['control_map_1'], ground: [plain(3, 3), plain(16, 16), plain(29, 20)], shape: 'HeightMapShape3D', regions: [],
  }, 'Plain terrain')
})

test('a 4096 world export streams the R16 and runs in Godot with the splat material library', async () => {
  const testInfo = test.info()
  test.setTimeout(8 * 60_000)
  // The single-mesh export (a 4096 heightmap otherwise tiles into regions, see world-terrain-scale.spec.ts).
  const world = generateWorld({ seed: 'Splat coast', side: 65, heightmapSize: 4096, regionTiles: 'off' })
  const zip = await JSZip.loadAsync(await (await worldProject(world)).arrayBuffer())
  expect((await zip.file('world/heightmap.r16')!.async('uint8array')).length).toBe(4096 * 4096 * 2)
  const library = JSON.parse(await zip.file('world/materials/library.json')!.async('string'))
  expect(library.slots.map((s: { name: string }) => s.name)).toEqual(WORLD_SLOTS.map(s => s.name))
  for (const slot of library.slots) expect(decodePng(await zip.file('world/' + slot.texture)!.async('uint8array')).width).toBe(128)
  expect(await zip.file('world/world.tscn')!.async('string')).toContain('res://world/terrain_splat.tres')
  expect(await zip.file('world/terrain_splat.tres')!.async('string')).toContain('shader_parameter/vertex_color_mix = 0.5')

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  const t = world.terrain
  await runInGodot(zip, testInfo.outputPath('godot-world-splat'), {
    scene: 'res://overview.tscn', terrain: 'World', mesh: 'Terrain', shader: 'res://world/terrain_splat.gdshader', side: 65,
    uniforms: ['control_map_0', 'control_map_2', 'slot_textures'], textured_slots: [],
    ground: [sample(t, 32, 32), sample(t, 10, 50)],
  }, 'World splat')
})

test('edge blending makes an imported texture repeat without a seam', () => {
  const size = 16, rgba = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba.set([x * 16, y * 16, 128, 255], (y * size + x) * 4)
  const out = blendTileEdges(rgba, size)
  const at = (x: number, y: number) => Array.from(out.subarray((y * size + x) * 4, (y * size + x) * 4 + 4))
  const jump = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
  expect(jump(at(size - 1, 5), at(0, 5))).toBeLessThanOrEqual(16)
  expect(jump(at(5, size - 1), at(5, 0))).toBeLessThanOrEqual(16)
  expect(jump(Array.from(rgba.subarray(0, 4)), at(0, 0))).toBeGreaterThan(64)
  expect(out[(8 * size + 8) * 4]).toBe(rgba[(8 * size + 8) * 4])
})

// ---------- editor UI ----------
async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Terrain Editor', { exact: true }).click()
  await expect(page.getByLabel('Terrain relief')).toBeVisible()
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await button(page, name).click()
  return readFile((await (await pending).path())!)
}

const saveProject = async (page: Page) => JSON.parse((await download(page, 'Save project')).toString())
const layer = (project: { paint: Record<string, string> }, key: string) => Buffer.from(project.paint[key], 'base64')

/** Clicks the relief map at grid sample (gx, gz) of a side × side terrain. */
async function clickSample(page: Page, gx: number, gz: number, side = 65) {
  const relief = page.getByLabel('Terrain relief')
  const box = (await relief.boundingBox())!
  await relief.click({ position: { x: gx / (side - 1) * box.width, y: gz / (side - 1) * box.height } })
}

async function chooseBrush(page: Page, brush: string, radius: number) {
  await page.getByLabel('Brush', { exact: true }).selectOption(brush)
  await page.getByLabel('Radius (cells)').fill(String(radius))
}

/** Godot smoke expectations derived from an exported project: ground, holes, painted materials and regions. */
function expectationsFor(t: Terrain & { paint: TerrainPaint }, extra: Record<string, unknown>) {
  const { side, paint } = t
  const at = (i: number) => sample(t, i % side, Math.floor(i / side))
  const around = [-side - 1, -side, -side + 1, -1, 0, 1, side - 1, side, side + 1]
  const inner = Array.from({ length: side * side }, (_, i) => i).filter(i => i % side > 0 && i % side < side - 1 && i > side && i < side * (side - 1))
  const clear = inner.filter(i => around.every(d => !paint.holes[i + d]))
  const ground = clear.filter((_, k) => k % Math.ceil(clear.length / 5) === 0).map(at)
  const holes = inner.filter(i => paint.holes[i]).slice(0, 3).map(at)
  const materials = [...new Set(paint.material)].flatMap(slot => {
    const i = inner.find(j => around.every(d => paint.material[j + d] === slot))
    return i === undefined ? [] : [{ ...at(i), name: paint.slots[slot].name }]
  })
  const names = regionNodeNames(paint.regions)
  const regions = paint.regions.map(r => {
    const gx = Math.round((r.x0 + r.x1) / 2), gz = Math.round((r.z0 + r.z1) / 2), name = regionAt(paint, gx, gz)
    return { ...sample(t, gx, gz), name, node: names[paint.regions.findIndex(q => q.name === name)] }
  })
  return {
    scene: 'res://main.tscn', terrain: 'Terrain', mesh: 'Mesh', shader: 'res://terrain/terrain_splat.gdshader', side, ground, holes, materials, regions,
    shape: holes.length ? 'ConcavePolygonShape3D' : 'HeightMapShape3D', faces: terrainTriangles(side, paint.holes).length, ...extra,
  }
}

test('paints materials, tint, wetness, holes and named regions with undo, redo and a project round trip', async ({ page }) => {
  await openEditor(page)
  const plain = await saveProject(page)
  expect(plain.format).toBe(TERRAIN_FORMAT)
  expect(plain.paint).toBeUndefined()

  await chooseBrush(page, 'material', 3)
  await page.getByLabel('Material slot').selectOption('5')
  await clickSample(page, 16, 16)
  let project = await saveProject(page)
  expect(project.paint.slots.map((s: { name: string }) => s.name)).toEqual(['Lowland', 'Upland', 'Summit', 'Rock', 'Sand', 'Soil', 'Snow', 'Path'])
  expect(layer(project, 'material')[16 * 65 + 16]).toBe(5)
  await expect(page.getByLabel('Surface palette')).toBeDisabled()

  await chooseBrush(page, 'hole', 2)
  await clickSample(page, 48, 16)
  await chooseBrush(page, 'wetness', 4)
  await page.getByRole('slider', { name: /^Strength/ }).fill('100')
  await clickSample(page, 16, 48)
  await chooseBrush(page, 'tint', 4)
  await page.getByLabel('Tint colour').fill('#ff0000')
  const beforeTint = await saveProject(page)
  await clickSample(page, 48, 48)
  project = await saveProject(page)
  expect(layer(project, 'holes')[16 * 65 + 48]).toBe(1)
  expect(layer(project, 'wetness')[48 * 65 + 16]).toBeGreaterThan(200)
  expect(Array.from(layer(project, 'tint').subarray((48 * 65 + 48) * 4, (48 * 65 + 48) * 4 + 4))).toEqual([255, 0, 0, 255])
  const holePixel = await page.getByLabel('Terrain relief').evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(48, 16, 1, 1).data))
  expect(holePixel).toEqual([18, 18, 22, 255])

  await button(page, 'Undo').click()
  expect(await saveProject(page)).toEqual(beforeTint)
  await button(page, 'Redo').click()
  expect(await saveProject(page)).toEqual(project)
  await expect(button(page, 'Redo')).toBeDisabled()

  await page.getByLabel('Brush', { exact: true }).selectOption('region')
  const relief = page.getByLabel('Terrain relief')
  await relief.scrollIntoViewIfNeeded()
  const box = (await relief.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2, { steps: 4 })
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, { steps: 4 })
  await page.mouse.up()
  const regionName = page.getByLabel('Region 1 name')
  await expect(regionName).toHaveValue('Region 1')
  await regionName.fill('Camp')
  await regionName.press('Enter')
  project = await saveProject(page)
  expect(project.paint.regions).toEqual([{ id: 'r1', name: 'Camp', x0: 6, z0: 6, x1: 26, z1: 19 }])

  await page.getByLabel('Load project').setInputFiles({ name: 'plain.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...plain, format: LEGACY_TERRAIN_FORMAT })) })
  expect((await saveProject(page)).paint).toBeUndefined()
  await expect(page.getByText('No regions yet.')).toBeVisible()
  await page.getByLabel('Load project').setInputFiles({ name: 'painted.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  expect(await saveProject(page)).toEqual(project)
  await expect(page.getByLabel('Region 1 name')).toHaveValue('Camp')
  await page.getByRole('button', { name: 'Delete region 1' }).click()
  expect((await saveProject(page)).paint.regions).toEqual([])
  const broken = { ...project, paint: { ...project.paint, holes: project.paint.material } }
  await page.getByLabel('Load project').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) })
  await expect(page.getByRole('alert')).toHaveText('Could not process this terrain or file.')
})

test('material slots take file, noise and local-agent textures and the Godot export carries them with a 4096 R16', async ({ page }) => {
  test.setTimeout(6 * 60_000)
  const agentPng = Buffer.from(noiseTexture([120, 110, 90], 7, 64))
  const prompts: string[] = []
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate', async route => {
    prompts.push(String(route.request().postDataJSON().prompt))
    await route.fulfill({ contentType: 'image/png', body: agentPng })
  })
  await openEditor(page)
  await button(page, 'Start material layers').click()
  const slot = (n: number) => page.getByRole('group', { name: `Slot ${n}`, exact: true })

  await page.getByLabel('Slot 2 texture file').setInputFiles({ name: 'grass.png', mimeType: 'image/png', buffer: Buffer.from(noiseTexture([90, 140, 70], 3, 64)) })
  await expect(page.getByRole('img', { name: 'Slot 2 texture' })).toHaveJSProperty('naturalWidth', 64)
  await page.getByLabel('Slot 3 texture file').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') })
  await expect(page.getByRole('alert')).toContainText('Use a PNG, JPEG or WebP image')
  await slot(3).getByRole('button', { name: 'Noise texture' }).click()
  await expect(page.getByRole('img', { name: 'Slot 3 texture' })).toHaveJSProperty('naturalWidth', 128)

  await slot(8).getByRole('button', { name: 'Generate with local agent' }).click()
  await page.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await button(page, 'Connect').click()
  await button(page, 'Generate image').click()
  await button(page, 'Use in this tool').click()
  await expect(page.getByRole('img', { name: 'Slot 8 texture' })).toHaveJSProperty('naturalWidth', 64)
  expect(prompts[0]).toContain('Seamless tileable Path ground texture')

  await page.getByLabel('Slot 1 name').fill('Meadow')
  await page.getByLabel('Slot 1 name').press('Enter')
  const colour = page.getByLabel('Slot 1 colour')
  const firstColour = await colour.inputValue()
  for (const hex of ['#112233', '#224433', '#336633']) await colour.fill(hex)
  await button(page, 'Undo').click()
  await expect(colour, 'one colour edit is one undo step').toHaveValue(firstColour)
  await button(page, 'Redo').click()
  await expect(colour).toHaveValue('#336633')
  const tiling = page.getByLabel('Slot 1 tiling (m)')
  await tiling.selectText()
  await tiling.pressSequentially('24')
  await expect(tiling).toHaveValue('24')
  await button(page, 'Undo').click()
  await expect(tiling, 'typed digits are one undo step').toHaveValue('8')
  await expect(colour).toHaveValue('#336633')
  await button(page, 'Add slot').click()
  await expect(page.getByLabel('Slot 9 name')).toHaveValue('Material 9')
  for (const n of [4, 5]) await slot(n).getByRole('button', { name: 'Noise texture' }).click()
  const limit = page.getByRole('alert').filter({ hasText: 'has room for 4 slot texture(s)' })
  await expect(limit).toBeVisible()
  for (const n of [4, 5]) await slot(n).getByRole('button', { name: 'Remove texture' }).click()
  await expect(limit).toHaveCount(0)
  await chooseBrush(page, 'material', 4)
  await page.getByLabel('Material slot').selectOption('8')
  await clickSample(page, 40, 40)
  await chooseBrush(page, 'hole', 2)
  await clickSample(page, 20, 44)
  await page.getByLabel('Brush', { exact: true }).selectOption('region')
  const relief = page.getByLabel('Terrain relief')
  const box = (await relief.boundingBox())!
  await relief.dragTo(relief, { sourcePosition: { x: box.width * 0.55, y: box.height * 0.05 }, targetPosition: { x: box.width * 0.9, y: box.height * 0.3 } })
  await expect(page.getByLabel('Region 1 name')).toHaveValue('Region 1')

  const project = readProject((await download(page, 'Save project')).toString())
  expect(project.paint!.slots[0]).toMatchObject({ name: 'Meadow', color: [0x33, 0x66, 0x33] })
  expect(project.paint!.slots.filter(s => s.texture)).toHaveLength(3)
  await page.getByLabel('16-bit heightmap size').selectOption('4096')
  await expect(page.getByText(/4096 × 4096 adds about 64 MB/)).toBeVisible()
  const zip = await JSZip.loadAsync(await download(page, 'Export Godot 4 terrain'))
  await expect(page.getByRole('status').filter({ hasText: 'Exported' })).toHaveText(/Exported 9 material slots, 3 texture\(s\), 1 region\(s\) and \d+ hole sample\(s\)\./)
  expect((await zip.file('terrain/heightmap.r16')!.async('uint8array')).length).toBe(4096 * 4096 * 2)
  for (const name of ['terrain/control.png', 'terrain/control2.png', 'terrain/control3.png', 'terrain/materials/01_upland.png', 'terrain/materials/02_summit.png', 'terrain/materials/07_path.png']) {
    expect(zip.file(name), name).not.toBeNull()
  }
  const exported = readProject(await zip.file('terrain/terrain.project.json')!.async('string'))
  expect(exported).toEqual(project)
  expect(await zip.file('terrain/terrain_splat.tres')!.async('string')).toContain('shader_parameter/control_map_2 = ExtResource(')

  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  await runInGodot(zip, test.info().outputPath('godot-editor-terrain'), expectationsFor(exported as Terrain & { paint: TerrainPaint },
    { uniforms: ['control_map_2', 'slot_1_texture', 'slot_7_texture', 'slot_8_color'], textured_slots: [1, 2, 7] }), 'Editor terrain')
})

test('the World Generator warns before a 4096 heightmap export', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  // Entry 17 opens the terrain plugin view; the World Generator DLC is one switch away.
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'town sites' })).toBeVisible()
  const warning = page.getByText(/4096 × 4096 adds about 64 MB/)
  await expect(warning).toHaveCount(0)
  await page.getByLabel('16-bit heightmap size').selectOption('4096')
  await expect(warning).toBeVisible()
  await page.getByLabel('16-bit heightmap size').selectOption('2048')
  await expect(warning).toHaveCount(0)
})
