extends SceneTree
## Headless check of the FrameRonin Terrain add-on (driven by tests/e2e/godot-addons.spec.ts).
## Run: godot --headless --path <project> --script res://terrain_addon_smoke.gd
## Reads res://addon_expect.json: the scene and terrain node, ground samples before the edit, a stroke plan
## (sculpt and paint strokes in grid coordinates), ground samples after it. Saves the terrain at the end.

const HEIGHT_TOLERANCE := 0.02

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://addon_expect.json"))
	var main: Node = (load(expect["scene"]) as PackedScene).instantiate()
	root.add_child(main)
	await physics_frame
	await physics_frame
	var terrain = main.get_node(expect["terrain"])
	_expect(terrain.get_class() == "Node3D" and terrain.has_method("sculpt_stroke"), "terrain node has no FrameRoninTerrain script")
	_expect(terrain.is_loaded(), "terrain did not load: " + str(terrain.load_error))
	if terrain.is_loaded():
		_check_mesh(terrain, expect)
		_check_ground(terrain, expect["before"], "before")
		_apply(terrain, expect["strokes"])
		terrain.end_stroke()
		await physics_frame
		await physics_frame
		_check_ground(terrain, expect["after"], "after")
		_expect(terrain.is_dirty(), "terrain is not dirty after editing")
		_expect(terrain.save() == OK, "save() failed")
		_expect(not terrain.is_dirty(), "terrain is still dirty after saving")
		main.free()
		await _check_runtime(expect)
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("Terrain add-on smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("Terrain add-on smoke failure: " + failure)
	quit(1)


func _check_mesh(terrain: Variant, expect: Dictionary) -> void:
	var instance := terrain.get_node_or_null("TerrainMesh") as MeshInstance3D
	_expect(instance != null and instance.mesh != null, "no generated TerrainMesh")
	if instance == null or instance.mesh == null:
		return
	var side: int = expect["side"]
	_expect(instance.mesh.surface_get_array_len(0) == side * side, "mesh has %d vertices" % instance.mesh.surface_get_array_len(0))
	var material := instance.material_override as ShaderMaterial
	_expect(material != null and material.get_shader_parameter("control_map_0") is Texture2D, "splat material is not applied")
	var shape := (terrain.get_node("TerrainBody/Shape") as CollisionShape3D).shape
	_expect(shape is HeightMapShape3D, "ground collision is %s" % shape.get_class())


## A fresh copy of the saved scene: the exported environment, navigation and cloud shadows reach the editable
## terrain, and TerrainData's run-time deform rebuilds the FrameRoninTerrain's generated mesh and collision.
func _check_runtime(expect: Dictionary) -> void:
	var main: Node = (load(expect["scene"]) as PackedScene).instantiate()
	root.add_child(main)
	await physics_frame
	await physics_frame
	var terrain = main.get_node(expect["terrain"])
	_expect(main.get_node_or_null("Environment") != null, "main scene has no Environment")
	_expect(terrain.get_node_or_null("Navigation") is NavigationRegion3D, "terrain has no Navigation region")
	_expect(terrain.is_in_group("frameronin_cloud_shadow"), "terrain is not in the cloud shadow group")
	var lowest: Dictionary = expect["after"][0]
	for sample: Dictionary in expect["after"]:
		if sample["y"] < lowest["y"]:
			lowest = sample
	var at: Vector3 = terrain.to_global(Vector3(lowest["x"], 0.0, lowest["z"]))
	var ground: float = terrain.get_height(at)
	var data: Node = terrain.get_node("TerrainData")
	data.deform(at, 6.0, 2.0)
	data.commit_edits()
	await physics_frame
	await physics_frame
	var hit := _ray(at)
	_expect(not hit.is_empty() and hit["position"].y > ground + 1.0, "deform did not raise the physics ground at %s: %s (was %.3f)" % [at, hit.get("position"), ground])
	_expect(absf(data.get_height(at) - ground - 2.0) < HEIGHT_TOLERANCE, "TerrainData height after deform is %.3f, expected %.3f" % [data.get_height(at), ground + 2.0])
	var faces := (terrain.get_node("TerrainMesh") as MeshInstance3D).mesh.get_faces()
	_expect(faces.size() >= 3 and Plane(faces[0], faces[1], faces[2]).normal.y > 0.0, "the rebuilt terrain mesh faces down")
	main.free()


func _ray(origin: Vector3) -> Dictionary:
	var space := root.get_world_3d().direct_space_state
	return space.intersect_ray(PhysicsRayQueryParameters3D.create(origin + Vector3.UP * 500.0, origin + Vector3.DOWN * 500.0))


func _check_ground(terrain: Variant, samples: Array, label: String) -> void:
	for sample: Dictionary in samples:
		var at: Vector3 = terrain.to_global(Vector3(sample["x"], 0.0, sample["z"]))
		var want: float = sample["y"]
		var hit := _ray(at)
		_expect(not hit.is_empty() and absf(hit["position"].y - want) < HEIGHT_TOLERANCE, "%s: physics ground at %s is %s, expected %.3f" % [label, at, hit.get("position"), want])
		_expect(absf(terrain.get_height(at) - want) < HEIGHT_TOLERANCE, "%s: get_height at %s is %.3f, expected %.3f" % [label, at, terrain.get_height(at), want])
		var picked: Variant = terrain.ray_hit(at + Vector3.UP * 200.0, Vector3.DOWN)
		_expect(picked != null and absf((picked as Vector3).y - want) < HEIGHT_TOLERANCE, "%s: ray_hit at %s is %s, expected %.3f" % [label, at, picked, want])
		var slanted: Variant = terrain.ray_hit(at + Vector3(30.0, 60.0, 20.0), Vector3(-3.0, -6.0, -2.0))
		_expect(slanted != null and absf((slanted as Vector3).y - terrain.get_height(slanted)) < HEIGHT_TOLERANCE, "%s: slanted ray_hit %s is off the ground" % [label, slanted])


func _apply(terrain: Variant, strokes: Array) -> void:
	for stroke: Dictionary in strokes:
		var points: Array = stroke["points"]
		var previous := Vector2(points[0][0], points[0][1])
		for k in points.size():
			var at := Vector2(points[k][0], points[k][1])
			if stroke["kind"] == "paint":
				_expect(terrain.paint_stroke(previous, at, stroke["radius"], stroke["slot"], k == 0), "paint_stroke refused slot %s" % stroke["slot"])
			else:
				terrain.sculpt_stroke(previous, at, stroke["brush"], stroke["radius"], stroke["strength"], stroke["target"], k == 0)
			previous = at
