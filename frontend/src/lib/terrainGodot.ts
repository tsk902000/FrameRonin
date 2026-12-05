// Terrain Editor → Godot 4 project ZIP: splat-material terrain, hole-aware collision, paint layers and regions.
import JSZip from 'jszip'
import { enableEditorPlugins, GODOT_ADDON_DIRS, writeGodotAddon, type GodotAddonFiles } from './godotAddons'
import { terrainGLB, withPaint, type Terrain } from './terrain'
import { TERRAIN_LAYERS_GD, terrainReadme } from './terrainGodotScripts'
import { countHoles, tintUsed, wetnessUsed, type TerrainPaint, type TerrainRegion } from './terrainPaint'
import { terrainProjectJson, textureBytes } from './terrainProject'
import { controlMapsFromMaterials, fitTextureBudget, MATERIAL_SCRIPT_FILE, SPLAT_MATERIAL_FILE, writeSplat } from './terrainSplat'
import { SceneText } from './worldGodotScene'
import { TERRAIN_DATA_GD } from './worldGodotScripts'
import { heightmap16 } from './worldRasters'
import { HEIGHTMAP_SIZES } from './worldTypes'

/** 16-bit heightmap sizes (shared with the World Generator); 0 keeps the editor grid. */
export const TERRAIN_HEIGHTMAP_SIZES = HEIGHTMAP_SIZES
export type TerrainHeightmapSize = typeof HEIGHTMAP_SIZES[number]

/** `textures` counts the slot textures the material samples; `droppedTextures` those over the sampler budget, exported as colours. */
export interface TerrainExportSummary { slots: number; textures: number; droppedTextures: number; regions: number; holes: number; heightmap: number }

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

/**
 * terrain/terrain.tscn: mesh with the splat material, ground collision, the data node and regions. Ground always
 * ships a HeightMapShape3D, so the terrain has collision in the editor and when a script fails to load; with holes,
 * TerrainData replaces it at run time with a trimesh of the imported terrain.glb triangles (mesh_path).
 */
export function terrainScene(t: Terrain, paint: TerrainPaint): string {
  const { side, span, heights, relief } = t, step = span / (side - 1)
  const holes = countHoles(paint) > 0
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
    'world_data_path = ""', 'collision_path = NodePath("../Ground/Shape")', ...(holes ? ['mesh_path = NodePath("../Mesh")'] : [])])
  addRegions(scene, t, paint)
  return scene.toString()
}

/**
 * terrain/terrain.tscn for the FrameRonin Terrain add-on: a FrameRoninTerrain node that builds its mesh and
 * collision from terrain.project.json (so it can be sculpted and painted in the Godot editor), TerrainData and Regions.
 */
export function editableTerrainScene(t: Terrain, paint: TerrainPaint): string {
  const scene = new SceneText()
  const node = scene.ext('Script', `res://addons/${GODOT_ADDON_DIRS.terrain}/terrain_node.gd`)
  const material = scene.ext('Material', 'res://terrain/' + SPLAT_MATERIAL_FILE)
  const layers = scene.ext('Script', 'res://terrain/terrain_layers.gd')
  scene.node('Terrain', { type: 'Node3D' }, null, ['script = ' + node, 'data_path = "res://terrain/terrain.project.json"', 'material = ' + material])
  scene.node('TerrainData', { type: 'Node' }, '.', ['script = ' + layers, 'data_path = "res://terrain/terrain.project.json"', 'world_data_path = ""'])
  addRegions(scene, t, paint)
  return scene.toString()
}

const EDITABLE_NOTE = [
  'Editable terrain: terrain.tscn is a FrameRoninTerrain node (addons/frameronin_terrain, enabled in project.godot). It builds the',
  'mesh and collision from terrain.project.json; select it in the editor to sculpt and paint. terrain.glb and the heightmaps',
  'are snapshots from export time.',
  '',
].join('\n')

/** main.tscn: the terrain, a sun, a plain sky environment and an orthographic overview camera. */
export function terrainMainScene(t: Terrain): string {
  const scene = new SceneText()
  const terrain = scene.ext('PackedScene', 'res://terrain/terrain.tscn')
  const environment = scene.sub('Environment', 'Environment', ['background_mode = 1', 'background_color = Color(0.62, 0.72, 0.82, 1)',
    'ambient_light_source = 2', 'ambient_light_color = Color(0.72, 0.74, 0.78, 1)', 'ambient_light_energy = 0.6', 'tonemap_mode = 2'])
  scene.node('Main', { type: 'Node3D' }, null)
  scene.node('Terrain', { instance: terrain }, '.')
  scene.node('WorldEnvironment', { type: 'WorldEnvironment' }, '.', ['environment = ' + environment])
  scene.node('Sun', { type: 'DirectionalLight3D' }, '.', ['rotation = Vector3(-0.96, -0.44, 0)', 'shadow_enabled = true'])
  scene.node('Camera', { type: 'Camera3D' }, '.', ['projection = 1', 'size = ' + num(t.span * 1.25), 'far = ' + num(t.span * 6 + t.relief * 4),
    'position = ' + vec3(0, t.span * 0.95 + t.relief, t.span), 'rotation_degrees = Vector3(-42, 0, 0)', 'current = true'])
  return scene.toString()
}

/**
 * Writes terrain/ into a Godot project ZIP; terrains without paint get the default slots (named `slotNames`) first.
 * `editable` writes terrain.tscn for the FrameRonin Terrain add-on instead of the GLB-based scene.
 */
export async function writeGodotTerrain(zip: JSZip, source: Terrain, heightmapSize: TerrainHeightmapSize, slotNames?: readonly string[], editable = false): Promise<TerrainExportSummary> {
  const t = withPaint(source, slotNames), { paint, side } = t
  const heightmap = heightmap16(t.heights, side, heightmapSize)
  const tint = tintUsed(paint), wetness = wetnessUsed(paint)
  const wanted = paint.slots.map(s => ({ name: s.name, color: s.color, tile: s.tile, ...(s.texture ? { texture: textureBytes(s.texture) } : {}) }))
  const slots = fitTextureBudget(wanted, tint, wetness)
  zip.file('terrain/terrain.glb', await terrainGLB(t))
  zip.file('terrain/terrain.project.json', terrainProjectJson(t))
  zip.file('terrain/heightmap.r16', heightmap.r16)
  zip.file('terrain/heightmap16.png', heightmap.png)
  writeSplat(zip, {
    dir: 'terrain', side, slots, controls: controlMapsFromMaterials(paint.material, side, slots.length),
    ...(tint ? { tint: paint.tint } : {}), ...(wetness ? { wetness: paint.wetness } : {}), vertexColorMix: 0,
  })
  zip.file('terrain/terrain_data.gd', TERRAIN_DATA_GD)
  zip.file('terrain/terrain_layers.gd', TERRAIN_LAYERS_GD)
  zip.file('terrain/terrain.tscn', editable ? editableTerrainScene(t, paint) : terrainScene(t, paint))
  const textures = slots.filter(s => s.texture).length
  const summary = {
    slots: slots.length, textures, droppedTextures: wanted.filter(s => s.texture).length - textures,
    regions: paint.regions.length, holes: countHoles(paint), heightmap: heightmap.size,
  }
  zip.file('terrain/README.txt', terrainReadme({ ...summary, side }) + (editable ? EDITABLE_NOTE : ''))
  return summary
}

/**
 * A runnable Godot 4 project: project.godot, main.tscn and terrain/. With `addon` (the FrameRonin Terrain add-on
 * files) the terrain is editable in the Godot editor and the add-on is included and enabled.
 */
export async function terrainGodotProject(t: Terrain, heightmapSize: TerrainHeightmapSize, slotNames?: readonly string[], addon?: GodotAddonFiles): Promise<{ blob: Blob; summary: TerrainExportSummary }> {
  const zip = new JSZip()
  const summary = await writeGodotTerrain(zip, t, heightmapSize, slotNames, !!addon)
  const project = 'config_version=5\n[application]\nconfig/name="FrameRonin Terrain"\nrun/main_scene="res://main.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n'
  if (addon) writeGodotAddon(zip, 'terrain', addon)
  zip.file('project.godot', addon ? enableEditorPlugins(project, ['terrain']) : project)
  zip.file('main.tscn', terrainMainScene(t))
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true }), summary }
}
