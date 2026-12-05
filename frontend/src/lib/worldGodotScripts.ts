// GDScript and shader sources written next to an exported world (original FrameRonin code).
import { ENVIRONMENT_GROUP } from './townLightsScript'

/** Runtime terrain lookups: get_height / get_normal / get_biome over the exported height grid. */
export const TERRAIN_DATA_GD = `extends Node
## Height, normal and biome lookups for a FrameRonin world.
## Positions are global; the parent Node3D transform (position, rotation, uniform scale) is honoured.
## Add *.json to the export filter of your Godot export preset so these files ship with the game.

@export_file("*.json") var data_path := "res://world/terrain.project.json"
@export_file("*.json") var world_data_path := "res://world/world.data.json"

var side := 0
var span := 1.0
var relief := 0.0
var heights := PackedFloat32Array()
var biome_names := PackedStringArray()
var biomes := PackedByteArray()

func _ready() -> void:
\tload_data()

func load_data() -> bool:
\tif side > 1:
\t\treturn true
\tvar parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(data_path))
\tif typeof(parsed) != TYPE_DICTIONARY:
\t\tpush_error("Terrain data not found: " + data_path)
\t\treturn false
\tvar data: Dictionary = parsed
\tvar grid := PackedFloat32Array(data["heights"])
\tvar size := int(data["side"])
\tif size < 2 or grid.size() != size * size:
\t\tpush_error("Terrain data is incomplete: " + data_path)
\t\treturn false
\tspan = float(data["span"])
\trelief = float(data["relief"])
\theights = grid
\tside = size
\tif not FileAccess.file_exists(world_data_path):
\t\treturn true
\tvar extra: Variant = JSON.parse_string(FileAccess.get_file_as_string(world_data_path))
\tif typeof(extra) == TYPE_DICTIONARY:
\t\tvar world: Dictionary = extra
\t\tbiome_names = PackedStringArray(world.get("biomeNames", []))
\t\tbiomes = PackedByteArray(world.get("biomes", []))
\treturn true

func _to_local(world_position: Vector3) -> Vector3:
\tvar parent := get_parent() as Node3D
\tif parent:
\t\treturn parent.to_local(world_position)
\treturn world_position

func _to_global(local_position: Vector3) -> Vector3:
\tvar parent := get_parent() as Node3D
\tif parent:
\t\treturn parent.to_global(local_position)
\treturn local_position

func _sample(gx: float, gz: float) -> float:
\tvar x := clampf(gx, 0.0, side - 1.0)
\tvar z := clampf(gz, 0.0, side - 1.0)
\tvar ix := mini(int(x), side - 2)
\tvar iz := mini(int(z), side - 2)
\tvar fx := x - ix
\tvar fz := z - iz
\tvar i := iz * side + ix
\tvar top := lerpf(heights[i], heights[i + 1], fx)
\tvar bottom := lerpf(heights[i + side], heights[i + side + 1], fx)
\treturn lerpf(top, bottom, fz) * relief

## Height in the world node's local metres at local (x, z).
func get_local_height(x: float, z: float) -> float:
\tif not load_data():
\t\treturn 0.0
\treturn _sample((x / span + 0.5) * (side - 1), (z / span + 0.5) * (side - 1))

## Global Y of the ground under a global position.
func get_height(world_position: Vector3) -> float:
\tvar local := _to_local(world_position)
\treturn _to_global(Vector3(local.x, get_local_height(local.x, local.z), local.z)).y

## Global unit normal of the ground under a global position.
func get_normal(world_position: Vector3) -> Vector3:
\tvar local := _to_local(world_position)
\tvar e := span / maxf(1.0, side - 1.0)
\tvar dx := (get_local_height(local.x + e, local.z) - get_local_height(local.x - e, local.z)) / (2.0 * e)
\tvar dz := (get_local_height(local.x, local.z + e) - get_local_height(local.x, local.z - e)) / (2.0 * e)
\tvar normal := Vector3(-dx, 1.0, -dz).normalized()
\tvar parent := get_parent() as Node3D
\tif parent:
\t\treturn (parent.global_transform.basis * normal).normalized()
\treturn normal

## Biome name ("forest", "desert", ...) under a global position, or "" when unknown.
func get_biome(world_position: Vector3) -> String:
\tif not load_data() or biomes.is_empty():
\t\treturn ""
\tvar local := _to_local(world_position)
\tvar gx := clampi(roundi((local.x / span + 0.5) * (side - 1)), 0, side - 1)
\tvar gz := clampi(roundi((local.z / span + 0.5) * (side - 1)), 0, side - 1)
\tvar index := biomes[gz * side + gx]
\tif index < biome_names.size():
\t\treturn biome_names[index]
\treturn ""
`

/** World root: exposes the data node and gives rivers and lakes the animated sea material. */
export const WORLD_GD = `extends Node3D
## Root of a generated FrameRonin world.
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

/** Sun path, sky colours and fog over a day; moves the weather emitter with the active camera. */
export const ENVIRONMENT_GD = `extends Node3D
## Day and night cycle and optional rain or snow for a FrameRonin world.
## time_of_day: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset.

@export_range(0.0, 1.0) var time_of_day := 0.35
@export var day_length_seconds := 240.0
@export var auto_advance := true
@export var weather_height := 24.0

const DAY_SKY := Color(0.32, 0.5, 0.78)
const NIGHT_SKY := Color(0.02, 0.03, 0.08)
const DAY_HORIZON := Color(0.72, 0.78, 0.84)
const DUSK_HORIZON := Color(0.86, 0.52, 0.32)
const NIGHT_HORIZON := Color(0.05, 0.06, 0.12)

@onready var sun: DirectionalLight3D = $Sun
@onready var world_environment: WorldEnvironment = $WorldEnvironment
@onready var weather: Node3D = get_node_or_null("Weather") as Node3D

func _enter_tree() -> void:
\t# Town lights and other day/night listeners find the clock through this group.
\tadd_to_group("${ENVIRONMENT_GROUP}")

func _ready() -> void:
\tapply_time()

func _process(delta: float) -> void:
\tif auto_advance and day_length_seconds > 0.0:
\t\ttime_of_day = fposmod(time_of_day + delta / day_length_seconds, 1.0)
\t\tapply_time()
\tif weather:
\t\tvar camera := get_viewport().get_camera_3d()
\t\tif camera:
\t\t\tweather.global_position = camera.global_position + Vector3(0.0, weather_height, 0.0)

func apply_time() -> void:
\tvar angle := (time_of_day - 0.25) * TAU
\tvar elevation := sin(angle)
\tvar daylight := clampf(elevation * 2.0 + 0.2, 0.0, 1.0)
\tvar dusk := clampf(1.0 - absf(elevation) * 4.0, 0.0, 1.0)
\tsun.rotation = Vector3(-angle, deg_to_rad(-25.0), 0.0)
\tsun.light_energy = daylight * 1.2
\tvar env := world_environment.environment
\tif env == null:
\t\treturn
\tenv.ambient_light_energy = 0.25 + daylight * 0.75
\tenv.background_energy_multiplier = 0.2 + daylight * 0.8
\tvar horizon := NIGHT_HORIZON.lerp(DAY_HORIZON, daylight).lerp(DUSK_HORIZON, dusk * 0.6)
\tenv.fog_light_color = horizon
\tif env.sky and env.sky.sky_material is ProceduralSkyMaterial:
\t\tvar sky_material := env.sky.sky_material as ProceduralSkyMaterial
\t\tsky_material.sky_top_color = NIGHT_SKY.lerp(DAY_SKY, daylight)
\t\tsky_material.sky_horizon_color = horizon
\t\tsky_material.ground_horizon_color = horizon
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

export function worldReadme(sizes: { heightmap: number; side: number }): string {
  return [
    'FrameRonin world export (Godot 4)',
    '',
    'world.tscn          Terrain (GLB + HeightMapShape3D collision), sea, rivers, lakes, roads, sites, hotspots, vegetation.',
    'environment.tscn    WorldEnvironment with a procedural sky, fog, a day/night sun and optional rain or snow.',
    'terrain_data.gd     $World/TerrainData.get_height(pos), get_normal(pos) and get_biome(pos) in global coordinates.',
    'terrain.project.json Normalised height grid (' + sizes.side + 'x' + sizes.side + ') with span and relief in metres.',
    'world.data.json     Typed world data: sites with footprints and entrances, hotspots, roads, rivers, lakes, biome legend.',
    'heightmap.r16       ' + sizes.heightmap + 'x' + sizes.heightmap + ' little-endian unsigned 16-bit heights (0 = lowest, 65535 = relief).',
    'heightmap16.png     The same heights as a 16-bit greyscale PNG.',
    'control.png         Splat weights per sample: R grass, G rock, B snow, A sand (control.png.import keeps it lossless).',
    'terrain_splat.tres  ShaderMaterial (terrain_splat.gdshader) blending the four slots of materials/ by control.png;',
    '                    terrain_material.gd applies it to the Terrain GLB meshes. vertex_color_mix keeps some biome colour.',
    'materials/          Material library: library.json (slot names, colours, tiling, control channel) and tileable textures.',
    'biome_map.png       8-bit biome index per sample; names are listed in world.data.json (biomeNames).',
    '',
    'Sites/SiteN markers carry metadata/footprint_* (metres, rotation in radians) and metadata/entrances.',
    'Hotspots/* markers carry metadata/type, metadata/name and metadata/score.',
    'Add *.json to the export filter of your export preset so terrain_data.gd can read its files in exported builds.',
    '',
  ].join('\n')
}
