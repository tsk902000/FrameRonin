// Text .tscn builders for the exported world, its environment and the overview scene.
import { addNavigation } from './worldNavigation'
import { REGION_FAR_FILE, REGION_HEIGHTS_FILE, REGION_LOADER_SCRIPT } from './worldRegionScript'
import { CLOUD_COVER } from './worldSky'
import type { GeneratedWorld, VegetationInstance, WorldPoint, WorldWeather } from './worldTypes'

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

type Part = 'conifer' | 'broadleaf' | 'trunk' | 'shrub' | 'rock'
interface PartShape { mesh: string[]; type: 'CylinderMesh' | 'SphereMesh'; offset: number; far: boolean }

const PART_ORDER: readonly Part[] = ['conifer', 'broadleaf', 'trunk', 'shrub', 'rock']
const PARTS: Record<Part, PartShape> = {
  conifer: { type: 'CylinderMesh', mesh: ['top_radius = 0.0', 'bottom_radius = 1.3', 'height = 4.2', 'radial_segments = 7', 'rings = 1'], offset: 2.9, far: true },
  broadleaf: { type: 'SphereMesh', mesh: ['radius = 1.6', 'height = 2.8', 'radial_segments = 8', 'rings = 4'], offset: 3.2, far: true },
  trunk: { type: 'CylinderMesh', mesh: ['top_radius = 0.14', 'bottom_radius = 0.22', 'height = 2.0', 'radial_segments = 5', 'rings = 1'], offset: 1, far: true },
  shrub: { type: 'SphereMesh', mesh: ['radius = 0.8', 'height = 1.0', 'radial_segments = 6', 'rings = 3'], offset: 0.4, far: false },
  rock: { type: 'SphereMesh', mesh: ['radius = 0.7', 'height = 0.8', 'radial_segments = 5', 'rings = 2'], offset: 0.15, far: false },
}
const TRUNK_TINT: readonly [number, number, number] = [0.33, 0.24, 0.17]
export const FLOATS_PER_INSTANCE = 16

/** 16 floats per instance: a 3x4 row-major transform (rotation about Y, scale) then RGBA. */
function instanceFloats(v: VegetationInstance, part: Part, heightScale: number): number[] {
  const s = v.scale, sy = s * heightScale, c = Math.cos(v.rotation), n = Math.sin(v.rotation)
  const tint = part === 'trunk' ? TRUNK_TINT : v.tint
  return [c * s, 0, n * s, v.x, 0, sy, 0, v.y + PARTS[part].offset * sy, -n * s, 0, c * s, v.z, tint[0], tint[1], tint[2], 1]
}

const chunks = (span: number) => Math.min(6, Math.max(1, Math.round(span / 64)))

/** "cx_cz" chunk of a plant on a chunks × chunks grid over the map. */
function chunkOf(v: VegetationInstance, span: number, count: number): string {
  const cx = Math.min(count - 1, Math.max(0, Math.floor((v.x / span + 0.5) * count)))
  const cz = Math.min(count - 1, Math.max(0, Math.floor((v.z / span + 0.5) * count)))
  return `${cx}_${cz}`
}

/** Plants in the chunk of a group key such as "trunk_2_3". */
function chunkMembers(vegetation: readonly VegetationInstance[], span: number, count: number, key: string): VegetationInstance[] {
  const chunk = key.split('_').slice(1).join('_')
  return vegetation.filter(v => chunkOf(v, span, count) === chunk)
}

function groupVegetation(vegetation: readonly VegetationInstance[], span: number, count: number): Map<string, number[]> {
  const groups = new Map<string, number[]>()
  const push = (part: Part, v: VegetationInstance, heightScale: number) => {
    const key = `${part}_${chunkOf(v, span, count)}`
    const list = groups.get(key) ?? []
    list.push(...instanceFloats(v, part, heightScale))
    groups.set(key, list)
  }
  for (const v of vegetation) {
    push(v.kind, v, 1)
    if (v.kind === 'conifer' || v.kind === 'broadleaf') push('trunk', v, v.kind === 'conifer' ? 0.5 : 1)
  }
  return groups
}

/** Collision of trunks (cylinders) and rocks (spheres): x, y, z, radius, height per plant; height 0 is a sphere. */
function colliderFloats(vegetation: readonly VegetationInstance[], part: Part): number[] {
  if (part !== 'trunk' && part !== 'rock') return []
  return vegetation.filter(v => part === 'rock' ? v.kind === 'rock' : v.kind === 'conifer' || v.kind === 'broadleaf').flatMap(v => {
    if (part === 'rock') return [v.x, v.y + 0.15 * v.scale, v.z, 0.5 * v.scale, 0]
    const sy = v.scale * (v.kind === 'conifer' ? 0.5 : 1)
    return [v.x, v.y + sy, v.z, 0.25 * v.scale, 2 * sy]
  })
}

export interface VegetationNodeOptions {
  span: number
  /** res:// folder holding vegetation.gd (trunk and rock collision). */
  dir: string
}

/**
 * Vegetation node: chunked MultiMeshInstance3D per plant part. Trunk and rock instances carry metadata/colliders,
 * from which vegetation.gd builds static collision when the scene starts.
 */
export function addVegetationNodes(scene: SceneText, vegetation: readonly VegetationInstance[], options: VegetationNodeOptions): void {
  const script = vegetation.length ? scene.ext('Script', `res://${options.dir}/vegetation.gd`) : ''
  scene.node('Vegetation', { type: 'Node3D' }, '.', script ? ['script = ' + script] : [])
  if (!vegetation.length) return
  const span = options.span
  const groups = groupVegetation(vegetation, span, chunks(span))
  const material = scene.sub('StandardMaterial3D', 'VegetationMaterial', ['vertex_color_use_as_albedo = true', 'roughness = 0.9'])
  const meshes = new Map<Part, string>()
  const near = Math.max(60, span * 0.5)
  const rank = (key: string) => PART_ORDER.indexOf(key.split('_')[0] as Part)
  for (const key of [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
    const part = key.split('_')[0] as Part, floats = groups.get(key)!
    if (!meshes.has(part)) meshes.set(part, scene.sub(PARTS[part].type, 'Mesh_' + part, ['material = ' + material, ...PARTS[part].mesh]))
    const multimesh = scene.sub('MultiMesh', 'MultiMesh_' + key, [
      'transform_format = 1', 'use_colors = true', 'instance_count = ' + floats.length / FLOATS_PER_INSTANCE,
      'mesh = ' + meshes.get(part), 'buffer = PackedFloat32Array(' + floats.map(num).join(', ') + ')',
    ])
    const colliders = colliderFloats(chunkMembers(vegetation, span, chunks(span), key), part)
    scene.node(part[0].toUpperCase() + key.slice(1), { type: 'MultiMeshInstance3D' }, 'Vegetation', [
      'multimesh = ' + multimesh, ...(PARTS[part].far ? [] : ['visibility_range_end = ' + num(near), 'visibility_range_end_margin = 8.0']),
      'metadata/kind = ' + text(part),
      ...(colliders.length ? ['metadata/colliders = PackedFloat32Array(' + colliders.map(num).join(', ') + ')'] : []),
    ])
  }
}

/** A region-tiled terrain: whether its meshes and collision use the detail grid (TerrainData then reads its heights). */
export interface RegionSceneInfo { detail: boolean }

export interface WorldSceneFiles {
  water: boolean
  roads: boolean
  /** Region-tiled terrain (terrain_regions.gd and regions/) instead of terrain.glb with one HeightMapShape3D. */
  regions?: RegionSceneInfo
}

/** A refined world with paint layers reads them (holes, materials) through terrain_layers.gd. */
const WORLD_LAYER_PROPS: readonly string[] = ['data_path = "res://world/terrain.project.json"', 'world_data_path = "res://world/world.data.json"']

/** Terrain nodes to add under the world root, and the TerrainData properties that point at them. */
interface TerrainNodes { add: () => void; dataProps: string[] }

/** terrain.glb with the splat material and one HeightMapShape3D on Ground. */
function singleTerrain(scene: SceneText, world: GeneratedWorld): TerrainNodes {
  const { side, span, heights, relief } = world.terrain
  const step = span / (side - 1)
  const terrain = scene.ext('PackedScene', 'res://world/terrain.glb')
  const terrainScript = scene.ext('Script', 'res://world/terrain_material.gd')
  const terrainMaterial = scene.ext('Material', 'res://world/terrain_splat.tres')
  const ground = scene.sub('HeightMapShape3D', 'GroundShape', ['map_width = ' + side, 'map_depth = ' + side,
    'map_data = PackedFloat32Array(' + Array.from(heights, h => (h * relief / step).toFixed(6)).join(',') + ')'])
  return {
    add: () => {
      scene.node('Terrain', { instance: terrain }, '.', ['script = ' + terrainScript, 'material = ' + terrainMaterial])
      scene.node('Ground', { type: 'StaticBody3D' }, '.')
      scene.node('Shape', { type: 'CollisionShape3D' }, 'Ground', ['scale = ' + vec3(step, step, step), 'shape = ' + ground])
    },
    dataProps: ['collision_path = NodePath("../Ground/Shape")', 'mesh_path = NodePath("../Terrain")'],
  }
}

/** The region loader with the always-loaded far meshes; the near region scenes (and their collision) stream in. */
function tiledTerrain(scene: SceneText, regions: RegionSceneInfo): TerrainNodes {
  const script = scene.ext('Script', 'res://world/' + REGION_LOADER_SCRIPT)
  const material = scene.ext('Material', 'res://world/terrain_splat.tres')
  const far = scene.ext('PackedScene', 'res://world/' + REGION_FAR_FILE)
  return {
    add: () => {
      scene.node('Terrain', { type: 'Node3D' }, '.', ['script = ' + script, 'material = ' + material])
      scene.node('Far', { instance: far }, 'Terrain')
    },
    dataProps: ['regions_path = NodePath("../Terrain")', 'mesh_path = NodePath("../Terrain")',
      ...(regions.detail ? [`height_path = "res://world/${REGION_HEIGHTS_FILE}"`] : [])],
  }
}

/** world/world.tscn: terrain (one mesh or regions), collision, data node, water, roads, paths, markers and vegetation. */
export function worldScene(world: GeneratedWorld, files: WorldSceneFiles): string {
  const { span, relief } = world.terrain
  const scene = new SceneText()
  const terrain = files.regions ? tiledTerrain(scene, files.regions) : singleTerrain(scene, world)
  const rootScript = scene.ext('Script', 'res://world/world.gd')
  const dataScript = scene.ext('Script', world.terrain.paint ? 'res://world/terrain_layers.gd' : 'res://world/terrain_data.gd')
  const shader = scene.ext('Shader', 'res://world/water.gdshader')
  const waterScene = files.water ? scene.ext('PackedScene', 'res://world/water.glb') : ''
  const roadScene = files.roads ? scene.ext('PackedScene', 'res://world/roads.glb') : ''
  const waterMaterial = scene.sub('ShaderMaterial', 'WaterMaterial', ['render_priority = 0', 'shader = ' + shader,
    'shader_parameter/wave_scale = ' + num(0.08 * 192 / Math.max(32, span))])
  const sea = scene.sub('PlaneMesh', 'SeaMesh', ['material = ' + waterMaterial, `size = Vector2(${num(span)}, ${num(span)})`,
    'subdivide_width = 48', 'subdivide_depth = 48'])
  scene.node('World', { type: 'Node3D' }, null, ['script = ' + rootScript])
  terrain.add()
  scene.node('TerrainData', { type: 'Node' }, '.', ['script = ' + dataScript, ...(world.terrain.paint ? WORLD_LAYER_PROPS : []), ...terrain.dataProps])
  scene.node('Sea', { type: 'MeshInstance3D' }, '.', ['position = ' + vec3(0, world.seaLevel, 0), 'mesh = ' + sea])
  if (waterScene) scene.node('Water', { instance: waterScene }, '.')
  if (roadScene) scene.node('Roads', { instance: roadScene }, '.')
  addPaths(scene, world)
  addMarkers(scene, world)
  addVegetationNodes(scene, world.vegetation, { span, dir: 'world' })
  addNavigation(scene, { dir: 'world', parent: '.', span, relief, waterLevel: world.seaLevel })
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
