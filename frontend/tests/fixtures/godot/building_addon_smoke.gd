extends SceneTree
## Headless check of the FrameRonin Building add-on (driven by tests/e2e/godot-addons.spec.ts).
## Run: godot --headless --path <project> --script res://building_addon_smoke.gd
## res://addon_expect.json lists pairs of scenes written by the web Building Generator for the same town: one with
## baked part nodes and one with FrameRoninBuilding nodes. Every building's meshes, collision shapes and lamps must
## match. Then parameters of one building are edited (rebuild, invalid value, recipe JSON in and out).

const TOLERANCE := 0.002

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok and failures.size() < 60:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://addon_expect.json"))
	var compared := 0
	for pair: Dictionary in expect["pairs"]:
		compared += await _compare_scenes(pair["static"], pair["editable"])
	_expect(compared == int(expect["buildings"]), "compared %d buildings, expected %d" % [compared, expect["buildings"]])
	await _check_editing(expect)
	if failures.is_empty():
		print("Building add-on smoke: OK (%d buildings)" % compared)
		quit(0)
		return
	for failure in failures:
		printerr("Building add-on smoke failure: " + failure)
	quit(1)


func _compare_scenes(static_path: String, editable_path: String) -> int:
	var baked: Node3D = (load(static_path) as PackedScene).instantiate()
	var live: Node3D = (load(editable_path) as PackedScene).instantiate()
	root.add_child(baked)
	root.add_child(live)
	await process_frame
	var count := 0
	for building in baked.get_node("Buildings").get_children():
		var other := live.get_node_or_null("Buildings/" + str(building.name))
		_expect(other != null and other.get("part_count") > 0, "%s: editable building missing or empty (%s)" % [building.name, other.get("last_error") if other else "missing"])
		if other != null:
			_compare_building(building, other)
			count += 1
	_compare_lights(baked, live)
	baked.queue_free()
	live.queue_free()
	await process_frame
	return count


func _close(a: float, b: float) -> bool:
	return absf(a - b) <= TOLERANCE * maxf(1.0, absf(a))


func _close_transform(a: Transform3D, b: Transform3D) -> bool:
	for k in 3:
		if not (_close(a.basis.x[k], b.basis.x[k]) and _close(a.basis.y[k], b.basis.y[k]) and _close(a.basis.z[k], b.basis.z[k]) and _close(a.origin[k], b.origin[k])):
			return false
	return true


func _children(node: Node, type: String) -> Dictionary:
	var out := {}
	for child in node.get_children():
		if child.is_class(type):
			out[str(child.name)] = child
	return out


func _compare_building(baked: Node, live: Node) -> void:
	var meshes := _children(baked, "MeshInstance3D")
	var built := _children(live, "MeshInstance3D")
	_expect(meshes.size() == built.size(), "%s: %d baked parts, %d rebuilt" % [baked.name, meshes.size(), built.size()])
	for name: String in meshes:
		var a: MeshInstance3D = meshes[name]
		var b: MeshInstance3D = built.get(name)
		if b == null:
			_expect(false, "%s: part %s was not rebuilt" % [baked.name, name])
			continue
		_expect(_close_transform(a.transform, b.transform), "%s/%s: transform %s vs %s" % [baked.name, name, a.transform, b.transform])
		_expect(_same_info(_mesh_info(a.mesh), _mesh_info(b.mesh)), "%s/%s: mesh %s vs %s" % [baked.name, name, _mesh_signature(a.mesh), _mesh_signature(b.mesh)])
		var box_a := a.mesh.get_aabb()
		var box_b := b.mesh.get_aabb()
		_expect(_close(box_a.size.x, box_b.size.x) and _close(box_a.size.y, box_b.size.y) and _close(box_a.size.z, box_b.size.z)
			and _close(box_a.position.y, box_b.position.y), "%s/%s: bounds %s vs %s" % [baked.name, name, box_a, box_b])
		_compare_material(a.mesh, b.mesh, "%s/%s" % [baked.name, name])
	var shapes := _children(baked, "CollisionShape3D")
	var rebuilt := _children(live, "CollisionShape3D")
	_expect(shapes.size() == rebuilt.size(), "%s: %d baked shapes, %d rebuilt" % [baked.name, shapes.size(), rebuilt.size()])
	for name: String in shapes:
		var b: CollisionShape3D = rebuilt.get(name)
		_expect(b != null and _close_transform(shapes[name].transform, b.transform) and _same_info(_shape_info(shapes[name].shape), _shape_info(b.shape)),
			"%s: collision %s differs" % [baked.name, name])


static func _round(values: Array) -> String:
	var parts := PackedStringArray()
	for v: float in values:
		parts.append("%.2f" % v)
	return ",".join(parts)


func _mesh_signature(mesh: Mesh) -> String:
	if mesh is BoxMesh:
		return "box " + _round([mesh.size.x, mesh.size.y, mesh.size.z])
	if mesh is PrismMesh:
		return "prism " + _round([mesh.size.x, mesh.size.y, mesh.size.z, mesh.left_to_right])
	if mesh is CylinderMesh:
		return "cylinder %s %d %d" % [_round([mesh.top_radius, mesh.bottom_radius, mesh.height]), mesh.radial_segments, mesh.rings]
	if mesh is SphereMesh:
		return "dome %s %d %d %s" % [_round([mesh.radius, mesh.height]), mesh.radial_segments, mesh.rings, mesh.is_hemisphere]
	return "array %d %d" % [mesh.surface_get_array_len(0), mesh.surface_get_array_index_len(0)]


## Kind, sizes and whole-number settings of a mesh: [kind, sizes, settings]. Sizes are compared with TOLERANCE, because
## the web export writes them rounded to 4 decimals and a 2-decimal text can differ across a rounding boundary.
func _mesh_info(mesh: Mesh) -> Array:
	if mesh is BoxMesh:
		return ["box", [mesh.size.x, mesh.size.y, mesh.size.z], []]
	if mesh is PrismMesh:
		return ["prism", [mesh.size.x, mesh.size.y, mesh.size.z, mesh.left_to_right], []]
	if mesh is CylinderMesh:
		return ["cylinder", [mesh.top_radius, mesh.bottom_radius, mesh.height], [mesh.radial_segments, mesh.rings]]
	if mesh is SphereMesh:
		return ["dome", [mesh.radius, mesh.height], [mesh.radial_segments, mesh.rings, mesh.is_hemisphere]]
	return ["array", [], [mesh.surface_get_array_len(0), mesh.surface_get_array_index_len(0)]]


func _shape_info(shape: Shape3D) -> Array:
	if shape is BoxShape3D:
		return ["box", [shape.size.x, shape.size.y, shape.size.z], []]
	if shape is CylinderShape3D:
		return ["cylinder", [shape.radius, shape.height], []]
	return [shape.get_class(), [], []]


func _same_info(a: Array, b: Array) -> bool:
	if a[0] != b[0] or a[2] != b[2] or (a[1] as Array).size() != (b[1] as Array).size():
		return false
	for k in (a[1] as Array).size():
		if not _close(a[1][k], b[1][k]):
			return false
	return true


func _material(mesh: Mesh) -> StandardMaterial3D:
	return (mesh as PrimitiveMesh).material as StandardMaterial3D if mesh is PrimitiveMesh else mesh.surface_get_material(0) as StandardMaterial3D


func _close_color(a: Color, b: Color) -> bool:
	return absf(a.r - b.r) < 0.003 and absf(a.g - b.g) < 0.003 and absf(a.b - b.b) < 0.003


func _compare_material(a: Mesh, b: Mesh, label: String) -> void:
	var ma := _material(a)
	var mb := _material(b)
	_expect(ma != null and mb != null, label + ": material missing")
	if ma == null or mb == null:
		return
	_expect(_close_color(ma.albedo_color, mb.albedo_color), "%s: colour %s vs %s" % [label, ma.albedo_color, mb.albedo_color])
	_expect(ma.emission_enabled == mb.emission_enabled and _close(ma.emission_energy_multiplier, mb.emission_energy_multiplier), label + ": glow differs")


func _lamp_positions(nodes: Array) -> Array[Vector3]:
	var out: Array[Vector3] = []
	for node: Node3D in nodes:
		out.append(node.global_position)
	return out


func _compare_lights(baked: Node3D, live: Node3D) -> void:
	var baked_lights := _lamp_positions(baked.find_children("*", "OmniLight3D", true, false))
	var live_lights := _lamp_positions(live.find_children("*", "OmniLight3D", true, false))
	for at in baked_lights:
		_expect(live_lights.any(func(p: Vector3) -> bool: return p.distance_to(at) < 0.01), "baked lamp at %s has no rebuilt lamp" % at)
	_expect(live_lights.size() >= baked_lights.size(), "%d rebuilt lamps for %d baked" % [live_lights.size(), baked_lights.size()])


func _check_editing(expect: Dictionary) -> void:
	var town: Node3D = (load(expect["pairs"][0]["editable"]) as PackedScene).instantiate()
	root.add_child(town)
	await process_frame
	var building = town.get_node("Buildings").get_child(0)
	var parts: int = building.part_count
	building.floors = building.floors + 1
	await process_frame
	_expect(building.last_error == "" and building.part_count > parts, "one more floor did not add parts (%d -> %d)" % [parts, building.part_count])
	building.width = 100.0
	await process_frame
	_expect(building.last_error != "" and building.part_count == 0, "an out-of-range width was accepted")
	building.width = 8.0
	await process_frame
	var copy = (load("res://addons/frameronin_building/building_node.gd") as GDScript).new()
	town.add_child(copy)
	_expect(copy.apply_recipe_json(building.recipe_json()) == "", "recipe JSON of a building is rejected")
	await process_frame
	_expect(copy.part_count == building.part_count and copy.class_id == building.class_id, "copied recipe builds %d parts, original %d" % [copy.part_count, building.part_count])
	_expect(copy.apply_recipe_json(expect["webRecipe"]) == "" and copy.class_id == expect["webClass"], "web recipe was not read")
	_expect(copy.apply_recipe_json("{\"classId\": \"nope\"}") != "", "an unknown class was accepted")
	building.night = true
	var lamps: Array = building.find_children("Lamp*", "OmniLight3D", false, false)
	_expect(not lamps.is_empty() and lamps.all(func(l: Node) -> bool: return (l as OmniLight3D).visible), "lamps did not switch on at night")
	town.queue_free()
	await process_frame
