extends Node
## Headless check of 2D navigation in SpriteBook NPC exports (driven by tests/e2e/npc-runtime-world.spec.ts). It runs
## as the main scene (nav2d_main.tscn) so the navigation server syncs regions in a normal main loop.
## Reads res://nav2d_expect.json:
##   kind "level": the 2D demo level; enemy (node path) must path around the wall (rect x, y, w, h in pixels) to
##   player with a NavigationAgent2D.
##   kind "tile": the endless tile world; the region bakes around the camera, keeps tree and rock colliders out of the
##   walkable area, gives the party member (node path "follower") a NavigationAgent2D and bakes again after a long move.

const BAKE_FRAMES := 900

var failures := PackedStringArray()


func _ready() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://nav2d_expect.json"))
	var main: Node = (load("res://main.tscn") as PackedScene).instantiate()
	add_child(main)
	var region := main.get_node_or_null("Navigation") as NavigationRegion2D
	_expect(region != null and region.navigation_polygon != null, "no NavigationRegion2D with a NavigationPolygon")
	if region != null:
		await _wait_for_bake(region)
		if str(expect["kind"]) == "level":
			await _check_level(main, region, expect)
		else:
			await _check_tile_world(main, region, expect)
	if failures.is_empty():
		print("NPC 2D navigation smoke: OK")
		get_tree().quit(0)
		return
	for failure in failures:
		printerr("NPC 2D navigation smoke failure: " + failure)
	get_tree().quit(1)


func _wait_for_bake(region: NavigationRegion2D) -> void:
	for i in BAKE_FRAMES:
		await get_tree().physics_frame
		if region.navigation_polygon.get_polygon_count() > 0 and not region.get("_baking"):
			break
	_expect(region.navigation_polygon.get_polygon_count() > 0, "the navigation polygon baked no polygons")
	for i in 120:
		await get_tree().physics_frame
		if NavigationServer2D.map_get_iteration_id(region.get_navigation_map()) > 0 and not NavigationServer2D.map_get_regions(region.get_navigation_map()).is_empty():
			break
	await get_tree().physics_frame
	await get_tree().physics_frame


## True when a segment passes through the rectangle (sampled every 2 px).
func _crosses(a: Vector2, b: Vector2, rect: Rect2) -> bool:
	var steps := maxi(1, ceili(a.distance_to(b) / 2.0))
	for k in steps + 1:
		if rect.has_point(a.lerp(b, float(k) / steps)):
			return true
	return false


func _check_level(main: Node, region: NavigationRegion2D, expect: Dictionary) -> void:
	var map := region.get_navigation_map()
	var r: Array = expect["wall"]
	var wall := Rect2(r[0], r[1], r[2], r[3])
	var enemy := main.get_node(expect["enemy"]) as Node2D
	var player := main.get_node(expect["player"]) as Node2D
	var path := NavigationServer2D.map_get_path(map, enemy.global_position, player.global_position, true)
	_expect(path.size() >= 3, "the path from %s to %s does not turn around the wall: %s" % [enemy.global_position, player.global_position, path])
	for k in range(1, path.size()):
		_expect(not _crosses(path[k - 1], path[k], wall), "the path crosses the wall between %s and %s" % [path[k - 1], path[k]])
	var inside := NavigationServer2D.map_get_closest_point(map, wall.get_center())
	_expect(not wall.has_point(inside), "the wall is walkable on the navigation polygon (%s)" % inside)
	var role := enemy.get_node("Role")
	role.set("aggro_radius", 10000.0)
	var agent: NavigationAgent2D = null
	for i in 240:
		await get_tree().physics_frame
		for child in enemy.get_children():
			if child is NavigationAgent2D:
				agent = child
		if agent and agent.get_current_navigation_path().size() >= 2:
			break
	_expect(agent != null, "the enemy role took no NavigationAgent2D on the 2D navigation map")
	if agent:
		_expect(agent.get_current_navigation_path().size() >= 3, "the enemy's NavigationAgent2D path does not go around the wall")
		_expect(agent.target_position.distance_to(player.global_position) < 40.0, "the agent is not heading for the player")
		for k in 90:
			await get_tree().physics_frame
		_expect(not wall.grow(-2.0).has_point(enemy.global_position), "the enemy walked into the wall")


func _check_tile_world(main: Node, region: NavigationRegion2D, expect: Dictionary) -> void:
	var map := region.get_navigation_map()
	var player := get_tree().get_first_node_in_group("npc_player") as Node2D
	var area: Rect2 = region.call("baked_area")
	_expect(area.has_area() and area.has_point(player.global_position), "the baked area %s misses the player at %s" % [area, player.global_position])
	var blocked := 0
	for prop in main.get_node("YSort/Props").get_children():
		var body := prop as StaticBody2D
		if body == null or body.get_child_count() < 2 or not area.grow(-64.0).has_point(body.global_position):
			continue
		var radius := ((body.get_child(1) as CollisionShape2D).shape as CircleShape2D).radius
		var closest := NavigationServer2D.map_get_closest_point(map, body.global_position)
		_expect(closest.distance_to(body.global_position) >= radius, "%s is walkable at its centre (%s)" % [body.name, closest])
		blocked += 1
	_expect(blocked > 0, "no tree or rock collider inside the baked area")
	var follower := main.get_node(expect["follower"]) as Node2D
	player.global_position += Vector2(160.0, 0.0)
	var agent: NavigationAgent2D = null
	for i in 180:
		await get_tree().physics_frame
		for child in follower.get_children():
			if child is NavigationAgent2D:
				agent = child
		if agent:
			break
	_expect(agent != null, "the party member took no NavigationAgent2D while following")
	player.global_position += Vector2(2400.0, 0.0)
	for i in BAKE_FRAMES:
		await get_tree().physics_frame
		var moved: Rect2 = region.call("baked_area")
		if moved.has_point(player.global_position) and not region.get("_baking"):
			break
	var after: Rect2 = region.call("baked_area")
	_expect(after.has_point(player.global_position), "the navigation area did not follow the camera (%s, player %s)" % [after, player.global_position])
	_expect(region.navigation_polygon.get_polygon_count() > 0, "the re-baked navigation polygon is empty")
