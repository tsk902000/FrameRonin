// GDScript and README written next to a Terrain Editor export (original FrameRonin code).

/**
 * Extends the world terrain_data.gd lookups with the paint layers and, when the terrain has holes,
 * replaces the HeightMapShape3D collision with a trimesh built from the same triangles as terrain.glb.
 */
export const TERRAIN_LAYERS_GD = `extends "res://terrain/terrain_data.gd"
## Paint layers of a FrameRonin terrain: material slots, wetness, holes and named regions.
## HeightMapShape3D cannot have holes, so when the hole mask is not empty this node replaces the
## shape at collision_path with a ConcavePolygonShape3D made of every grid triangle that does not
## touch a hole sample (the same triangles terrain.glb keeps).

@export var collision_path: NodePath

var slot_names := PackedStringArray()
var materials := PackedByteArray()
var wetness := PackedByteArray()
var holes := PackedByteArray()
var hole_count := 0
var regions: Array[Dictionary] = []

func _ready() -> void:
\tsuper._ready()
\tif hole_count == 0 or collision_path.is_empty():
\t\treturn
\tvar shape_node := get_node_or_null(collision_path) as CollisionShape3D
\tif shape_node:
\t\tshape_node.scale = Vector3.ONE
\t\tshape_node.shape = build_collision_shape()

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

## Trimesh of every grid triangle that does not touch a hole sample, in this node's parent space.
func build_collision_shape() -> ConcavePolygonShape3D:
\tvar verts := PackedVector3Array()
\tverts.resize(side * side)
\tfor z in side:
\t\tfor x in side:
\t\t\tvar i := z * side + x
\t\t\tverts[i] = Vector3((float(x) / (side - 1) - 0.5) * span, heights[i] * relief, (float(z) / (side - 1) - 0.5) * span)
\tvar faces := PackedVector3Array()
\tfor z in side - 1:
\t\tfor x in side - 1:
\t\t\tvar a := z * side + x
\t\t\tvar b := a + side
\t\t\tif holes[a] == 0 and holes[b] == 0 and holes[a + 1] == 0:
\t\t\t\tfaces.append(verts[a])
\t\t\t\tfaces.append(verts[b])
\t\t\t\tfaces.append(verts[a + 1])
\t\t\tif holes[a + 1] == 0 and holes[b] == 0 and holes[b + 1] == 0:
\t\t\t\tfaces.append(verts[a + 1])
\t\t\t\tfaces.append(verts[b])
\t\t\t\tfaces.append(verts[b + 1])
\tvar shape := ConcavePolygonShape3D.new()
\tshape.backface_collision = true
\tshape.set_faces(faces)
\treturn shape
`

export interface TerrainReadmeInfo { side: number; heightmap: number; slots: number; textures: number; regions: number; holes: number }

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
      ? 'Holes: ' + info.holes + ' sample(s) are cut. HeightMapShape3D cannot have holes, so terrain_layers.gd replaces the Ground shape with a ConcavePolygonShape3D built from the kept triangles when the scene loads.'
      : 'Holes: none, so Ground uses a HeightMapShape3D.',
    'Regions: ' + info.regions + ' named Area3D box(es) under Terrain/Regions (metadata/name, metadata/region_id); get_region(pos) returns the name.',
    'Add *.json to the export filter of your export preset so TerrainData can read its files in exported builds.',
    '',
  ].join('\n')
}
