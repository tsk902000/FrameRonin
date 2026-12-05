extends SceneTree
## Headless smoke test for a Building Generator settlement.tscn.
## Run: godot --headless --path <project> --script res://town_lights_smoke.gd
## Checks that the TownLights controller follows the time_of_day of a node in the
## "frameronin_environment" group (lamps and window glow on at midnight, off at noon), that
## it can be driven by hand without one, and that curved ArrayMesh eaves load with normals
## that face the same way as Godot's own winding.

const SCENE := "res://settlement.tscn"

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _frames(count: int) -> void:
	for i in count:
		await process_frame


func _glow_energy(town: Node) -> float:
	var energy := -1.0
	for child in town.find_children("*", "MeshInstance3D", true, false):
		var material := (child as MeshInstance3D).get_active_material(0) as StandardMaterial3D
		if material != null and material.emission_enabled:
			energy = maxf(energy, material.emission_energy_multiplier)
	return energy


func _fake_environment(time_of_day: float) -> Node:
	var script := GDScript.new()
	script.source_code = "extends Node\nvar time_of_day := 0.5\n"
	script.reload()
	var clock := Node.new()
	clock.set_script(script)
	clock.set("time_of_day", time_of_day)
	clock.add_to_group("frameronin_environment")
	return clock


func _check_follow(town: Node, controller: Node, lamps: int) -> void:
	var clock := _fake_environment(0.5)
	root.add_child(clock)
	await _frames(3)
	_expect(not controller.night, "lamps lit at noon")
	_expect(controller.lit_lamps() == 0, "%d lamps on at noon" % controller.lit_lamps())
	_expect(_glow_energy(town) == 0.0, "windows glow at noon: %.2f" % _glow_energy(town))
	clock.set("time_of_day", 0.0)
	await _frames(3)
	_expect(controller.night, "lamps dark at midnight")
	_expect(controller.lit_lamps() == lamps, "%d of %d lamps on at midnight" % [controller.lit_lamps(), lamps])
	_expect(_glow_energy(town) > 0.0, "windows dark at midnight")
	clock.set("time_of_day", 0.75)
	await _frames(3)
	_expect(controller.night, "lamps dark at sunset")
	clock.queue_free()
	await _frames(2)
	controller.follow_environment = false
	controller.set_night(false)
	_expect(controller.lit_lamps() == 0 and _glow_energy(town) == 0.0, "set_night(false) left lamps or glow on")


## Every ArrayMesh triangle must face the way its stored normals point (Godot winding).
func _check_meshes(town: Node) -> int:
	var count := 0
	for child in town.find_children("*", "MeshInstance3D", true, false):
		var mesh := (child as MeshInstance3D).mesh as ArrayMesh
		if mesh == null:
			continue
		count += 1
		var arrays := mesh.surface_get_arrays(0)
		var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
		var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
		var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
		_expect(vertices.size() > 0 and normals.size() == vertices.size() and indices.size() % 3 == 0, "%s has broken arrays" % child.name)
		_expect(mesh.surface_get_material(0) != null, "%s has no material" % child.name)
		var against := 0
		for t in range(0, indices.size(), 3):
			var a := vertices[indices[t]]
			# Godot treats clockwise triangles as front faces, so the face normal is (c - a) x (b - a).
			var face := (vertices[indices[t + 2]] - a).cross(vertices[indices[t + 1]] - a)
			if face.length() > 0.000001 and face.dot(normals[indices[t]]) < 0.0:
				against += 1
		_expect(against == 0, "%s has %d triangles facing against their normals" % [child.name, against])
	return count


func _run() -> void:
	var packed := load(SCENE) as PackedScene
	_expect(packed != null, "settlement.tscn did not load")
	if packed == null:
		_finish()
		return
	var town := packed.instantiate()
	root.add_child(town)
	await _frames(2)
	var controller := town.get_node_or_null("TownLights")
	var lights := town.get_node_or_null("Lights")
	_expect(controller != null, "no TownLights node")
	_expect(lights != null and lights.get_child_count() > 0, "no lamp lights")
	_expect(town.has_node("Buildings") and town.get_node("Buildings").get_child_count() > 0, "no buildings")
	if controller != null and lights != null:
		var lamps := lights.get_child_count()
		_expect(controller.lit_lamps() == (lamps if controller.night else 0), "starting lamps do not match night = %s" % controller.night)
		await _check_follow(town, controller, lamps)
	var meshes := _check_meshes(town)
	print("Town lights smoke: %d curved meshes" % meshes)
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("Town lights smoke: OK")
		quit(0)
	else:
		for failure in failures:
			printerr("Town lights smoke: " + failure)
		quit(1)
