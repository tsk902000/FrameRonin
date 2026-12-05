extends SceneTree
## Headless smoke test for the FrameRonin NPC tile-world sample.
## Run: godot --headless --path <project> --script res://npc_world_smoke.gd
## Checks that ground chunks are filled around the camera and erased far behind it, that
## the actors and props share y-sorted layers, that the camera follows the player on dry
## land, and that NPC proxies load near the camera, free (keeping state) far away and pause.

const MAIN := "res://main.tscn"
const SETTLE_SECONDS := 0.8
const FAR := Vector2(7000, 300)

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _wait(seconds: float) -> void:
	await create_timer(seconds).timeout


func _teleport(player, point: Vector2) -> void:
	player.global_position = point
	var camera := player.get_node_or_null("FollowCamera") as Camera2D
	if camera:
		camera.reset_smoothing()
	await _wait(SETTLE_SECONDS)


func _check_layout(main: Node, world, player) -> void:
	var camera_chunk: Vector2i = world.chunk_of(root.get_viewport().get_camera_2d().get_screen_center_position())
	for dy in range(-world.view_chunks, world.view_chunks + 1):
		for dx in range(-world.view_chunks, world.view_chunks + 1):
			_expect(world.chunks.has(camera_chunk + Vector2i(dx, dy)), "chunk %s around the camera is missing" % str(camera_chunk + Vector2i(dx, dy)))
	var keep: int = world.keep_chunks * 2 + 1
	_expect(world.chunks.size() <= keep * keep, "%d chunks are kept, at most %d expected" % [world.chunks.size(), keep * keep])
	_expect(world.ground.get_used_cells().size() == world.chunks.size() * world.CHUNK * world.CHUNK, "ground cells do not fill the chunks")
	_expect(main.get_node("YSort").y_sort_enabled and main.get_node("YSort/Actors").y_sort_enabled and main.get_node("YSort/Props").y_sort_enabled, "y-sort is off")
	_expect(main.get_node("YSort/Props").get_child_count() > 0, "no props were placed")
	var camera := root.get_viewport().get_camera_2d()
	_expect(camera != null and camera.get_parent() == player, "the camera does not follow the player")
	_expect(world.is_walkable(world.cell_of(player.global_position)), "the player starts in water or a prop")


func _enemy_proxies() -> Array:
	return get_nodes_in_group("npc_proxy").filter(func(proxy): return proxy.role == "enemy")


func _check_streaming(world, player, hud) -> void:
	var proxies := _enemy_proxies()
	_expect(proxies.size() >= 2, "expected at least 2 enemy proxies")
	_expect(hud.enemies_total == proxies.size(), "quest counts %d of %d enemies" % [hud.enemies_total, proxies.size()])
	if proxies.size() < 2:
		return
	var near = proxies[0]
	_expect(near.is_active(), "the nearest enemy is not loaded")
	_expect(not proxies[-1].is_active(), "the farthest enemy is loaded at the start")
	if not near.is_active():
		return
	near.instance.take_damage(1)
	var wounded: int = near.instance.hp
	await _teleport(player, FAR)
	_expect(not world.chunks.has(Vector2i(0, 0)), "the start chunk was not erased")
	_expect(world.chunks.has(world.chunk_of(FAR)), "no chunk around the player")
	_expect(not near.is_active() and int(near.state.get("hp", -1)) == wounded, "far proxy kept hp %s" % str(near.state.get("hp")))
	await _teleport(player, Vector2.ZERO)
	_expect(world.chunks.has(Vector2i(0, 0)), "the start chunk was not filled again")
	_expect(near.is_active() and near.instance.hp == wounded, "the enemy came back with hp %s" % str(near.instance.hp if near.is_active() else -1))


func _check_pause(player) -> void:
	var near = _enemy_proxies()[0]
	if not near.is_active() or near.instance.get_node("ProxyNotifier").is_on_screen():
		return
	near.activate_distance = 0.01
	near.deactivate_distance = 10000.0
	near.refresh()
	_expect(near.is_paused(), "an off-screen proxy inside the keep range is not paused")
	near.activate_distance = 24.0
	near.deactivate_distance = 32.0
	near.refresh()
	_expect(near.is_active() and not near.is_paused(), "the proxy did not resume")
	await _teleport(player, Vector2.ZERO)


func _run() -> void:
	change_scene_to_file(MAIN)
	await _wait(SETTLE_SECONDS)
	var main := current_scene
	var world = main.get_node("World")
	var player = get_first_node_in_group("npc_player")
	var hud = get_first_node_in_group("npc_hud")
	_expect(player != null and hud != null, "no player or HUD")
	if player and hud:
		_check_layout(main, world, player)
		await _check_streaming(world, player, hud)
		await _check_pause(player)
	if failures.is_empty():
		print("NPC world smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("NPC world smoke: ", failure)
	quit(1)
