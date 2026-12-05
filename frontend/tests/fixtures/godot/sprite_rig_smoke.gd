extends SceneTree
## Headless smoke test for a FrameRonin Spine lab Godot export.
## Run: godot --headless --path <project> --script res://sprite_rig_smoke.gd
## Checks that the rig scene loads, keeps the setup scale and hidden parts,
## and that the scale track of the animation actually changes the bone.

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var packed := load("res://Rig.tscn") as PackedScene
	_expect(packed != null, "Rig.tscn did not load")
	if packed == null:
		_finish()
		return
	var rig := packed.instantiate()
	root.add_child(rig)
	var body := rig.get_node_or_null("Skeleton/Part_1_body") as Bone2D
	var hat := rig.get_node_or_null("Skeleton/Part_1_body/Part_2_hat/Sprite") as Sprite2D
	_expect(body != null, "body bone missing")
	_expect(hat != null, "hat sprite missing")
	if body != null:
		_expect(is_equal_approx(body.scale.x, 2.0), "setup scale lost: %s" % body.scale)
	if hat != null:
		_expect(not hat.visible, "hidden part is visible")
	var player := rig.get_node_or_null("AnimationPlayer") as AnimationPlayer
	_expect(player != null and player.has_animation("motion"), "motion animation missing")
	if player != null and body != null and player.has_animation("motion"):
		player.play("motion")
		player.seek(0.5, true)
		_expect(is_equal_approx(body.scale.x, 4.0), "scale key not applied: %s" % body.scale)
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("SPRITE RIG SMOKE: OK")
		quit(0)
	else:
		for failure in failures:
			printerr("SPRITE RIG SMOKE FAILED: ", failure)
		quit(1)
