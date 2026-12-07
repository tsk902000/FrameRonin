extends SceneTree
## Headless check of a SpriteBook terrain or world export (driven by tests/e2e/terrain-paint.spec.ts).
## Run: godot --headless --path <project> --script res://terrain_smoke.gd
## Reads res://smoke_expect.json: the scene to load, the terrain node, where the splat material should be,
## ground samples (height must match a downward ray), hole samples (no ground), painted materials and regions.

const HEIGHT_TOLERANCE := 0.02

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://smoke_expect.json"))
	var main: Node = (load(expect["scene"]) as PackedScene).instantiate()
	root.add_child(main)
	await physics_frame
	await physics_frame
	var terrain := main.get_node(expect["terrain"]) as Node3D
	_check_material(terrain.get_node(expect["mesh"]), expect)
	_check_ground(terrain, expect)
	if expect.has("regions"):
		_check_layers(terrain, expect)
	if failures.is_empty():
		print("Terrain smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("Terrain smoke failure: " + failure)
	quit(1)


func _check_material(mesh_root: Node, expect: Dictionary) -> void:
	var meshes := mesh_root.find_children("*", "MeshInstance3D", true, false)
	_expect(meshes.size() > 0, "terrain GLB has no MeshInstance3D")
	for mesh in meshes:
		var material := (mesh as MeshInstance3D).material_override as ShaderMaterial
		_expect(material != null, "terrain mesh has no splat ShaderMaterial")
		if material == null:
			continue
		_expect(material.shader.resource_path == expect["shader"], "unexpected shader " + material.shader.resource_path)
		var names := PackedStringArray()
		for uniform in material.shader.get_shader_uniform_list():
			names.append(uniform["name"])
		for wanted in expect["uniforms"]:
			_expect(names.has(wanted), "shader lacks uniform " + str(wanted))
		var control := material.get_shader_parameter("control_map_0") as Texture2D
		_expect(control != null and control.get_width() == int(expect["side"]), "control map missing or wrong size")
		for slot in expect.get("textured_slots", []):
			_expect(material.get_shader_parameter("slot_%d_texture" % int(slot)) is Texture2D, "slot %d texture not loaded" % int(slot))


func _ray(origin: Vector3) -> Dictionary:
	var space := root.get_world_3d().direct_space_state
	return space.intersect_ray(PhysicsRayQueryParameters3D.create(origin + Vector3.UP * 500.0, origin + Vector3.DOWN * 500.0))


func _check_ground(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	for point in expect.get("ground", []):
		var at := terrain.to_global(Vector3(point["x"], 0.0, point["z"]))
		var hit := _ray(at)
		_expect(not hit.is_empty(), "no ground at %s" % at)
		if not hit.is_empty():
			_expect(absf(hit["position"].y - float(point["y"])) < HEIGHT_TOLERANCE, "ground at %s is %.3f, expected %.3f" % [at, hit["position"].y, point["y"]])
		_expect(absf(data.get_height(at) - float(point["y"])) < HEIGHT_TOLERANCE, "TerrainData height differs at %s" % at)
	for point in expect.get("holes", []):
		var at := terrain.to_global(Vector3(point["x"], 0.0, point["z"]))
		_expect(_ray(at).is_empty(), "collision found inside the hole at %s" % at)
		_expect(data.is_hole(at), "is_hole is false at %s" % at)
	if expect.has("shape"):
		var shape := (terrain.get_node("Ground/Shape") as CollisionShape3D).shape
		_expect(shape != null and shape.get_class() == expect["shape"], "ground shape is %s" % (shape.get_class() if shape else "null"))
		if shape is ConcavePolygonShape3D:
			_expect((shape as ConcavePolygonShape3D).get_faces().size() == int(expect["faces"]), "trimesh has %d vertices" % (shape as ConcavePolygonShape3D).get_faces().size())


func _check_layers(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	for point in expect.get("materials", []):
		var at := terrain.to_global(Vector3(point["x"], 0.0, point["z"]))
		_expect(data.get_material(at) == point["name"], "material at %s is %s" % [at, data.get_material(at)])
	for point in expect["regions"]:
		var at := terrain.to_global(Vector3(point["x"], 0.0, point["z"]))
		_expect(data.get_region(at) == point["name"], "region at %s is '%s'" % [at, data.get_region(at)])
		var node := terrain.get_node_or_null("Regions/" + str(point["node"])) as Area3D
		_expect(node != null and node.get_meta("name") == point["name"], "missing Area3D for region " + str(point["name"]))
	for point in expect.get("wet", []):
		var at := terrain.to_global(Vector3(point["x"], 0.0, point["z"]))
		_expect(data.get_wetness(at) > 0.5, "wetness at %s is %.2f" % [at, data.get_wetness(at)])
