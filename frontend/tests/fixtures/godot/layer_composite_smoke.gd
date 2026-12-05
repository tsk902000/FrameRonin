extends SceneTree
## Headless smoke test for a FrameRonin Smart Layer Composer Godot export.
## Run: godot --headless --path <project> --script res://layer_composite_smoke.gd
## Checks that the combined scene loads, that every layer has the same number of
## frames and keeps playing in lockstep, and that the per-frame weapon scene loads.

const SETTLE_SECONDS := 0.6

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _layers(composite: Node) -> Array[AnimatedSprite2D]:
	var result: Array[AnimatedSprite2D] = []
	for child in composite.get_children():
		if child is AnimatedSprite2D:
			result.append(child)
	return result


func _check_layers(composite: Node2D) -> void:
	var lead := composite.get_node_or_null("Character") as AnimatedSprite2D
	_expect(lead != null, "Character layer missing")
	_expect(composite.get_node_or_null("Weapon") is AnimatedSprite2D, "Weapon layer missing")
	_expect(composite.get_node_or_null("Occlusion") is AnimatedSprite2D, "Occlusion layer missing")
	if lead == null:
		return
	var count := lead.sprite_frames.get_frame_count(lead.animation)
	_expect(count > 0, "Character has no frames")
	for layer in _layers(composite):
		_expect(layer.sprite_frames.get_frame_count(layer.animation) == count, "%s frame count differs" % layer.name)
		_expect(layer.is_playing(), "%s is not playing" % layer.name)
	await create_timer(SETTLE_SECONDS).timeout
	for layer in _layers(composite):
		_expect(layer.frame == lead.frame, "%s frame %d differs from %d" % [layer.name, layer.frame, lead.frame])
	print("layers=%d frames=%d" % [_layers(composite).size(), count])


func _run() -> void:
	var packed := load("res://LayerComposite.tscn") as PackedScene
	_expect(packed != null, "LayerComposite.tscn did not load")
	if packed != null:
		var composite := packed.instantiate() as Node2D
		root.add_child(composite)
		await _check_layers(composite)
	var weapon := load("res://weapon/WeaponComposite.tscn") as PackedScene
	_expect(weapon != null, "WeaponComposite.tscn did not load")
	if weapon != null:
		var node := weapon.instantiate()
		root.add_child(node)
		_expect(node.get_node_or_null("Weapon") is Sprite2D, "Weapon sprite missing")
	_expect(load("res://preview.tscn") is PackedScene, "preview.tscn did not load")
	if failures.is_empty():
		print("LAYER COMPOSITE SMOKE: OK")
		quit(0)
		return
	for failure in failures:
		printerr(failure)
	quit(1)
