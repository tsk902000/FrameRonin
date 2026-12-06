@tool
class_name FrameRoninTerrain
extends Node3D
## Editable FrameRonin terrain. Heights, material paint, tint, wetness, holes, named regions and painted plants come
## from a FrameRonin terrain project (terrain.project.json). The mesh and the ground collision are built from that file
## in the editor and in the game, so the file stays the single source of truth; so are the plants of a Vegetation node
## the export made from the file's plant list (see _load_vegetation).
## With the FrameRonin Terrain plugin enabled, select this node to sculpt and paint
## it in the 3D viewport. Saving the scene, or the Save button in the toolbar, writes the changes back to the file
## (in the lowest format that holds them) and to the splat maps beside it.
## After sculpting, plants stand on the new ground, and site and hotspot markers, road and river paths and nodes in
## the "frameronin_ground_follow" group move with it (follow_ground).
## Scripts can edit it too: sculpt(), paint(), paint_layer(), paint_plants(), add_region() or the *_stroke()
## variants, then save(). Call end_stroke() afterwards to rebuild the collision and re-ground what stands on it.

signal terrain_changed
signal terrain_saved(path: String)

const TerrainFile := preload("terrain_file.gd")
const TerrainMesh := preload("terrain_mesh.gd")
const TerrainBrush := preload("terrain_brush.gd")
const TerrainPaint := preload("terrain_paint.gd")
const TerrainPlants := preload("terrain_plants.gd")
const TerrainVegetation := preload("terrain_vegetation.gd")
const TerrainGround := preload("terrain_ground.gd")
const TerrainMaps := preload("terrain_maps.gd")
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
		if _maps != null:
			_maps.live = null
		_apply_material()
## Adds a StaticBody3D with the ground collision (a height map, or a trimesh when the terrain has holes).
@export var collision := true:
	set(value):
		collision = value
		if is_node_ready():
			_rebuild_collision()
## Vegetation node whose MultiMeshes show the painted plants; empty finds a "Vegetation" child of this node or of
## its parent, as the exports place it.
@export var vegetation_path: NodePath
## Moves site and hotspot markers, road and river paths and "frameronin_ground_follow" nodes with the ground when
## the terrain is sculpted (plants always stand on the ground).
@export var follow_ground := true

var side := 0
var span := 1.0
var relief := 0.0
var heights := PackedFloat32Array()
var materials := PackedByteArray()
var holes := PackedByteArray()
var tint := PackedByteArray()
var wetness := PackedByteArray()
var regions: Array[Dictionary] = []
## Painted plants, TerrainFile.PLANT_STRIDE floats each: kind index, u, v, size factor, yaw.
var plants := PackedFloat64Array()
var slot_names := PackedStringArray()
var slot_colors := PackedColorArray()
var load_error := ""

var _doc := {}
var _dirty := false
var _cached := {}
var _mesh: MeshInstance3D
var _body: StaticBody3D
var _shape: CollisionShape3D
var _fallback_material: StandardMaterial3D
var _maps := TerrainMaps.new()
var _vegetation := TerrainVegetation.new()
var _rng := RandomNumberGenerator.new()
var _mesh_pending := false
var _indices_dirty := false
## Heights that the plants, markers and paths stand on now (they move by the difference at end_stroke).
var _grounded := PackedFloat32Array()
## The splat material copy that shows unsaved edits (add-on 1.1 kept it in this field; scripts may still read it).
var _live_material: ShaderMaterial:
	get:
		return _maps.live if _maps != null else null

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
	for target: Material in [material, _maps.live]:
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
	for key: String in ["materials", "holes", "tint", "wetness", "regions", "plants", "slot_names", "slot_colors"]:
		set(key, state[key])
	_dirty = false
	_maps.reset()
	_vegetation = TerrainVegetation.new()
	_grounded = heights
	_indices_dirty = false
	_cached = {"indices": TerrainMesh.indices(side, holes), "uvs": TerrainMesh.uvs(side), "colors": _colors()}
	rebuild()
	_load_vegetation()
	return true


func is_loaded() -> bool:
	return side > 1


## True when there are edits that save() has not written yet.
func is_dirty() -> bool:
	return _dirty


## True when the file has material slots (format frameronin-terrain-2 and later with paint), so paint(), the layer
## brushes, plants and regions can be used.
func has_paint() -> bool:
	return is_loaded() and materials.size() == side * side and not slot_names.is_empty()


## Metres between two height samples.
func grid_step() -> float:
	return span / (side - 1) if is_loaded() else 1.0


## Rebuilds the mesh and the collision now.
func rebuild() -> void:
	_rebuild_mesh()
	_rebuild_collision()


func _colors() -> PackedColorArray:
	return TerrainMesh.colors(side, heights, materials, slot_colors, tint, wetness)


## Shows the file's plants on the Vegetation node at load (in the editor and the game), so plants painted and saved in
## the file appear even where the scene holding the Vegetation node was not saved (an instanced terrain.tscn). Only
## for vegetation the export made from the plant list (metadata/frameronin_plant_list), and never when the file lists
## no plants but the node shows some: other vegetation is left exactly as the scene has it. Region boxes are not
## rebuilt at load; region edits update them.
func _load_vegetation() -> void:
	if not has_paint() or not is_inside_tree():
		return
	var vegetation := TerrainPlants.find_vegetation(self, vegetation_path)
	if not TerrainVegetation.from_list(vegetation):
		return
	if plants.is_empty() and TerrainVegetation.has_instances(vegetation):
		return
	_vegetation.rebuild(self, vegetation, plants)


# ---------- lookups ----------

## Height in local metres at local (x, z), bilinear between samples.
func local_height(x: float, z: float) -> float:
	if not is_loaded():
		return 0.0
	return TerrainGround.height_in(heights, side, span, relief, x, z)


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


## Name of the last named region containing a global position, or "".
func region_at(world_position: Vector3) -> String:
	var g := grid_point(world_position)
	return TerrainPaint.region_at(regions, g.x, g.y)


## Plants per kind index (conifer, broadleaf, shrub, rock, flower).
func plant_counts() -> PackedInt32Array:
	return TerrainPlants.count(plants)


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

## Every editable layer as it is now (for undo). Layers are shared, not copied: every edit replaces a layer with a new
## array, so a snapshot keeps the arrays it was given. Scripts must not change the layer arrays in place.
func snapshot() -> Dictionary:
	return {"heights": heights, "materials": materials, "tint": tint, "wetness": wetness, "holes": holes,
		"regions": regions, "plants": plants}


## True when two snapshots hold the same layers (a stroke that changed nothing records no undo step).
static func same_state(a: Dictionary, b: Dictionary) -> bool:
	for key: String in a:
		if not b.has(key) or a[key] != b[key]:
			return false
	return true


## Puts back a snapshot() (undo and redo): the mesh, maps and collision follow, the plants that differ come or go on
## the Vegetation node, and what stands on the ground moves with it.
func restore(state: Dictionary) -> void:
	var before := snapshot()
	heights = state["heights"]
	for key: String in ["materials", "tint", "wetness", "holes", "plants", "regions"]:
		if state.has(key):
			set(key, state[key])
	if before["holes"] != holes:
		_indices_dirty = true
	if before["materials"] != materials and has_paint():
		_update_controls(Rect2i())
	for key: String in ["tint", "wetness"]:
		if before[key] != get(key):
			_maps.update_layer(material, key, get(key), side)
	_cached["colors"] = _colors()
	_apply_material()
	_dirty = true
	_queue_mesh()
	if before["plants"] != plants:
		_vegetation.apply_diff(self, _vegetation_node(), before["plants"], plants)
	end_stroke()
	if before["regions"] != regions:
		TerrainGround.sync_regions(self, regions)
	terrain_changed.emit()


## One sculpt dab ("raise", "lower", "smooth" or "flatten") at grid point `at`; strength and target are 0-1.
func sculpt(at: Vector2, brush: String, radius: float, strength: float, target: float) -> void:
	sculpt_stroke(at, at, brush, radius, strength, target, true)


## Sculpts from `from` to `to`, a dab every half radius. The dab at `from` is left out unless include_start is set.
func sculpt_stroke(from: Vector2, to: Vector2, brush: String, radius: float, strength: float, target: float,
		include_start := false) -> void:
	if not is_loaded() or not TerrainBrush.SCULPT_BRUSHES.has(brush) or radius <= 0.0:
		return
	for point: Vector2 in _points(from, to, radius, include_start):
		heights = TerrainBrush.sculpt(heights, side, point.x, point.y, brush, radius, strength, target)
	_after_edit(false, Rect2i())


## One material dab with slot index `slot`; false when the terrain has no such slot.
func paint(at: Vector2, radius: float, slot: int) -> bool:
	return paint_stroke(at, at, radius, slot, true)


## Paints from `from` to `to` like sculpt_stroke().
func paint_stroke(from: Vector2, to: Vector2, radius: float, slot: int, include_start := false) -> bool:
	if not has_paint() or slot < 0 or slot >= slot_names.size() or radius <= 0.0:
		return false
	for point: Vector2 in _points(from, to, radius, include_start):
		materials = TerrainBrush.paint(materials, side, point.x, point.y, radius, slot)
	_after_edit(true, TerrainPaint.dab_area(from, to, radius))
	return true


## One dab of a layer brush ("tint", "wetness" or "hole"); see paint_layer_stroke().
func paint_layer(at: Vector2, brush: String, radius: float, strength: float, color := Color.WHITE, erase := false) -> bool:
	return paint_layer_stroke(at, at, brush, radius, strength, color, erase, true)


## Tint (colour over the ground, building up with strength), wetness (darker and glossier ground) or holes (cut
## out of the mesh and the collision; plants standing on a cut sample go) from `from` to `to`; erase fades the tint
## or wetness away, or fills holes. Only the dab area is recomputed. False when the terrain has no paint layers.
func paint_layer_stroke(from: Vector2, to: Vector2, brush: String, radius: float, strength: float, color := Color.WHITE,
		erase := false, include_start := false) -> bool:
	if not has_paint() or not TerrainPaint.LAYER_BRUSHES.has(brush) or radius <= 0.0:
		return false
	var area := TerrainPaint.dab_area(from, to, radius)
	for point: Vector2 in _points(from, to, radius, include_start):
		if brush == "tint":
			tint = TerrainPaint.tint(tint, side, point.x, point.y, radius, strength, color, erase)
		elif brush == "wetness":
			wetness = TerrainPaint.wetness(wetness, side, point.x, point.y, radius, strength, erase)
		else:
			holes = TerrainPaint.holes(holes, side, point.x, point.y, radius, erase)
	if brush == "hole":
		_indices_dirty = true
		if not erase:
			_drop_plants_in_holes(area)
	else:
		_maps.update_layer(material, brush, tint if brush == "tint" else wetness, side, area)
		_apply_material()
	_recolor(area)
	_dirty = true
	_queue_mesh()
	terrain_changed.emit()
	return true


func _drop_plants_in_holes(area: Rect2i) -> void:
	var split := TerrainPlants.out_of_holes(plants, side, holes, area)
	if split[1].is_empty():
		return
	plants = split[0]
	_vegetation.remove(self, _vegetation_node(), split[1])


## One plant brush dab; see paint_plants_stroke().
func paint_plants(at: Vector2, radius: float, kind := "mixed", density := 2.0, erase := false) -> bool:
	return paint_plants_stroke(at, at, radius, kind, density, erase, true)


## Plants `kind` ("mixed" for a woodland mix, or conifer, broadleaf, shrub, rock, flower) at about `density` per
## 100 m2 from `from` to `to`, keeping out of holes; erase removes that kind ("mixed": every kind). Only the instances
## of the plants a dab adds or removes change on the Vegetation node. False when the terrain has no paint layers.
func paint_plants_stroke(from: Vector2, to: Vector2, radius: float, kind := "mixed", density := 2.0, erase := false,
		include_start := false) -> bool:
	if not has_paint() or radius <= 0.0 or not TerrainPlants.KIND_BRUSHES.has(kind):
		return false
	var grid := {"side": side, "span": span, "holes": holes}
	for point: Vector2 in _points(from, to, radius, include_start):
		if erase:
			var split := TerrainPlants.erase(plants, side, point.x, point.y, radius, kind)
			if not split[1].is_empty():
				plants = split[0]
				_vegetation.remove(self, _vegetation_node(), split[1])
			continue
		var first := TerrainPlants.plant_count(plants)
		plants = TerrainPlants.paint(plants, grid, point.x, point.y, radius, kind, density, _rng)
		_vegetation.add(self, _vegetation_node(), plants, PackedInt32Array(range(first, TerrainPlants.plant_count(plants))))
	_dirty = true
	terrain_changed.emit()
	return true


## Seeds the plant brush's random numbers (repeatable strokes in scripts and tests).
func seed_plants(value: int) -> void:
	_rng.seed = value


## Adds a named region spanning grid points `a` and `b`; returns its id, or "" (no paint layers, 64 regions, blank name).
func add_region(a: Vector2, b: Vector2, label: String) -> String:
	if not has_paint():
		return ""
	var next := TerrainPaint.add_region(regions, TerrainPaint.region_rect(a, b, side), label)
	if next.size() == regions.size():
		return ""
	_set_regions(next)
	return regions[regions.size() - 1]["id"]


func rename_region(id: String, label: String) -> bool:
	var next := TerrainPaint.rename_region(regions, id, label)
	if next == regions:
		return false
	_set_regions(next)
	return true


func remove_region(id: String) -> bool:
	var next := TerrainPaint.remove_region(regions, id)
	if next.size() == regions.size():
		return false
	_set_regions(next)
	return true


func _set_regions(next: Array[Dictionary]) -> void:
	regions = next
	_dirty = true
	TerrainGround.sync_regions(self, regions)
	terrain_changed.emit()


func _points(from: Vector2, to: Vector2, radius: float, include_start: bool) -> Array:
	return [to] if include_start else TerrainBrush.stroke_points(from, to, radius)


## Rebuilds the collision after a stroke (the mesh follows every dab, the collision only at the end) and moves the
## plants (always) and markers and paths (with follow_ground) in the changed area onto the new ground.
func end_stroke() -> void:
	_flush_mesh()
	_rebuild_collision()
	if _grounded.size() == heights.size() and _grounded != heights:
		_vegetation.reground(self, _vegetation_node(), _grounded, heights, _changed_rect(_grounded, heights))
		if follow_ground:
			TerrainGround.reground(self, _grounded, heights)
	_grounded = heights


## Grid rectangle of the samples that differ between two height grids.
func _changed_rect(before: PackedFloat32Array, after: PackedFloat32Array) -> Rect2i:
	var low := Vector2i(side, side)
	var high := Vector2i(-1, -1)
	for i in after.size():
		if before[i] != after[i]:
			var at := Vector2i(i % side, floori(i / float(side)))
			low = Vector2i(mini(low.x, at.x), mini(low.y, at.y))
			high = Vector2i(maxi(high.x, at.x), maxi(high.y, at.y))
	return Rect2i(low, high - low + Vector2i.ONE) if high.x >= 0 else Rect2i()


## Rebuilds the Vegetation node from the plant list now, replacing instances the list does not hold; returns the
## instances written (a trunk counts apart). Loading does this only for vegetation the export made from the list.
func sync_vegetation() -> int:
	if not has_paint() or not is_inside_tree():
		return 0
	return _vegetation.rebuild(self, _vegetation_node(), plants)


func _vegetation_node() -> Node3D:
	return TerrainPlants.find_vegetation(self, vegetation_path) if is_inside_tree() else null


func _after_edit(painted: bool, area: Rect2i) -> void:
	_dirty = true
	if painted:
		_recolor(area)
		_update_controls(area)
	_queue_mesh()
	terrain_changed.emit()


## Recolours the cached vertex colours inside `area` (all of them for an empty area).
func _recolor(area: Rect2i) -> void:
	var colors: PackedColorArray = _cached.get("colors", PackedColorArray())
	if colors.size() != side * side or not area.has_area():
		_cached["colors"] = _colors()
		return
	var layers := {"heights": heights, "materials": materials, "slot_colors": slot_colors, "tint": tint, "wetness": wetness}
	TerrainMesh.color_area(colors, side, layers, area)
	_cached["colors"] = colors


func _queue_mesh() -> void:
	if not _mesh_pending:
		_mesh_pending = true
		_flush_mesh.call_deferred()


## Rebuilds the mesh once for all the dabs since the last rebuild.
func _flush_mesh() -> void:
	if _mesh_pending:
		_rebuild_mesh()


# ---------- saving ----------

## Writes the heights and paint layers (material, tint, wetness, holes, regions, plants) back to data_path in the
## lowest format that holds them (keeping every other key), plus the splat maps that changed. Returns OK or the error.
func save() -> Error:
	if not is_loaded():
		return ERR_UNCONFIGURED
	var doc := TerrainFile.updated(_doc, _state())
	var error := TerrainFile.write(data_path, doc)
	if error != OK:
		return error
	_doc = doc
	error = _maps.save(material, data_path, side, slot_names.size(), {"tint": tint, "wetness": wetness})
	if error != OK:
		# The project file is written; the terrain stays dirty so the next save writes the maps again.
		push_error("FrameRonin terrain: %s was saved, but its splat maps could not be written (%s)" % [data_path, error_string(error)])
		return error
	_dirty = false
	terrain_saved.emit(data_path)
	return OK


func _state() -> Dictionary:
	return {"heights": heights, "materials": materials, "tint": tint, "wetness": wetness, "holes": holes,
		"regions": regions, "plants": plants}


## Format the next save() writes (frameronin-terrain-1 to -5, the lowest that holds the terrain).
func save_format() -> String:
	return TerrainFile.updated(_doc, _state())["format"]


## True when the splat material reads its control maps from one Texture2DArray (exports with more than 16 slots).
func uses_control_array() -> bool:
	return TerrainMaps.uses_control_array(material)


## Paths of the control maps the splat material reads (control.png, control2.png, ... or the one control_array.png).
func control_map_paths() -> PackedStringArray:
	return TerrainMaps.control_map_paths(material, data_path, slot_names.size())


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
		_cached["colors"] = _colors()
	if _indices_dirty:
		_cached["indices"] = TerrainMesh.indices(side, holes)
		_indices_dirty = false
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
	if _maps != null and _maps.live != null:
		_mesh.material_override = _maps.live
	elif material != null:
		_mesh.material_override = material
	else:
		if _fallback_material == null:
			_fallback_material = StandardMaterial3D.new()
			_fallback_material.vertex_color_use_as_albedo = true
			_fallback_material.vertex_color_is_srgb = true
			_fallback_material.roughness = 0.95
		_mesh.material_override = _fallback_material


## Recomputes the control maps around `area` (all of them for an empty area) and shows them through a copy of the
## splat material.
func _update_controls(area: Rect2i) -> void:
	_maps.update_controls(material, materials, side, slot_names.size(), area)
	_apply_material()
