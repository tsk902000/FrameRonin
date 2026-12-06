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
## Plants of the Vegetation node (vegetation_path, or a "Vegetation" sibling) in the changed area are set on the new
## ground with their detail levels and trunk and rock collision.
## Heights stay between the lowest point (0) and the export's height range (relief).
## Saving: save_edits() writes the edited terrain as a FrameRonin terrain project (the lowest format that holds it)
## to save_path in user://, or to a res:// path while the game runs from the Godot editor or with allow_res_save.
## With restore_saved, a saved copy at save_path replaces data_path's heights (and paint layers) at start.
## Add *.json (and *.f32 for tiled worlds) to the export filter of your Godot export preset so these files ship with the game.

## Grid rectangle (x, z in samples) whose heights or layers changed.
signal terrain_changed(rect: Rect2i)
## save_edits() wrote the project to \`path\`.
signal edits_saved(path: String)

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
## Where save_edits() writes by default: a user:// path, or a res:// path (see allow_res_save).
@export var save_path := "user://frameronin/terrain.project.json"
## Lets save_edits() write res:// paths in exported games too (res:// is read-only inside a .pck). Running from the
## Godot editor always may.
@export var allow_res_save := false
## Loads the copy at save_path (written by save_edits()) instead of data_path's heights and layers at start.
@export var restore_saved := false
## Vegetation node whose plants follow the ground after edits; empty uses a "Vegetation" sibling of this node.
@export var vegetation_path: NodePath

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
## Heights the plants stand on (the grid as of the last commit).
var _settled := PackedFloat32Array()
## The paint layers (material, holes) of the saved copy restore_saved loaded, until terrain_layers.gd takes them.
var _restored := {}
## Plant MultiMeshes of the Vegetation node and the grid bounds of each, by instance id: [instance count, Rect2].
var _plant_nodes: Array[MultiMeshInstance3D] = []
var _plant_bounds := {}
var _plants_found := false

func _ready() -> void:
\tload_data()
\tif not _restored.is_empty():
\t\t_mark(Rect2i(0, 0, side, side))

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
\t_settled = heights.duplicate()
\t_restore_saved()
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
\treturn _grid_value(heights, gx, gz) * relief

## Normalised height (0-1) of a side x side grid at grid point (gx, gz), bilinear between samples.
func _grid_value(grid: PackedFloat32Array, gx: float, gz: float) -> float:
\tvar x := clampf(gx, 0.0, side - 1.0)
\tvar z := clampf(gz, 0.0, side - 1.0)
\tvar ix := mini(int(x), side - 2)
\tvar iz := mini(int(z), side - 2)
\tvar fx := x - ix
\tvar fz := z - iz
\tvar i := iz * side + ix
\tvar top := lerpf(grid[i], grid[i + 1], fx)
\tvar bottom := lerpf(grid[i + side], grid[i + side + 1], fx)
\treturn lerpf(top, bottom, fz)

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
\t_reground_plants(rect)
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

# ---------- plants follow the ground ----------

func _vegetation() -> Node:
\tif not vegetation_path.is_empty():
\t\treturn get_node_or_null(vegetation_path)
\treturn get_parent().get_node_or_null("Vegetation") if get_parent() else null

## The plant MultiMeshes of the Vegetation node (found once; empty when there is none).
func _plant_multimeshes() -> Array[MultiMeshInstance3D]:
\tif _plants_found:
\t\treturn _plant_nodes
\t_plants_found = true
\tvar vegetation := _vegetation()
\tif vegetation != null:
\t\tfor child in vegetation.get_children():
\t\t\tif child is MultiMeshInstance3D and (child as MultiMeshInstance3D).multimesh != null:
\t\t\t\t_plant_nodes.append(child)
\treturn _plant_nodes

## Sets the plants standing in rect (grid samples, and a sample around it) on the edited ground: their MultiMesh
## instances, the detail levels vegetation.gd built from them, and the trunk and rock collision. Chunks whose plants
## all stand outside the rect are skipped.
func _reground_plants(rect: Rect2i) -> void:
\tvar nodes := _plant_multimeshes()
\tif not nodes.is_empty() and _settled.size() == heights.size() and get_parent() is Node3D:
\t\tvar area := Rect2(Vector2(rect.position - Vector2i.ONE), Vector2(rect.size + Vector2i(2, 2)))
\t\tvar parent := get_parent() as Node3D
\t\tvar moved := false
\t\tfor node in nodes:
\t\t\tif not is_instance_valid(node):
\t\t\t\tcontinue
\t\t\tvar to_parent := parent.global_transform.affine_inverse() * node.global_transform
\t\t\tif _bounds_of(node, to_parent).intersects(area):
\t\t\t\tmoved = _reground_node(node, to_parent, area) or moved
\t\tif moved and not Engine.is_editor_hint():
\t\t\t_rebuild_plant_collision(_vegetation())
\t_settle(rect)

## Grid bounds of a node's plants (cached until its instance count changes).
func _bounds_of(node: MultiMeshInstance3D, to_parent: Transform3D) -> Rect2:
\tvar cached: Array = _plant_bounds.get(node.get_instance_id(), [])
\tif not cached.is_empty() and cached[0] == node.multimesh.instance_count:
\t\treturn cached[1]
\tvar stride := 12 + (4 if node.multimesh.use_colors else 0) + (4 if node.multimesh.use_custom_data else 0)
\tvar buffer := node.multimesh.buffer
\tvar bounds := Rect2()
\tfor i in node.multimesh.instance_count:
\t\tvar local := to_parent * Vector3(buffer[i * stride + 3], 0.0, buffer[i * stride + 11])
\t\tvar grid := Vector2((local.x / span + 0.5) * (side - 1), (local.z / span + 0.5) * (side - 1))
\t\tbounds = Rect2(grid, Vector2.ZERO) if i == 0 else bounds.expand(grid)
\tbounds = bounds.grow(1.0)
\t_plant_bounds[node.get_instance_id()] = [node.multimesh.instance_count, bounds]
\treturn bounds

## Copies the edited heights of rect into the grid the plants stand on.
func _settle(rect: Rect2i) -> void:
\tif _settled.size() != heights.size():
\t\t_settled = heights.duplicate()
\t\treturn
\tvar area := rect.grow(1).intersection(Rect2i(0, 0, side, side))
\tfor z in range(area.position.y, area.end.y):
\t\tfor x in range(area.position.x, area.end.x):
\t\t\t_settled[z * side + x] = heights[z * side + x]

func _reground_node(node: MultiMeshInstance3D, to_parent: Transform3D, area: Rect2) -> bool:
\tvar multimesh := node.multimesh
\tvar stride := 12 + (4 if multimesh.use_colors else 0) + (4 if multimesh.use_custom_data else 0)
\tvar buffer := multimesh.buffer
\tvar moved := false
\tfor i in multimesh.instance_count:
\t\tvar at := i * stride
\t\tvar lift := _lift(to_parent, Vector3(buffer[at + 3], buffer[at + 7], buffer[at + 11]), area)
\t\tif lift != Vector3.ZERO:
\t\t\tbuffer[at + 3] += lift.x
\t\t\tbuffer[at + 7] += lift.y
\t\t\tbuffer[at + 11] += lift.z
\t\t\tmoved = true
\tif not moved:
\t\treturn false
\tmultimesh.buffer = buffer
\tfor level in node.get_children(true):
\t\tif level is MultiMeshInstance3D and level.has_meta("frameronin_level") and (level as MultiMeshInstance3D).multimesh.instance_count == multimesh.instance_count:
\t\t\t(level as MultiMeshInstance3D).multimesh.buffer = buffer
\tif node.has_meta("colliders"):
\t\tvar data: PackedFloat32Array = (node.get_meta("colliders") as PackedFloat32Array).duplicate()
\t\tfor k in range(0, data.size() - 4, 5):
\t\t\tvar lift := _lift(to_parent, Vector3(data[k], data[k + 1], data[k + 2]), area)
\t\t\tdata[k] += lift.x
\t\t\tdata[k + 1] += lift.y
\t\t\tdata[k + 2] += lift.z
\t\tnode.set_meta("colliders", data)
\treturn true

## How far (in the node's own space) a point of a node standing in \`area\` moves with the ground under it.
func _lift(to_parent: Transform3D, point: Vector3, area: Rect2) -> Vector3:
\tvar local := to_parent * point
\tvar gx := (local.x / span + 0.5) * (side - 1)
\tvar gz := (local.z / span + 0.5) * (side - 1)
\tif not area.has_point(Vector2(gx, gz)):
\t\treturn Vector3.ZERO
\tvar change := (_grid_value(heights, gx, gz) - _grid_value(_settled, gx, gz)) * relief
\tif absf(change) < 0.0001:
\t\treturn Vector3.ZERO
\treturn to_parent.basis.inverse() * Vector3(0.0, change, 0.0)

func _rebuild_plant_collision(vegetation: Node) -> void:
\tvar old := vegetation.get_node_or_null("Collision") if vegetation else null
\tif old == null or not vegetation.has_method("build_collision"):
\t\treturn
\tvegetation.remove_child(old)
\told.queue_free()
\tvegetation.call("build_collision")

# ---------- saving edits ----------

## Largest project file read back (the Terrain Editor's limit for any format).
const MAX_PROJECT_BYTES := 140000000
const PROJECT_FORMATS: PackedStringArray = ["frameronin-terrain-1", "frameronin-terrain-2", "frameronin-terrain-3", "frameronin-terrain-4", "frameronin-terrain-5"]

## OK for a user:// or res:// .json path without ".." segments, backslashes or drive letters (ERR_INVALID_PARAMETER
## otherwise). Reading needs nothing more.
static func check_path(path: String) -> Error:
\tvar user := path.begins_with("user://")
\tvar res := path.begins_with("res://")
\tvar rest := path.substr(7 if user else 6)
\tif not (user or res) or not path.to_lower().ends_with(".json") or rest.get_file().get_basename().is_empty():
\t\treturn ERR_INVALID_PARAMETER
\tif rest.contains("\\\\") or rest.contains(":") or rest.begins_with("/"):
\t\treturn ERR_INVALID_PARAMETER
\tfor segment in rest.split("/"):
\t\tif segment == ".." or segment == "." or segment.is_empty():
\t\t\treturn ERR_INVALID_PARAMETER
\treturn OK

## OK when save_edits() may write \`path\` (see check_path). A res:// path must lie in data_path's folder (no other
## project data such as res://.godot), and needs the game to run from the Godot editor or allow_res_save
## (ERR_UNAUTHORIZED otherwise).
func check_save_path(path: String) -> Error:
\tvar valid := check_path(path)
\tif valid != OK or path.begins_with("user://"):
\t\treturn valid
\tvar folder := data_path.get_base_dir()
\tif not data_path.begins_with("res://") or not path.begins_with(folder.trim_suffix("/") + "/"):
\t\treturn ERR_UNAUTHORIZED
\tif not (allow_res_save or OS.has_feature("editor")):
\t\treturn ERR_UNAUTHORIZED
\treturn OK

## Writes the edited terrain to \`path\` (save_path when empty) as a FrameRonin terrain project: data_path's document
## (read again) with the edited heights and paint layers, in the lowest format that holds it. Returns OK or the error.
func save_edits(path := "") -> Error:
\tvar target := save_path if path.is_empty() else path
\tvar allowed := check_save_path(target)
\tif allowed != OK:
\t\tpush_warning("Terrain edits not saved to %s: %s" % [target, error_string(allowed)])
\t\treturn allowed
\tif not load_data():
\t\treturn ERR_UNCONFIGURED
\tcommit_edits()
\tvar doc := _saved_doc()
\tif doc.is_empty():
\t\treturn ERR_FILE_CANT_READ
\tif not height_path.is_empty():
\t\tpush_warning("Terrain edits on the detail grid are saved on the project grid of %s; restore_saved does not load them" % data_path)
\tdoc["format"] = saved_format(doc)
\tvar folder := ProjectSettings.globalize_path(target.get_base_dir())
\tif not DirAccess.dir_exists_absolute(folder):
\t\tvar made := DirAccess.make_dir_recursive_absolute(folder)
\t\tif made != OK:
\t\t\treturn made
\tvar error := _write_json(target, doc)
\tif error == OK:
\t\tedits_saved.emit(target)
\treturn error

## Writes through a temporary file, so a failed write never truncates an earlier save.
func _write_json(target: String, doc: Dictionary) -> Error:
\tvar temp := target + ".tmp"
\tvar file := FileAccess.open(temp, FileAccess.WRITE)
\tif file == null:
\t\treturn FileAccess.get_open_error()
\tfile.store_string(JSON.stringify(doc, "", false))
\tfile.close()
\tvar error := DirAccess.rename_absolute(ProjectSettings.globalize_path(temp), ProjectSettings.globalize_path(target))
\tif error != OK:
\t\tDirAccess.remove_absolute(ProjectSettings.globalize_path(temp))
\treturn error

## A FrameRonin terrain project read from \`path\` (size and format checked), or {} with a warning.
static func read_project(path: String) -> Dictionary:
\tvar file := FileAccess.open(path, FileAccess.READ)
\tif file == null or file.get_length() > MAX_PROJECT_BYTES:
\t\tpush_warning("Terrain project missing or too large: " + path)
\t\treturn {}
\tvar parsed: Variant = JSON.parse_string(file.get_as_text())
\tif typeof(parsed) != TYPE_DICTIONARY or not PROJECT_FORMATS.has(str((parsed as Dictionary).get("format", ""))):
\t\tpush_warning("Not a FrameRonin terrain project: " + path)
\t\treturn {}
\treturn parsed

## data_path's document, read again, with the edited heights on its own grid (a finer height_path grid is sampled
## down); {} when it cannot be read.
func _saved_doc() -> Dictionary:
\tvar doc := read_project(data_path)
\tif doc.is_empty():
\t\treturn doc
\tvar project_side := int(doc.get("side", side))
\tvar scale := float(side - 1) / float(maxi(1, project_side - 1))
\tvar list := []
\tlist.resize(project_side * project_side)
\tfor z in project_side:
\t\tfor x in project_side:
\t\t\tvar h := heights[z * side + x] if project_side == side else _grid_value(heights, x * scale, z * scale)
\t\t\tlist[z * project_side + x] = snappedf(clampf(h, 0.0, 1.0), 0.000001)
\tdoc["heights"] = list
\treturn doc

## The lowest FrameRonin terrain format that holds a project document: -5 above 16 slots, -4 with flowers or plant
## assets, -3 with plants, -2 with paint layers, -1 with heights only (the Terrain Editor's format ladder).
static func saved_format(doc: Dictionary) -> String:
\tvar assets: Variant = doc.get("plantAssets")
\tvar has_assets := typeof(assets) == TYPE_ARRAY and not (assets as Array).is_empty()
\tvar paint: Variant = doc.get("paint")
\tif typeof(paint) != TYPE_DICTIONARY:
\t\treturn "frameronin-terrain-4" if has_assets else "frameronin-terrain-1"
\tvar slots: Variant = (paint as Dictionary).get("slots", [])
\tif typeof(slots) == TYPE_ARRAY and (slots as Array).size() > 16:
\t\treturn "frameronin-terrain-5"
\tvar plants: Variant = (paint as Dictionary).get("plants", [])
\tvar listed := typeof(plants) == TYPE_ARRAY and not (plants as Array).is_empty()
\tvar flowers := false
\tif listed:
\t\tfor entry: Variant in plants:
\t\t\tflowers = flowers or (typeof(entry) == TYPE_ARRAY and not (entry as Array).is_empty() and float((entry as Array)[0]) >= 4.0)
\tif has_assets or flowers:
\t\treturn "frameronin-terrain-4"
\treturn "frameronin-terrain-3" if listed else "frameronin-terrain-2"

## With restore_saved, takes the heights of the copy at save_path when it fits this terrain (same grid, heights 0-1).
## A region-tiled world reading a detail grid (height_path) cannot restore a project-grid copy and says so.
func _restore_saved() -> void:
\tif not restore_saved or check_path(save_path) != OK or not FileAccess.file_exists(save_path):
\t\treturn
\tif not height_path.is_empty():
\t\tpush_warning("restore_saved is not supported with a detail height grid (height_path); %s was not loaded" % save_path)
\t\treturn
\tvar saved := read_project(save_path)
\tvar list: Variant = saved.get("heights")
\tif typeof(list) != TYPE_ARRAY or (list as Array).size() != side * side or int(saved.get("side", 0)) != side:
\t\tpush_warning("Saved terrain edits do not fit this terrain: " + save_path)
\t\treturn
\tvar grid := PackedFloat32Array()
\tgrid.resize(side * side)
\tfor i in side * side:
\t\tvar h: Variant = list[i]
\t\tif (typeof(h) != TYPE_FLOAT and typeof(h) != TYPE_INT) or float(h) < 0.0 or float(h) > 1.0:
\t\t\tpush_warning("Saved terrain edits have invalid heights: " + save_path)
\t\t\treturn
\t\tgrid[i] = float(h)
\theights = grid
\tvar paint: Variant = saved.get("paint")
\t_restored = {"paint": {"material": (paint as Dictionary).get("material", ""), "holes": (paint as Dictionary).get("holes", "")}} if typeof(paint) == TYPE_DICTIONARY else {"paint": null}


`
