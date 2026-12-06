extends SceneTree
## Headless check of the FrameRonin Terrain add-on's plants, tint, wetness, holes, regions, re-grounding and saving
## (driven by tests/e2e/terrain-addon-layers.spec.ts).
## Run: godot --headless --path <project> --script res://terrain_layers_smoke.gd
## Reads res://layers_expect.json: mode ("terrain" or "world"), the scene, the terrain and vegetation node paths and
## the grid points to edit. Writes res://layers_result.json for the spec, which reads the saved project back.

const TOLERANCE := 0.02
const TerrainFile := preload("res://addons/frameronin_terrain/terrain_file.gd")
const GROUP := "frameronin_ground_follow"

var failures := PackedStringArray()
var result := {}


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _frames(count: int) -> void:
	for i in count:
		await process_frame


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://layers_expect.json"))
	_check_formats()
	if expect["mode"] == "keep":
		await _keep(expect)
		_finish()
		return
	var main := (load(expect["scene"]) as PackedScene).instantiate()
	var exported := _buffers(main.get_node(expect["vegetation"]))
	root.add_child(main)
	await _frames(3)
	var terrain = main.get_node(expect["terrain"])
	_expect(terrain.is_loaded() and terrain.has_paint(), "terrain did not load with paint layers: " + str(terrain.load_error))
	if terrain.is_loaded() and terrain.has_paint():
		_compare(exported, _buffers(main.get_node(expect["vegetation"])))
		if expect["mode"] == "world":
			await _world(main, terrain)
		else:
			await _terrain(main, terrain, expect)
	main.free()
	if expect["mode"] == "terrain" and failures.is_empty():
		await _reload(expect)
	var out := FileAccess.open("res://layers_result.json", FileAccess.WRITE)
	out.store_string(JSON.stringify(result))
	out.close()
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("Terrain layers smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("Terrain layers smoke failure: " + failure)
	quit(1)


# ---------- vegetation ----------

func _buffers(vegetation: Node) -> Dictionary:
	var out := {}
	for child in vegetation.get_children():
		if child is MultiMeshInstance3D and child.has_meta("kind"):
			out[str(child.name)] = (child as MultiMeshInstance3D).multimesh.buffer.duplicate()
	return out


## Loading the scene rebuilds the vegetation from the project's plants: every exported instance keeps its place,
## size and tint.
func _compare(exported: Dictionary, synced: Dictionary) -> void:
	_expect(not exported.is_empty(), "the export has no vegetation")
	for node_name: String in exported:
		var a: PackedFloat32Array = exported[node_name]
		var b: PackedFloat32Array = synced.get(node_name, PackedFloat32Array())
		_expect(a.size() == b.size(), "%s: %d values exported, %d after loading" % [node_name, a.size(), b.size()])
		if a.size() != b.size():
			continue
		for k in a.size():
			if absf(a[k] - b[k]) > 0.01:
				failures.append("%s value %d: exported %.4f, after loading %.4f" % [node_name, k, a[k], b[k]])
				break


## The dummy renderer of headless Godot keeps MultiMesh.buffer but not the per-instance getters, so instances are
## read from the buffer (12 transform floats, then RGBA).
static func _stride(mm: MultiMesh) -> int:
	return 12 + (4 if mm.use_colors else 0) + (4 if mm.use_custom_data else 0)


static func _origin(mm: MultiMesh, i: int) -> Vector3:
	var at := i * _stride(mm)
	return Vector3(mm.buffer[at + 3], mm.buffer[at + 7], mm.buffer[at + 11])


func _instances(vegetation: Node, part: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for child in vegetation.get_children():
		if child is MultiMeshInstance3D and str(child.get_meta("kind", "")) == part:
			var mm := (child as MultiMeshInstance3D).multimesh
			var buffer := mm.buffer
			for i in mm.instance_count:
				var at := i * _stride(mm)
				var tall := Vector3(buffer[at + 1], buffer[at + 5], buffer[at + 9]).length()
				out.append({"node": child, "index": i, "global": (child as Node3D).global_transform * _origin(mm, i), "tall": tall})
	return out


func _nearest(vegetation: Node, part: String, point: Vector3) -> Dictionary:
	var best := {}
	for item in _instances(vegetation, part):
		var gap := Vector2(item["global"].x - point.x, item["global"].z - point.z).length()
		if best.is_empty() or gap < best["gap"]:
			best = item
			best["gap"] = gap
	return best


func _instance_y(item: Dictionary) -> float:
	var node := item["node"] as MultiMeshInstance3D
	return (node.global_transform * _origin(node.multimesh, item["index"])).y


# ---------- terrain mode ----------

func _terrain(main: Node, terrain: Variant, expect: Dictionary) -> void:
	var vegetation: Node = main.get_node(expect["vegetation"])
	_flowers(terrain, vegetation, expect)
	_erase(terrain, vegetation, expect)
	_layers(terrain, expect)
	_regions(terrain)
	await _reground(main, terrain, vegetation, expect)
	_save(terrain, expect)


func _grid(value: Array) -> Vector2:
	return Vector2(value[0], value[1])


func _flowers(terrain: Variant, vegetation: Node, expect: Dictionary) -> void:
	terrain.seed_plants(11)
	_expect(terrain.save_format() == "frameronin-terrain-3", "a terrain with trees saves as %s" % terrain.save_format())
	_expect(terrain.paint_plants(_grid(expect["flowers"]), 4.0, "flower", 10.0), "the plant brush refused flowers")
	var flowers: int = terrain.plant_counts()[4]
	_expect(flowers > 3, "the plant brush planted %d flowers" % flowers)
	var shown := _instances(vegetation, "flower")
	_expect(shown.size() == flowers, "%d flower instances for %d flowers" % [shown.size(), flowers])
	for item in shown:
		var ground: float = terrain.get_height(item["global"])
		_expect(absf(item["global"].y - ground - 0.2 * item["tall"]) < TOLERANCE, "a flower floats at %s (ground %.3f)" % [item["global"], ground])
	_expect(terrain.save_format() == "frameronin-terrain-4", "flowers do not raise the format to -4: %s" % terrain.save_format())


func _erase(terrain: Variant, vegetation: Node, expect: Dictionary) -> void:
	var at := _grid(expect["erase"])
	var before: int = terrain.plant_counts()[1]
	_expect(terrain.paint_plants(at, 7.0, "broadleaf", 2.0, true), "the plant brush refused to erase")
	var counts: PackedInt32Array = terrain.plant_counts()
	_expect(counts[1] < before, "erasing left %d of %d broadleaf trees" % [counts[1], before])
	for k in range(0, terrain.plants.size(), 5):
		var g: Vector2 = Vector2(terrain.plants[k + 1], terrain.plants[k + 2]) * (terrain.side - 1)
		_expect(int(terrain.plants[k]) != 1 or g.distance_to(at) > 7.0, "a broadleaf tree at %s survived the eraser" % g)
	_expect(_instances(vegetation, "broadleaf").size() == counts[1], "broadleaf crowns do not match the plant list")
	_expect(_instances(vegetation, "trunk").size() == counts[0] + counts[1], "trunks do not match the trees")


func _index(terrain: Variant, at: Vector2) -> int:
	return roundi(at.y) * terrain.side + roundi(at.x)


func _layers(terrain: Variant, expect: Dictionary) -> void:
	var tint := _index(terrain, _grid(expect["tint"]))
	var wet := _index(terrain, _grid(expect["wet"]))
	var hole := _index(terrain, _grid(expect["hole"]))
	_expect(terrain.paint_layer(_grid(expect["tint"]), "tint", 3.0, 1.0, Color(1, 0, 0)), "the tint brush refused")
	_expect(terrain.paint_layer(_grid(expect["wet"]), "wetness", 3.0, 1.0), "the wetness brush refused")
	_expect(terrain.paint_layer(_grid(expect["hole"]), "hole", 2.0, 1.0), "the hole brush refused")
	terrain.end_stroke()
	_expect(terrain.tint[tint * 4 + 3] > 200 and terrain.tint[tint * 4] > 200 and terrain.tint[tint * 4 + 1] < 40, "tint at %d is %s" % [tint, terrain.tint.slice(tint * 4, tint * 4 + 4)])
	_expect(terrain.wetness[wet] > 200, "wetness at %d is %d" % [wet, terrain.wetness[wet]])
	_expect(terrain.holes[hole] == 1, "no hole at %d" % hole)
	_cut_plants(terrain, expect)
	var mesh := terrain.get_node("TerrainMesh") as MeshInstance3D
	var live := mesh.material_override as ShaderMaterial
	_expect(live != null and live.get_shader_parameter("tint_map") is ImageTexture and live.get_shader_parameter("wetness_map") is ImageTexture, "the splat material does not show the edited tint and wetness")
	_expect((terrain.get_node("TerrainBody/Shape") as CollisionShape3D).shape is ConcavePolygonShape3D, "the collision does not leave the hole open")
	result["tint"] = tint
	result["wet"] = wet
	result["hole"] = hole


## Cutting a hole under shrubs takes the shrubs standing on cut samples away (list and instances); restoring the
## snapshot brings them back.
func _cut_plants(terrain: Variant, expect: Dictionary) -> void:
	var vegetation: Node = terrain.get_node("Vegetation")
	var before: Dictionary = terrain.snapshot()
	var shrubs: int = terrain.plant_counts()[2]
	_expect(terrain.paint_layer(_grid(expect["cut"]), "hole", 3.0, 1.0), "the hole brush refused")
	var left: int = terrain.plant_counts()[2]
	_expect(left < shrubs and _instances(vegetation, "shrub").size() == left, "cutting a hole left %d of %d shrubs (%d shown)" % [left, shrubs, _instances(vegetation, "shrub").size()])
	var side: int = terrain.side
	for k in range(0, terrain.plants.size(), 5):
		var cell := roundi(terrain.plants[k + 2] * (side - 1)) * side + roundi(terrain.plants[k + 1] * (side - 1))
		_expect(terrain.holes[cell] == 0, "a plant stands in a hole at sample %d" % cell)
	terrain.restore(before)
	_expect(terrain.plant_counts()[2] == shrubs and _instances(vegetation, "shrub").size() == shrubs, "undoing the cut did not bring the shrubs back")


func _regions(terrain: Variant) -> void:
	var id: String = terrain.add_region(Vector2(2, 2), Vector2(10, 8), "Camp")
	_expect(id == "r1", "add_region returned %s" % id)
	_expect(terrain.region_at(terrain.grid_to_global(Vector2(5, 5))) == "Camp", "region_at does not find Camp")
	_expect(terrain.get_node_or_null("Regions/Camp") is Area3D, "no Regions/Camp area")
	_expect(terrain.rename_region(id, "Camp East") and terrain.get_node_or_null("Regions/Camp East") is Area3D, "renaming did not reach the area")
	var ford: String = terrain.add_region(Vector2(20, 20), Vector2(24, 30), "Ford")
	_expect(ford == "r2" and terrain.remove_region(ford), "Ford region not added and removed")
	_expect(terrain.get_node_or_null("Regions/Ford") == null and terrain.regions.size() == 1, "Ford still listed")
	_expect(terrain.add_region(Vector2(1, 1), Vector2(2, 2), "   ") == "", "a blank region name was accepted")


## Sculpting moves plants, a marker and a path point in the ground-follow group with the ground; restoring the
## snapshot moves them back.
func _reground(main: Node, terrain: Variant, vegetation: Node, expect: Dictionary) -> void:
	var at := _grid(expect["raise"])
	var post := Marker3D.new()
	post.add_to_group(GROUP)
	main.add_child(post)
	post.global_position = terrain.grid_to_global(at) + Vector3(0, 1.5, 0)
	var path := Path3D.new()
	path.curve = Curve3D.new()
	path.curve.add_point(terrain.grid_to_global(at + Vector2(1, 0)) + Vector3(0, 0.25, 0))
	path.curve.add_point(terrain.grid_to_global(Vector2(1, 1)))
	path.add_to_group(GROUP)
	main.add_child(path)
	var rock := _nearest(vegetation, "rock", terrain.grid_to_global(at))
	_expect(not rock.is_empty() and rock["gap"] < 8.0, "no rock near the sculpt point")
	if rock.is_empty():
		return
	var rock_y := _instance_y(rock)
	var rock_ground: float = terrain.get_height(rock["global"])
	var before: Dictionary = terrain.snapshot()
	terrain.sculpt(at, "raise", 7.0, 0.3, 0.0)
	terrain.end_stroke()
	await _frames(1)
	_expect(absf(post.global_position.y - terrain.get_height(post.global_position) - 1.5) < TOLERANCE, "the marker did not follow the ground")
	_expect(absf(path.curve.get_point_position(0).y - terrain.get_height(path.curve.get_point_position(0)) - 0.25) < TOLERANCE, "the path point did not follow the ground")
	var raised: float = terrain.get_height(rock["global"]) - rock_ground
	_expect(raised > 0.3 and absf(_instance_y(rock) - rock_y - raised) < TOLERANCE, "the rock moved %.3f with ground %.3f" % [_instance_y(rock) - rock_y, raised])
	terrain.restore(before)
	_expect(absf(_instance_y(rock) - rock_y) < TOLERANCE, "undo left the rock at %.3f, was %.3f" % [_instance_y(rock), rock_y])
	_expect(absf(post.global_position.y - terrain.get_height(post.global_position) - 1.5) < TOLERANCE, "undo did not put the marker back")
	post.free()
	path.free()


func _save(terrain: Variant, expect: Dictionary) -> void:
	_expect(terrain.save() == OK, "save() failed")
	var saved: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(terrain.data_path))
	_expect(saved["format"] == "frameronin-terrain-4", "saved format %s" % saved["format"])
	var tint := Image.load_from_file(ProjectSettings.globalize_path("res://terrain/tint.png"))
	var wet := Image.load_from_file(ProjectSettings.globalize_path("res://terrain/wetness.png"))
	var t := _grid(expect["tint"])
	var w := _grid(expect["wet"])
	_expect(tint.get_pixel(roundi(t.x), roundi(t.y)).r > 0.8 and tint.get_pixel(roundi(t.x), roundi(t.y)).a > 0.8, "tint.png was not rewritten")
	_expect(wet.get_pixel(roundi(w.x), roundi(w.y)).r > 0.8, "wetness.png was not rewritten")
	result["counts"] = Array(terrain.plant_counts())
	# Erasing every flower would bring the next save back to -3.
	var kept: PackedFloat64Array = terrain.plants
	terrain.paint_plants(_grid(expect["flowers"]), 30.0, "flower", 2.0, true)
	_expect(terrain.save_format() == "frameronin-terrain-3", "without flowers the format stays %s" % terrain.save_format())
	terrain.plants = kept


## A fresh copy of the scene loads what was saved: plants, flowers on the vegetation node, regions and layers.
func _reload(expect: Dictionary) -> void:
	var main := (load(expect["scene"]) as PackedScene).instantiate()
	root.add_child(main)
	await _frames(3)
	var terrain = main.get_node(expect["terrain"])
	var vegetation: Node = main.get_node(expect["vegetation"])
	_expect(Array(terrain.plant_counts()) == result["counts"], "reloaded plants %s, saved %s" % [terrain.plant_counts(), result["counts"]])
	_expect(_instances(vegetation, "flower").size() == result["counts"][4], "reloaded flowers are not shown")
	_expect(terrain.regions.size() == 1 and terrain.regions[0]["name"] == "Camp East", "the reloaded terrain lost its region")
	_expect(terrain.tint[int(result["tint"]) * 4 + 3] > 200 and terrain.holes[int(result["hole"])] == 1, "reloaded layers differ")
	main.free()


# ---------- vegetation the file does not list ----------

func _total(buffers: Dictionary) -> int:
	var count := 0
	for node_name: String in buffers:
		count += (buffers[node_name] as PackedFloat32Array).size()
	return count


## Vegetation the plant list does not hold is never wiped: opening the scene keeps it, painting adds only the new
## plants' instances, and saving the terrain and the scene and opening it again keeps all of it.
func _keep(expect: Dictionary) -> void:
	var main := (load(expect["scene"]) as PackedScene).instantiate()
	var exported := _buffers(main.get_node(expect["vegetation"]))
	root.add_child(main)
	await _frames(3)
	var terrain = main.get_node(expect["terrain"])
	var vegetation: Node = main.get_node(expect["vegetation"])
	_expect(_total(exported) > 0, "the scene has no vegetation instances")
	_compare(exported, _buffers(vegetation))
	if expect.get("paint", false):
		terrain.seed_plants(5)
		_expect(terrain.paint_plants(_grid(expect["flowers"]), 4.0, "flower", 10.0), "the plant brush refused flowers")
		var flowers: int = terrain.plant_counts()[4]
		_expect(flowers > 0 and _instances(vegetation, "flower").size() == flowers, "painted flowers are not shown")
		_compare(exported, _buffers(vegetation))
	_expect(terrain.save() == OK, "save() failed")
	var packed := PackedScene.new()
	_expect(packed.pack(main) == OK and ResourceSaver.save(packed, expect["scene"]) == OK, "the scene could not be saved")
	var shown := _buffers(vegetation)
	main.free()
	var again := (ResourceLoader.load(expect["scene"], "", ResourceLoader.CACHE_MODE_IGNORE) as PackedScene).instantiate()
	root.add_child(again)
	await _frames(3)
	_expect(_total(shown) >= _total(exported), "saving dropped vegetation instances")
	_compare(shown, _buffers(again.get_node(expect["vegetation"])))
	again.free()


# ---------- world mode ----------

## A world export: a site marker (with its entrances), a road path point and a plant follow the sculpted ground and
## come back on restore.
func _world(main: Node, terrain: Variant) -> void:
	var site := main.get_node("Sites").get_child(0) as Marker3D
	var road := main.get_node("RoadPaths").get_child(0) as Path3D
	var plant := _instances(main.get_node("Vegetation"), "rock")
	if plant.is_empty():
		plant = _instances(main.get_node("Vegetation"), "shrub")
	_expect(site != null and road != null and not plant.is_empty(), "the world has no site, road or rock")
	if site == null or road == null or plant.is_empty():
		return
	var item: Dictionary = plant[0]
	var road_start := road.to_global(road.curve.get_point_position(0))
	var targets: Array[Vector3] = [site.global_position, road_start, item["global"]]
	var above: Array[float] = []
	var grounds: Array[float] = []
	for target in targets:
		grounds.append(terrain.get_height(target))
	above.append(site.global_position.y - grounds[0])
	above.append(road_start.y - grounds[1])
	above.append(_instance_y(item) - grounds[2])
	var before: Dictionary = terrain.snapshot()
	for target in targets:
		terrain.sculpt(terrain.grid_point(target), "raise", 3.0, 0.2, 0.0)
		terrain.end_stroke()
	await _frames(1)
	var now: Array[float] = [site.global_position.y, road.to_global(road.curve.get_point_position(0)).y, _instance_y(item)]
	for k in 3:
		var ground: float = terrain.get_height(targets[k])
		_expect(ground > grounds[k] + 0.1, "the sculpt did not raise target %d" % k)
		_expect(absf(now[k] - ground - above[k]) < TOLERANCE, "target %d (site, road, plant) did not follow the ground: %.3f above, was %.3f" % [k, now[k] - ground, above[k]])
	terrain.restore(before)
	var back: Array[float] = [site.global_position.y, road.to_global(road.curve.get_point_position(0)).y, _instance_y(item)]
	for k in 3:
		_expect(absf(back[k] - grounds[k] - above[k]) < TOLERANCE, "restore did not move target %d back" % k)


# ---------- format ladder ----------

func _doc(paint: Variant, extra := {}) -> Dictionary:
	var doc := {"format": "frameronin-terrain-1", "side": 2, "span": 4.0, "relief": 1.0, "heights": [0, 0, 0, 0]}
	if paint != null:
		doc["paint"] = paint
	doc.merge(extra, true)
	return doc


func _zero(count: int) -> String:
	var bytes := PackedByteArray()
	bytes.resize(count)
	return Marshalls.raw_to_base64(bytes)


func _paint(slots: int, plants: Array, regions: Array = []) -> Dictionary:
	var list := []
	for s in slots:
		list.append({"name": "S%d" % s, "color": [10, 20, 30], "tile": 8})
	return {"slots": list, "material": _zero(4), "tint": _zero(16), "wetness": _zero(4), "holes": _zero(4), "regions": regions, "plants": plants}


func _check_formats() -> void:
	var formats := TerrainFile.FORMATS
	var cases := [
		[_doc(null), 0], [_doc(_paint(4, [])), 1], [_doc(_paint(4, [[0, 0.5, 0.5, 1, 0]])), 2],
		[_doc(_paint(4, [[4, 0.5, 0.5, 1, 0]])), 3], [_doc(_paint(4, []), {"plantAssets": [{"kind": "rock"}]}), 3],
		[_doc(_paint(17, [[4, 0.5, 0.5, 1, 0]])), 4],
	]
	for k in cases.size():
		_expect(TerrainFile.format_for(cases[k][0]) == formats[cases[k][1]], "format_for case %d gave %s" % [k, TerrainFile.format_for(cases[k][0])])
	var flower := _doc(_paint(4, [[4, 0.5, 0.5, 1, 0]]), {"format": formats[2]})
	_expect(TerrainFile.parse(flower).has("error"), "a -3 file with flowers was accepted")
	_expect(not TerrainFile.parse(_doc(_paint(4, [[4, 0.5, 0.5, 1, 0]]), {"format": formats[3]})).has("error"), "a -4 file with flowers was refused")
	var bad_region := _doc(_paint(4, [], [{"id": "x1", "name": "A", "x0": 0, "z0": 0, "x1": 1, "z1": 1}]), {"format": formats[2]})
	_expect(TerrainFile.parse(bad_region).has("error"), "a region id x1 was accepted")
	var flipped := _doc(_paint(4, [], [{"id": "r1", "name": "A", "x0": 1, "z0": 0, "x1": 0, "z1": 1}]), {"format": formats[2]})
	_expect(TerrainFile.parse(flipped).has("error"), "a flipped region was accepted")
