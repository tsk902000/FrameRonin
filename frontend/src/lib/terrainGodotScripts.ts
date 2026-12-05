// GDScript and README written next to a Terrain Editor export (original FrameRonin code).
import { MAX_SPLAT_SAMPLERS } from './terrainSplat'

/**
 * Extends the world terrain_data.gd lookups with the paint layers and, when the terrain has holes, replaces the
 * HeightMapShape3D collision with a trimesh of the imported terrain.glb triangles (which already leave the holes open).
 */
export const TERRAIN_LAYERS_GD = `extends "res://terrain/terrain_data.gd"
## Paint layers of a FrameRonin terrain: material slots, wetness, holes and named regions.
## HeightMapShape3D cannot have holes. terrain.tscn keeps one on Ground so the terrain always has collision (also
## in the editor, and when the terrain data cannot load); when mesh_path is set, _ready replaces the shape at
## collision_path with a ConcavePolygonShape3D of the meshes under mesh_path, which terrain.glb cuts at every hole.

@export var collision_path: NodePath
## Node holding the imported terrain.glb; the exporter sets it only when the terrain has holes.
@export var mesh_path: NodePath

var slot_names := PackedStringArray()
var materials := PackedByteArray()
var wetness := PackedByteArray()
var holes := PackedByteArray()
var hole_count := 0
var regions: Array[Dictionary] = []

func _ready() -> void:
\tsuper._ready()
\tif mesh_path.is_empty() or collision_path.is_empty():
\t\treturn
\tvar shape_node := get_node_or_null(collision_path) as CollisionShape3D
\tif shape_node == null:
\t\tpush_warning("No CollisionShape3D at %s" % collision_path)
\t\treturn
\tvar shape := build_collision_shape(shape_node.get_parent() as Node3D)
\tif shape == null:
\t\tpush_warning("No terrain mesh at %s; Ground keeps its HeightMapShape3D, so holes stay solid" % mesh_path)
\t\treturn
\tshape_node.transform = Transform3D.IDENTITY
\tshape_node.shape = shape

func load_data() -> bool:
\tif side > 1:
\t\treturn true
\tif not super.load_data():
\t\treturn false
\tvar parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(data_path))
\tif typeof(parsed) != TYPE_DICTIONARY or typeof((parsed as Dictionary).get("paint")) != TYPE_DICTIONARY:
\t\treturn true
\tvar paint: Dictionary = (parsed as Dictionary)["paint"]
\tfor slot in paint.get("slots", []):
\t\tslot_names.append(str((slot as Dictionary).get("name", "")))
\tmaterials = _layer(paint, "material")
\twetness = _layer(paint, "wetness")
\tholes = _layer(paint, "holes")
\thole_count = holes.count(1)
\tfor region in paint.get("regions", []):
\t\tregions.append(region as Dictionary)
\treturn true

func _layer(paint: Dictionary, key: String) -> PackedByteArray:
\tvar bytes := Marshalls.base64_to_raw(str(paint.get(key, "")))
\tif bytes.size() != side * side:
\t\tpush_warning("Terrain layer %s does not match the grid" % key)
\t\treturn PackedByteArray()
\treturn bytes

func _grid(world_position: Vector3) -> Vector2:
\tvar local := _to_local(world_position)
\treturn Vector2((local.x / span + 0.5) * (side - 1), (local.z / span + 0.5) * (side - 1))

func _index(world_position: Vector3) -> int:
\tif not load_data():
\t\treturn -1
\tvar g := _grid(world_position)
\treturn clampi(roundi(g.y), 0, side - 1) * side + clampi(roundi(g.x), 0, side - 1)

## True where the hole brush cut the ground (no mesh and no collision around this sample).
func is_hole(world_position: Vector3) -> bool:
\tvar i := _index(world_position)
\treturn i >= 0 and i < holes.size() and holes[i] != 0

## Index of the material slot painted under a global position, or -1.
func get_material_index(world_position: Vector3) -> int:
\tvar i := _index(world_position)
\tif i < 0 or i >= materials.size():
\t\treturn -1
\treturn materials[i]

## Name of the material slot painted under a global position, or "".
func get_material(world_position: Vector3) -> String:
\tvar slot := get_material_index(world_position)
\tif slot < 0 or slot >= slot_names.size():
\t\treturn ""
\treturn slot_names[slot]

## Wetness from 0 (dry) to 1 (soaked) under a global position.
func get_wetness(world_position: Vector3) -> float:
\tvar i := _index(world_position)
\tif i < 0 or i >= wetness.size():
\t\treturn 0.0
\treturn wetness[i] / 255.0

## Name of the last named region containing a global position, or "".
func get_region(world_position: Vector3) -> String:
\tif not load_data():
\t\treturn ""
\tvar g := _grid(world_position)
\tvar found := ""
\tfor region in regions:
\t\tif g.x >= float(region["x0"]) and g.x <= float(region["x1"]) and g.y >= float(region["z0"]) and g.y <= float(region["z1"]):
\t\t\tfound = str(region["name"])
\treturn found

## Trimesh of every triangle of the meshes under mesh_path, in the space of body (null when either is missing).
func build_collision_shape(body: Node3D) -> ConcavePolygonShape3D:
\tvar source := get_node_or_null(mesh_path)
\tif body == null or source == null:
\t\treturn null
\tvar to_body := body.global_transform.affine_inverse()
\tvar faces := PackedVector3Array()
\tfor child in source.find_children("*", "MeshInstance3D", true, false):
\t\tvar mesh_instance := child as MeshInstance3D
\t\tif mesh_instance.mesh == null:
\t\t\tcontinue
\t\tvar mesh_to_body := to_body * mesh_instance.global_transform
\t\tfor vertex in mesh_instance.mesh.get_faces():
\t\t\tfaces.append(mesh_to_body * vertex)
\tif faces.is_empty():
\t\treturn null
\tvar shape := ConcavePolygonShape3D.new()
\tshape.backface_collision = true
\tshape.set_faces(faces)
\treturn shape
`

export interface TerrainReadmeInfo { side: number; heightmap: number; slots: number; textures: number; droppedTextures: number; regions: number; holes: number }

export function terrainReadme(info: TerrainReadmeInfo): string {
  return [
    'FrameRonin terrain export (Godot 4)',
    '',
    'main.tscn                    Terrain, light, environment and an overview camera.',
    'terrain/terrain.tscn         Mesh (terrain.glb + splat material), Ground collision, TerrainData and Regions.',
    'terrain/terrain.glb          Height grid ' + info.side + 'x' + info.side + ' with baked colours; triangles touching a hole are cut.',
    'terrain/terrain_splat.tres   ShaderMaterial (terrain_splat.gdshader) blending ' + info.slots + ' material slots by control.png'
      + (info.slots > 4 ? ' and control2.png ...' : '') + ' (RGBA = 4 slots per map, weights sum to 255).',
    'terrain/materials/           Material library: library.json (names, colours, tiling, control channel) and ' + info.textures + ' texture(s).',
    'terrain/tint.png, wetness.png Colour tint (RGB + amount) and wetness maps, written only when painted.',
    '                             Data maps ship .import files (lossless, no mipmaps, no alpha-border fix) so Godot keeps the weights exact.',
    'terrain/terrain_layers.gd    TerrainData: get_height, get_normal, is_hole, get_material, get_wetness, get_region.',
    'terrain/terrain.project.json The Terrain Editor project (format frameronin-terrain-2); reopen it in FrameRonin to keep editing.',
    'terrain/heightmap.r16        ' + info.heightmap + 'x' + info.heightmap + ' little-endian unsigned 16-bit heights; heightmap16.png holds the same values.',
    '',
    info.holes
      ? 'Holes: ' + info.holes + ' sample(s) are cut. Ground ships a HeightMapShape3D (no holes), so there is always collision, also in the editor;'
        + ' when the scene runs, terrain_layers.gd replaces it with a ConcavePolygonShape3D of the terrain.glb triangles, which leave the holes open.'
      : 'Holes: none, so Ground uses a HeightMapShape3D.',
    'Textures: the splat shader declares at most ' + MAX_SPLAT_SAMPLERS + ' samplers (one control map per 4 slots, tint.png, wetness.png, then slot textures).'
      + ' WebGL 2 and many mobile GPUs give a shader 16 texture units, and the Compatibility renderer binds its own textures down to unit 7.'
      + (info.droppedTextures ? ' ' + info.droppedTextures + ' textured slot(s) over that budget use their colour; their textures stay in terrain.project.json.' : ''),
    'Regions: ' + info.regions + ' named Area3D box(es) under Terrain/Regions (metadata/name, metadata/region_id); get_region(pos) returns the name.',
    'Add *.json to the export filter of your export preset so TerrainData can read its files in exported builds.',
    '',
  ].join('\n')
}
