extends SceneTree
## Headless smoke test for a FrameRonin tile map export whose atlas is baked from tile definitions.
## Run: godot --headless --path <project> --script res://tile_definitions_smoke.gd
## Checks that the scene and TileSet load, that map cells point at the baked tiles, and that the
## baked atlas holds the composite tile (green top over a cut-off red bottom), its proxy and its copy.

const GREEN := "0,255,0,255"
const RED := "255,0,0,255"

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _pixel(image: Image, x: int, y: int) -> String:
	var color := image.get_pixel(x, y)
	return "%d,%d,%d,%d" % [color.r8, color.g8, color.b8, color.a8]


func _check_atlas(source: TileSetAtlasSource) -> void:
	var image := source.texture.get_image()
	_expect(image != null and image.get_width() == 32 and image.get_height() == 32, "baked atlas is not 32 x 32")
	if image == null:
		return
	for origin in [Vector2i(0, 0), Vector2i(16, 0), Vector2i(0, 16)]:
		_expect(_pixel(image, origin.x + 8, origin.y + 1) == GREEN, "tile at %s has no green top" % origin)
		_expect(_pixel(image, origin.x + 8, origin.y + 12) == RED, "tile at %s has no red bottom" % origin)
	print("atlas=%dx%d" % [image.get_width(), image.get_height()])


func _check_map(map: Node) -> void:
	var layer := map.get_node_or_null("Layer 1") as TileMapLayer
	_expect(layer != null, "Layer 1 missing")
	if layer == null:
		return
	_expect(layer.get_cell_atlas_coords(Vector2i(0, 0)) == Vector2i(0, 0), "cell 0 is not tile 0")
	_expect(layer.get_cell_atlas_coords(Vector2i(1, 0)) == Vector2i(1, 0), "cell 1 is not the proxy tile")
	_expect(layer.get_cell_atlas_coords(Vector2i(2, 0)) == Vector2i(0, 1), "cell 2 is not the duplicated tile")
	print("cells=%d" % layer.get_used_cells().size())


func _run() -> void:
	var tile_set := load("res://tiles/tileset.tres") as TileSet
	_expect(tile_set != null, "tileset.tres did not load")
	if tile_set != null:
		var source := tile_set.get_source(0) as TileSetAtlasSource
		_expect(source != null, "atlas source missing")
		if source != null:
			_check_atlas(source)
	var packed := load("res://tiles/map.tscn") as PackedScene
	_expect(packed != null, "map.tscn did not load")
	if packed != null:
		var map := packed.instantiate()
		root.add_child(map)
		_check_map(map)
	if failures.is_empty():
		print("TILE DEFINITIONS SMOKE: OK")
		quit(0)
		return
	for failure in failures:
		printerr(failure)
	quit(1)
