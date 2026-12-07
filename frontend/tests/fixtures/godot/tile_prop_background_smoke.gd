extends SceneTree
## Headless smoke test for a SpriteBook tile map export whose layer holds a stamped prop with a background tile.
## Run: godot --headless --path <project> --script res://tile_prop_background_smoke.gd
## Checks that the background tiles sit on their own TileMapLayer right under the prop's layer (drawn first), so the
## background shows through the prop's transparent pixels, and that the background layer holds nothing else.

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _check_map(map: Node) -> void:
	var names := PackedStringArray()
	for child in map.get_children():
		names.append(String(child.name))
	print("layers=%s" % ",".join(names))
	_expect(names.size() == 2, "expected 2 layers, got %d" % names.size())
	if names.size() < 2:
		return
	_expect(names[0] == "Layer 1 background" and names[1] == "Layer 1", "layer order is %s" % ",".join(names))
	var under := map.get_child(0) as TileMapLayer
	var layer := map.get_child(1) as TileMapLayer
	_expect(under != null and layer != null, "layers are not TileMapLayer nodes")
	if under == null or layer == null:
		return
	_expect(under.get_used_cells().size() == 1, "background layer holds %d cells" % under.get_used_cells().size())
	_expect(under.get_cell_atlas_coords(Vector2i(1, 0)) == Vector2i(0, 1), "background tile under the prop is not tile 3")
	_expect(layer.get_cell_atlas_coords(Vector2i(1, 0)) == Vector2i(1, 0), "prop cell is not tile 2")
	_expect(under.tile_set == layer.tile_set, "layers do not share the tile set")


func _run() -> void:
	var packed := load("res://tiles/map.tscn") as PackedScene
	_expect(packed != null, "map.tscn did not load")
	if packed != null:
		var map := packed.instantiate()
		root.add_child(map)
		_check_map(map)
	if failures.is_empty():
		print("TILE PROP BACKGROUND SMOKE: OK")
		quit(0)
		return
	for failure in failures:
		printerr(failure)
	quit(1)
