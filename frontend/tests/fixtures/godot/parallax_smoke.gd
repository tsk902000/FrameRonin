extends SceneTree

## Loads the six-layer background that parallax-studio.spec.ts exports and checks it in a running scene tree:
## the layers, their settings, where Godot puts them as a camera moves, the drift, and the demo scene.

var failures := 0

func check(ok: bool, what: String) -> void:
	if not ok:
		failures += 1
		print("FAIL ", what)

func _initialize() -> void:
	var scene: Node2D = load("res://Forest_at_dusk.tscn").instantiate()
	root.add_child(scene)
	var camera := Camera2D.new()
	camera.anchor_mode = Camera2D.ANCHOR_MODE_FIXED_TOP_LEFT
	root.add_child(camera)
	check(scene.texture_filter == CanvasItem.TEXTURE_FILTER_NEAREST, "root uses nearest filtering")
	# Speed, z index and drift of every layer, back to front.
	var expected := {
		"Backdrop": [0.05, -100, 0.0], "Clouds": [0.1, -99, -4.0], "Far": [0.2, -98, 0.0],
		"Middle": [0.45, -97, 0.0], "Near": [0.75, -96, 0.0], "Foreground": [1.3, 100, 0.0],
	}
	var names: Array = []
	for layer in scene.get_children():
		names.append(String(layer.name))
		check(layer is Parallax2D, "%s is a Parallax2D" % layer.name)
		var want: Array = expected.get(String(layer.name), [])
		check(want.size() == 3, "unexpected layer %s" % layer.name)
		if want.size() != 3:
			continue
		check(is_equal_approx(layer.scroll_scale.x, want[0]) and layer.scroll_scale.y == 0.0, "%s scroll scale %s" % [layer.name, layer.scroll_scale])
		check(layer.z_index == want[1], "%s z index %d" % [layer.name, layer.z_index])
		check(is_equal_approx(layer.autoscroll.x, want[2]), "%s autoscroll %s" % [layer.name, layer.autoscroll])
		check(layer.repeat_size.y == 0.0, "%s repeats sideways only" % layer.name)
		var sprite: Sprite2D = layer.get_node("Sprite")
		check(sprite.texture != null and not sprite.centered, "%s has an uncentred sprite with a texture" % layer.name)
		if sprite.texture:
			check(sprite.texture.get_width() == int(layer.repeat_size.x) and sprite.texture.get_height() == 270,
				"%s texture %dx%d repeats at %s" % [layer.name, sprite.texture.get_width(), sprite.texture.get_height(), layer.repeat_size])
	check(names == ["Backdrop", "Clouds", "Far", "Middle", "Near", "Foreground"], "layers back to front: %s" % [names])

	# As the camera moves, a layer without drift sits at the screen's left edge minus (camera x times its speed,
	# wrapped to its width), and stays glued to the top of the screen. The studio's preview uses the same rule.
	for target in [Vector2(0, 0), Vector2(130, 40), Vector2(-30, 500), Vector2(4321.5, -7)]:
		camera.position = target
		await process_frame
		await process_frame
		for layer in scene.get_children():
			if layer.autoscroll.x != 0.0:
				continue
			var want_x: float = target.x - fposmod(target.x * layer.scroll_scale.x, layer.repeat_size.x)
			check(absf(layer.position.x - want_x) < 0.01, "camera %s: %s at x %f, expected %f" % [target, layer.name, layer.position.x, want_x])
			check(absf(layer.position.y - target.y) < 0.01, "camera %s: %s at y %f, expected %f" % [target, layer.name, layer.position.y, target.y])

	# Clouds drift to the left by 4 px a second on their own.
	camera.position = Vector2.ZERO
	await process_frame
	var clouds: Parallax2D = scene.get_node("Clouds")
	var before := clouds.position.x
	for i in 60:
		await process_frame
	var moved := fposmod(clouds.position.x - before + 540.0, 1080.0) - 540.0
	check(absf(moved + 4.0) < 0.3, "clouds drifted %f px in a second, expected -4" % moved)
	scene.queue_free()
	camera.queue_free()
	await process_frame

	# The demo scene pans its own camera to the right and zooms the view to the window's height.
	var demo: Node = load("res://Forest_at_dusk_demo.tscn").instantiate()
	root.add_child(demo)
	var pan: Camera2D = demo.get_node("Camera")
	await process_frame
	var start := pan.position.x
	for i in 60:
		await process_frame
	check(absf(pan.position.x - start - 60.0) < 2.0, "demo camera moved %f px in a second, expected 60" % (pan.position.x - start))
	check(demo.get_node("Background").get_child_count() == 6, "demo shows the background")
	check(is_equal_approx(pan.zoom.x, root.get_visible_rect().size.y / 270.0), "demo zoom %f for a %f px tall window" % [pan.zoom.x, root.get_visible_rect().size.y])

	print("Parallax smoke: OK" if failures == 0 else "Parallax smoke: %d checks failed" % failures)
	quit(1 if failures else 0)
