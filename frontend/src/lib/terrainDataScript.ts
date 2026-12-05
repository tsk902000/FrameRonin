// terrain_data.gd for world and terrain exports (original FrameRonin GDScript): height, normal and biome lookups
// over the exported height grid, plus run-time editing that keeps the collision and the mesh in step.

/** Runtime terrain lookups (get_height, get_normal, get_biome) and edits (set_height, deform, flatten). */
export const TERRAIN_DATA_GD = `extends Node
## Height, normal and biome lookups for a FrameRonin world or terrain, and run-time terrain editing.
## Positions are global; the parent Node3D transform (position, rotation, uniform scale) is honoured.
## Editing: set_height, deform and flatten change the height grid. At the end of the frame the ground collision
## (HeightMapShape3D at collision_path) and the terrain mesh (first MeshInstance3D under mesh_path) are rebuilt
## for the changed area, then terrain_changed(rect) is emitted; the FrameRonin NavigationRegion3D bakes again on it.
## In a region-tiled world (regions_path set) the region loader rebuilds the regions instead.
## Heights stay between the lowest point (0) and the export's height range (relief).
## Add *.json (and *.f32 for tiled worlds) to the export filter of your Godot export preset so these files ship with the game.

## Grid rectangle (x, z in samples) whose heights or layers changed.
signal terrain_changed(rect: Rect2i)

@export_file("*.json") var data_path := "res://world/terrain.project.json"
@export_file("*.json") var world_data_path := "res://world/world.data.json"
## CollisionShape3D of the ground; edits keep its shape in step.
@export var collision_path: NodePath
## Node holding the terrain mesh (the imported GLB); edits replace its first MeshInstance3D's mesh.
@export var mesh_path: NodePath
## Region loader of a region-tiled world (terrain_regions.gd): edits rebuild its regions instead of mesh_path and
## collision_path.
@export var regions_path: NodePath
## Little-endian 32-bit float heights (side x side) used instead of the grid in data_path: the detail grid a
## region-tiled world builds its meshes and collision from. Add *.f32 to the export filter as well.
@export_file("*.f32") var height_path := ""

var side := 0
var span := 1.0
var relief := 0.0
var heights := PackedFloat32Array()
var biome_names := PackedStringArray()
var biomes := PackedByteArray()
## Side of the biome grid in world_data_path (the generator grid, coarser than side when height_path is used).
var biome_side := 0

var _dirty := Rect2i()
var _commit_queued := false
var _indices_dirty := true
var _mesh_instance: MeshInstance3D = null
var _positions := PackedVector3Array()
var _normals := PackedVector3Array()
var _uvs := PackedVector2Array()
var _colors := PackedColorArray()
var _indices := PackedInt32Array()
var _circle_cells := PackedInt32Array()
var _circle_weights := PackedFloat32Array()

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
\tbiome_side = size
\tif not height_path.is_empty():
\t\tgrid = FileAccess.get_file_as_bytes(height_path).to_float32_array()
\t\tsize = roundi(sqrt(float(grid.size())))
\tif size < 2 or grid.size() != size * size:
\t\tpush_error("Terrain data is incomplete: " + (height_path if not height_path.is_empty() else data_path))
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
\t\tbiome_side = int(world.get("side", biome_side))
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

func _parent_scale() -> float:
\tvar parent := get_parent() as Node3D
\treturn parent.global_basis.get_scale().x if parent else 1.0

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
\tvar grid := biome_side if biome_side > 1 else side
\tif biomes.size() != grid * grid:
\t\treturn ""
\tvar local := _to_local(world_position)
\tvar x := clampi(roundi((local.x / span + 0.5) * (grid - 1)), 0, grid - 1)
\tvar z := clampi(roundi((local.z / span + 0.5) * (grid - 1)), 0, grid - 1)
\tvar index := biomes[z * grid + x]
\tif index < biome_names.size():
\t\treturn biome_names[index]
\treturn ""

## Grid sample (x, z) nearest to a global position.
func get_cell(world_position: Vector3) -> Vector2i:
\tvar local := _to_local(world_position)
\tvar x := clampi(roundi((local.x / span + 0.5) * (side - 1)), 0, side - 1)
\tvar z := clampi(roundi((local.z / span + 0.5) * (side - 1)), 0, side - 1)
\treturn Vector2i(x, z)

# ---------- editing ----------

## Sets the ground at the sample nearest to a global position to the global height \`height\`.
func set_height(world_position: Vector3, height: float) -> void:
\tif not load_data() or relief <= 0.0:
\t\treturn
\tvar cell := get_cell(world_position)
\theights[cell.y * side + cell.x] = _normalised(world_position, height)
\t_mark(Rect2i(cell, Vector2i.ONE))

## Raises (amount > 0) or lowers the ground by up to \`amount\` metres in a soft circle of \`radius\` metres.
func deform(world_position: Vector3, radius: float, amount: float) -> void:
\tif not load_data() or relief <= 0.0:
\t\treturn
\tvar change := amount / _parent_scale() / relief
\tvar rect := _visit_circle(world_position, radius)
\tfor k in _circle_cells.size():
\t\tvar i := _circle_cells[k]
\t\theights[i] = clampf(heights[i] + change * _circle_weights[k], 0.0, 1.0)
\t_mark(rect)

## Levels the ground in a soft circle towards the global height \`height\`; strength 1 reaches it at the centre.
func flatten(world_position: Vector3, radius: float, height: float, strength := 1.0) -> void:
\tif not load_data() or relief <= 0.0:
\t\treturn
\tvar target := _normalised(world_position, height)
\tvar rect := _visit_circle(world_position, radius)
\tfor k in _circle_cells.size():
\t\tvar i := _circle_cells[k]
\t\theights[i] = lerpf(heights[i], target, clampf(_circle_weights[k] * strength, 0.0, 1.0))
\t_mark(rect)

## Rebuilds the collision and the mesh for pending edits now (otherwise this runs once at the end of the frame).
func commit_edits() -> void:
\t_commit_queued = false
\tif _dirty.size == Vector2i.ZERO:
\t\treturn
\tvar rect := _dirty
\t_dirty = Rect2i()
\tvar regions: Node = null
\tif not regions_path.is_empty():
\t\tregions = get_node_or_null(regions_path)
\tif regions and regions.has_method("apply_edits"):
\t\tregions.apply_edits(rect)
\telse:
\t\t_rebuild_mesh(rect)
\t\t_update_collision(rect)
\tterrain_changed.emit(rect)

func _normalised(world_position: Vector3, height: float) -> float:
\treturn clampf(_to_local(Vector3(world_position.x, height, world_position.z)).y / relief, 0.0, 1.0)

## Lists every sample in a circle of \`radius\` metres in _circle_cells with its weight in _circle_weights (1 at the
## centre, 0 at the rim) and returns the grid rectangle around them.
func _visit_circle(world_position: Vector3, radius: float) -> Rect2i:
\t_circle_cells.clear()
\t_circle_weights.clear()
\tvar cells := radius / _parent_scale() / (span / maxf(1.0, side - 1.0))
\tif cells <= 0.0:
\t\treturn Rect2i()
\tvar local := _to_local(world_position)
\tvar gx := (local.x / span + 0.5) * (side - 1)
\tvar gz := (local.z / span + 0.5) * (side - 1)
\tvar x0 := clampi(ceili(gx - cells), 0, side - 1)
\tvar x1 := clampi(floori(gx + cells), 0, side - 1)
\tvar z0 := clampi(ceili(gz - cells), 0, side - 1)
\tvar z1 := clampi(floori(gz + cells), 0, side - 1)
\tfor z in range(z0, z1 + 1):
\t\tfor x in range(x0, x1 + 1):
\t\t\tvar d := Vector2(x - gx, z - gz).length() / cells
\t\t\tif d < 1.0:
\t\t\t\tvar w := 1.0 - d
\t\t\t\t_circle_cells.append(z * side + x)
\t\t\t\t_circle_weights.append(w * w * (3.0 - 2.0 * w))
\treturn Rect2i(x0, z0, x1 - x0 + 1, z1 - z0 + 1)

func _mark(rect: Rect2i) -> void:
\tif rect.size == Vector2i.ZERO:
\t\treturn
\t_dirty = rect if _dirty.size == Vector2i.ZERO else _dirty.merge(rect)
\tif not _commit_queued:
\t\t_commit_queued = true
\t\tcommit_edits.call_deferred()

## True where a sample is cut out of the mesh (terrain_layers.gd fills this in for holes).
func _is_cut(_index: int) -> bool:
\treturn false

func _update_collision(rect: Rect2i) -> void:
\tvar shape_node := get_node_or_null(collision_path) as CollisionShape3D
\tif shape_node == null:
\t\treturn
\tvar shape := shape_node.shape as HeightMapShape3D
\tif shape == null or shape.map_width != side or shape.map_depth != side:
\t\treturn
\tvar data := shape.map_data
\tvar to_cells := relief / (span / maxf(1.0, side - 1.0))
\tfor z in range(rect.position.y, rect.end.y):
\t\tfor x in range(rect.position.x, rect.end.x):
\t\t\tdata[z * side + x] = heights[z * side + x] * to_cells
\tshape.map_data = data

func _terrain_mesh() -> MeshInstance3D:
\tif _mesh_instance != null and is_instance_valid(_mesh_instance):
\t\treturn _mesh_instance
\tvar root := get_node_or_null(mesh_path)
\tif root == null:
\t\treturn null
\tvar found := root.find_children("*", "MeshInstance3D", true, false)
\tif root is MeshInstance3D:
\t\tfound.insert(0, root)
\tif found.is_empty() or (found[0] as MeshInstance3D).mesh == null:
\t\treturn null
\t_mesh_instance = found[0] as MeshInstance3D
\t_capture_mesh(_mesh_instance.mesh)
\treturn _mesh_instance

## Builds an editable grid mesh (one vertex per sample) that keeps the imported mesh's vertex colours.
func _capture_mesh(source: Mesh) -> void:
\tvar count := side * side
\t_positions.resize(count)
\t_normals.resize(count)
\t_uvs.resize(count)
\t_colors.resize(count)
\t_colors.fill(Color.WHITE)
\tvar arrays := source.surface_get_arrays(0)
\tvar vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
\tif arrays[Mesh.ARRAY_COLOR] != null:
\t\tvar colors: PackedColorArray = arrays[Mesh.ARRAY_COLOR]
\t\tfor v in mini(vertices.size(), colors.size()):
\t\t\tvar x := clampi(roundi((vertices[v].x / span + 0.5) * (side - 1)), 0, side - 1)
\t\t\tvar z := clampi(roundi((vertices[v].z / span + 0.5) * (side - 1)), 0, side - 1)
\t\t\t_colors[z * side + x] = colors[v]
\tfor z in side:
\t\tfor x in side:
\t\t\t_uvs[z * side + x] = Vector2(float(x) / (side - 1), float(z) / (side - 1))
\t_update_vertices(Rect2i(0, 0, side, side))
\t_indices_dirty = true

func _update_vertices(rect: Rect2i) -> void:
\tvar step := span / maxf(1.0, side - 1.0)
\tvar area := rect.grow(1).intersection(Rect2i(0, 0, side, side))
\tfor z in range(area.position.y, area.end.y):
\t\tfor x in range(area.position.x, area.end.x):
\t\t\tvar i := z * side + x
\t\t\t_positions[i] = Vector3((float(x) / (side - 1) - 0.5) * span, heights[i] * relief, (float(z) / (side - 1) - 0.5) * span)
\t\t\tvar x0 := maxi(0, x - 1)
\t\t\tvar x1 := mini(side - 1, x + 1)
\t\t\tvar z0 := maxi(0, z - 1)
\t\t\tvar z1 := mini(side - 1, z + 1)
\t\t\tvar dx := (heights[z * side + x1] - heights[z * side + x0]) * relief / ((x1 - x0) * step)
\t\t\tvar dz := (heights[z1 * side + x] - heights[z0 * side + x]) * relief / ((z1 - z0) * step)
\t\t\t_normals[i] = Vector3(-dx, 1.0, -dz).normalized()

func _update_indices() -> void:
\t_indices.resize((side - 1) * (side - 1) * 6)
\tvar n := 0
\tfor z in side - 1:
\t\tfor x in side - 1:
\t\t\tvar i := z * side + x
\t\t\tif _is_cut(i) or _is_cut(i + 1) or _is_cut(i + side) or _is_cut(i + side + 1):
\t\t\t\tcontinue
\t\t\t# Godot's clockwise front faces, so the rebuilt ground faces up like the imported mesh (cull_back).
\t\t\t_indices[n] = i
\t\t\t_indices[n + 1] = i + 1
\t\t\t_indices[n + 2] = i + side
\t\t\t_indices[n + 3] = i + 1
\t\t\t_indices[n + 4] = i + side + 1
\t\t\t_indices[n + 5] = i + side
\t\t\tn += 6
\t_indices.resize(n)
\t_indices_dirty = false

func _rebuild_mesh(rect: Rect2i) -> void:
\tvar instance := _terrain_mesh()
\tif instance == null:
\t\treturn
\t_update_vertices(rect)
\tif _indices_dirty:
\t\t_update_indices()
\tif _indices.is_empty():
\t\tpush_warning("Every terrain triangle is cut; the mesh was left as it was")
\t\treturn
\tvar arrays := []
\tarrays.resize(Mesh.ARRAY_MAX)
\tarrays[Mesh.ARRAY_VERTEX] = _positions
\tarrays[Mesh.ARRAY_NORMAL] = _normals
\tarrays[Mesh.ARRAY_TEX_UV] = _uvs
\tarrays[Mesh.ARRAY_COLOR] = _colors
\tarrays[Mesh.ARRAY_INDEX] = _indices
\tvar mesh := ArrayMesh.new()
\tmesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
\tvar previous := instance.mesh
\tif previous and previous.get_surface_count() > 0:
\t\tmesh.surface_set_material(0, previous.surface_get_material(0))
\tinstance.mesh = mesh
`
