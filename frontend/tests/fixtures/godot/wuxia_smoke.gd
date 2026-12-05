extends SceneTree
## Headless smoke test for an exported FrameRonin Wuxia Dream project.
## Run: godot --headless --path <project> --script res://wuxia_smoke.gd
## Checks the node paths main.tscn promises, that the town sits under its site marker on the
## flattened ground, that every actor stands on the terrain, that the hero walks the main street
## with the follow camera, and that the rival only picks a fight after the companion joins.

const MAIN := "res://main.tscn"
const SLOTS := ["Hero", "Companion", "Rival", "Merchant"]
const GROUND_TOLERANCE := 0.35
const WALK_SECONDS := 2.5
const MIN_WALK_METRES := 6.0

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _wait(seconds: float) -> void:
	await create_timer(seconds).timeout


func _check_paths(main: Node) -> Node:
	for path in ["World/TerrainData", "World/Sites", "Environment/Sun", "Actors", "HUD", "Hint/Message"]:
		_expect(main.has_node(path), "missing node " + path)
	for slot in SLOTS:
		_expect(main.has_node("Actors/" + slot + "/Role"), "missing actor " + slot)
	var towns := main.get_node("World/Sites").find_children("Town", "", true, false)
	_expect(towns.size() == 1, "expected one Town under World/Sites, found %d" % towns.size())
	if towns.is_empty():
		return null
	_expect(towns[0].get_parent().get_parent().name == "Sites", "Town is not a child of a site marker: " + str(towns[0].get_path()))
	_expect(towns[0].has_node("Buildings") and towns[0].get_node("Buildings").get_child_count() > 0, "town has no buildings")
	_expect(get_nodes_in_group("npc_hud").size() == 1, "expected one npc_hud")
	return towns[0]


func _check_ground(main: Node, town: Node) -> void:
	var terrain = main.get_node("World/TerrainData")
	for slot in SLOTS:
		var actor: Node3D = main.get_node("Actors/" + slot)
		var ground: float = terrain.get_height(actor.global_position)
		_expect(absf(actor.global_position.y - ground) < GROUND_TOLERANCE, "%s stands at %.2f, ground %.2f" % [slot, actor.global_position.y, ground])
	if town == null:
		return
	_check_street_alignment(main, town)
	for building in town.get_node("Buildings").get_children():
		var at: Vector3 = building.global_position
		var ground: float = terrain.get_height(at)
		_expect(at.y >= ground - 0.05 and at.y < ground + 1.5, "%s floats or sinks: %.2f vs ground %.2f" % [building.name, at.y, ground])


## The town's street meshes must lie along the street the main script reports, so the town is
## turned and placed under its site marker the same way the exporter computed it.
func _check_street_alignment(main: Node, town: Node) -> void:
	var street: PackedVector3Array = main.street
	if not town.has_node("Streets") or street.size() < 2:
		_expect(false, "town has no street meshes or the main scene has no street")
		return
	var pieces := town.get_node("Streets").get_children()
	for i in range(1, street.size()):
		var middle := (street[i - 1] + street[i]) * 0.5
		var nearest := INF
		for piece in pieces:
			var at: Vector3 = piece.global_position
			nearest = minf(nearest, Vector2(at.x, at.z).distance_to(Vector2(middle.x, middle.z)))
		_expect(nearest < 3.0, "no street mesh near the main street at %s (nearest %.2f m)" % [str(middle), nearest])


func _press_toward(direction: Vector3) -> void:
	Input.action_press("ui_right", maxf(direction.x, 0.0))
	Input.action_press("ui_left", maxf(-direction.x, 0.0))
	Input.action_press("ui_down", maxf(direction.z, 0.0))
	Input.action_press("ui_up", maxf(-direction.z, 0.0))


func _release() -> void:
	for action in ["ui_right", "ui_left", "ui_down", "ui_up"]:
		Input.action_release(action)


## Arc length along the street of the point nearest to a position (ground plane only).
func _street_offset(street: PackedVector3Array, at: Vector3) -> float:
	var best := INF
	var best_s := 0.0
	var walked := 0.0
	for i in range(1, street.size()):
		var a := Vector2(street[i - 1].x, street[i - 1].z)
		var b := Vector2(street[i].x, street[i].z)
		var p := Geometry2D.get_closest_point_to_segment(Vector2(at.x, at.z), a, b)
		var d := p.distance_to(Vector2(at.x, at.z))
		if d < best:
			best = d
			best_s = walked + a.distance_to(p)
		walked += a.distance_to(b)
	return best_s


func _street_point(street: PackedVector3Array, s: float) -> Vector3:
	var walked := 0.0
	for i in range(1, street.size()):
		var length := Vector2(street[i - 1].x, street[i - 1].z).distance_to(Vector2(street[i].x, street[i].z))
		if walked + length >= s:
			return street[i - 1].lerp(street[i], (s - walked) / maxf(length, 0.001))
		walked += length
	return street[street.size() - 1]


## Walks the hero along the main street like a player steering with the arrow keys.
func _walk_street(main: Node) -> void:
	var hero: Node3D = main.get_node("Actors/Hero")
	var street: PackedVector3Array = main.street
	_expect(street.size() >= 2, "main scene has no street")
	if street.size() < 2:
		return
	var start := _street_offset(street, hero.global_position)
	var elapsed := 0.0
	while elapsed < WALK_SECONDS:
		var target := _street_point(street, _street_offset(street, hero.global_position) + 4.0)
		_press_toward(Vector3(target.x - hero.global_position.x, 0.0, target.z - hero.global_position.z).normalized())
		await _wait(0.1)
		elapsed += 0.1
	_release()
	await _wait(0.2)
	var progress := _street_offset(street, hero.global_position) - start
	_expect(progress >= MIN_WALK_METRES, "hero walked only %.2f m along the street" % progress)
	var ground: float = main.get_node("World/TerrainData").get_height(hero.global_position)
	_expect(absf(hero.global_position.y - ground) < GROUND_TOLERANCE, "hero left the ground: %.2f vs %.2f" % [hero.global_position.y, ground])
	_expect(not hero.dead, "hero died while walking")
	var camera := hero.get_viewport().get_camera_3d()
	_expect(camera != null and hero.is_ancestor_of(camera), "the follow camera is not on the hero")


func _check_calm_start(main: Node) -> void:
	var hint: Label = main.get_node("Hint/Message")
	_expect(main.get_node("Actors/Rival/Role").aggro_radius == 0.0, "rival is aggressive before the companion joins")
	_expect(hint.text == main.hint_start and hint.text != "", "start hint is '%s'" % hint.text)


func _check_duel(main: Node) -> void:
	var rival_role = main.get_node("Actors/Rival/Role")
	var hint: Label = main.get_node("Hint/Message")
	main.get_node("Actors/Companion/Role").join()
	await _wait(0.2)
	_expect(rival_role.aggro_radius > 0.0, "rival stays passive after the companion joined")
	_expect(hint.text == main.hint_duel, "duel hint is '%s'" % hint.text)


func _run() -> void:
	change_scene_to_file(MAIN)
	await _wait(1.0)
	var main := current_scene
	_expect(main != null and main.name == "Main", "main scene did not load")
	if main != null:
		var town := _check_paths(main)
		if failures.is_empty():
			_check_ground(main, town)
			_check_calm_start(main)
			await _walk_street(main)
			await _check_duel(main)
	if failures.is_empty():
		print("Wuxia smoke: OK")
		quit(0)
	else:
		for failure in failures:
			printerr("Wuxia smoke: " + failure)
		quit(1)
