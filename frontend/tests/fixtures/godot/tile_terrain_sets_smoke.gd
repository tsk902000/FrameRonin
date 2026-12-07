extends SceneTree
## Headless smoke test for a SpriteBook tile map export with two terrain relation sets.
## Run: godot --headless --path <project> --script res://tile_terrain_sets_smoke.gd
## Checks that the TileSet has a blob terrain set (Grass / Dirt, corners and sides) and a Wang terrain set
## (Dirt / Water, corners), that relation tiles carry those terrains, and that Godot's own terrain painting
## can use both sets on the exported map layer.

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _check_sets(tile_set: TileSet) -> void:
	_expect(tile_set.get_terrain_sets_count() == 2, "expected 2 terrain sets, got %d" % tile_set.get_terrain_sets_count())
	if tile_set.get_terrain_sets_count() < 2:
		return
	_expect(tile_set.get_terrain_set_mode(0) == TileSet.TERRAIN_MODE_MATCH_CORNERS_AND_SIDES, "set 0 is not corners and sides")
	_expect(tile_set.get_terrain_set_mode(1) == TileSet.TERRAIN_MODE_MATCH_CORNERS, "set 1 is not corners")
	_expect(tile_set.get_terrain_name(0, 0) == "Grass" and tile_set.get_terrain_name(0, 1) == "Dirt", "set 0 terrains")
	_expect(tile_set.get_terrain_name(1, 0) == "Dirt" and tile_set.get_terrain_name(1, 1) == "Water", "set 1 terrains")
	print("terrain_sets=%d" % tile_set.get_terrain_sets_count())


func _check_tiles(source: TileSetAtlasSource) -> void:
	# Blob fill (tile 47 at 7:5) is pure Dirt; the Wang water tile (48 at 0:6) is pure Water; Wang full (63 at 7:7) is Dirt.
	var fill := source.get_tile_data(Vector2i(7, 5), 0)
	_expect(fill != null and fill.terrain_set == 0 and fill.terrain == 1, "blob fill tile is not Dirt in set 0")
	var water := source.get_tile_data(Vector2i(0, 6), 0)
	_expect(water != null and water.terrain_set == 1 and water.terrain == 1, "wang water tile is not Water in set 1")
	var full := source.get_tile_data(Vector2i(7, 7), 0)
	_expect(full != null and full.terrain_set == 1 and full.terrain == 0, "wang full tile is not Dirt in set 1")
	if full != null:
		_expect(full.get_terrain_peering_bit(TileSet.CELL_NEIGHBOR_TOP_LEFT_CORNER) == 0, "wang full corner is not Dirt")


func _check_map(map: Node) -> void:
	var layer := map.get_node_or_null("Layer 1") as TileMapLayer
	_expect(layer != null, "Layer 1 missing")
	if layer == null:
		return
	_expect(layer.get_cell_atlas_coords(Vector2i(4, 1)) == Vector2i(0, 6), "cell (4,1) is not the water tile")
	_expect(layer.get_cell_atlas_coords(Vector2i(0, 0)) == Vector2i(7, 5), "cell (0,0) is not the dirt fill")
	print("cells=%d" % layer.get_used_cells().size())
	# Godot paints with the exported terrains on a fresh layer: Grass picks blob tiles, Water picks Wang tiles.
	var scratch := TileMapLayer.new()
	scratch.tile_set = layer.tile_set
	map.add_child(scratch)
	var patch: Array[Vector2i] = [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)]
	# Empty surroundings count as a terrain to match (ignore_empty_terrains = false), as when painting a new area.
	scratch.set_cells_terrain_connect(patch, 0, 0, false)
	var grass := scratch.get_cell_tile_data(Vector2i(0, 0))
	_expect(grass != null and grass.terrain_set == 0 and grass.terrain == 0, "Godot could not paint Grass")
	var pond: Array[Vector2i] = [Vector2i(5, 5), Vector2i(6, 5), Vector2i(5, 6), Vector2i(6, 6)]
	scratch.set_cells_terrain_connect(pond, 1, 1, false)
	var painted := scratch.get_cell_tile_data(Vector2i(5, 5))
	_expect(painted != null and painted.terrain_set == 1, "Godot could not paint Water")


func _run() -> void:
	var tile_set := load("res://tiles/tileset.tres") as TileSet
	_expect(tile_set != null, "tileset.tres did not load")
	if tile_set != null:
		_check_sets(tile_set)
		var source := tile_set.get_source(0) as TileSetAtlasSource
		_expect(source != null, "atlas source missing")
		if source != null:
			_check_tiles(source)
	var packed := load("res://tiles/map.tscn") as PackedScene
	_expect(packed != null, "map.tscn did not load")
	if packed != null:
		var map := packed.instantiate()
		root.add_child(map)
		_check_map(map)
	if failures.is_empty():
		print("TILE TERRAIN SETS SMOKE: OK")
		quit(0)
		return
	for failure in failures:
		printerr(failure)
	quit(1)
