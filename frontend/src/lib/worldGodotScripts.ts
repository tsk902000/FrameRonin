// GDScript and shader sources written next to an exported world (original SpriteBook code).
import { ENVIRONMENT_GROUP } from './townLightsScript'
import { CLOUD_COVER, CLOUD_SHADOW_GROUP, CLOUD_SHADOW_STRENGTH } from './worldSky'
import { STANDARD_MAX_SIDE as LARGEST_EDITOR_SIDE } from './worldLargeGrid'

export { TERRAIN_DATA_GD } from './terrainDataScript'
export { VEGETATION_GD } from './vegetationScript'

/** World root: exposes the data node and gives rivers and lakes the animated sea material. */
export const WORLD_GD = `extends Node3D
## Root of a generated SpriteBook world.
## Ground lookups: var y: float = $World.data.get_height(global_position)

@onready var data: Node = $TerrainData

func _ready() -> void:
\tvar sea := get_node_or_null("Sea") as MeshInstance3D
\tvar water := get_node_or_null("Water")
\tif sea == null or water == null:
\t\treturn
\tvar material := sea.get_active_material(0)
\tfor child in water.find_children("*", "MeshInstance3D", true, false):
\t\t(child as MeshInstance3D).material_override = material
`

/** Sun path, sky and cloud colours, fog and cloud shadows over a day; weather can change at run time. */
export const ENVIRONMENT_GD = `extends Node3D
## Day and night cycle, drifting clouds with ground shadows, and rain or snow for a SpriteBook world.
## time_of_day: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset.
## set_weather("clear" | "rain" | "snow") switches the precipitation and the cloud cover while the game runs;
## set_cloud_cover(0..1) only changes the clouds. Terrain materials in the "${CLOUD_SHADOW_GROUP}" group get
## the cloud cover and a shadow strength that follows the daylight.

@export_range(0.0, 1.0) var time_of_day := 0.35
@export var day_length_seconds := 240.0
@export var auto_advance := true
@export var weather_height := 24.0
@export_enum("clear", "rain", "snow") var weather := "clear"
@export_range(0.0, 1.0) var cloud_cover := 0.35
@export_range(0.0, 1.0) var cloud_shadow_strength := ${CLOUD_SHADOW_STRENGTH}

const CLOUD_SHADOW_GROUP := "${CLOUD_SHADOW_GROUP}"
const WEATHER_CLOUDS := {"clear": ${CLOUD_COVER.clear}, "rain": ${CLOUD_COVER.rain}, "snow": ${CLOUD_COVER.snow}}
const DAY_SKY := Color(0.32, 0.5, 0.78)
const NIGHT_SKY := Color(0.02, 0.03, 0.08)
const DAY_HORIZON := Color(0.72, 0.78, 0.84)
const DUSK_HORIZON := Color(0.86, 0.52, 0.32)
const NIGHT_HORIZON := Color(0.05, 0.06, 0.12)
const DAY_CLOUD := Color(0.96, 0.97, 1.0)
const DUSK_CLOUD := Color(1.0, 0.72, 0.55)
const NIGHT_CLOUD := Color(0.1, 0.11, 0.16)

@onready var sun: DirectionalLight3D = $Sun
@onready var world_environment: WorldEnvironment = $WorldEnvironment
@onready var weather_root: Node3D = get_node_or_null("Weather") as Node3D

func _enter_tree() -> void:
	# Town lights and other day/night listeners find the clock through this group.
	add_to_group("${ENVIRONMENT_GROUP}")

func _ready() -> void:
	_apply_weather()
	apply_time()

func _process(delta: float) -> void:
	if auto_advance and day_length_seconds > 0.0:
		time_of_day = fposmod(time_of_day + delta / day_length_seconds, 1.0)
		apply_time()
	if weather_root and weather != "clear":
		var camera := get_viewport().get_camera_3d()
		if camera:
			weather_root.global_position = camera.global_position + Vector3(0.0, weather_height, 0.0)

## Switches to "clear", "rain" or "snow" and sets the cloud cover that suits it.
func set_weather(kind: String) -> void:
	if not WEATHER_CLOUDS.has(kind):
		push_warning("Unknown weather: " + kind)
		return
	weather = kind
	cloud_cover = WEATHER_CLOUDS[kind]
	_apply_weather()
	apply_time()

## Thickens (1) or clears (0) the clouds and their shadows without changing the precipitation.
func set_cloud_cover(cover: float) -> void:
	cloud_cover = clampf(cover, 0.0, 1.0)
	apply_time()

func _apply_weather() -> void:
	if weather_root == null:
		return
	for child in weather_root.get_children():
		var particles := child as CPUParticles3D
		if particles:
			var active := String(particles.name).to_lower() == weather
			particles.emitting = active
			particles.visible = active

func apply_time() -> void:
	var angle := (time_of_day - 0.25) * TAU
	var elevation := sin(angle)
	var daylight := clampf(elevation * 2.0 + 0.2, 0.0, 1.0)
	var dusk := clampf(1.0 - absf(elevation) * 4.0, 0.0, 1.0)
	sun.rotation = Vector3(-angle, deg_to_rad(-25.0), 0.0)
	sun.light_energy = daylight * 1.2 * (1.0 - cloud_cover * 0.3)
	get_tree().call_group(CLOUD_SHADOW_GROUP, "set_cloud_shadow", cloud_cover, cloud_shadow_strength * daylight)
	var env := world_environment.environment
	if env == null:
		return
	env.ambient_light_energy = 0.25 + daylight * 0.75
	env.background_energy_multiplier = 0.2 + daylight * 0.8
	var horizon := NIGHT_HORIZON.lerp(DAY_HORIZON, daylight).lerp(DUSK_HORIZON, dusk * 0.6)
	var top := NIGHT_SKY.lerp(DAY_SKY, daylight)
	env.fog_light_color = horizon
	if env.sky == null:
		return
	var shader_sky := env.sky.sky_material as ShaderMaterial
	if shader_sky:
		shader_sky.set_shader_parameter("sky_top_color", top)
		shader_sky.set_shader_parameter("sky_horizon_color", horizon)
		shader_sky.set_shader_parameter("ground_horizon_color", horizon)
		shader_sky.set_shader_parameter("cloud_cover", cloud_cover)
		shader_sky.set_shader_parameter("cloud_color", NIGHT_CLOUD.lerp(DAY_CLOUD, daylight).lerp(DUSK_CLOUD, dusk * 0.5))
	var procedural := env.sky.sky_material as ProceduralSkyMaterial
	if procedural:
		procedural.sky_top_color = top
		procedural.sky_horizon_color = horizon
		procedural.ground_horizon_color = horizon
`

/** Animated water used by the sea plane, rivers and lakes. */
export const WATER_SHADER = `shader_type spatial;
render_mode blend_mix, cull_disabled, specular_schlick_ggx;

uniform vec4 shallow_color : source_color = vec4(0.18, 0.52, 0.6, 0.78);
uniform vec4 deep_color : source_color = vec4(0.03, 0.17, 0.29, 0.92);
uniform float wave_scale = 0.08;
uniform float wave_speed = 0.7;
uniform float wave_height = 0.12;

varying vec3 world_position;

float waves(vec2 p, float t) {
\treturn sin(p.x * 1.1 + t) * 0.5 + sin(p.y * 1.7 - t * 1.3) * 0.3 + sin((p.x + p.y) * 2.3 + t * 1.9) * 0.2;
}

void vertex() {
\tworld_position = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
\tVERTEX.y += waves(world_position.xz * wave_scale, TIME * wave_speed) * wave_height;
}

void fragment() {
\tvec2 p = world_position.xz * wave_scale;
\tfloat t = TIME * wave_speed;
\tfloat hx = waves(p + vec2(0.05, 0.0), t) - waves(p - vec2(0.05, 0.0), t);
\tfloat hz = waves(p + vec2(0.0, 0.05), t) - waves(p - vec2(0.0, 0.05), t);
\tvec3 world_normal = normalize(vec3(-hx * 2.0, 1.0, -hz * 2.0));
\tNORMAL = normalize((VIEW_MATRIX * vec4(world_normal, 0.0)).xyz);
\tfloat facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
\tvec4 color = mix(shallow_color, deep_color, facing);
\tALBEDO = color.rgb;
\tALPHA = color.a;
\tROUGHNESS = 0.06;
\tSPECULAR = 0.7;
}
`

export interface WorldReadmeInfo {
  heightmap: number; side: number
  /** Side of the detail grid behind heightmap.r16, or 0 when it is resampled from the terrain grid. */
  detail: number
  /** The splat material blends painted layers (a refined world, or an editable one) instead of control.png weights. */
  painted: boolean
  /** Terrain is the SpriteBook Terrain add-on's editable SpriteBookTerrain node. */
  editable?: boolean
  /** Plant asset files bundled in vegetation/. */
  assets?: number
  /** Material slots of the splat material (12 biome slots, or the painted slots of a refined world). */
  slots: number
  /** Region-tiled terrain: N × N regions of `cells` cells on a side × side mesh grid (the detail grid when detail). */
  regions?: { count: number; cells: number; side: number; detail: boolean }
}

/** README lines for the heightmap and, when it comes from a detail grid, where that detail ends up. */
function heightmapLines(sizes: WorldReadmeInfo): string[] {
  const head = 'heightmap.r16       ' + sizes.heightmap + 'x' + sizes.heightmap + ' little-endian unsigned 16-bit heights (0 = lowest, 65535 = relief)'
  if (!sizes.detail) return [head + '.']
  const lines = [head + ', from a ' + sizes.detail + 'x' + sizes.detail + ' detail grid generated with extra noise octaves.']
  if (sizes.regions?.detail) return [...lines,
    '                    The terrain regions and their collision chunks use the same detail grid (regions/heights.f32 holds it',
    '                    for TerrainData). The detail is left out under water, roads, town pads, vegetation and hotspot markers.']
  return [...lines,
    '                    ' + (sizes.regions ? 'The terrain regions' : 'terrain.glb') + ' and the HeightMapShape3D collision stay on the '
      + sizes.side + 'x' + sizes.side + ' generator grid. The detail',
    '                    is left out under water, roads, town pads, vegetation and hotspot markers, so a heightmap terrain',
    '                    built from heightmap.r16 meets the plants and markers of world.tscn; elsewhere it differs from',
    '                    ' + (sizes.regions ? 'the region meshes' : 'terrain.glb') + ' by up to about 3% of the relief.']
}

/** README lines for the region-tiled terrain. */
function regionLines(regions: NonNullable<WorldReadmeInfo['regions']>): string[] {
  const n = regions.count
  return [
    'terrain_regions.gd  Region loader (the Terrain node): ' + n + 'x' + n + ' regions of ' + regions.cells + 'x' + regions.cells + ' cells on a '
      + regions.side + 'x' + regions.side + ' grid. Near regions',
    '                    (regions/r_X_Z.tscn: LOD0 and LOD1 meshes from r_X_Z.glb, HeightMapShape3D collision chunk) stream in',
    '                    on a worker thread around the camera or target_path; set load_all to load every region at start.',
    '                    overview.tscn sets load_all (its camera is far from the ground), so the whole map collides there.',
    'regions/far.glb     Quarter-resolution LOD2 of every region, always loaded, shown beyond the near levels and',
    '                    wherever a region\'s near scene is not loaded (yet).',
    'regions/regions.json Region list, LOD visibility distances, load and unload radii. Skirts under every region edge',
    '                    hide cracks between levels (run-time edits resize them); regions with holes collide with a trimesh',
    '                    of their LOD0 mesh.',
    '                    In the Godot editor the loader streams the near regions around the editor camera too, so the',
    '                    terrain shows at full detail while you edit (they are not saved; untick editor_preview to stop it).',
    'navigation_tiles.gd Tiled navigation (Godot 4.3+): every loaded region gets its own NavigationRegion3D (Tile_X_Z),',
    '                    baked on a worker thread from its ground, trunks and rocks when it loads and freed when it unloads;',
    '                    run-time edits bake only the tiles they touch. Add static colliders to the group',
    '                    spritebook_navigation_obstacles to bake them into the tiles.',
  ]
}

/** README lines for the splat material: the biome library, or the painted slots of a refined world. */
function splatLines(sizes: WorldReadmeInfo): string[] {
  const target = sizes.regions ? 'terrain_regions.gd applies it to every region mesh.'
    : sizes.editable ? 'the SpriteBookTerrain node uses it as its material.' : 'terrain_material.gd applies it to the Terrain GLB meshes.'
  if (sizes.painted) return [
    'control*.png        Splat weights of the ' + sizes.slots + ' painted slots (4 per map; one control_array.png above 16 slots).',
    'terrain_splat.tres  ShaderMaterial (terrain_splat.gdshader) blending the painted slots of materials/; ' + target,
  ]
  return [
    'control.png ...     Splat weights per sample for the ' + sizes.slots + ' slots of materials/library.json, 4 per map, summing to 255:',
    '                    control.png grass, rock, snow, sand; control2.png forest floor, dry earth, dune, ash;',
    '                    control3.png scree, riverbed, seabed, road (chosen by biome, slope, water and roads; lossless .import files).',
    'terrain_splat.tres  ShaderMaterial (terrain_splat.gdshader) blending them; every slot texture is one layer of',
    '                    materials/slot_array.png (a Texture2DArray). ' + target + ' vertex_color_mix keeps some biome colour.',
  ]
}

const EDITABLE_README = [
  'Editable terrain: addons/spritebook_terrain is enabled in project.godot. Open world/world.tscn, select Terrain (a',
  '                    SpriteBookTerrain node built from terrain.project.json) and sculpt it, paint materials, tint, wetness',
  '                    and holes, paint plants and draw regions in the 3D viewport; saving the scene writes terrain.project.json',
  '                    and the splat maps. Plants, sites, hotspots and the road and river paths follow the sculpted ground;',
  '                    the water and road meshes, terrain.glb and the heightmaps are snapshots from export time, and',
  '                    navigation bakes again when the game starts.',
]

export function worldReadme(sizes: WorldReadmeInfo): string {
  const terrain = sizes.editable ? 'Terrain (editable SpriteBookTerrain; one mesh, never region-tiled)'
    : sizes.regions ? 'Terrain (region-tiled, see below)' : 'Terrain (GLB + HeightMapShape3D collision)'
  return [
    'SpriteBook world export (Godot 4)',
    '',
    'world.tscn          ' + terrain + ', sea, rivers, lakes, roads, sites, hotspots, vegetation, Navigation.',
    ...(sizes.editable ? EDITABLE_README : []),
    'environment.tscn    WorldEnvironment with a cloud sky (sky.gdshader), fog, a day/night sun and rain or snow;',
    '                    environment.gd set_weather("clear" | "rain" | "snow") and set_cloud_cover(0..1) change it at run time,',
    '                    and the terrain material darkens under the drifting clouds.',
    'terrain_data.gd     $World/TerrainData.get_height(pos), get_normal(pos) and get_biome(pos) in global coordinates;',
    '                    set_height(pos, y), deform(pos, radius, metres) and flatten(pos, radius, y) edit the ground at run time',
    '                    (the mesh, the HeightMapShape3D and the plants follow, and terrain_changed(rect) is emitted);',
    '                    save_edits() writes the edited terrain to user:// and restore_saved loads it back at start.',
    'terrain_layers.gd   $World/TerrainData with the paint layers: is_hole, get_material, get_wetness, get_region, and at run time',
    '                    paint_material(pos, radius, slot) and set_hole(pos, radius, cut) (the mesh and collision follow).',
    sizes.regions ? 'navigation_tiles.gd Navigation in tiles that follow the terrain regions (see below).'
      : 'navigation.gd       NavigationRegion3D baked at start from the ground, buildings, trunks and rocks above the sea; it re-bakes after edits.',
    'vegetation.gd       Detail levels (trees are culled beyond the last), optional shadow proxies or shadow-only impostors,',
    '                    imported plant assets (GLB meshes keep Godot\'s automatic mesh LODs: vegetation/*.glb.import sets',
    '                    meshes/generate_lods), and static collision for tree trunks and rocks from the MultiMesh metadata.',
    ...(sizes.assets ? ['vegetation/         ' + sizes.assets + ' plant asset file(s) from the Asset Dock (GLB meshes, sprite PNGs).'] : []),
    'terrain.project.json Normalised height grid (' + sizes.side + 'x' + sizes.side + ') with span and relief in metres, and paint layers'
      + (sizes.painted ? '.' : ' seeded from the biomes (materials: the strongest slot of the control maps; the biome colour as tint;'
        + ' the vegetation as plants).'),
    ...(sizes.side > LARGEST_EDITOR_SIDE ? [
      '                    This large-output grid is for TerrainData and the Terrain add-on; the web Terrain Editor opens',
      `                    grids up to ${LARGEST_EDITOR_SIDE}x${LARGEST_EDITOR_SIDE}, so use "Save Terrain Editor project" in the World Generator.`,
    ] : []),
    'world.data.json    Typed world data: sites with footprints and entrances, hotspots, roads, rivers, lakes, biome legend.',
    ...heightmapLines(sizes),
    'heightmap16.png     The same heights as a 16-bit greyscale PNG.',
    ...splatLines(sizes),
    'materials/          Material library: library.json (slot names, colours, tiling, control channel) and tileable textures.',
    'biome_map.png       8-bit biome index per sample; names are listed in world.data.json (biomeNames).',
    ...(sizes.regions ? regionLines(sizes.regions) : []),
    '',
    'Sites/SiteN markers carry metadata/footprint_* (metres, rotation in radians) and metadata/entrances.',
    'Hotspots/* markers carry metadata/type, metadata/name and metadata/score.',
    'Add *.json' + (sizes.regions?.detail ? ' and *.f32' : '') + ' to the export filter of your export preset so terrain_data.gd can read its files in exported builds.',
    '',
  ].join('\n')
}
