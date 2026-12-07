// Godot 4 splat material shared by the Terrain Editor and World Generator exports: a generated shader that
// blends material slots by RGBA control maps (control.png holds slots 1-4, control2.png slots 5-8, ...; above 16
// slots every map is one layer of control_array.png, a Texture2DArray), optional tint and wetness maps, and a
// material library folder with each slot's texture.
import type JSZip from 'jszip'
import { LEGACY_MAX_SLOTS, WET_DARKEN } from './terrainPaint'
import { encodePng } from './worldRasters'
import { CLOUD_NOISE_GLSL, CLOUD_SHADOW_GROUP, cloudShadowUniforms } from './worldSky'

export interface SplatSlot {
  name: string
  /** sRGB 0-255; the albedo of a slot without a texture. */
  color: readonly [number, number, number]
  /** Metres covered by one texture repeat. */
  tile: number
  /** PNG bytes of a tileable texture. */
  texture?: Uint8Array
}

export interface SplatInput {
  /** Folder inside the Godot project, for example 'terrain' or 'world'. */
  dir: string
  side: number
  slots: readonly SplatSlot[]
  /**
   * RGBA weight maps (side × side × 4); slot s uses channel s % 4 of map floor(s / 4). Above 16 slots they are
   * written as the layers of one Texture2DArray (control_array.png), so 32 slots need a single control sampler.
   */
  controls: readonly Uint8Array[]
  /** RGB tint plus amount per sample. */
  tint?: Uint8Array
  /** Wetness per sample. */
  wetness?: Uint8Array
  /** 0-1 blend towards the mesh vertex colour (the World Generator keeps some biome colour this way). */
  vertexColorMix: number
  /** Cloud shadows on the ground (cover 0-1, cloud scale per metre), driven at run time by environment.gd. */
  clouds?: { cover: number; scale: number }
  /** Every slot texture packed into one Texture2DArray, so all textured slots share a single sampler. */
  slotArray?: SlotArray
}

/** `layers[s]` is slot s's layer, or -1 for a slot without a texture; `png` is the vertical strip of size × size layers. */
export interface SlotArray { size: number; layers: readonly number[]; png: Uint8Array }

export const SPLAT_SHADER_FILE = 'terrain_splat.gdshader'
export const SPLAT_MATERIAL_FILE = 'terrain_splat.tres'
export const MATERIAL_SCRIPT_FILE = 'terrain_material.gd'
export const LIBRARY_FORMAT = 'spritebook-material-library-1'
export const SLOT_ARRAY_FILE = 'materials/slot_array.png'
export const CONTROL_ARRAY_FILE = 'control_array.png'
const CHANNELS = 'rgba'

/** True when the control maps of `slotCount` slots are packed into one Texture2DArray (more than 16 slots). */
export const usesControlArray = (slotCount: number): boolean => slotCount > LEGACY_MAX_SLOTS

/** Samplers the control maps take: one per 4 slots, or one array above 16 slots. */
const controlSamplers = (slotCount: number): number => usesControlArray(slotCount) ? 1 : Math.ceil(slotCount / 4)

/**
 * Most samplers the splat shader may declare. WebGL 2 and many mobile GPUs give a fragment shader 16 texture
 * units, and Godot's Compatibility renderer binds its own textures to units max-2 down to max-9 (sky radiance,
 * shadows, lightmaps, screen and depth copies, two reflection probes), which leaves units 0-6 for the material.
 */
export const MAX_SPLAT_SAMPLERS = 7

/** How many slot textures fit beside the control maps (one per 4 slots, or one array) and the optional tint and wetness maps. */
export function textureBudget(slotCount: number, tint: boolean, wetness: boolean): number {
  return Math.max(0, MAX_SPLAT_SAMPLERS - controlSamplers(slotCount) - (tint ? 1 : 0) - (wetness ? 1 : 0))
}

/** Keeps the first textures that fit the budget; later textured slots fall back to their colour. */
export function fitTextureBudget(slots: readonly SplatSlot[], tint: boolean, wetness: boolean): SplatSlot[] {
  const budget = textureBudget(slots.length, tint, wetness)
  let kept = 0
  return slots.map(slot => {
    if (!slot.texture) return slot
    if (kept < budget) { kept += 1; return slot }
    return { name: slot.name, color: slot.color, tile: slot.tile }
  })
}

type ShaderInput = Pick<SplatInput, 'slots' | 'controls' | 'tint' | 'wetness' | 'clouds' | 'slotArray'>

const samplerCount = (input: ShaderInput) => controlSamplers(input.slots.length) + (input.tint ? 1 : 0) + (input.wetness ? 1 : 0)
  + (input.slotArray ? 1 : input.slots.filter(s => s.texture).length)

/** Layer of slot s in the slot array, or -1 when the slot samples its own texture or has none. */
const arrayLayer = (input: ShaderInput, s: number) => input.slotArray?.layers[s] ?? -1

/**
 * Copy of an RGBA tint map in which every untinted texel takes the RGB of its tinted neighbours (weighted by their
 * amount). The tint keeps a straight colour, so without this, linear filtering between a tinted texel and an
 * untinted (black) one would pull the tint towards black along every painted edge.
 */
export function bleedTint(tint: Uint8Array, side: number): Uint8Array {
  const out = tint.slice()
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    const o = (z * side + x) * 4
    if (tint[o + 3]) continue
    const sum = [0, 0, 0]
    let total = 0
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue
      const j = (nz * side + nx) * 4, a = tint[j + 3]
      for (let c = 0; c < 3; c++) sum[c] += tint[j + c] * a
      total += a
    }
    if (total) for (let c = 0; c < 3; c++) out[o + c] = Math.round(sum[c] / total)
  }
  return out
}

export const controlFileName = (map: number): string => map ? `control${map + 1}.png` : 'control.png'

/** materials/NN_slug.png; names without ASCII letters or digits become "slot". */
export function slotFileName(index: number, name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'slot'
  return `${String(index).padStart(2, '0')}_${slug}.png`
}

/** Blends the per-sample slot index over a 3 × 3 neighbourhood into RGBA weights that sum to 255. */
export function controlMapsFromMaterials(material: Uint8Array, side: number, slotCount: number): Uint8Array[] {
  const maps = Array.from({ length: Math.ceil(slotCount / 4) }, () => new Uint8Array(side * side * 4))
  const weights = new Float32Array(slotCount)
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    weights.fill(0)
    let total = 0
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= side || nz >= side) continue
      const w = 4 >> (Math.abs(dx) + Math.abs(dz))
      weights[Math.min(slotCount - 1, material[nz * side + nx])] += w
      total += w
    }
    const bytes = Array.from(weights, w => Math.round(w / total * 255))
    const largest = bytes.indexOf(Math.max(...bytes))
    bytes[largest] += 255 - bytes.reduce((sum, b) => sum + b, 0)
    const i = z * side + x
    bytes.forEach((b, s) => { maps[s >> 2][i * 4 + (s & 3)] = b })
  }
  return maps
}

const glslFloat = (n: number) => Number.isInteger(n) ? n.toFixed(1) : String(Math.round(n * 10000) / 10000)
const srgb = (c: readonly number[]) => c.map(v => glslFloat(v / 255)).join(', ')

function slotUniforms(input: ShaderInput): string[] {
  return input.slots.flatMap((slot, s) => {
    if (!slot.texture) return [`uniform vec4 slot_${s}_color : source_color = vec4(${srgb(slot.color)}, 1.0);`]
    const tile = `uniform float slot_${s}_tile = ${glslFloat(slot.tile)};`
    return arrayLayer(input, s) >= 0 ? [tile] : [`uniform sampler2D slot_${s}_texture : source_color, filter_linear_mipmap, repeat_enable;`, tile]
  })
}

/** The generated spatial shader; only textured slots (or one slot array), tint and wetness add samplers. */
export function splatShader(input: ShaderInput): string {
  const { slots, controls, clouds } = input
  const uniforms = [
    'uniform float grid_side = 2.0;',
    'uniform float vertex_color_mix : hint_range(0.0, 1.0) = 0.0;',
    ...(usesControlArray(slots.length) ? ['uniform sampler2DArray control_maps : hint_default_black, filter_linear, repeat_disable;']
      : controls.map((_, k) => `uniform sampler2D control_map_${k} : hint_default_black, filter_linear, repeat_disable;`)),
    ...(input.tint ? ['uniform sampler2D tint_map : source_color, hint_default_transparent, filter_linear, repeat_disable;'] : []),
    ...(input.wetness ? ['uniform sampler2D wetness_map : hint_default_black, filter_linear, repeat_disable;'] : []),
    ...(input.slotArray ? ['uniform sampler2DArray slot_textures : source_color, filter_linear_mipmap, repeat_enable;'] : []),
    ...slotUniforms(input),
    ...(clouds ? cloudShadowUniforms(clouds.cover, clouds.scale) : []),
  ]
  const weight = (s: number) => `w${s >> 2}.${CHANNELS[s & 3]}`
  const albedo = (s: number) => !slots[s].texture ? `slot_${s}_color.rgb`
    : arrayLayer(input, s) >= 0 ? `texture(slot_textures, vec3(local_xz / slot_${s}_tile, ${glslFloat(arrayLayer(input, s))})).rgb`
      : `texture(slot_${s}_texture, local_xz / slot_${s}_tile).rgb`
  const body = [
    '\tvec2 grid_uv = (UV * (grid_side - 1.0) + 0.5) / grid_side;',
    ...controls.map((_, k) => usesControlArray(slots.length) ? `\tvec4 w${k} = texture(control_maps, vec3(grid_uv, ${glslFloat(k)}));`
      : `\tvec4 w${k} = texture(control_map_${k}, grid_uv);`),
    '\tvec3 albedo = vec3(0.0);',
    ...slots.map((_, s) => `\talbedo += ${weight(s)} * ${albedo(s)};`),
    `\talbedo /= max(${slots.map((_, s) => weight(s)).join(' + ')}, 0.0001);`,
    '\talbedo = mix(albedo, COLOR.rgb, vertex_color_mix);',
    ...(input.tint ? ['\tvec4 tint = texture(tint_map, grid_uv);', '\talbedo = mix(albedo, tint.rgb, tint.a);'] : []),
    input.wetness ? '\tfloat wet = texture(wetness_map, grid_uv).r;' : '\tfloat wet = 0.0;',
    `\tALBEDO = albedo * (1.0 - ${glslFloat(WET_DARKEN)} * wet);`,
    ...(clouds ? ['\tALBEDO *= 1.0 - cloud_shadow * cloud_density(world_xz);'] : []),
    '\tROUGHNESS = mix(0.92, 0.3, wet);',
  ]
  return [
    'shader_type spatial;',
    'render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;',
    '',
    `// SpriteBook terrain splat: ${slots.length} material slots blended by ${controls.length} control map(s).`,
    ...uniforms,
    '',
    'varying vec2 local_xz;',
    ...(clouds ? ['varying vec2 world_xz;', '', CLOUD_NOISE_GLSL] : []),
    '',
    'void vertex() {',
    '\tlocal_xz = VERTEX.xz;',
    ...(clouds ? ['\tworld_xz = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;'] : []),
    '}',
    '',
    'void fragment() {',
    ...body,
    '}',
    '',
  ].join('\n')
}

const color = (c: readonly number[]) => `Color(${c.map(v => glslFloat(v / 255)).join(', ')}, 1)`

/** terrain_splat.tres: the ShaderMaterial with every map and slot parameter set. */
export function splatMaterial(input: SplatInput): string {
  const externals: string[] = [], params: string[] = []
  const ext = (type: string, file: string) => {
    externals.push(`[ext_resource type="${type}" path="res://${input.dir}/${file}" id="${externals.length + 1}"]`)
    return `ExtResource("${externals.length}")`
  }
  const shader = ext('Shader', SPLAT_SHADER_FILE)
  params.push(`shader_parameter/grid_side = ${glslFloat(input.side)}`, `shader_parameter/vertex_color_mix = ${glslFloat(input.vertexColorMix)}`)
  if (usesControlArray(input.slots.length)) params.push(`shader_parameter/control_maps = ${ext('CompressedTexture2DArray', CONTROL_ARRAY_FILE)}`)
  else input.controls.forEach((_, k) => params.push(`shader_parameter/control_map_${k} = ${ext('Texture2D', controlFileName(k))}`))
  if (input.tint) params.push(`shader_parameter/tint_map = ${ext('Texture2D', 'tint.png')}`)
  if (input.wetness) params.push(`shader_parameter/wetness_map = ${ext('Texture2D', 'wetness.png')}`)
  if (input.slotArray) params.push(`shader_parameter/slot_textures = ${ext('CompressedTexture2DArray', SLOT_ARRAY_FILE)}`)
  input.slots.forEach((slot, s) => params.push(...(!slot.texture ? [`shader_parameter/slot_${s}_color = ${color(slot.color)}`]
    : arrayLayer(input, s) >= 0 ? [`shader_parameter/slot_${s}_tile = ${glslFloat(slot.tile)}`]
      : [`shader_parameter/slot_${s}_texture = ${ext('Texture2D', 'materials/' + slotFileName(s, slot.name))}`, `shader_parameter/slot_${s}_tile = ${glslFloat(slot.tile)}`])))
  if (input.clouds) params.push(`shader_parameter/cloud_cover = ${glslFloat(input.clouds.cover)}`)
  return [
    `[gd_resource type="ShaderMaterial" load_steps=${externals.length + 1} format=3]`, '', ...externals, '',
    '[resource]', 'render_priority = 0', `shader = ${shader}`, ...params, '',
  ].join('\n')
}

/** materials/library.json: every slot with its colour, tiling, texture file and control channel (and layer, above 16 slots). */
export function libraryJson(input: SplatInput): string {
  const hex = (c: readonly number[]) => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
  const packed = usesControlArray(input.slots.length)
  return JSON.stringify({
    format: LIBRARY_FORMAT,
    slots: input.slots.map((slot, s) => ({
      index: s, name: slot.name, color: hex(slot.color), tile: slot.tile,
      texture: slot.texture ? 'materials/' + slotFileName(s, slot.name) : null,
      control: packed ? CONTROL_ARRAY_FILE : controlFileName(s >> 2), ...(packed ? { controlLayer: s >> 2 } : {}), channel: CHANNELS[s & 3],
      ...(arrayLayer(input, s) >= 0 ? { arrayLayer: arrayLayer(input, s) } : {}),
    })),
    ...(input.slotArray ? { slotArray: SLOT_ARRAY_FILE } : {}),
    ...(packed ? { controlArray: CONTROL_ARRAY_FILE } : {}),
  }, null, 2)
}

/** Applies the splat material to every MeshInstance3D imported from the terrain GLB (also in the editor). */
export const TERRAIN_MATERIAL_GD = `@tool
extends Node3D
## Applies a SpriteBook terrain material to every mesh imported from the terrain GLB.
## The GLB keeps baked vertex colours for other tools; in Godot the splat material replaces them.
## A SpriteBook environment.gd drives the cloud shadows through set_cloud_shadow (group "${CLOUD_SHADOW_GROUP}").

@export var material: Material:
\tset(value):
\t\tmaterial = value
\t\tif is_inside_tree():
\t\t\tapply_material()

func _enter_tree() -> void:
\tadd_to_group("${CLOUD_SHADOW_GROUP}")

func _ready() -> void:
\tapply_material()

func apply_material() -> void:
\tfor child in find_children("*", "MeshInstance3D", true, false):
\t\t(child as MeshInstance3D).material_override = material

## Cloud cover (0-1) and how much a full cloud darkens the ground now (0 at night).
func set_cloud_shadow(cover: float, strength: float) -> void:
\tvar shader_material := material as ShaderMaterial
\tif shader_material == null:
\t\treturn
\tshader_material.set_shader_parameter("cloud_cover", cover)
\tshader_material.set_shader_parameter("cloud_shadow", strength)
`

/**
 * Import settings for data maps: Godot would otherwise bleed colour into transparent texels (fix_alpha_border)
 * and switch the maps to lossy VRAM compression once a 3D material uses them, both of which change the weights.
 */
export const DATA_MAP_IMPORT = [
  '[remap]', '', 'importer="texture"', 'type="CompressedTexture2D"', '', '[params]', '',
  'compress/mode=0', 'mipmaps/generate=false', 'process/fix_alpha_border=false', 'detect_3d/compress_to=0', '',
].join('\n')

/** Import settings for a texture array strip: lossless, one layer per vertical slice; mipmaps for colour textures only. */
function arrayImport(layers: number, mipmaps: boolean): string {
  return [
    '[remap]', '', 'importer="2d_array_texture"', 'type="CompressedTexture2DArray"', '', '[params]', '',
    'compress/mode=0', `mipmaps/generate=${mipmaps}`, 'slices/horizontal=1', `slices/vertical=${layers}`, '',
  ].join('\n')
}

/** Import settings for the slot texture array: lossless, mipmapped, one layer per vertical slice. */
export const slotArrayImport = (layers: number): string => arrayImport(layers, true)
/** Import settings for the control map array: lossless and without mipmaps, so the weights stay exact. */
export const controlArrayImport = (layers: number): string => arrayImport(layers, false)

/** The control maps stacked as one vertical strip of side × side layers. */
function controlStrip(controls: readonly Uint8Array[], side: number): Uint8Array {
  const strip = new Uint8Array(side * side * 4 * controls.length)
  controls.forEach((map, k) => strip.set(map, k * side * side * 4))
  return encodePng(side, side * controls.length, 6, 8, strip)
}

function dataMap(zip: JSZip, path: string, png: Uint8Array): void {
  zip.file(path, png)
  zip.file(path + '.import', DATA_MAP_IMPORT)
}

/** Writes the shader, material, script, maps and material library into `dir`. */
export function writeSplat(zip: JSZip, input: SplatInput): void {
  const { dir, side, slots } = input
  if (!slots.length || input.controls.length !== Math.ceil(slots.length / 4)) throw new Error('Control maps do not match the material slots')
  if (samplerCount(input) > MAX_SPLAT_SAMPLERS) throw new Error(`The splat material may use at most ${MAX_SPLAT_SAMPLERS} textures (see fitTextureBudget)`)
  if (usesControlArray(slots.length)) {
    zip.file(`${dir}/${CONTROL_ARRAY_FILE}`, controlStrip(input.controls, side))
    zip.file(`${dir}/${CONTROL_ARRAY_FILE}.import`, controlArrayImport(input.controls.length))
  } else input.controls.forEach((map, k) => dataMap(zip, `${dir}/${controlFileName(k)}`, encodePng(side, side, 6, 8, map)))
  if (input.tint) dataMap(zip, `${dir}/tint.png`, encodePng(side, side, 6, 8, bleedTint(input.tint, side)))
  if (input.wetness) dataMap(zip, `${dir}/wetness.png`, encodePng(side, side, 0, 8, input.wetness))
  slots.forEach((slot, s) => { if (slot.texture) zip.file(`${dir}/materials/${slotFileName(s, slot.name)}`, slot.texture) })
  if (input.slotArray) {
    zip.file(`${dir}/${SLOT_ARRAY_FILE}`, input.slotArray.png)
    zip.file(`${dir}/${SLOT_ARRAY_FILE}.import`, slotArrayImport(Math.max(...input.slotArray.layers) + 1))
  }
  zip.file(`${dir}/materials/library.json`, libraryJson(input))
  zip.file(`${dir}/${SPLAT_SHADER_FILE}`, splatShader(input))
  zip.file(`${dir}/${SPLAT_MATERIAL_FILE}`, splatMaterial(input))
  zip.file(`${dir}/${MATERIAL_SCRIPT_FILE}`, TERRAIN_MATERIAL_GD)
}

function hash(seed: number, x: number, z: number): number {
  let n = seed ^ Math.imul(x, 374761393) ^ Math.imul(z, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

/** Smooth value noise that repeats every `period` lattice cells, so the texture tiles without seams. */
function periodicNoise(seed: number, u: number, v: number, period: number): number {
  const x = Math.floor(u), z = Math.floor(v), fx = u - x, fz = v - z
  const a = fx * fx * (3 - 2 * fx), b = fz * fz * (3 - 2 * fz)
  const at = (i: number, j: number) => hash(seed, (x + i) % period, (z + j) % period)
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b
}

export function nameSeed(name: string): number {
  let h = 2166136261
  for (const char of name) h = Math.imul(h ^ char.charCodeAt(0), 16777619)
  return h
}

/** Raw tileable RGBA pixels (size × size × 4) around `rgb`: two octaves of periodic value noise plus fine grain. */
export function noisePixels(rgb: readonly number[], seed: number, size = 128): Uint8Array {
  const pixels = new Uint8Array(size * size * 4)
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const coarse = periodicNoise(seed, x / size * 6, z / size * 6, 6), fine = periodicNoise(seed + 1, x / size * 24, z / size * 24, 24)
    const shade = 1 + (coarse - 0.5) * 0.3 + (fine - 0.5) * 0.16 + (hash(seed + 2, x, z) - 0.5) * 0.08
    pixels.set([...rgb.map(c => Math.max(0, Math.min(255, Math.round(c * shade)))), 255], (z * size + x) * 4)
  }
  return pixels
}

/** Tileable RGBA PNG around `rgb` (noisePixels encoded). */
export function noiseTexture(rgb: readonly number[], seed: number, size = 128): Uint8Array {
  return encodePng(size, size, 6, 8, noisePixels(rgb, seed, size))
}
