// Terrain Editor → Godot 4 project ZIP: splat-material terrain with cloud shadows, hole-aware and editable collision,
// paint layers, regions, painted vegetation, navigation, water and the shared day/night and weather environment.
import JSZip from 'jszip'
import { enableEditorPlugins, GODOT_ADDON_DIRS, writeGodotAddon, type GodotAddonFiles } from './godotAddons'
import { terrainGLB, withPaint, type Terrain } from './terrain'
import { terrainLayersScript, terrainReadme } from './terrainGodotScripts'
import { countHoles, tintUsed, wetnessUsed, type TerrainPaint, type TerrainRegion } from './terrainPaint'
import { plantsToVegetation } from './terrainPlants'
import { terrainFormat, terrainProjectJson, textureBytes } from './terrainProject'
import { controlMapsFromMaterials, MATERIAL_SCRIPT_FILE, SPLAT_MATERIAL_FILE, writeSplat } from './terrainSplat'
import { prepareSlotTextures } from './terrainTextureArray'
import { writeVegetationAssets, type VegetationExportOptions } from './vegetationGodot'
import { cloudSettings, writeEnvironmentFiles } from './worldEnvironment'
import { addVegetationNodes, SceneText } from './worldGodotScene'
import { TERRAIN_DATA_GD, VEGETATION_GD, WATER_SHADER } from './worldGodotScripts'
import { addNavigation, NAVIGATION_GD, NAVIGATION_SCRIPT } from './worldNavigation'
import { heightmap16 } from './worldRasters'
import { sampleHeight } from './worldSample'
import { HEIGHTMAP_SIZES, type VegetationInstance, type WorldWeather } from './worldTypes'

/** 16-bit heightmap sizes (shared with the World Generator); 0 keeps the editor grid. */
export const TERRAIN_HEIGHTMAP_SIZES = HEIGHTMAP_SIZES
export type TerrainHeightmapSize = typeof HEIGHTMAP_SIZES[number]

/** Starting weather and a water plane at `waterLevel` percent of the height range (0 for none). */
export interface TerrainEnvironmentOptions { weather: WorldWeather; waterLevel: number }
export const DEFAULT_TERRAIN_ENVIRONMENT: TerrainEnvironmentOptions = { weather: 'clear', waterLevel: 0 }
export const MAX_WATER_LEVEL = 90
/** Collision node the SpriteBook Terrain add-on generates under its SpriteBookTerrain node. */
const ADDON_COLLISION_NODE = 'TerrainBody/Shape'

/** Export settings: starting weather and water level (defaults: clear, no water) and the optional Terrain add-on. */
export interface TerrainGodotOptions extends Partial<TerrainEnvironmentOptions> {
  /** SpriteBook Terrain add-on files: included and enabled, and terrain.tscn becomes an editable SpriteBookTerrain. */
  addon?: GodotAddonFiles
  /** False: only the nearest vegetation detail level casts shadows. Default true. */
  farShadows?: boolean
  /** True: vegetation with detail levels casts shadows from a low-detail shadow proxy. Default false. */
  shadowProxies?: boolean
  /** True: far vegetation detail levels cast shadows from shadow-only impostors (needs farShadows). Default false. */
  shadowImpostors?: boolean
}

/** writeGodotTerrain settings: the environment, whether terrain.tscn is the add-on's SpriteBookTerrain, vegetation shadows. */
export interface TerrainWriteOptions extends Partial<TerrainEnvironmentOptions> {
  editable?: boolean; farShadows?: boolean; shadowProxies?: boolean; shadowImpostors?: boolean
}

const environmentOf = (o: Partial<TerrainEnvironmentOptions>): TerrainEnvironmentOptions => ({
  weather: o.weather ?? DEFAULT_TERRAIN_ENVIRONMENT.weather, waterLevel: o.waterLevel ?? DEFAULT_TERRAIN_ENVIRONMENT.waterLevel,
})

/**
 * `textures` counts the slot textures the material samples; `droppedTextures` those exported as colours;
 * `textureArray` says all slot textures share one Texture2DArray.
 */
export interface TerrainExportSummary {
  slots: number; textures: number; droppedTextures: number; regions: number; holes: number; heightmap: number
  plants: number; textureArray: boolean
  /** Plant asset files bundled in terrain/vegetation/. */
  assets: number
}

const num = (n: number): string => {
  const v = Math.round(n * 1000) / 1000
  return Object.is(v, -0) ? '0' : String(v)
}
const vec3 = (x: number, y: number, z: number) => `Vector3(${num(x)}, ${num(y)}, ${num(z)})`
const REGION_MARGIN = 2

/** Godot node names for the regions: reserved characters replaced, duplicates suffixed with the region id. */
export function regionNodeNames(regions: readonly TerrainRegion[]): string[] {
  const used = new Set<string>()
  return regions.map(region => {
    // eslint-disable-next-line no-control-regex
    const clean = region.name.replace(/[.:@/"%\\\u0000-\u001f]/g, '_').trim() || region.id
    const name = used.has(clean) ? `${clean}_${region.id}` : clean
    used.add(name)
    return name
  })
}

function addRegions(scene: SceneText, t: Terrain, paint: TerrainPaint): void {
  const { side, span, relief } = t, step = span / (side - 1)
  scene.node('Regions', { type: 'Node3D' }, '.')
  const names = regionNodeNames(paint.regions)
  paint.regions.forEach((region, k) => {
    const width = Math.max(step, (region.x1 - region.x0) * step), depth = Math.max(step, (region.z1 - region.z0) * step)
    const centre = (a: number, b: number) => (a + b) / 2 * step - span / 2
    const box = scene.sub('BoxShape3D', 'Region_' + region.id, ['size = ' + vec3(width, relief + REGION_MARGIN * 2, depth)])
    scene.node(names[k], { type: 'Area3D' }, 'Regions', ['position = ' + vec3(centre(region.x0, region.x1), relief / 2, centre(region.z0, region.z1)),
      'metadata/region_id = ' + JSON.stringify(region.id), 'metadata/name = ' + JSON.stringify(region.name),
      `metadata/grid_rect = Rect2i(${region.x0}, ${region.z0}, ${region.x1 - region.x0}, ${region.z1 - region.z0})`])
    scene.node('Shape', { type: 'CollisionShape3D' }, 'Regions/' + names[k], ['shape = ' + box])
  })
}

/** Water surface height in metres for an environment option (0 when there is no water). */
export const waterHeight = (t: Pick<Terrain, 'relief'>, env: TerrainEnvironmentOptions): number =>
  env.waterLevel > 0 ? Math.min(MAX_WATER_LEVEL, env.waterLevel) / 100 * t.relief : 0

function addSea(scene: SceneText, t: Terrain, y: number): void {
  const shader = scene.ext('Shader', 'res://terrain/water.gdshader')
  const material = scene.sub('ShaderMaterial', 'WaterMaterial', ['render_priority = 0', 'shader = ' + shader,
    'shader_parameter/wave_scale = ' + num(0.08 * 192 / Math.max(32, t.span))])
  const plane = scene.sub('PlaneMesh', 'SeaMesh', ['material = ' + material, `size = Vector2(${num(t.span)}, ${num(t.span)})`,
    'subdivide_width = 48', 'subdivide_depth = 48'])
  scene.node('Sea', { type: 'MeshInstance3D' }, '.', ['position = ' + vec3(0, y, 0), 'mesh = ' + plane])
}

/** Plants of a terrain as world vegetation instances standing on the height grid. */
export function terrainVegetation(t: Terrain & { paint: TerrainPaint }): VegetationInstance[] {
  const field = { side: t.side, span: t.span, relief: t.relief, step: t.span / (t.side - 1), sea: 0, heights: t.heights }
  return plantsToVegetation(t.paint.plants, t.span, (x, z) => sampleHeight(field, x, z))
}

/** Water plane (when the level is above 0), painted vegetation and the navigation region of a terrain scene. */
function addSurroundings(scene: SceneText, t: Terrain, paint: TerrainPaint, env: TerrainEnvironmentOptions, vegetation: VegetationExportOptions): void {
  const water = waterHeight(t, env)
  if (water > 0) addSea(scene, t, water)
  addVegetationNodes(scene, terrainVegetation({ ...t, paint }), { span: t.span, dir: 'terrain', assets: t.plantAssets, ...vegetation })
  addNavigation(scene, { dir: 'terrain', parent: '.', span: t.span, relief: t.relief, waterLevel: water })
}

/**
 * terrain/terrain.tscn: mesh with the splat material, ground collision, the data node, regions, painted vegetation,
 * navigation and an optional water plane. Ground always ships a HeightMapShape3D, so the terrain has collision in
 * the editor and when a script fails to load; with holes, TerrainData replaces it at run time with a trimesh of the
 * imported terrain.glb triangles (mesh_path also lets run-time edits rebuild the mesh).
 */
export function terrainScene(t: Terrain, paint: TerrainPaint, env: TerrainEnvironmentOptions = DEFAULT_TERRAIN_ENVIRONMENT,
  vegetation: VegetationExportOptions = {}): string {
  const { side, span, heights, relief } = t, step = span / (side - 1)
  const scene = new SceneText()
  const glb = scene.ext('PackedScene', 'res://terrain/terrain.glb')
  const materialScript = scene.ext('Script', 'res://terrain/' + MATERIAL_SCRIPT_FILE)
  const material = scene.ext('Material', 'res://terrain/' + SPLAT_MATERIAL_FILE)
  const layers = scene.ext('Script', 'res://terrain/terrain_layers.gd')
  const ground = scene.sub('HeightMapShape3D', 'GroundShape', ['map_width = ' + side, 'map_depth = ' + side,
    'map_data = PackedFloat32Array(' + Array.from(heights, h => (h * relief / step).toFixed(6)).join(',') + ')'])
  scene.node('Terrain', { type: 'Node3D' }, null)
  scene.node('Mesh', { instance: glb }, '.', ['script = ' + materialScript, 'material = ' + material])
  scene.node('Ground', { type: 'StaticBody3D' }, '.')
  scene.node('Shape', { type: 'CollisionShape3D' }, 'Ground', ['scale = ' + vec3(step, step, step), 'shape = ' + ground])
  scene.node('TerrainData', { type: 'Node' }, '.', ['script = ' + layers, 'data_path = "res://terrain/terrain.project.json"',
    'world_data_path = ""', 'collision_path = NodePath("../Ground/Shape")', 'mesh_path = NodePath("../Mesh")'])
  addRegions(scene, t, paint)
  addSurroundings(scene, t, paint, env, vegetation)
  return scene.toString()
}

/**
 * terrain/terrain.tscn for the SpriteBook Terrain add-on: a SpriteBookTerrain node that builds its mesh and collision
 * from terrain.project.json (so it can be sculpted and painted in the Godot editor), with the same splat material,
 * TerrainData, regions, water, painted vegetation and navigation as terrainScene. TerrainData's run-time edits reach
 * the generated mesh (mesh_path) and collision (collision_path) of the SpriteBookTerrain.
 */
export function editableTerrainScene(t: Terrain, paint: TerrainPaint, env: TerrainEnvironmentOptions = DEFAULT_TERRAIN_ENVIRONMENT,
  vegetation: VegetationExportOptions = {}): string {
  const scene = new SceneText()
  const node = scene.ext('Script', `res://addons/${GODOT_ADDON_DIRS.terrain}/terrain_node.gd`)
  const material = scene.ext('Material', 'res://terrain/' + SPLAT_MATERIAL_FILE)
  const layers = scene.ext('Script', 'res://terrain/terrain_layers.gd')
  scene.node('Terrain', { type: 'Node3D' }, null, ['script = ' + node, 'data_path = "res://terrain/terrain.project.json"', 'material = ' + material])
  scene.node('TerrainData', { type: 'Node' }, '.', ['script = ' + layers, 'data_path = "res://terrain/terrain.project.json"',
    'world_data_path = ""', `collision_path = NodePath("../${ADDON_COLLISION_NODE}")`, 'mesh_path = NodePath("..")'])
  addRegions(scene, t, paint)
  addSurroundings(scene, t, paint, env, vegetation)
  return scene.toString()
}

const EDITABLE_NOTE = [
  'Editable terrain: terrain.tscn is a SpriteBookTerrain node (addons/spritebook_terrain, enabled in project.godot). It builds the',
  'mesh, collision, painted plants and region boxes from terrain.project.json; select it in the editor to sculpt, paint materials,',
  'tint, wetness and holes, paint plants and draw regions. terrain.glb and the heightmaps are snapshots from export time.',
  'TerrainData run-time edits change the generated mesh and collision; save_edits() writes them to user://.',
  '',
].join('\n')

/** main.tscn: the terrain, the shared environment (sky, clouds, day/night, weather) and an orthographic overview camera. */
export function terrainMainScene(t: Terrain): string {
  const scene = new SceneText()
  const terrain = scene.ext('PackedScene', 'res://terrain/terrain.tscn')
  const environment = scene.ext('PackedScene', 'res://terrain/environment.tscn')
  scene.node('Main', { type: 'Node3D' }, null)
  scene.node('Terrain', { instance: terrain }, '.')
  scene.node('Environment', { instance: environment }, '.')
  scene.node('Camera', { type: 'Camera3D' }, '.', ['projection = 1', 'size = ' + num(t.span * 1.25), 'far = ' + num(t.span * 6 + t.relief * 4),
    'position = ' + vec3(0, t.span * 0.95 + t.relief, t.span), 'rotation_degrees = Vector3(-42, 0, 0)', 'current = true'])
  return scene.toString()
}

export interface PaintedSplatSummary { slots: number; textures: number; droppedTextures: number; textureArray: boolean }

/**
 * Splat files for a painted terrain in `dir`: material slots and control maps, tint and wetness when painted (always
 * with `allLayers`, so the Terrain add-on can paint them in the Godot editor), cloud shadows, and the slot textures
 * (packed into one Texture2DArray when there are more than separate samplers allow).
 */
export async function writePaintedSplat(zip: JSZip, dir: string, t: Terrain & { paint: TerrainPaint }, clouds: { cover: number; scale: number },
  allLayers = false): Promise<PaintedSplatSummary> {
  const { paint, side } = t
  const tint = allLayers || tintUsed(paint), wetness = allLayers || wetnessUsed(paint)
  const wanted = paint.slots.map(s => ({ name: s.name, color: s.color, tile: s.tile, ...(s.texture ? { texture: textureBytes(s.texture) } : {}) }))
  const { slots, slotArray } = await prepareSlotTextures(wanted, tint, wetness)
  writeSplat(zip, {
    dir, side, slots, controls: controlMapsFromMaterials(paint.material, side, slots.length),
    ...(tint ? { tint: paint.tint } : {}), ...(wetness ? { wetness: paint.wetness } : {}), vertexColorMix: 0, clouds,
    ...(slotArray ? { slotArray } : {}),
  })
  const textures = slots.filter(s => s.texture).length
  return { slots: slots.length, textures, droppedTextures: wanted.filter(s => s.texture).length - textures, textureArray: Boolean(slotArray) }
}

/**
 * Writes terrain/ into a Godot project ZIP; terrains without paint get the default slots (named `slotNames`) first.
 * `options.editable` writes terrain.tscn for the SpriteBook Terrain add-on instead of the GLB-based scene.
 */
export async function writeGodotTerrain(zip: JSZip, source: Terrain, heightmapSize: TerrainHeightmapSize, slotNames?: readonly string[],
  options: TerrainWriteOptions = {}): Promise<TerrainExportSummary> {
  const env = environmentOf(options)
  const t = withPaint(source, slotNames), { paint, side } = t
  const heightmap = heightmap16(t.heights, side, heightmapSize)
  const settings = { dir: 'terrain', span: t.span, relief: t.relief, weather: env.weather }
  zip.file('terrain/terrain.glb', await terrainGLB(t))
  // The asset files go to terrain/vegetation/; the project file read at run time stays small without them.
  const project = { ...t, plantAssets: undefined }
  zip.file('terrain/terrain.project.json', terrainProjectJson(project))
  const assets = writeVegetationAssets(zip, 'terrain', t.plantAssets)
  zip.file('terrain/heightmap.r16', heightmap.r16)
  zip.file('terrain/heightmap16.png', heightmap.png)
  // An editable terrain always gets the tint and wetness maps and vegetation.gd: the add-on paints them in Godot.
  const editable = Boolean(options.editable)
  const splat = await writePaintedSplat(zip, 'terrain', t, cloudSettings(settings), editable)
  zip.file('terrain/terrain_data.gd', TERRAIN_DATA_GD)
  zip.file('terrain/terrain_layers.gd', terrainLayersScript('terrain'))
  zip.file('terrain/' + NAVIGATION_SCRIPT, NAVIGATION_GD)
  if (paint.plants.length || editable) zip.file('terrain/vegetation.gd', VEGETATION_GD)
  const water = waterHeight(t, env) > 0
  if (water) zip.file('terrain/water.gdshader', WATER_SHADER)
  writeEnvironmentFiles(zip, settings)
  const vegetation = {
    farShadows: options.farShadows, shadowProxies: options.shadowProxies, shadowImpostors: options.shadowImpostors,
    scriptAlways: editable, fromPlantList: editable,
  }
  zip.file('terrain/terrain.tscn', options.editable ? editableTerrainScene(t, paint, env, vegetation) : terrainScene(t, paint, env, vegetation))
  const summary: TerrainExportSummary = {
    ...splat, regions: paint.regions.length, holes: countHoles(paint), heightmap: heightmap.size, plants: paint.plants.length, assets,
  }
  zip.file('terrain/README.txt', terrainReadme({ ...summary, side, water, format: terrainFormat(project) }) + (options.editable ? EDITABLE_NOTE : ''))
  return summary
}

const PROJECT_GODOT = 'config_version=5\n[application]\nconfig/name="SpriteBook Terrain"\nrun/main_scene="res://main.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n'

/**
 * A runnable Godot 4 project: project.godot, main.tscn and terrain/, with the starting weather and water level of
 * `options`. With `options.addon` (the SpriteBook Terrain add-on files) the terrain is editable in the Godot editor
 * and the add-on is included and enabled.
 */
export async function terrainGodotProject(t: Terrain, heightmapSize: TerrainHeightmapSize, slotNames?: readonly string[],
  options: TerrainGodotOptions = {}): Promise<{ blob: Blob; summary: TerrainExportSummary }> {
  const zip = new JSZip()
  const { addon, ...rest } = options
  const summary = await writeGodotTerrain(zip, t, heightmapSize, slotNames, { ...rest, editable: !!addon })
  if (addon) writeGodotAddon(zip, 'terrain', addon)
  zip.file('project.godot', addon ? enableEditorPlugins(PROJECT_GODOT, ['terrain']) : PROJECT_GODOT)
  zip.file('main.tscn', terrainMainScene(t))
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true }), summary }
}
