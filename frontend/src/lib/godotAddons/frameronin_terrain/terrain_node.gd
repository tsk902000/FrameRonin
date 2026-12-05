@tool
class_name FrameRoninTerrain
extends Node3D
## Editable FrameRonin terrain. Heights and material paint come from a FrameRonin terrain project
## (terrain.project.json). The mesh and the ground collision are built from that file in the editor and in the
## game, so the file stays the single source of truth. With the FrameRonin Terrain plugin enabled, select this node
## to sculpt and paint it in the 3D viewport. Saving the scene, or the Save button in the toolbar, writes the changes
## back to the file and to the control maps beside it.
## Scripts can edit it too: sculpt(), paint() or the *_stroke() variants, then save(). Call end_stroke() afterwards
## to rebuild the collision.

signal terrain_changed
signal terrain_saved(path: String)

const TerrainFile := preload("terrain_file.gd")
const TerrainMesh := preload("terrain_mesh.gd")
const TerrainBrush := preload("terrain_brush.gd")
## Group a FrameRonin environment.gd (exported with the terrain) calls set_cloud_shadow on.
const CLOUD_SHADOW_GROUP := "frameronin_cloud_shadow"

## The FrameRonin terrain project this node shows and edits.
@export_file("*.json") var data_path := "res://terrain/terrain.project.json":
	set(value):
		data_path = value
		if is_node_ready():
			reload()
## Surface material, usually the exported terrain_splat.tres. Without one the slot colours are shown.
@export var material: Material:
	set(value):
		material = value
		_live_material = null
		_apply_material()
## Adds a StaticBody3D with the ground collision (a height map, or a trimesh when the terrain has holes).
@export var collision := true:
	set(value):
		collision = value
		if is_node_ready():
			_rebuild_collision()

var side := 0
var span := 1.0
var relief := 0.0
var heights := PackedFloat32Array()
var materials := PackedByteArray()
var holes := PackedByteArray()
var slot_names := PackedStringArray()
var slot_colors := PackedColorArray()
var load_error := ""

var _doc := {}
var _dirty := false
var _cached := {}
var _mesh: MeshInstance3D
var _body: StaticBody3D
var _shape: CollisionShape3D
var _live_material: ShaderMaterial
var _fallback_material: StandardMaterial3D
var _control_maps: Array[PackedByteArray] = []
var _control_textures: Array[ImageTexture] = []
var _control_array: Texture2DArray
var _controls_dirty := false
var _mesh_pending := false

## Every terrain the editor has made ready, by instance id. Scenes in other tabs leave the tree, so the plugin finds
## their terrains here to save and report unsaved edits.
static var _editor_terrains := {}


## Terrains alive in the editor, in any open scene tab (shown or not).
static func editor_terrains() -> Array[Node3D]:
	var found: Array[Node3D] = []
	for ref: WeakRef in _editor_terrains.values():
		var terrain := ref.get_ref() as Node3D
		if terrain != null:
			found.append(terrain)
	return found


func _enter_tree() -> void:
	add_to_group(CLOUD_SHADOW_GROUP)


func _ready() -> void:
	if Engine.is_editor_hint():
		_editor_terrains[get_instance_id()] = weakref(self)
	reload()


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		_editor_terrains.erase(get_instance_id())


## Cloud cover (0-1) and how much a full cloud darkens the ground now (0 at night), for splat materials with cloud
## shadows. A FrameRonin environment.gd calls this through the CLOUD_SHADOW_GROUP group.
func set_cloud_shadow(cover: float, strength: float) -> void:
	for target: Material in [material, _live_material]:
		if target is ShaderMaterial:
			(target as ShaderMaterial).set_shader_parameter("cloud_cover", cover)
			(target as ShaderMaterial).set_shader_parameter("cloud_shadow", strength)


func _get_configuration_warnings() -> PackedStringArray:
	return PackedStringArray([load_error]) if not load_error.is_empty() else PackedStringArray()


## Loads data_path again and drops unsaved edits. Returns false (and sets load_error) when the file is invalid.
func reload() -> bool:
	var state := TerrainFile.read(data_path)
	load_error = state.get("error", "")
	update_configuration_warnings()
	if not load_error.is_empty():
		push_warning("FrameRonin terrain: " + load_error)
		side = 0
		_free_generated()
		return false
	_doc = state["doc"]
	side = state["side"]
	span = state["span"]
	relief = state["relief"]
	heights = state["heights"]
	materials = state["materials"]
	holes = state["holes"]
	slot_names = state["slot_names"]
	slot_colors = state["slot_colors"]
	_dirty = false
	_control_maps = []
	_controls_dirty = false
	_live_material = null
	_cached = {"indices": TerrainMesh.indices(side, holes), "uvs": TerrainMesh.uvs(side),
		"colors": TerrainMesh.colors(side, heights, materials, slot_colors)}
	rebuild()
	return true


func is_loaded() -> bool:
	return side > 1


## True when there are edits that save() has not written yet.
func is_dirty() -> bool:
	return _dirty


## True when the file has material slots (format frameronin-terrain-2 or -3 with paint), so paint() can be used.
func has_paint() -> bool:
	return is_loaded() and materials.size() == side * side and not slot_names.is_empty()


## Metres between two height samples.
func grid_step() -> float:
	return span / (side - 1) if is_loaded() else 1.0


## Rebuilds the mesh and the collision now.
func rebuild() -> void:
	_rebuild_mesh()
	_rebuild_collision()


# ---------- lookups ----------

## Height in local metres at local (x, z), bilinear between samples.
func local_height(x: float, z: float) -> float:
	if not is_loaded():
		return 0.0
	var gx := clampf((x / span + 0.5) * (side - 1), 0.0, side - 1.0)
	var gz := clampf((z / span + 0.5) * (side - 1), 0.0, side - 1.0)
	var ix := mini(int(gx), side - 2)
	var iz := mini(int(gz), side - 2)
	var i := iz * side + ix
	var top := lerpf(heights[i], heights[i + 1], gx - ix)
	var bottom := lerpf(heights[i + side], heights[i + side + 1], gx - ix)
	return lerpf(top, bottom, gz - iz) * relief


## Global Y of the ground under a global position.
func get_height(world_position: Vector3) -> float:
	var local := to_local(world_position)
	return to_global(Vector3(local.x, local_height(local.x, local.z), local.z)).y


## Grid coordinates (x, z in samples, 0..side-1) of a global position.
func grid_point(world_position: Vector3) -> Vector2:
	var local := to_local(world_position)
	return Vector2((local.x / span + 0.5) * (side - 1), (local.z / span + 0.5) * (side - 1))


## Global position of the ground at grid coordinates.
func grid_to_global(point: Vector2) -> Vector3:
	var x := point.x / (side - 1) * span - span / 2.0
	var z := point.y / (side - 1) * span - span / 2.0
	return to_global(Vector3(x, local_height(x, z), z))


## Global point where a ray first meets the ground, or null. The ray is sampled every half cell and refined by bisection.
func ray_hit(from: Vector3, direction: Vector3) -> Variant:
	if not is_loaded() or direction.length_squared() < 1e-12:
		return null
	var inverse := global_transform.affine_inverse()
	var origin := inverse * from
	var dir := inverse.basis * direction
	var span_t := _box_range(origin, dir)
	if span_t.x > span_t.y:
		return null
	var step := grid_step() * 0.5 / dir.length()
	var t := span_t.x
	var gap := _gap(origin, dir, t)
	while t < span_t.y:
		var next := minf(t + step, span_t.y)
		var next_gap := _gap(origin, dir, next)
		if gap > 0.0 and next_gap <= 0.0:
			return to_global(origin + dir * _refine(origin, dir, t, next))
		t = next
		gap = next_gap
	return null


func _gap(origin: Vector3, dir: Vector3, t: float) -> float:
	var p := origin + dir * t
	return p.y - local_height(p.x, p.z)


func _refine(origin: Vector3, dir: Vector3, above: float, below: float) -> float:
	for i in 24:
		var mid := (above + below) / 2.0
		if _gap(origin, dir, mid) > 0.0:
			above = mid
		else:
			below = mid
	return below


## Parameter range (t0, t1) of the ray inside the terrain's bounding box; t0 > t1 when it misses.
func _box_range(origin: Vector3, dir: Vector3) -> Vector2:
	var low := Vector3(-span / 2.0, -1.0, -span / 2.0)
	var high := Vector3(span / 2.0, relief + 1.0, span / 2.0)
	var t0 := 0.0
	var t1 := INF
	for axis in 3:
		if absf(dir[axis]) < 1e-12:
			if origin[axis] < low[axis] or origin[axis] > high[axis]:
				return Vector2(1.0, 0.0)
			continue
		var a := (low[axis] - origin[axis]) / dir[axis]
		var b := (high[axis] - origin[axis]) / dir[axis]
		t0 = maxf(t0, minf(a, b))
		t1 = minf(t1, maxf(a, b))
	return Vector2(t0, t1)


# ---------- editing ----------

## Height and material layers as they are now (for undo).
func snapshot() -> Dictionary:
	return {"heights": heights.duplicate(), "materials": materials.duplicate()}


## Puts back a snapshot() (undo and redo) and rebuilds the mesh and collision.
func restore(state: Dictionary) -> void:
	var painted: bool = state["materials"] != materials
	heights = (state["heights"] as PackedFloat32Array).duplicate()
	materials = (state["materials"] as PackedByteArray).duplicate()
	_after_edit(painted, Rect2i())
	end_stroke()


## One sculpt dab ("raise", "lower", "smooth" or "flatten") at grid point `at`; strength and target are 0-1.
func sculpt(at: Vector2, brush: String, radius: float, strength: float, target: float) -> void:
	sculpt_stroke(at, at, brush, radius, strength, target, true)


## Sculpts from `from` to `to`, a dab every half radius. The dab at `from` is left out unless include_start is set.
func sculpt_stroke(from: Vector2, to: Vector2, brush: String, radius: float, strength: float, target: float,
		include_start := false) -> void:
	if not is_loaded() or not TerrainBrush.SCULPT_BRUSHES.has(brush) or radius <= 0.0:
		return
	var points: Array = [to] if include_start else TerrainBrush.stroke_points(from, to, radius)
	for point: Vector2 in points:
		heights = TerrainBrush.sculpt(heights, side, point.x, point.y, brush, radius, strength, target)
	_after_edit(false, Rect2i())


## One material dab with slot index `slot`; false when the terrain has no such slot.
func paint(at: Vector2, radius: float, slot: int) -> bool:
	return paint_stroke(at, at, radius, slot, true)


## Paints from `from` to `to` like sculpt_stroke().
func paint_stroke(from: Vector2, to: Vector2, radius: float, slot: int, include_start := false) -> bool:
	if not has_paint() or slot < 0 or slot >= slot_names.size() or radius <= 0.0:
		return false
	var points: Array = [to] if include_start else TerrainBrush.stroke_points(from, to, radius)
	for point: Vector2 in points:
		materials = TerrainBrush.paint(materials, side, point.x, point.y, radius, slot)
	var reach := radius + 2.0
	var area := Rect2i(Vector2i(floori(minf(from.x, to.x) - reach), floori(minf(from.y, to.y) - reach)), Vector2i.ZERO)
	area = area.expand(Vector2i(ceili(maxf(from.x, to.x) + reach), ceili(maxf(from.y, to.y) + reach)))
	_after_edit(true, area)
	return true


## Rebuilds the collision after a stroke (the mesh follows every dab, the collision only at the end).
func end_stroke() -> void:
	_flush_mesh()
	_rebuild_collision()


func _after_edit(painted: bool, area: Rect2i) -> void:
	_dirty = true
	if painted:
		_cached["colors"] = TerrainMesh.colors(side, heights, materials, slot_colors)
		_update_controls(area)
	if not _mesh_pending:
		_mesh_pending = true
		_flush_mesh.call_deferred()
	terrain_changed.emit()


## Rebuilds the mesh once for all the dabs since the last rebuild.
func _flush_mesh() -> void:
	if _mesh_pending:
		_rebuild_mesh()


# ---------- saving ----------

## Writes the heights and the material layer back to data_path (keeping every other key), plus the control maps
## of the splat material when the paint changed. Returns OK or the error.
func save() -> Error:
	if not is_loaded():
		return ERR_UNCONFIGURED
	var doc := TerrainFile.updated(_doc, heights, materials)
	var error := TerrainFile.write(data_path, doc)
	if error != OK:
		return error
	_doc = doc
	if _controls_dirty:
		error = _save_control_maps()
		if error != OK:
			return error
	_dirty = false
	terrain_saved.emit(data_path)
	return OK


## True when the splat material reads its control maps from one Texture2DArray (exports with more than 16 slots).
func uses_control_array() -> bool:
	return material is ShaderMaterial and (material as ShaderMaterial).get_shader_parameter("control_maps") is TextureLayered


## Paths of the control maps the splat material reads (control.png, control2.png, ... or the one control_array.png).
func control_map_paths() -> PackedStringArray:
	var paths := PackedStringArray()
	if uses_control_array():
		var array := (material as ShaderMaterial).get_shader_parameter("control_maps") as Resource
		paths.append(array.resource_path if array.resource_path.begins_with("res://") else data_path.get_base_dir().path_join("control_array.png"))
		return paths
	for k in ceili(slot_names.size() / 4.0):
		var texture: Variant = (material as ShaderMaterial).get_shader_parameter("control_map_%d" % k) if material is ShaderMaterial else null
		if texture is Resource and (texture as Resource).resource_path.begins_with("res://"):
			paths.append((texture as Resource).resource_path)
		else:
			paths.append(data_path.get_base_dir().path_join("control.png" if k == 0 else "control%d.png" % (k + 1)))
	return paths


func _save_control_maps() -> Error:
	var paths := control_map_paths()
	if uses_control_array():
		var strip := Image.create_empty(side, side * _control_maps.size(), false, Image.FORMAT_RGBA8)
		for k in _control_maps.size():
			var layer := Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k])
			strip.blit_rect(layer, Rect2i(0, 0, side, side), Vector2i(0, k * side))
		var saved := strip.save_png(paths[0])
		if saved == OK:
			_controls_dirty = false
		return saved
	for k in _control_maps.size():
		var image := Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k])
		var error := image.save_png(paths[k])
		if error != OK:
			return error
	_controls_dirty = false
	return OK


# ---------- generated nodes ----------

func _free_generated() -> void:
	for node: Node in [_mesh, _body]:
		if node != null and is_instance_valid(node):
			remove_child(node)
			node.free()
	_mesh = null
	_body = null
	_shape = null


func _rebuild_mesh() -> void:
	_mesh_pending = false
	if not is_loaded():
		return
	if _mesh == null:
		_mesh = MeshInstance3D.new()
		_mesh.name = "TerrainMesh"
		add_child(_mesh, false, INTERNAL_MODE_FRONT)
	if not has_paint():
		_cached["colors"] = TerrainMesh.colors(side, heights, materials, slot_colors)
	_mesh.mesh = TerrainMesh.build({"side": side, "span": span, "relief": relief, "heights": heights}, _cached)
	_apply_material()


func _rebuild_collision() -> void:
	if not collision or not is_loaded() or _mesh == null:
		if _body != null:
			remove_child(_body)
			_body.free()
			_body = null
			_shape = null
		return
	if _body == null:
		_body = StaticBody3D.new()
		_body.name = "TerrainBody"
		_shape = CollisionShape3D.new()
		_shape.name = "Shape"
		_body.add_child(_shape)
		add_child(_body, false, INTERNAL_MODE_FRONT)
	var has_holes := holes.has(1)
	var state := {"side": side, "span": span, "relief": relief, "heights": heights}
	_shape.shape = TerrainMesh.collision_shape(state, _mesh.mesh as ArrayMesh, has_holes)
	_shape.scale = Vector3.ONE if has_holes else Vector3.ONE * grid_step()


func _apply_material() -> void:
	if _mesh == null:
		return
	if _live_material != null:
		_mesh.material_override = _live_material
	elif material != null:
		_mesh.material_override = material
	else:
		if _fallback_material == null:
			_fallback_material = StandardMaterial3D.new()
			_fallback_material.vertex_color_use_as_albedo = true
			_fallback_material.vertex_color_is_srgb = true
			_fallback_material.roughness = 0.95
		_mesh.material_override = _fallback_material


## Recomputes the control maps around `area` and shows them through a copy of the splat material.
func _update_controls(area: Rect2i) -> void:
	_control_maps = TerrainBrush.control_maps(_control_maps, materials, side, slot_names.size(), area)
	_controls_dirty = true
	if _live_material == null and material is ShaderMaterial:
		_live_material = (material as ShaderMaterial).duplicate() as ShaderMaterial
	if uses_control_array():
		_update_control_array()
		_apply_material()
		return
	for k in _control_maps.size():
		var image := Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k])
		if k < _control_textures.size():
			_control_textures[k].update(image)
		else:
			_control_textures.append(ImageTexture.create_from_image(image))
		if _live_material != null:
			_live_material.set_shader_parameter("control_map_%d" % k, _control_textures[k])
	_apply_material()


## Above 16 slots: the control maps become the layers of an editable Texture2DArray on the live material.
func _update_control_array() -> void:
	var images: Array[Image] = []
	for k in _control_maps.size():
		images.append(Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k]))
	if _control_array == null or _control_array.get_layers() != images.size():
		_control_array = Texture2DArray.new()
		_control_array.create_from_images(images)
	else:
		for k in images.size():
			_control_array.update_layer(images[k], k)
	if _live_material != null:
		_live_material.set_shader_parameter("control_maps", _control_array)
