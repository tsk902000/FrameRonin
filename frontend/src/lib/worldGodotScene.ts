// Text .tscn builders for the exported world, its environment and the overview scene.
import { GODOT_ADDON_DIRS } from './godotAddons'
import { addVegetationNodes, type VegetationExportOptions } from './vegetationGodot'
import { addNavigation } from './worldNavigation'
import { addTiledNavigation } from './worldNavigationTiles'
import { REGION_FAR_FILE, REGION_HEIGHTS_FILE, REGION_LOADER_SCRIPT } from './worldRegionScript'
import { CLOUD_COVER } from './worldSky'
import type { GeneratedWorld, WorldPoint, WorldWeather } from './worldTypes'

export { addVegetationNodes, FLOATS_PER_INSTANCE, type VegetationNodeOptions } from './vegetationGodot'

const num = (n: number): string => {
  const v = Math.round(n * 1000) / 1000
  return Object.is(v, -0) ? '0' : String(v)
}
const vec3 = (x: number, y: number, z: number) => `Vector3(${num(x)}, ${num(y)}, ${num(z)})`
const text = (s: string) => JSON.stringify(s)

/** Collects external resources, sub-resources and nodes, then prints them in .tscn order. */
export class SceneText {
  private externals: string[] = []
  private resources: string[] = []
  private nodes: string[] = []

  ext(type: string, path: string): string {
    const id = String(this.externals.length + 1)
    this.externals.push(`[ext_resource type="${type}" path="${path}" id="${id}"]`)
    return `ExtResource("${id}")`
  }

  sub(type: string, id: string, props: string[]): string {
    this.resources.push([`[sub_resource type="${type}" id="${id}"]`, ...props].join('\n'))
    return `SubResource("${id}")`
  }

  node(name: string, kind: { type: string } | { instance: string }, parent: string | null, props: string[] = []): void {
    const what = 'type' in kind ? ` type="${kind.type}"` : ''
    const where = parent === null ? '' : ` parent="${parent}"`
    const instance = 'instance' in kind ? ` instance=${kind.instance}` : ''
    this.nodes.push([`[node name="${name}"${what}${where}${instance}]`, ...props].join('\n'))
  }

  /** Sets properties of a node that an instanced scene brings (`parent` is a path inside that instance). */
  override(name: string, parent: string, props: string[]): void {
    this.nodes.push([`[node name="${name}" parent="${parent}"]`, ...props].join('\n'))
  }

  toString(): string {
    const steps = this.externals.length + this.resources.length + 1
    return [`[gd_scene load_steps=${steps} format=3]`, this.externals.join('\n'), ...this.resources, ...this.nodes].join('\n\n') + '\n'
  }
}

function curve(scene: SceneText, id: string, points: readonly WorldPoint[]): string {
  const data = points.flatMap(p => ['0, 0, 0, 0, 0, 0', `${num(p.x)}, ${num(p.y)}, ${num(p.z)}`]).join(', ')
  return scene.sub('Curve3D', id, [
    '_data = {', `"points": PackedVector3Array(${data}),`, `"tilts": PackedFloat32Array(${points.map(() => '0').join(', ')})`, '}',
    'point_count = ' + points.length,
    // Grid paths can turn back on themselves; Godot 4.5 then bakes up vectors from a near-zero axis and logs
    // "The axis ... must be normalized". Roads and rivers lie on the ground, so they need no up vectors.
    'up_vector_enabled = false',
  ])
}

function addPaths(scene: SceneText, world: GeneratedWorld): void {
  scene.node('RoadPaths', { type: 'Node3D' }, '.')
  for (const road of world.roads) {
    scene.node(road.id, { type: 'Path3D' }, 'RoadPaths', [
      'curve = ' + curve(scene, road.id + 'Curve', road.points),
      'metadata/kind = ' + text(road.kind), 'metadata/from = ' + text(road.from), 'metadata/to = ' + text(road.to),
      'metadata/width = ' + num(road.width), 'metadata/bridges = PackedInt32Array(' + road.bridges.flat().join(', ') + ')',
    ])
  }
  scene.node('RiverPaths', { type: 'Node3D' }, '.')
  for (const river of world.rivers) {
    scene.node(river.id, { type: 'Path3D' }, 'RiverPaths', [
      'curve = ' + curve(scene, river.id + 'Curve', river.points),
      'metadata/outlet = ' + text(river.outlet), 'metadata/flow = ' + num(river.flow),
      'metadata/widths = PackedFloat32Array(' + river.points.map(p => num(p.width)).join(', ') + ')',
    ])
  }
}

function addMarkers(scene: SceneText, world: GeneratedWorld): void {
  scene.node('Sites', { type: 'Node3D' }, '.')
  for (const site of world.sites) {
    const f = site.footprint
    scene.node(site.id, { type: 'Marker3D' }, 'Sites', [
      'position = ' + vec3(site.x, site.y, site.z), 'rotation = ' + vec3(0, f.rotation, 0),
      'metadata/build_radius = ' + num(site.radius), 'metadata/name = ' + text(site.name),
      'metadata/footprint_shape = ' + text(f.shape), 'metadata/footprint_width = ' + num(f.width),
      'metadata/footprint_depth = ' + num(f.depth), 'metadata/footprint_rotation = ' + num(f.rotation),
      'metadata/footprint_skirt = ' + num(f.skirt),
      'metadata/entrances = PackedVector3Array(' + site.entrances.map(e => `${num(e.x)}, ${num(e.y)}, ${num(e.z)}`).join(', ') + ')',
      'metadata/entrance_bearings = PackedFloat32Array(' + site.entrances.map(e => num(e.bearing)).join(', ') + ')',
    ])
  }
  scene.node('Hotspots', { type: 'Node3D' }, '.')
  for (const spot of world.hotspots) {
    scene.node(spot.id, { type: 'Marker3D' }, 'Hotspots', [
      'position = ' + vec3(spot.x, spot.y, spot.z), 'metadata/type = ' + text(spot.type), 'metadata/name = ' + text(spot.name),
      'metadata/score = ' + num(spot.score), 'metadata/visibility = ' + num(spot.visibility), 'metadata/access = ' + num(spot.access),
      ...(spot.siteId ? ['metadata/site = ' + text(spot.siteId)] : []),
    ])
  }
}

/** A region-tiled terrain: whether its meshes and collision use the detail grid (TerrainData then reads its heights). */
export interface RegionSceneInfo { detail: boolean }

/**
 * How world.tscn holds its terrain. Three layouts: static single (terrain.glb + HeightMapShape3D), static tiled
 * (`regions`) and editable single (`editable`, the add-on's FrameRoninTerrain). An editable terrain is one mesh, so
 * `editable` and `regions` never come together.
 */
export interface WorldSceneFiles {
  water: boolean
  roads: boolean
  /** Terrain is the FrameRonin Terrain add-on's FrameRoninTerrain node, built from terrain.project.json (editable in Godot). */
  editable?: boolean
  /** Region-tiled terrain (terrain_regions.gd and regions/) instead of terrain.glb with one HeightMapShape3D. */
  regions?: RegionSceneInfo
  /** Plant assets, far-level shadows and shadow proxies of the vegetation. */
  vegetation?: VegetationExportOptions
}

/** TerrainData reads the paint layers (materials, holes, wetness) through terrain_layers.gd in every world export. */
const WORLD_LAYER_PROPS: readonly string[] = ['data_path = "res://world/terrain.project.json"', 'world_data_path = "res://world/world.data.json"']
/** Collision node the FrameRonin Terrain add-on generates under its FrameRoninTerrain node. */
export const EDITABLE_TERRAIN_COLLISION = 'Terrain/TerrainBody/Shape'

/** The imported terrain.glb with the splat material, and a HeightMapShape3D on Ground; returns TerrainData's paths. */
function addStaticTerrain(scene: SceneText, world: GeneratedWorld, material: string): string[] {
  const { side, span, heights, relief } = world.terrain
  const step = span / (side - 1)
  const terrain = scene.ext('PackedScene', 'res://world/terrain.glb')
  const terrainScript = scene.ext('Script', 'res://world/terrain_material.gd')
  const ground = scene.sub('HeightMapShape3D', 'GroundShape', ['map_width = ' + side, 'map_depth = ' + side,
    'map_data = PackedFloat32Array(' + Array.from(heights, h => (h * relief / step).toFixed(6)).join(',') + ')'])
  scene.node('Terrain', { instance: terrain }, '.', ['script = ' + terrainScript, 'material = ' + material])
  scene.node('Ground', { type: 'StaticBody3D' }, '.')
  scene.node('Shape', { type: 'CollisionShape3D' }, 'Ground', ['scale = ' + vec3(step, step, step), 'shape = ' + ground])
  return ['collision_path = NodePath("../Ground/Shape")', 'mesh_path = NodePath("../Terrain")']
}

/** A FrameRoninTerrain node that builds its mesh and collision from terrain.project.json; returns TerrainData's paths. */
function addEditableTerrain(scene: SceneText, material: string): string[] {
  const node = scene.ext('Script', `res://addons/${GODOT_ADDON_DIRS.terrain}/terrain_node.gd`)
  scene.node('Terrain', { type: 'Node3D' }, '.', ['script = ' + node, 'data_path = "res://world/terrain.project.json"', 'material = ' + material])
  return [`collision_path = NodePath("../${EDITABLE_TERRAIN_COLLISION}")`, 'mesh_path = NodePath("../Terrain")']
}

/**
 * The region loader with the always-loaded far meshes; the near region scenes (and their collision) stream in.
 * Returns TerrainData's paths: edits go to the loader, and on the detail grid TerrainData reads its heights.
 */
function addTiledTerrain(scene: SceneText, regions: RegionSceneInfo, material: string): string[] {
  const script = scene.ext('Script', 'res://world/' + REGION_LOADER_SCRIPT)
  const far = scene.ext('PackedScene', 'res://world/' + REGION_FAR_FILE)
  scene.node('Terrain', { type: 'Node3D' }, '.', ['script = ' + script, 'material = ' + material])
  scene.node('Far', { instance: far }, 'Terrain')
  return ['regions_path = NodePath("../Terrain")', 'mesh_path = NodePath("../Terrain")',
    ...(regions.detail ? [`height_path = "res://world/${REGION_HEIGHTS_FILE}"`] : [])]
}

function addSea(scene: SceneText, world: GeneratedWorld): void {
  const span = world.terrain.span
  const shader = scene.ext('Shader', 'res://world/water.gdshader')
  const waterMaterial = scene.sub('ShaderMaterial', 'WaterMaterial', ['render_priority = 0', 'shader = ' + shader,
    'shader_parameter/wave_scale = ' + num(0.08 * 192 / Math.max(32, span))])
  const sea = scene.sub('PlaneMesh', 'SeaMesh', ['material = ' + waterMaterial, `size = Vector2(${num(span)}, ${num(span)})`,
    'subdivide_width = 48', 'subdivide_depth = 48'])
  scene.node('Sea', { type: 'MeshInstance3D' }, '.', ['position = ' + vec3(0, world.seaLevel, 0), 'mesh = ' + sea])
}

/**
 * world/world.tscn: terrain (static GLB, region-tiled, or the add-on's editable FrameRoninTerrain), collision, the
 * data node with the paint layers, water, roads, paths, markers, vegetation and navigation.
 */
export function worldScene(world: GeneratedWorld, files: WorldSceneFiles): string {
  if (files.editable && files.regions) throw new Error('An editable (add-on) terrain is one mesh and cannot be region-tiled')
  const { span, relief } = world.terrain
  const scene = new SceneText()
  const material = scene.ext('Material', 'res://world/terrain_splat.tres')
  const rootScript = scene.ext('Script', 'res://world/world.gd')
  const dataScript = scene.ext('Script', 'res://world/terrain_layers.gd')
  const waterScene = files.water ? scene.ext('PackedScene', 'res://world/water.glb') : ''
  const roadScene = files.roads ? scene.ext('PackedScene', 'res://world/roads.glb') : ''
  scene.node('World', { type: 'Node3D' }, null, ['script = ' + rootScript])
  const paths = files.regions ? addTiledTerrain(scene, files.regions, material)
    : files.editable ? addEditableTerrain(scene, material) : addStaticTerrain(scene, world, material)
  scene.node('TerrainData', { type: 'Node' }, '.', ['script = ' + dataScript, ...WORLD_LAYER_PROPS, ...paths])
  addSea(scene, world)
  if (waterScene) scene.node('Water', { instance: waterScene }, '.')
  if (roadScene) scene.node('Roads', { instance: roadScene }, '.')
  addPaths(scene, world)
  addMarkers(scene, world)
  addVegetationNodes(scene, world.vegetation, { span, dir: 'world', ...files.vegetation })
  // A region-tiled terrain gets one navigation tile per loaded region instead of one mesh over the loaded area.
  const navigation = files.regions ? addTiledNavigation : addNavigation
  navigation(scene, { dir: 'world', parent: '.', span, relief, waterLevel: world.seaLevel })
  return scene.toString()
}

/** What an environment.tscn needs: its folder in the project, the map size and the starting weather. */
export interface EnvironmentSettings { dir: string; span: number; relief: number; weather: WorldWeather; cloudCover?: number }

function addWeather(scene: SceneText, weather: WorldWeather): void {
  scene.node('Weather', { type: 'Node3D' }, '.')
  for (const kind of ['rain', 'snow'] as const) {
    const rain = kind === 'rain', on = weather === kind
    const material = scene.sub('StandardMaterial3D', kind + 'Material', ['transparency = 1', 'shading_mode = 0',
      'billboard_mode = ' + (rain ? 2 : 1), rain ? 'albedo_color = Color(0.72, 0.8, 0.92, 0.45)' : 'albedo_color = Color(1, 1, 1, 0.9)'])
    const quad = scene.sub('QuadMesh', kind + 'Mesh', ['material = ' + material, rain ? 'size = Vector2(0.03, 0.7)' : 'size = Vector2(0.12, 0.12)'])
    scene.node(rain ? 'Rain' : 'Snow', { type: 'CPUParticles3D' }, 'Weather', [
      'visible = ' + on, 'emitting = ' + on,
      'amount = ' + (rain ? 1600 : 900), 'lifetime = ' + (rain ? '1.4' : '9.0'), 'preprocess = ' + (rain ? '1.4' : '9.0'),
      'local_coords = false', 'mesh = ' + quad, 'emission_shape = 3', 'emission_box_extents = Vector3(40, 1, 40)',
      'direction = Vector3(0, -1, 0)', 'spread = ' + (rain ? '3.0' : '25.0'), 'gravity = Vector3(0, ' + (rain ? '-9.8' : '-0.6') + ', 0)',
      'initial_velocity_min = ' + (rain ? '20.0' : '1.0'), 'initial_velocity_max = ' + (rain ? '24.0' : '2.0'),
    ])
  }
}

/**
 * <dir>/environment.tscn: cloud sky shader, fog, sun with the day/night script, and rain and snow emitters (only the
 * chosen weather emits; environment.gd set_weather switches them at run time).
 */
export function environmentSceneFor(settings: EnvironmentSettings): string {
  const { dir, span, weather } = settings
  const cover = settings.cloudCover ?? CLOUD_COVER[weather]
  const scene = new SceneText()
  const script = scene.ext('Script', `res://${dir}/environment.gd`)
  const skyShader = scene.ext('Shader', `res://${dir}/sky.gdshader`)
  const skyMaterial = scene.sub('ShaderMaterial', 'SkyMaterial', ['shader = ' + skyShader, 'shader_parameter/cloud_cover = ' + num(cover)])
  const sky = scene.sub('Sky', 'Sky', ['sky_material = ' + skyMaterial])
  const environment = scene.sub('Environment', 'Environment', ['background_mode = 2', 'sky = ' + sky, 'ambient_light_source = 3',
    'tonemap_mode = 2', 'fog_enabled = true', 'fog_light_color = Color(0.72, 0.78, 0.84, 1)',
    'fog_density = ' + (0.35 / Math.max(64, span)).toFixed(5)])
  scene.node('Environment', { type: 'Node3D' }, null, ['script = ' + script, 'weather = ' + text(weather), 'cloud_cover = ' + num(cover)])
  scene.node('WorldEnvironment', { type: 'WorldEnvironment' }, '.', ['environment = ' + environment])
  scene.node('Sun', { type: 'DirectionalLight3D' }, '.', ['rotation = Vector3(-0.96, -0.44, 0)', 'shadow_enabled = true'])
  addWeather(scene, weather)
  return scene.toString()
}

/** What the overview needs to know about the exported world. */
export interface OverviewOptions {
  /** The terrain is region-tiled (World/Terrain is terrain_regions.gd). */
  tiled: boolean
}

/**
 * overview.tscn: the world, its environment and an orthographic overview camera. The camera sits a map's width back
 * from the centre, so on a tiled terrain no region would be near it: the overview loads every region instead
 * (load_all), and the whole map has collision and navigation as with a single terrain mesh.
 */
export function overviewScene(world: GeneratedWorld, options: OverviewOptions): string {
  const span = world.terrain.span
  const scene = new SceneText()
  const worldFile = scene.ext('PackedScene', 'res://world/world.tscn')
  const environment = scene.ext('PackedScene', 'res://world/environment.tscn')
  scene.node('Overview', { type: 'Node3D' }, null)
  scene.node('World', { instance: worldFile }, '.')
  if (options.tiled) scene.override('Terrain', 'World', ['load_all = true'])
  scene.node('Environment', { instance: environment }, '.')
  scene.node('Camera', { type: 'Camera3D' }, '.', ['projection = 1', 'size = ' + num(span * 1.25), 'far = ' + num(span * 6),
    'position = ' + vec3(0, span * 0.95, span), 'rotation_degrees = Vector3(-42, 0, 0)', 'current = true'])
  return scene.toString()
}
