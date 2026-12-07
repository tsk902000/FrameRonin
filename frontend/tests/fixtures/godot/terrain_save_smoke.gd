extends SceneTree
## Headless check of run-time terrain edits in an export (driven by tests/e2e/terrain-runtime-save.spec.ts): plants
## follow deform, save_edits() writes the edited project to user:// (and to res:// from the editor build), refuses
## unsafe paths, and restore_saved loads the saved copy with its mesh, collision and plants.
## Run: godot --headless --path <project> --script res://terrain_save_smoke.gd
## Reads res://save_expect.json, writes res://save_result.json.

const TOLERANCE := 0.03

var failures := PackedStringArray()
var result := {}
var _saved_paths := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _frames(count: int) -> void:
	for i in count:
		await process_frame
	await physics_frame


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://save_expect.json"))
	var main := (load(expect["scene"]) as PackedScene).instantiate()
	root.add_child(main)
	await _frames(3)
	var data: Node = main.get_node(expect["data"])
	var vegetation: Node = main.get_node(expect["vegetation"])
	var tree := _local(data, expect["tree"])
	var crown := _nearest(vegetation, "broadleaf", tree)
	var trunk := _nearest(vegetation, "trunk", tree)
	_expect(not crown.is_empty() and not trunk.is_empty() and crown["gap"] < 0.1, "no broadleaf tree at %s" % tree)
	if not crown.is_empty() and not trunk.is_empty():
		await _deform(data, vegetation, crown, trunk)
		_paint(data, expect)
		_check_paths(data)
		_save(data, expect)
	main.free()
	if failures.is_empty():
		await _restore(expect)
	for path in _saved_paths:
		if path.begins_with("user://"):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	var out := FileAccess.open("res://save_result.json", FileAccess.WRITE)
	out.store_string(JSON.stringify(result))
	out.close()
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("Terrain save smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("Terrain save smoke failure: " + failure)
	quit(1)


## Global position of the ground point at local terrain (x, z).
func _local(data: Node, point: Array) -> Vector3:
	var parent := data.get_parent() as Node3D
	var at := parent.to_global(Vector3(point[0], 0.0, point[1]))
	return Vector3(at.x, data.get_height(at), at.z)


static func _stride(mm: MultiMesh) -> int:
	return 12 + (4 if mm.use_colors else 0) + (4 if mm.use_custom_data else 0)


## Instance origins come from MultiMesh.buffer: the dummy renderer of headless Godot keeps no per-instance getters.
static func _origin(node: MultiMeshInstance3D, i: int) -> Vector3:
	var at := i * _stride(node.multimesh)
	var b := node.multimesh.buffer
	return node.global_transform * Vector3(b[at + 3], b[at + 7], b[at + 11])


func _nearest(vegetation: Node, part: String, point: Vector3) -> Dictionary:
	var best := {}
	for child in vegetation.get_children():
		if not (child is MultiMeshInstance3D and str(child.get_meta("kind", "")) == part):
			continue
		for i in (child as MultiMeshInstance3D).multimesh.instance_count:
			var origin := _origin(child, i)
			var gap := Vector2(origin.x - point.x, origin.z - point.z).length()
			if best.is_empty() or gap < best["gap"]:
				best = {"node": child, "index": i, "gap": gap}
	return best


func _y(item: Dictionary) -> float:
	return _origin(item["node"], item["index"]).y


## deform() raises the ground under a tree; its crown, trunk, detail levels and trunk collision rise with it.
func _deform(data: Node, vegetation: Node, crown: Dictionary, trunk: Dictionary) -> void:
	var at := _origin(crown["node"], crown["index"])
	var ground: float = data.get_height(at)
	var crown_y := _y(crown)
	var trunk_y := _y(trunk)
	# Packed arrays are shared by reference in GDScript: keep a copy of the colliders before the edit.
	var colliders: PackedFloat32Array = ((trunk["node"] as Node).get_meta("colliders", PackedFloat32Array()) as PackedFloat32Array).duplicate()
	data.deform(at, 6.0, 3.0)
	data.commit_edits()
	await _frames(2)
	var lift: float = data.get_height(at) - ground
	_expect(lift > 2.0, "deform raised the ground by %.3f" % lift)
	_expect(absf(_y(crown) - crown_y - lift) < TOLERANCE, "the crown moved %.3f with the ground %.3f" % [_y(crown) - crown_y, lift])
	_expect(absf(_y(trunk) - trunk_y - lift) < TOLERANCE, "the trunk moved %.3f with the ground %.3f" % [_y(trunk) - trunk_y, lift])
	var source := crown["node"] as MultiMeshInstance3D
	for level in source.get_children(true):
		if level.has_meta("spritebook_level"):
			_expect((level as MultiMeshInstance3D).multimesh.buffer == source.multimesh.buffer, "detail level %s kept the old positions" % level.name)
	var moved: PackedFloat32Array = (trunk["node"] as Node).get_meta("colliders", PackedFloat32Array())
	var k: int = trunk["index"] * 5
	_expect(moved.size() == colliders.size() and absf(moved[k + 1] - colliders[k + 1] - lift) < TOLERANCE, "the trunk collider did not follow the ground")
	_expect(vegetation.get_node_or_null("Collision") is StaticBody3D, "the plant collision was not rebuilt")
	result["cell"] = _cell(data, at)
	result["height"] = data.heights[result["cell"]]
	result["tree_y"] = _y(crown)


func _cell(data: Node, at: Vector3) -> int:
	var cell: Vector2i = data.get_cell(at)
	return cell.y * data.side + cell.x


func _paint(data: Node, expect: Dictionary) -> void:
	var paint := _local(data, expect["paint"])
	var hole := _local(data, expect["hole"])
	data.paint_material(paint, 3.0, int(expect["slot"]))
	data.set_hole(hole, 2.0, true)
	data.commit_edits()
	result["paint_cell"] = _cell(data, paint)
	result["hole_cell"] = _cell(data, hole)
	_expect(data.get_material_index(paint) == int(expect["slot"]) and data.is_hole(hole), "run-time paint or hole did not take")


func _check_paths(data: Node) -> void:
	for bad: String in ["user://edits.txt", "user://../edits.json", "C:/edits.json", "user://.json", "user://a/../../b.json", "user://x\\y.json", "http://x/y.json", "user://a//b.json"]:
		_expect(data.check_save_path(bad) == ERR_INVALID_PARAMETER, "%s was not refused" % bad)
	_expect(data.check_save_path("user://saves/a..b.json") == OK, "a name containing .. inside a segment was refused")
	var res_rule := OK if OS.has_feature("editor") else ERR_UNAUTHORIZED
	_expect(data.check_save_path("res://terrain/runtime.project.json") == res_rule, "res:// rule")
	for outside: String in ["res://.godot/terrain.json", "res://project.json", "res://world/terrain.project.json"]:
		_expect(data.check_save_path(outside) == ERR_UNAUTHORIZED, "%s outside the terrain folder was not refused" % outside)
	_expect(data.save_edits("user://../escape.json") == ERR_INVALID_PARAMETER, "save_edits wrote outside user://")


func _save(data: Node, expect: Dictionary) -> void:
	var events := []
	data.edits_saved.connect(func(path: String) -> void: events.append(path))
	_expect(data.save_edits() == OK, "save_edits() to user:// failed")
	_saved_paths.append(data.save_path)
	_expect(events == [data.save_path], "edits_saved was not emitted: %s" % [events])
	var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(data.save_path))
	_expect(typeof(saved) == TYPE_DICTIONARY, "the saved copy is not JSON")
	if typeof(saved) == TYPE_DICTIONARY:
		var doc: Dictionary = saved
		_expect(doc["format"] == expect["format"], "saved format %s" % doc["format"])
		_expect(absf(float(doc["heights"][result["cell"]]) - float(result["height"])) < 1e-5, "saved height differs")
		var material := Marshalls.base64_to_raw(doc["paint"]["material"])
		var holes := Marshalls.base64_to_raw(doc["paint"]["holes"])
		_expect(material[result["paint_cell"]] == int(expect["slot"]) and holes[result["hole_cell"]] == 1, "saved layers differ")
	var res_path := "res://terrain/runtime.project.json"
	_expect(data.save_edits(res_path) == OK, "save_edits() to res:// failed from the editor build")
	_saved_paths.append(res_path)


## A fresh copy with restore_saved loads the user:// copy: heights, the mesh and collision, holes and the plants.
func _restore(expect: Dictionary) -> void:
	var main := (load(expect["scene"]) as PackedScene).instantiate()
	var data: Node = main.get_node(expect["data"])
	data.restore_saved = true
	root.add_child(main)
	await _frames(4)
	var cell: int = result["cell"]
	_expect(absf(data.heights[cell] - float(result["height"])) < 1e-5, "restore_saved did not load the saved heights")
	var side: int = data.side
	var span: float = data.span
	var g := Vector2i(cell % side, floori(cell / float(side)))
	var at := (data.get_parent() as Node3D).to_global(Vector3((float(g.x) / (side - 1) - 0.5) * span, 0.0, (float(g.y) / (side - 1) - 0.5) * span))
	var space := root.get_world_3d().direct_space_state
	var query := PhysicsRayQueryParameters3D.create(at + Vector3.UP * 500.0, at + Vector3.DOWN * 500.0)
	var trunks := main.get_node(expect["vegetation"]).get_node_or_null("Collision") as CollisionObject3D
	if trunks != null:
		query.exclude = [trunks.get_rid()]
	var hit := space.intersect_ray(query)
	_expect(not hit.is_empty() and absf(hit["position"].y - data.get_height(at)) < TOLERANCE, "the collision at %s is %s, the saved ground %.3f" % [at, hit.get("position"), data.get_height(at)])
	var crown := _nearest(main.get_node(expect["vegetation"]), "broadleaf", _local(data, expect["tree"]))
	_expect(not crown.is_empty() and absf(_y(crown) - float(result["tree_y"])) < TOLERANCE, "the restored terrain left the tree at its exported height")
	var hole_cell: int = result["hole_cell"]
	_expect(data.holes[hole_cell] == 1 and data.materials[result["paint_cell"]] == int(expect["slot"]), "restore_saved did not load the layers")
	main.free()
