extends Node
## Headless check of the run-time features of a SpriteBook world or terrain export (driven by
## tests/e2e/world-terrain-runtime.spec.ts). It runs as the main scene (smoke_main.tscn), because the navigation
## server only syncs regions in a normal main loop. Reads res://smoke_expect.json:
##   scene, terrain (node with TerrainData, Ground and the mesh), mesh, environment, colliders,
##   nav {from, to}, deform {x, z, radius, amount}, paint {x, z, slot, name}, hole {x, z, radius},
##   chase {enemy, target}: node paths under the scene; the enemy role must path to the target with a NavigationAgent3D;
##   array_layers: slot textures expected in the splat material's texture array (an imported CompressedTexture2DArray);
##   collision: ground CollisionShape3D under the terrain node (default "Ground/Shape"; an editable add-on terrain has
##   "Terrain/TerrainBody/Shape");
##   levels {far_shadows, asset_levels, sprite, shadow_proxy}: vegetation detail levels built by vegetation.gd, the
##   levels of each GLB plant asset ({kind: levels}, each kind must be found), whether a sprite asset is expected and
##   whether plants with detail levels cast their shadows from a ShadowProxy.
##   control_layers, control_texels [{layer, x, z, rgba}]: the imported control map array must keep these weights exactly,
##   and paint_material must swap it for an editable Texture2DArray;
##   regions {count, cells, ground [{x, z, y}]}: a region-tiled terrain (the Terrain node is terrain_regions.gd, loaded
##   with load_all): every region and far mesh is present and styled, neighbouring LOD0 edges meet exactly, and the
##   collision chunks match the expected heights; deform and hole checks then use the regions. First the scene runs as
##   the project runs it (no loader overrides): it must load regions and collide at the map centre.
##   regions.stream {from, to}: streaming follows a moving target; far meshes cover every region not loaded.
##   regions.edge {x, z, amount}: raising one sample on a region border by amount metres resizes the skirts of the
##   regions around it to the new level gaps, far meshes included.

const HEIGHT_TOLERANCE := 0.05
const SEAM_TOLERANCE := 0.001
const NAV_FRAMES := 1200
## Built nodes of vegetation.gd: metadata spritebook_level is the detail level, -1 for the shadow proxy or -2 for the
## shadow impostor; spritebook_part marks the second and later mesh nodes of a multi-node asset level.
const LEVEL_META := "spritebook_level"
const PART_META := "spritebook_part"
const IMPOSTOR_LEVEL := -2
## Triangles of vegetation.gd's impostor spindle (two rings of six).
const IMPOSTOR_TRIANGLES := 12
## Narrowest distance band (metres) a detail level must be visible over (vegetation.gd's hand-over margin).
const MIN_LEVEL_BAND := 8.0

var failures := PackedStringArray()
var changed_rects: Array[Rect2i] = []


func _ready() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _run() -> void:
	var expect: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://smoke_expect.json"))
	if expect.has("regions"):
		await _check_main_view(expect)
	var main: Node = (load(expect["scene"]) as PackedScene).instantiate()
	var stream: Dictionary = expect["regions"].get("stream", {}) if expect.has("regions") else {}
	if expect.has("regions"):
		_prepare_regions(main, main.get_node(str(expect["terrain"]) + "/Terrain"), stream)
	add_child(main)
	var terrain := main.get_node(expect["terrain"]) as Node3D
	if expect.has("control_texels"):
		_check_control_texels(terrain, expect)
	if not stream.is_empty():
		await _check_streaming(main, terrain, stream)
	if expect.has("regions"):
		await get_tree().physics_frame
		await get_tree().physics_frame
		_check_regions(terrain, expect["regions"])
	if expect.has("nav"):
		await _check_navigation(terrain, expect)
	if expect.has("chase"):
		await _check_chase(main, expect["chase"])
	_check_environment(main, terrain, expect)
	_check_vegetation(terrain, expect)
	if expect.has("levels"):
		_check_levels(terrain, expect["levels"])
	await _check_deform(terrain, expect)
	if expect.has("regions") and expect["regions"].has("edge"):
		_check_edge_skirts(terrain, expect["regions"]["edge"])
	if expect.has("paint"):
		_check_paint(terrain, expect)
	if expect.has("hole"):
		await _check_hole(terrain, expect)
	if failures.is_empty():
		print("World terrain smoke: OK")
		get_tree().quit(0)
		return
	for failure in failures:
		printerr("World terrain smoke failure: " + failure)
	get_tree().quit(1)


func _at(terrain: Node3D, point: Dictionary) -> Vector3:
	return terrain.to_global(Vector3(float(point["x"]), 0.0, float(point["z"])))


func _ray(origin: Vector3) -> Dictionary:
	var space := get_viewport().world_3d.direct_space_state
	return space.intersect_ray(PhysicsRayQueryParameters3D.create(origin + Vector3.UP * 900.0, origin + Vector3.DOWN * 900.0))


func _check_navigation(terrain: Node3D, expect: Dictionary) -> void:
	var tiled := terrain.get_node_or_null("Navigation")
	if tiled != null and tiled.has_method("tile_count"):
		await _check_navigation_tiles(terrain, tiled, expect)
		return
	var region := terrain.get_node_or_null("Navigation") as NavigationRegion3D
	_expect(region != null and region.navigation_mesh != null, "no NavigationRegion3D with a NavigationMesh")
	if region == null:
		return
	var map := region.get_navigation_map()
	for i in NAV_FRAMES:
		await get_tree().physics_frame
		if NavigationServer3D.get_process_info(NavigationServer3D.INFO_POLYGON_COUNT) > 0 and not region.is_baking():
			break
	_expect(region.navigation_mesh.get_polygon_count() > 0, "navigation mesh baked no polygons")
	var data := terrain.get_node("TerrainData")
	var from := _at(terrain, expect["nav"]["from"])
	var to := _at(terrain, expect["nav"]["to"])
	from.y = data.get_height(from)
	to.y = data.get_height(to)
	# The map answers queries a few frames after the region reports its polygons.
	for i in 120:
		if NavigationServer3D.map_get_closest_point(map, from) != Vector3.ZERO:
			break
		await get_tree().physics_frame
	var path := NavigationServer3D.map_get_path(map, from, to, true)
	_expect(path.size() >= 2, "no navigation path between %s and %s" % [from, to])
	if path.size() >= 2:
		_expect(path[path.size() - 1].distance_to(NavigationServer3D.map_get_closest_point(map, to)) < 1.5, "path ends far from its target")


func _check_chase(main: Node, chase: Dictionary) -> void:
	var enemy := main.get_node(chase["enemy"]) as Node3D
	var role := enemy.get_node("Role")
	role.set("aggro_radius", 10000.0)
	var agent: NavigationAgent3D = null
	for i in 240:
		await get_tree().physics_frame
		for child in enemy.get_children():
			if child is NavigationAgent3D:
				agent = child
		if agent and agent.get_current_navigation_path().size() >= 2:
			break
	_expect(agent != null, "the enemy role did not take a NavigationAgent3D on a navigation map")
	if agent:
		_expect(agent.get_current_navigation_path().size() >= 2, "the enemy's NavigationAgent3D has no path")
		var target := main.get_node(chase["target"]) as Node3D
		_expect(agent.target_position.distance_to(Vector3(target.global_position.x, agent.target_position.y, target.global_position.z)) < 1.0, "the agent is not heading for the target")


func _check_environment(main: Node, terrain: Node3D, expect: Dictionary) -> void:
	var environment := main.get_node_or_null(expect["environment"])
	_expect(environment != null and environment.has_method("set_weather"), "environment has no set_weather")
	if environment == null:
		return
	var world_environment := environment.get_node("WorldEnvironment") as WorldEnvironment
	var sky := world_environment.environment.sky.sky_material as ShaderMaterial
	_expect(sky != null and sky.shader.code.contains("cloud_density"), "sky has no cloud shader")
	environment.set_weather("rain")
	_expect((environment.get_node("Weather/Rain") as CPUParticles3D).emitting, "rain does not fall after set_weather(rain)")
	_expect(not (environment.get_node("Weather/Snow") as CPUParticles3D).emitting, "snow still falls during rain")
	_expect(absf(float(sky.get_shader_parameter("cloud_cover")) - 0.8) < 0.01, "rain did not thicken the clouds")
	var splat := (terrain.get_node(expect["mesh"]).get("material")) as ShaderMaterial
	_expect(splat != null and absf(float(splat.get_shader_parameter("cloud_cover")) - 0.8) < 0.01, "terrain cloud shadows did not follow the cloud cover")
	if expect.has("array_layers") and splat:
		var array := splat.get_shader_parameter("slot_textures") as TextureLayered
		_expect(array != null and array.get_layers() == int(expect["array_layers"]), "slot texture array has %d layers" % (array.get_layers() if array else -1))
	environment.set_weather("clear")
	_expect(not (environment.get_node("Weather/Rain") as CPUParticles3D).emitting, "rain still falls after set_weather(clear)")


func _check_vegetation(terrain: Node3D, expect: Dictionary) -> void:
	var wanted := int(expect.get("colliders", 0))
	var body := terrain.get_node_or_null("Vegetation/Collision") as StaticBody3D
	if wanted == 0:
		_expect(body == null, "vegetation collision without trunks or rocks")
		return
	_expect(body != null and body.get_shape_owners().size() == wanted, "vegetation has %d colliders, expected %d" % [body.get_shape_owners().size() if body else 0, wanted])


func _check_deform(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	data.terrain_changed.connect(func(rect: Rect2i) -> void: changed_rects.append(rect))
	var point := _at(terrain, expect["deform"])
	var before: float = data.get_height(point)
	data.deform(point, float(expect["deform"]["radius"]), float(expect["deform"]["amount"]))
	data.commit_edits()
	var after: float = data.get_height(point)
	_expect(absf(after - before - float(expect["deform"]["amount"])) < HEIGHT_TOLERANCE, "deform moved the ground by %.3f" % (after - before))
	_expect(not changed_rects.is_empty(), "terrain_changed was not emitted")
	await get_tree().physics_frame
	await get_tree().physics_frame
	var hit := _ray(point)
	_expect(not hit.is_empty() and absf(hit["position"].y - after) < HEIGHT_TOLERANCE, "collision did not follow the edit (%s vs %.3f)" % [hit.get("position"), after])
	var cell: Vector2i = data.get_cell(point)
	if expect.has("regions"):
		var top := _region_top(terrain, cell)
		_expect(absf(top - after) < HEIGHT_TOLERANCE, "region LOD0 did not follow the edit (%.3f vs %.3f)" % [top, after])
		return
	var mesh := _mesh_instance(terrain, expect)
	var vertices: PackedVector3Array = mesh.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
	var vertex := mesh.to_global(vertices[cell.y * int(data.side) + cell.x])
	_expect(absf(vertex.y - after) < HEIGHT_TOLERANCE, "mesh did not follow the edit (%.3f vs %.3f)" % [vertex.y, after])


func _mesh_instance(terrain: Node3D, expect: Dictionary) -> MeshInstance3D:
	return terrain.get_node(expect["mesh"]).find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D


func _check_paint(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	var point := _at(terrain, expect["paint"])
	data.paint_material(point, 4.0, int(expect["paint"]["slot"]))
	data.commit_edits()
	_expect(data.get_material(point) == expect["paint"]["name"], "paint_material left %s" % data.get_material(point))
	var splat := (terrain.get_node(expect["mesh"]).get("material")) as ShaderMaterial
	if expect.has("control_texels"):
		var array: Variant = splat.get_shader_parameter("control_maps")
		_expect(array is Texture2DArray and not array is CompressedTexture2DArray, "control map array was not replaced by an editable Texture2DArray")
		return
	_expect(splat.get_shader_parameter("control_map_0") is ImageTexture, "control map was not replaced by an editable texture")


func _check_hole(terrain: Node3D, expect: Dictionary) -> void:
	var data := terrain.get_node("TerrainData")
	var point := _at(terrain, expect["hole"])
	var radius := float(expect["hole"]["radius"])
	data.set_hole(point, radius, true)
	data.commit_edits()
	await get_tree().physics_frame
	await get_tree().physics_frame
	_expect(data.is_hole(point), "set_hole did not cut")
	_expect(_ray(point).is_empty(), "collision remains inside a new hole")
	_expect(_ground_shape(terrain, point, expect) is ConcavePolygonShape3D, "holes need a trimesh collision")
	data.set_hole(point, radius, false)
	data.commit_edits()
	await get_tree().physics_frame
	await get_tree().physics_frame
	_expect(not data.is_hole(point), "set_hole(false) did not fill")
	_expect(not _ray(point).is_empty(), "filled hole has no collision")
	_expect(_ground_shape(terrain, point, expect) is HeightMapShape3D, "a terrain without holes should use its HeightMapShape3D again")


## The collision shape under a point: expect.collision (default Ground/Shape; an editable add-on terrain has
## Terrain/TerrainBody/Shape), or the collision chunk of the region holding it.
func _ground_shape(terrain: Node3D, point: Vector3, expect: Dictionary) -> Shape3D:
	if not expect.has("regions"):
		return (terrain.get_node(str(expect.get("collision", "Ground/Shape"))) as CollisionShape3D).shape
	var loader := terrain.get_node("Terrain")
	var local: Vector3 = loader.to_local(point)
	var count := int(loader.count)
	var coords := Vector2i(clampi(floori((local.x / loader.span + 0.5) * count), 0, count - 1), clampi(floori((local.z / loader.span + 0.5) * count), 0, count - 1))
	var region := loader.loaded.get(coords) as Node3D
	return (region.get_node("Ground/Shape") as CollisionShape3D).shape if region else null


# ---------- region-tiled terrain ----------

## The scene as the project runs it: its own camera and loader settings must load regions with ground collision at
## the map centre. It is freed again before the other checks (its navigation does not bake meanwhile).
func _check_main_view(expect: Dictionary) -> void:
	var view: Node = (load(expect["scene"]) as PackedScene).instantiate()
	var navigation := view.get_node_or_null(str(expect["terrain"]) + "/Navigation")
	if navigation:
		navigation.set("bake_on_ready", false)
	add_child(view)
	await get_tree().physics_frame
	await get_tree().physics_frame
	var terrain := view.get_node(expect["terrain"]) as Node3D
	var loader := terrain.get_node("Terrain")
	_expect(loader.loaded.size() > 0, "the main scene loaded no terrain region")
	_expect(not _ground_ray(terrain, terrain.to_global(Vector3.ZERO)).is_empty(), "the main scene has no ground collision at the map centre")
	remove_child(view)
	view.free()
	await get_tree().physics_frame


## Loads every region at start, or (stream {from, to}) lets the loader follow a StreamTarget node placed at `from`.
func _prepare_regions(main: Node, loader: Node, stream: Dictionary) -> void:
	if stream.is_empty():
		loader.set("load_all", true)
		return
	loader.set("load_all", false)
	var target := Node3D.new()
	target.name = "StreamTarget"
	target.position = Vector3(float(stream["from"]["x"]), 0.0, float(stream["from"]["z"]))
	main.add_child(target)
	loader.set("target_path", loader.get_path_to(target))


## True when exactly the regions the loader should hold around the target are loaded (none pending).
func _streamed(loader: Node, target: Node3D) -> bool:
	var manifest: Dictionary = loader.get("_manifest")
	var local: Vector3 = (loader as Node3D).to_local(target.global_position)
	for coords in (loader.get("_entries") as Dictionary).keys():
		var distance := Vector2(local.x, local.z).distance_to(loader.call("_centre", coords))
		if distance <= float(manifest["loadRadius"]) and not loader.loaded.has(coords):
			return false
		if distance > float(manifest["unloadRadius"]) and loader.loaded.has(coords):
			return false
	return (loader.get("_pending") as Dictionary).is_empty()


## The loader streams regions on worker threads as its target moves, then loads every region for the other checks.
func _check_streaming(main: Node, terrain: Node3D, stream: Dictionary) -> void:
	var loader := terrain.get_node("Terrain")
	var target := main.get_node("StreamTarget") as Node3D
	var first: int = loader.loaded.size()
	_expect(first > 0 and first < int(loader.region_count()), "the first streaming pass loaded %d regions" % first)
	_expect(_streamed(loader, target), "the regions around the start were not loaded")
	var start: Array = loader.loaded.keys()
	target.position = Vector3(float(stream["to"]["x"]), 0.0, float(stream["to"]["z"]))
	for i in 900:
		await get_tree().process_frame
		if _streamed(loader, target):
			break
	_expect(_streamed(loader, target), "streaming did not follow the target (%d regions loaded)" % loader.loaded.size())
	_expect(start.any(func(coords: Vector2i) -> bool: return not loader.loaded.has(coords)), "no region was freed behind the target")
	_check_far_cover(loader)
	loader.set("load_all", true)
	loader.load_all_regions()

## Top (ground, not skirt) vertex heights of a mesh by rounded local position (centimetres).
func _tops(mesh: MeshInstance3D) -> Dictionary:
	var out := {}
	if mesh == null or mesh.mesh == null or mesh.mesh.get_surface_count() == 0:
		return out
	var vertices: PackedVector3Array = mesh.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
	for v in vertices:
		var key := Vector2i(roundi(v.x * 100.0), roundi(v.z * 100.0))
		out[key] = maxf(float(out.get(key, -INF)), v.y)
	return out


func _check_regions(terrain: Node3D, regions: Dictionary) -> void:
	var loader := terrain.get_node("Terrain")
	var count := int(regions["count"])
	var cells := int(regions["cells"])
	_expect(loader.region_count() == count * count and loader.loaded.size() == count * count, "%d of %d regions loaded" % [loader.loaded.size(), count * count])
	var far := loader.get_node("Far").find_children("Far_*", "MeshInstance3D", true, false)
	_expect(far.size() == count * count, "%d far meshes, expected %d" % [far.size(), count * count])
	for node in far:
		var mesh := node as MeshInstance3D
		_expect(mesh.visibility_range_begin > 0.0 and mesh.material_override is ShaderMaterial, "far mesh %s is not styled" % mesh.name)
	var tops := {}
	for coords in loader.loaded.keys():
		var region := loader.loaded[coords] as Node3D
		var lod0 := region.find_child("LOD0", true, false) as MeshInstance3D
		var lod1 := region.find_child("LOD1", true, false) as MeshInstance3D
		_expect(lod0 != null and lod1 != null, "region %s lacks LOD0 or LOD1" % coords)
		if lod0 == null or lod1 == null:
			continue
		_expect(lod0.material_override is ShaderMaterial and lod1.visibility_range_begin > 0.0 and is_equal_approx(lod1.visibility_range_begin, lod0.visibility_range_end), "region %s levels are not styled" % coords)
		tops[coords] = _tops(lod0)
		# The importer drops vertices no triangle uses, so regions cut by holes have fewer.
		if not bool(loader.get("_entries")[coords].get("holes", false)):
			_expect(tops[coords].size() == (cells + 1) * (cells + 1), "region %s LOD0 has %d ground vertices" % [coords, tops[coords].size()])
			_expect(_tops(lod1).size() == ((cells >> 1) + 1) * ((cells >> 1) + 1), "region %s LOD1 has the wrong resolution" % coords)
		_expect(region.get_node("Ground/Shape") is CollisionShape3D, "region %s has no collision chunk" % coords)
	_check_seams(tops, count, cells)
	for point in regions.get("ground", []):
		var at := _at(terrain, point)
		var hit := _ground_ray(terrain, at)
		_expect(not hit.is_empty() and absf(hit["position"].y - terrain.to_global(Vector3(0.0, float(point["y"]), 0.0)).y) < HEIGHT_TOLERANCE,
			"region collision at %s is %s, expected %.3f" % [at, hit.get("position"), float(point["y"])])
	for point in regions.get("holes", []):
		_expect(_ground_ray(terrain, _at(terrain, point)).is_empty(), "region collision inside the hole at %s" % point)


## A downward ray that ignores the vegetation colliders (trunks and rocks), so it reports the ground.
func _ground_ray(terrain: Node3D, origin: Vector3) -> Dictionary:
	var query := PhysicsRayQueryParameters3D.create(origin + Vector3.UP * 900.0, origin + Vector3.DOWN * 900.0)
	var plants := terrain.get_node_or_null("Vegetation/Collision") as CollisionObject3D
	if plants:
		query.exclude = [plants.get_rid()]
	return get_viewport().world_3d.direct_space_state.intersect_ray(query)


## Neighbouring LOD0 meshes share every vertex of their common edge at exactly the same height.
func _check_seams(tops: Dictionary, count: int, cells: int) -> void:
	for coords in tops.keys():
		for step in [Vector2i(1, 0), Vector2i(0, 1)]:
			var other: Vector2i = coords + step
			if not tops.has(other):
				continue
			var a: Dictionary = tops[coords]
			var b: Dictionary = tops[other]
			var shared := 0
			for key in a.keys():
				if b.has(key):
					shared += 1
					_expect(absf(float(a[key]) - float(b[key])) < SEAM_TOLERANCE, "seam between %s and %s at %s" % [coords, other, key])
			_expect(shared == cells + 1, "regions %s and %s share %d edge vertices, expected %d" % [coords, other, shared, cells + 1])


## Region coordinates of a far mesh named Far_X_Z.
func _far_coords(mesh: Node) -> Vector2i:
	var parts := String(mesh.name).split("_")
	return Vector2i(int(parts[1]), int(parts[2]))


## While streaming, a far mesh shows from the camera out exactly when its region's near scene is not loaded.
func _check_far_cover(loader: Node) -> void:
	for node in loader.get_node("Far").find_children("Far_*", "MeshInstance3D", true, false):
		var coords := _far_coords(node)
		var near_shown := (node as MeshInstance3D).visibility_range_begin > 0.0
		_expect(near_shown == loader.loaded.has(coords), "far mesh of region %s starts at %.1f m while the region is %s" % [coords, (node as MeshInstance3D).visibility_range_begin, "loaded" if loader.loaded.has(coords) else "not loaded"])


## Height (normalised) of point i along edge e (0 top, 1 bottom, 2 left, 3 right) of a region.
func _edge_height(loader: Node, heights: PackedFloat32Array, coords: Vector2i, e: int, i: int) -> float:
	var cells := int(loader.cells)
	var side := int(loader.side)
	var x := coords.x * cells + (i if e < 2 else (0 if e == 2 else cells))
	var z := coords.y * cells + (i if e >= 2 else (0 if e == 0 else cells))
	return heights[z * side + x]


## Largest gap (metres) between a region's full-resolution edges and the straight edge segments of LOD1 and LOD2.
func _edge_gap(loader: Node, heights: PackedFloat32Array, coords: Vector2i) -> float:
	var cells := int(loader.cells)
	var worst := 0.0
	for step: int in [2, 4]:
		for e in 4:
			for k in cells + 1:
				var a := floori(float(k) / step) * step
				var b := mini(cells, a + step)
				var t := float(k - a) / float(b - a) if b > a else 0.0
				var line := lerpf(_edge_height(loader, heights, coords, e, a), _edge_height(loader, heights, coords, e, b), t)
				worst = maxf(worst, absf(_edge_height(loader, heights, coords, e, k) - line))
	return worst * float(loader.relief)


## Raises one border sample: the regions on both sides must hang skirts at least twice the new gap, in every level.
func _check_edge_skirts(terrain: Node3D, edge: Dictionary) -> void:
	var loader := terrain.get_node("Terrain")
	var data := terrain.get_node("TerrainData")
	var point := _at(terrain, edge)
	var cell: Vector2i = data.get_cell(point)
	var touched: Array[Vector2i] = []
	for coords in (loader.get("_entries") as Dictionary).keys():
		if loader.region_rect(coords).has_point(cell):
			touched.append(coords)
	_expect(touched.size() == 2, "the edge point %s lies in %d regions, expected a border of two" % [cell, touched.size()])
	var before := {}
	for coords in touched:
		before[coords] = float(loader.get("_entries")[coords]["skirt"])
	data.set_height(point, data.get_height(point) + float(edge["amount"]))
	data.commit_edits()
	var heights: PackedFloat32Array = data.get("heights")
	for coords in touched:
		var skirt := float(loader.get("_entries")[coords]["skirt"])
		var gap := _edge_gap(loader, heights, coords)
		_expect(float(before[coords]) < 2.0 * gap, "the edit at %s should need a deeper skirt in region %s (%.3f m before, gap %.3f m)" % [cell, coords, before[coords], gap])
		_expect(skirt >= 2.0 * gap, "region %s skirt %.3f m does not cover twice its new level gap %.3f m" % [coords, skirt, gap])
		var region := loader.loaded[coords] as Node3D
		var levels: Array[MeshInstance3D] = [region.find_child("LOD0", true, false) as MeshInstance3D, region.find_child("LOD1", true, false) as MeshInstance3D,
			loader.get_node("Far").find_child("Far_%d_%d" % [coords.x, coords.y], true, false) as MeshInstance3D]
		for level in levels.size():
			# Rebuilt levels list the grid (row x row) first, then the skirt of the top edge from its first vertex.
			var row := floori(float(loader.cells) / [1, 2, 4][level]) + 1
			var vertices: PackedVector3Array = levels[level].mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
			var hang := vertices[0].y - vertices[row * row].y
			_expect(absf(hang - skirt) < 0.001, "region %s level %d hangs its skirt %.3f m, expected %.3f m" % [coords, level, hang, skirt])


## Global height of the loaded LOD0 ground vertex at a mesh-grid cell.
func _region_top(terrain: Node3D, cell: Vector2i) -> float:
	var loader := terrain.get_node("Terrain")
	var side := int(loader.side)
	var span := float(loader.span)
	var key := Vector2i(roundi((float(cell.x) / (side - 1) - 0.5) * span * 100.0), roundi((float(cell.y) / (side - 1) - 0.5) * span * 100.0))
	for region in loader.loaded.values():
		var top := _tops((region as Node3D).find_child("LOD0", true, false) as MeshInstance3D)
		if top.has(key):
			return (loader as Node3D).to_global(Vector3(0.0, float(top[key]), 0.0)).y
	return NAN


## The imported control map array keeps every weight exactly (lossless, no mipmaps, no colour conversion).
func _check_control_texels(terrain: Node3D, expect: Dictionary) -> void:
	var splat := (terrain.get_node(expect["mesh"]).get("material")) as ShaderMaterial
	var array: TextureLayered = null
	if splat:
		array = splat.get_shader_parameter("control_maps") as TextureLayered
	_expect(array != null and array.get_layers() == int(expect["control_layers"]), "control map array has %d layers" % (array.get_layers() if array else -1))
	if array == null:
		return
	var layers := _imported_layers(array.resource_path)
	_expect(layers.size() == int(expect["control_layers"]), "the imported control array file holds %d layers" % layers.size())
	for texel in expect["control_texels"]:
		var layer := int(texel["layer"])
		if layer >= layers.size():
			continue
		var color := layers[layer].get_pixel(int(texel["x"]), int(texel["z"]))
		var wanted: Array = texel["rgba"]
		var got := [roundi(color.r * 255.0), roundi(color.g * 255.0), roundi(color.b * 255.0), roundi(color.a * 255.0)]
		_expect(got == [int(wanted[0]), int(wanted[1]), int(wanted[2]), int(wanted[3])], "control texel %s is %s" % [texel, got])


## The layers of an imported texture array, decoded on the CPU from the WebP (or PNG) blocks of its .ctexarray file:
## the dummy renderer of --headless keeps no texture data to read back through get_layer_data.
func _imported_layers(source: String) -> Array[Image]:
	var layers: Array[Image] = []
	var config := ConfigFile.new()
	if config.load(source + ".import") != OK:
		return layers
	var bytes := FileAccess.get_file_as_bytes(str(config.get_value("remap", "path", "")))
	var at := 0
	while at + 12 <= bytes.size():
		var image := Image.new()
		if bytes.slice(at, at + 4).get_string_from_ascii() == "RIFF" and bytes.slice(at + 8, at + 12).get_string_from_ascii() == "WEBP":
			var size := bytes.decode_u32(at + 4) + 8
			if image.load_webp_from_buffer(bytes.slice(at, at + size)) == OK:
				layers.append(image)
			at += size
		elif bytes[at] == 0x89 and bytes.slice(at + 1, at + 4).get_string_from_ascii() == "PNG":
			var end := bytes.find(0x49, at)
			while end >= 0 and bytes.slice(end, end + 4).get_string_from_ascii() != "IEND":
				end = bytes.find(0x49, end + 1)
			if end < 0:
				break
			if image.load_png_from_buffer(bytes.slice(at, end + 8)) == OK:
				layers.append(image)
			at = end + 8
		else:
			at += 1
	return layers


## Detail levels (internal children named LOD<n>) of each vegetation MultiMesh: trees are culled beyond their last
## level, far levels cast no shadows when far_shadows is false, a GLB asset brings its own levels, a sprite is a quad,
## and with shadow_proxy a ShadowProxy of the lowest level casts the shadows instead of the visible levels.
func _check_levels(terrain: Node3D, levels: Dictionary) -> void:
	var assets: Dictionary = levels.get("asset_levels", {})
	var proxies_wanted := bool(levels.get("shadow_proxy", false))
	var impostors_wanted := bool(levels.get("impostor", false))
	var seen := {"tree": false, "sprite": not bool(levels.get("sprite", false)), "shadow proxy": not proxies_wanted, "shadow impostor": not impostors_wanted}
	for kind in assets:
		seen["%s asset" % kind] = false
	for child in terrain.get_node("Vegetation").get_children():
		var source := child as MultiMeshInstance3D
		if source == null:
			continue
		var built: Array[MultiMeshInstance3D] = []
		var proxies: Array[MultiMeshInstance3D] = []
		var impostors: Array[MultiMeshInstance3D] = []
		for node in source.get_children(true):
			if not node.has_meta(LEVEL_META):
				continue
			if int(node.get_meta(LEVEL_META)) == IMPOSTOR_LEVEL:
				impostors.append(node as MultiMeshInstance3D)
			elif int(node.get_meta(LEVEL_META)) < 0:
				proxies.append(node as MultiMeshInstance3D)
			else:
				built.append(node as MultiMeshInstance3D)
		_check_impostors(source, built, impostors, impostors_wanted and bool(levels["far_shadows"]))
		if not impostors.is_empty():
			seen["shadow impostor"] = true
		if bool(levels.get("asset_lods", false)) and source.has_meta("asset"):
			_check_asset_lods(source, built)
		for level in built:
			_expect(level.visibility_range_end > 0.0 and level.multimesh.instance_count == source.multimesh.instance_count, "%s/%s is never culled or lost instances" % [source.name, level.name])
			if not bool(levels["far_shadows"]) and int(level.get_meta(LEVEL_META)) > 0:
				_expect(level.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF, "%s/%s casts shadows" % [source.name, level.name])
		_check_proxies(source, built, proxies, proxies_wanted)
		if not proxies.is_empty():
			seen["shadow proxy"] = true
		if source.has_meta("asset"):
			var kind := str(source.get_meta("kind"))
			seen["%s asset" % kind] = true
			_expect(assets.has(kind), "unexpected %s asset" % kind)
			_check_asset_levels(source, built, int(assets.get(kind, 1)))
		elif source.multimesh.mesh is QuadMesh:
			seen["sprite"] = true
			var material := (source.multimesh.mesh as QuadMesh).material as StandardMaterial3D
			_expect(material != null and material.albedo_texture != null and material.billboard_mode == BaseMaterial3D.BILLBOARD_FIXED_Y, "sprite plant has no billboard texture")
			_expect(source.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF and source.visibility_range_end > 0.0, "sprite plant casts shadows or is never culled")
		elif ["conifer", "broadleaf", "trunk"].has(str(source.get_meta("kind"))):
			seen["tree"] = true
			_expect(source.visibility_range_end > 0.0, "%s level 0 is never culled" % source.name)
			_expect(built.size() == (1 if str(source.get_meta("kind")) == "trunk" else 2), "%s has %d lower levels" % [source.name, built.size()])
	for key in seen:
		_expect(seen[key], "no %s vegetation found" % key)


func _check_asset_levels(source: MultiMeshInstance3D, nodes: Array[MultiMeshInstance3D], wanted: int) -> void:
	# One node per level (the first mesh node of a multi-node level).
	var built: Array[MultiMeshInstance3D] = []
	for node in nodes:
		if not node.has_meta(PART_META):
			built.append(node)
	_expect(source.multimesh.mesh == null, "%s keeps a stand-in mesh next to its asset" % source.name)
	_expect(built.size() >= wanted, "%s has %d asset levels, expected %d" % [source.name, built.size(), wanted])
	if built.size() >= 2:
		var near := built[0].multimesh.mesh as ArrayMesh
		var far := built[1].multimesh.mesh as ArrayMesh
		_expect(near != null and far != null and near != far and near.get_faces().size() > far.get_faces().size(), "%s LOD0 and LOD1 are not the GLB's own levels" % source.name)
		_expect(built[0].visibility_range_begin == 0.0 and built[1].visibility_range_begin > 0.0, "%s levels do not hand over by distance" % source.name)
		# Every level stays visible over a real distance band; LOD0 must not run almost to the cut-off.
		var last := built[built.size() - 1].visibility_range_end
		_expect(built[0].visibility_range_end <= 0.5 * last, "%s LOD0 reaches %.1f m of %.1f m, so its lower levels are hardly seen" % [source.name, built[0].visibility_range_end, last])
		for level in built:
			var band := level.visibility_range_end - level.visibility_range_begin
			_expect(band >= MIN_LEVEL_BAND, "%s/%s is visible over %.1f m only" % [source.name, level.name, band])


## With shadow proxies a plant with two or more distinct meshes has one ShadowProxy: shadow-only, the lowest-detail
## mesh, from 0 m; its visible levels (and its own level-0 mesh) cast no shadows. Otherwise there is no proxy.
func _check_proxies(source: MultiMeshInstance3D, built: Array[MultiMeshInstance3D], proxies: Array[MultiMeshInstance3D], wanted: bool) -> void:
	var meshes := {}
	if source.multimesh.mesh != null:
		meshes[source.multimesh.mesh] = true
	for level in built:
		meshes[level.multimesh.mesh] = true
	var expected := 1 if wanted and meshes.size() >= 2 else 0
	_expect(proxies.size() == expected, "%s has %d shadow proxies, expected %d" % [source.name, proxies.size(), expected])
	if proxies.size() != 1 or built.is_empty():
		return
	var proxy := proxies[0]
	_expect(proxy.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY, "%s shadow proxy is not shadow-only" % source.name)
	_expect(proxy.multimesh.mesh == built[built.size() - 1].multimesh.mesh, "%s shadow proxy is not the lowest detail level" % source.name)
	_expect(proxy.visibility_range_begin == 0.0 and proxy.visibility_range_end > 0.0, "%s shadow proxy does not start at the camera or is never culled" % source.name)
	_expect(proxy.multimesh.instance_count == source.multimesh.instance_count, "%s shadow proxy lost instances" % source.name)
	for level in built:
		_expect(level.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF, "%s/%s casts its own shadow next to the proxy" % [source.name, level.name])
	_expect(source.multimesh.mesh == null or source.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF, "%s level 0 casts its own shadow next to the proxy" % source.name)


# ---------- shadow impostors and imported mesh LODs ----------

## With impostors a plant with two or more detail levels has one ShadowImpostor: shadow-only, a 12-triangle spindle,
## from the end of level 0 to the last level's end; level 0 keeps its shadow and the farther levels cast none.
func _check_impostors(source: MultiMeshInstance3D, built: Array[MultiMeshInstance3D], impostors: Array[MultiMeshInstance3D], wanted: bool) -> void:
	var level_count := (1 if source.multimesh.mesh != null else 0)
	var last_end := source.visibility_range_end
	var first_end := source.visibility_range_end if source.multimesh.mesh != null else INF
	for level in built:
		if not level.has_meta(PART_META):
			level_count += 1
		last_end = maxf(last_end, level.visibility_range_end)
		if int(level.get_meta(LEVEL_META)) == 0:
			first_end = minf(first_end, level.visibility_range_end)
	var expected := 1 if wanted and level_count >= 2 else 0
	_expect(impostors.size() == expected, "%s has %d shadow impostors, expected %d" % [source.name, impostors.size(), expected])
	if impostors.size() != 1:
		return
	var impostor := impostors[0]
	_expect(impostor.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY, "%s impostor is not shadow-only" % source.name)
	_expect(impostor.multimesh.instance_count == source.multimesh.instance_count, "%s impostor lost instances" % source.name)
	_expect(impostor.multimesh.mesh.get_faces().size() == IMPOSTOR_TRIANGLES * 3, "%s impostor is not the low-poly spindle" % source.name)
	_expect(is_equal_approx(impostor.visibility_range_begin, first_end) and is_equal_approx(impostor.visibility_range_end, last_end),
		"%s impostor covers %.1f-%.1f m, expected %.1f-%.1f m" % [source.name, impostor.visibility_range_begin, impostor.visibility_range_end, first_end, last_end])
	for level in built:
		var near := int(level.get_meta(LEVEL_META)) == 0
		var shadow := GeometryInstance3D.SHADOW_CASTING_SETTING_ON if near else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_expect(level.cast_shadow == shadow, "%s/%s casts the wrong shadow next to the impostor" % [source.name, level.name])
	_expect(source.multimesh.mesh == null or source.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_ON, "%s level 0 lost its shadow" % source.name)


## A GLB asset's levels use the imported meshes unchanged, so they keep the LODs Godot generated on import.
func _check_asset_lods(source: MultiMeshInstance3D, built: Array[MultiMeshInstance3D]) -> void:
	for level in built:
		var mesh := level.multimesh.mesh
		var lods: Array = RenderingServer.mesh_get_surface(mesh.get_rid(), 0).get("lods", []) if mesh else []
		_expect(not lods.is_empty(), "%s/%s lost the automatic mesh LODs of its GLB" % [source.name, level.name])


# ---------- tiled navigation (navigation_tiles.gd) ----------

## Every loaded region gets a baked tile that ends on the region edges; paths cross tiles; a tile leaves with its
## region and comes back with it; an edit bakes only the tiles around it again.
func _check_navigation_tiles(terrain: Node3D, tiles: Node, expect: Dictionary) -> void:
	var loader := terrain.get_node("Terrain")
	_expect(await _tiles_ready(loader, tiles), "%d navigation tiles for %d loaded regions" % [tiles.tile_count(), loader.loaded.size()])
	_check_tile_bounds(loader, tiles)
	var map := (tiles as Node3D).get_world_3d().navigation_map
	_expect(not (await _path(terrain, map, expect["nav"]["from"], expect["nav"]["to"])).is_empty(), "no navigation path from %s to %s" % [expect["nav"]["from"], expect["nav"]["to"]])
	if expect.has("nav_tiles"):
		var cross: Dictionary = expect["nav_tiles"]
		_expect(not (await _path(terrain, map, cross["from"], cross["to"])).is_empty(), "no navigation path across the tiles from %s to %s" % [cross["from"], cross["to"]])
	var coords: Vector2i = loader.loaded.keys()[0]
	loader.unload_region(coords)
	_expect(not tiles.tiles.has(coords), "the tile of an unloaded region stayed")
	loader.load_region(coords)
	_expect(await _tiles_ready(loader, tiles) and tiles.tiles.has(coords), "a region loaded again got no navigation tile")
	await _check_tile_rebake(terrain, loader, tiles, expect["nav"]["from"])


func _tiles_ready(loader: Node, tiles: Node) -> bool:
	for i in NAV_FRAMES:
		if int(tiles.tile_count()) == loader.loaded.size() and not tiles.is_baking():
			for k in 3:
				await get_tree().physics_frame
			return true
		await get_tree().physics_frame
	return false


## Each tile's polygons lie inside its region (border_size cuts the border it baked with); a tile all under the sea
## has none, but the land tiles together have plenty.
func _check_tile_bounds(loader: Node, tiles: Node) -> void:
	var size: float = loader.span / int(loader.count)
	var polygons := 0
	for coords in tiles.tiles.keys():
		var mesh: NavigationMesh = (tiles.tiles[coords] as NavigationRegion3D).navigation_mesh
		var x0: float = -loader.span / 2.0 + coords.x * size
		var z0: float = -loader.span / 2.0 + coords.y * size
		var slack := mesh.cell_size + 0.01
		var inside := true
		for v in mesh.get_vertices():
			inside = inside and v.x >= x0 - slack and v.x <= x0 + size + slack and v.z >= z0 - slack and v.z <= z0 + size + slack
		_expect(inside, "navigation tile %s reaches outside its region" % coords)
		polygons += mesh.get_polygon_count()
	_expect(polygons > tiles.tiles.size(), "the navigation tiles baked only %d polygons" % polygons)


## A path between two map points, or an empty array when there is none that reaches its target.
func _path(terrain: Node3D, map: RID, from_point: Dictionary, to_point: Dictionary) -> PackedVector3Array:
	var data := terrain.get_node("TerrainData")
	var from := _at(terrain, from_point)
	var to := _at(terrain, to_point)
	from.y = data.get_height(from)
	to.y = data.get_height(to)
	# The map takes new tiles in on its own iterations: wait until both ends lie on the navigation mesh.
	for i in NAV_FRAMES:
		if _on_map(map, from) and _on_map(map, to):
			break
		await get_tree().physics_frame
	var path := NavigationServer3D.map_get_path(map, from, to, true)
	if path.size() < 2 or path[path.size() - 1].distance_to(NavigationServer3D.map_get_closest_point(map, to)) >= 1.5:
		printerr("Path from %s to %s: %s" % [from, to, path])
		return PackedVector3Array()
	return path


func _on_map(map: RID, point: Vector3) -> bool:
	var closest := NavigationServer3D.map_get_closest_point(map, point)
	return closest != Vector3.ZERO and Vector2(closest.x - point.x, closest.z - point.z).length() < 4.0


## A small deform bakes the tile under it (and at most its neighbours) again, not the whole map.
func _check_tile_rebake(terrain: Node3D, loader: Node, tiles: Node, point: Dictionary) -> void:
	var baked: Array[Vector2i] = []
	var record := func(coords: Vector2i) -> void: baked.append(coords)
	tiles.tile_baked.connect(record)
	var data := terrain.get_node("TerrainData")
	var at := _at(terrain, point)
	data.deform(at, 2.0, 0.25)
	data.commit_edits()
	for i in NAV_FRAMES:
		await get_tree().physics_frame
		if not baked.is_empty() and not tiles.is_baking():
			break
	tiles.tile_baked.disconnect(record)
	var local: Vector3 = loader.to_local(at)
	var count := int(loader.count)
	var home := Vector2i(clampi(floori((local.x / loader.span + 0.5) * count), 0, count - 1), clampi(floori((local.z / loader.span + 0.5) * count), 0, count - 1))
	_expect(baked.has(home), "the tile under an edit was not baked again")
	_expect(baked.all(func(c: Vector2i) -> bool: return absi(c.x - home.x) <= 1 and absi(c.y - home.y) <= 1), "an edit re-baked tiles far from it: %s" % [baked])
