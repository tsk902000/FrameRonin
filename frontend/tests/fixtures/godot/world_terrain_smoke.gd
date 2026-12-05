extends Node
## Headless check of the run-time features of a FrameRonin world or terrain export (driven by
## tests/e2e/world-terrain-runtime.spec.ts). It runs as the main scene (smoke_main.tscn), because the navigation
## server only syncs regions in a normal main loop. Reads res://smoke_expect.json:
##   scene, terrain (node with TerrainData, Ground and the mesh), mesh, environment, colliders,
##   nav {from, to}, deform {x, z, radius, amount}, paint {x, z, slot, name}, hole {x, z, radius},
##   chase {enemy, target}: node paths under the scene; the enemy role must path to the target with a NavigationAgent3D;
##   array_layers: slot textures expected in the splat material's texture array (an imported CompressedTexture2DArray).

const HEIGHT_TOLERANCE := 0.05
const NAV_FRAMES := 1200

var failures := PackedStringArray()
var changed_rects: Array[Rect2i] = []


func _ready() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://smoke_expect.json"))
	var main: Node = (load(expect["scene"]) as PackedScene).instantiate()
	add_child(main)
	var terrain := main.get_node(expect["terrain"]) as Node3D
	await _check_navigation(terrain, expect)
	if expect.has("chase"):
		await _check_chase(main, expect["chase"])
	_check_environment(main, terrain, expect)
	_check_vegetation(terrain, expect)
	await _check_deform(terrain, expect)
	if expect.has("paint"):
		_check_paint(terrain, expect)
	if expect.has("hole"):
		await _check_hole(terrain, expect)
	if failures.is_empty():
		print("World terrain smoke: OK")
		get_tree().quit(0)
		return
	for failure in failures:
		printerr("World terrain smoke failure: " + failure)
	get_tree().quit(1)


func _at(terrain: Node3D, point: Dictionary) -> Vector3:
	return terrain.to_global(Vector3(float(point["x"]), 0.0, float(point["z"])))


func _ray(origin: Vector3) -> Dictionary:
	var space := get_viewport().world_3d.direct_space_state
	return space.intersect_ray(PhysicsRayQueryParameters3D.create(origin + Vector3.UP * 900.0, origin + Vector3.DOWN * 900.0))


func _check_navigation(terrain: Node3D, expect: Dictionary) -> void:
	var region := terrain.get_node_or_null("Navigation") as NavigationRegion3D
	_expect(region != null and region.navigation_mesh != null, "no NavigationRegion3D with a NavigationMesh")
	if region == null:
		return
	var map := region.get_navigation_map()
	for i in NAV_FRAMES:
		await get_tree().physics_frame
		if NavigationServer3D.get_process_info(NavigationServer3D.INFO_POLYGON_COUNT) > 0 and not region.is_baking():
			break
	_expect(region.navigation_mesh.get_polygon_count() > 0, "navigation mesh baked no polygons")
	var data := terrain.get_node("TerrainData")
	var from := _at(terrain, expect["nav"]["from"])
	var to := _at(terrain, expect["nav"]["to"])
	from.y = data.get_height(from)
	to.y = data.get_height(to)
	# The map answers queries a few frames after the region reports its polygons.
	for i in 120:
		if NavigationServer3D.map_get_closest_point(map, from) != Vector3.ZERO:
			break
		await get_tree().physics_frame
	var path := NavigationServer3D.map_get_path(map, from, to, true)
	_expect(path.size() >= 2, "no navigation path between %s and %s" % [from, to])
	if path.size() >= 2:
		_expect(path[path.size() - 1].distance_to(NavigationServer3D.map_get_closest_point(map, to)) < 1.5, "path ends far from its target")


func _check_chase(main: Node, chase: Dictionary) -> void:
	var enemy := main.get_node(chase["enemy"]) as Node3D
	var role := enemy.get_node("Role")
	role.set("aggro_radius", 10000.0)
	var agent: NavigationAgent3D = null
	for i in 240:
		await get_tree().physics_frame
		for child in enemy.get_children():
			if child is NavigationAgent3D:
				agent = child
		if agent and agent.get_current_navigation_path().size() >= 2:
			break
	_expect(agent != null, "the enemy role did not take a NavigationAgent3D on a navigation map")
	if agent:
		_expect(agent.get_current_navigation_path().size() >= 2, "the enemy's NavigationAgent3D has no path")
		var target := main.get_node(chase["target"]) as Node3D
		_expect(agent.target_position.distance_to(Vector3(target.global_position.x, agent.target_position.y, target.global_position.z)) < 1.0, "the agent is not heading for the target")


func _check_environment(main: Node, terrain: Node3D, expect: Dictionary) -> void:
	var environment := main.get_node_or_null(expect["environment"])
	_expect(environment != null and environment.has_method("set_weather"), "environment has no set_weather")
	if environment == null:
		return
	var world_environment := environment.get_node("WorldEnvironment") as WorldEnvironment
	var sky := world_environment.environment.sky.sky_material as ShaderMaterial
	_expect(sky != null and sky.shader.code.contains("cloud_density"), "sky has no cloud shader")
	environment.set_weather("rain")
	_expect((environment.get_node("Weather/Rain") as CPUParticles3D).emitting, "rain does not fall after set_weather(rain)")
	_expect(not (environment.get_node("Weather/Snow") as CPUParticles3D).emitting, "snow still falls during rain")
	_expect(absf(float(sky.get_shader_parameter("cloud_cover")) - 0.8) < 0.01, "rain did not thicken the clouds")
	var splat := (terrain.get_node(expect["mesh"]).get("material")) as ShaderMaterial
	_expect(splat != null and absf(float(splat.get_shader_parameter("cloud_cover")) - 0.8) < 0.01, "terrain cloud shadows did not follow the cloud cover")
	if expect.has("array_layers") and splat:
		var array := splat.get_shader_parameter("slot_textures") as TextureLayered
		_expect(array != null and array.get_layers() == int(expect["array_layers"]), "slot texture array has %d layers" % (array.get_layers() if array else -1))
	environment.set_weather("clear")
	_expect(not (environment.get_node("Weather/Rain") as CPUParticles3D).emitting, "rain still falls after set_weather(clear)")


func _check_vegetation(terrain: Node3D, expect: Dictionary) -> void:
	var wanted := int(expect.get("colliders", 0))
	var body := terrain.get_node_or_null("Vegetation/Collision") as StaticBody3D
	if wanted == 0:
		_expect(body == null, "vegetation collision without trunks or rocks")
		return
	_expect(body != null and body.get_shape_owners().size() == wanted, "vegetation has %d colliders, expected %d" % [body.get_shape_owners().size() if body else 0, wanted])


func _check_deform(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	data.terrain_changed.connect(func(rect: Rect2i) -> void: changed_rects.append(rect))
	var point := _at(terrain, expect["deform"])
	var before: float = data.get_height(point)
	data.deform(point, float(expect["deform"]["radius"]), float(expect["deform"]["amount"]))
	data.commit_edits()
	var after: float = data.get_height(point)
	_expect(absf(after - before - float(expect["deform"]["amount"])) < HEIGHT_TOLERANCE, "deform moved the ground by %.3f" % (after - before))
	_expect(not changed_rects.is_empty(), "terrain_changed was not emitted")
	await get_tree().physics_frame
	await get_tree().physics_frame
	var hit := _ray(point)
	_expect(not hit.is_empty() and absf(hit["position"].y - after) < HEIGHT_TOLERANCE, "collision did not follow the edit (%s vs %.3f)" % [hit.get("position"), after])
	var mesh := _mesh_instance(terrain, expect)
	var cell: Vector2i = data.get_cell(point)
	var vertices: PackedVector3Array = mesh.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
	var vertex := mesh.to_global(vertices[cell.y * int(data.side) + cell.x])
	_expect(absf(vertex.y - after) < HEIGHT_TOLERANCE, "mesh did not follow the edit (%.3f vs %.3f)" % [vertex.y, after])


func _mesh_instance(terrain: Node3D, expect: Dictionary) -> MeshInstance3D:
	return terrain.get_node(expect["mesh"]).find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D


func _check_paint(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	var point := _at(terrain, expect["paint"])
	data.paint_material(point, 4.0, int(expect["paint"]["slot"]))
	data.commit_edits()
	_expect(data.get_material(point) == expect["paint"]["name"], "paint_material left %s" % data.get_material(point))
	var splat := (terrain.get_node(expect["mesh"]).get("material")) as ShaderMaterial
	_expect(splat.get_shader_parameter("control_map_0") is ImageTexture, "control map was not replaced by an editable texture")


func _check_hole(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	var point := _at(terrain, expect["hole"])
	var radius := float(expect["hole"]["radius"])
	data.set_hole(point, radius, true)
	data.commit_edits()
	await get_tree().physics_frame
	await get_tree().physics_frame
	_expect(data.is_hole(point), "set_hole did not cut")
	_expect(_ray(point).is_empty(), "collision remains inside a new hole")
	_expect((terrain.get_node("Ground/Shape") as CollisionShape3D).shape is ConcavePolygonShape3D, "holes need a trimesh collision")
	data.set_hole(point, radius, false)
	data.commit_edits()
	await get_tree().physics_frame
	await get_tree().physics_frame
	_expect(not data.is_hole(point), "set_hole(false) did not fill")
	_expect(not _ray(point).is_empty(), "filled hole has no collision")
	_expect((terrain.get_node("Ground/Shape") as CollisionShape3D).shape is HeightMapShape3D, "a terrain without holes should use its HeightMapShape3D again")
