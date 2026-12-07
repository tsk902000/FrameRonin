extends SceneTree
## Headless smoke test for the Wawaji ornament and sprite exports.
## Run: godot --headless --path <project> --script res://wawaji_smoke.gd
## Expects res://ui/frame/ (ornament package of a 96x64 frame with a centred
## "crest" at 40,0 16x12 and a right-hand "gem" at 80,26 12x12) and res://npc/
## (AnimationPlayer scene, SpriteFrames resource, merged host.tscn and host_frames.tres
## built from a 32x16 sheet of two 16x16 frames).

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	await _check_ornaments()
	await _check_player("res://npc/npc_animation.tscn", "AnimationPlayer", "Sprite2D")
	await _check_player("res://npc/host.tscn", "SpriteBookAnimation", "SpriteBookSprite")
	_check_frames("res://npc/npc_sprite_frames.tres", ["row_1"])
	_check_frames("res://npc/host_frames.tres", ["idle", "row_1"])
	if failures.is_empty():
		print("WAWAJI SMOKE: OK")
		quit(0)
	else:
		for failure in failures:
			printerr("WAWAJI SMOKE FAIL: ", failure)
		quit(1)


func _check_ornaments() -> void:
	var scene: PackedScene = load("res://ui/frame/frame_frame.tscn")
	_expect(scene != null, "frame scene loads")
	if scene == null:
		return
	var frame: NinePatchRect = scene.instantiate()
	root.add_child(frame)
	frame.size = Vector2(96, 64)
	await process_frame
	var crest: TextureRect = frame.get_node("crest")
	var gem: TextureRect = frame.get_node("gem")
	_expect(crest.texture != null and gem.texture != null, "ornament textures load")
	_expect(crest.position.is_equal_approx(Vector2(40, 0)), "crest at its source position, got %s" % str(crest.position))
	_expect(gem.position.is_equal_approx(Vector2(80, 26)), "gem at its source position, got %s" % str(gem.position))
	frame.size = Vector2(192, 128)
	await process_frame
	_expect(crest.position.is_equal_approx(Vector2(88, 0)), "centred crest follows the stretched frame, got %s" % str(crest.position))
	_expect(gem.position.is_equal_approx(Vector2(176, 58)), "right gem stays on the right edge, got %s" % str(gem.position))
	var repinned := NinePatchRect.new()
	repinned.set_script(load("res://ui/frame/repin_ornaments.gd"))
	root.add_child(repinned)
	repinned.size = Vector2(192, 128)
	await process_frame
	_expect(repinned.get_child_count() == 2, "re-pin script adds both ornaments")
	_expect(repinned.texture != null and repinned.patch_margin_left == 4, "re-pin script sets base texture and margins")
	if repinned.get_child_count() == 2:
		var pinned: Control = repinned.get_node("gem")
		_expect(pinned.position.is_equal_approx(Vector2(176, 58)), "re-pinned gem follows the right edge, got %s" % str(pinned.position))


func _check_player(path: String, player_name: String, sprite_name: String) -> void:
	var scene: PackedScene = load(path)
	_expect(scene != null, path + " loads")
	if scene == null:
		return
	var node: Node = scene.instantiate()
	root.add_child(node)
	var player: AnimationPlayer = node.get_node(player_name)
	var sprite: Sprite2D = node.get_node(sprite_name)
	_expect(player.has_animation("row_1"), path + " has row_1")
	if not player.has_animation("row_1"):
		return
	var animation := player.get_animation("row_1")
	_expect(animation.loop_mode == Animation.LOOP_LINEAR, path + " row_1 loops")
	_expect(animation.track_get_key_count(3) == 2, path + " row_1 has two frame keys")
	player.play("row_1")
	player.seek(0.13, true)
	await process_frame
	_expect(sprite.hframes == 2 and sprite.frame == 1, path + " plays frame 1, got %d of %d" % [sprite.frame, sprite.hframes])
	node.queue_free()


func _check_frames(path: String, names: Array) -> void:
	var frames: SpriteFrames = load(path)
	_expect(frames != null, path + " loads")
	if frames == null:
		return
	for animation in names:
		_expect(frames.has_animation(animation), "%s has %s" % [path, animation])
	_expect(frames.get_frame_count("row_1") == 2, path + " row_1 has two frames")
	var atlas := frames.get_frame_texture("row_1", 1) as AtlasTexture
	_expect(atlas != null and atlas.region == Rect2(16, 0, 16, 16), path + " second frame region")
