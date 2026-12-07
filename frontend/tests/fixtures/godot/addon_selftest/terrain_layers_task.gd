@tool
extends RefCounted
## Self-test task "terrain_layers" (tests/e2e/terrain-addon-layers.spec.ts): the Terrain add-on's plant, tint, hole
## and region tools through viewport input in a headless editor, with undo, redo and saving the scene.
## `test` is the self-test EditorPlugin (plugin.gd): its _expect, _frames, _open, _plugin, _history, _stroke and
## _top_camera helpers drive the editor.


static func run(test: EditorPlugin, config: Dictionary) -> void:
	var root: Node = await test._open(str(config.get("scene", "res://main.tscn")))
	var terrain = root.get_node_or_null(str(config.get("terrain", "Terrain")))
	var plugin = test._plugin("spritebook_terrain/plugin.gd")
	var ready: bool = plugin != null and terrain != null and terrain.has_method("has_paint") and terrain.has_paint()
	test._expect(ready, "a painted terrain or the terrain plugin is missing")
	if not ready:
		return
	EditorInterface.get_selection().clear()
	EditorInterface.get_selection().add_node(terrain)
	EditorInterface.edit_node(terrain)
	await test._frames(2)
	var camera: Camera3D = test._top_camera(terrain)
	await test._frames(1)
	var centre := camera.get_viewport().get_visible_rect().size / 2.0
	_plants(test, plugin, terrain, camera, centre)
	_layers(test, plugin, terrain, camera, centre)
	_regions(test, plugin, terrain, camera, centre)
	test._expect(EditorInterface.save_scene() == OK, "saving the scene failed")
	await test._frames(2)
	var saved: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(terrain.data_path))
	test._expect(saved["format"] == "spritebook-terrain-4", "saved format %s, expected -4 with flowers" % saved["format"])
	test._expect(not terrain.is_dirty(), "the terrain is still dirty after saving the scene")
	camera.get_parent().queue_free()


static func _shown(terrain: Variant, part: String) -> int:
	var vegetation: Node = terrain.get_node_or_null("Vegetation")
	if vegetation == null:
		vegetation = terrain.get_parent().get_node_or_null("Vegetation")
	var count := 0
	for child in vegetation.get_children():
		if child is MultiMeshInstance3D and str(child.get_meta("kind", "")) == part:
			count += (child as MultiMeshInstance3D).multimesh.instance_count
	return count


## Flowers painted with a stroke show on the vegetation node; undo and redo take them away and back; erasing removes some.
static func _plants(test: EditorPlugin, plugin: Variant, terrain: Variant, camera: Camera3D, centre: Vector2) -> void:
	terrain.seed_plants(3)
	plugin.toolbar.set_tool("plants")
	plugin.toolbar.set_kind("flower")
	plugin.toolbar.set_density(10.0)
	plugin.toolbar.set_radius(4.0)
	plugin.toolbar.set_erase(false)
	test._stroke(plugin, camera, centre, centre + Vector2(10, 0))
	var flowers: int = terrain.plant_counts()[4]
	test._expect(flowers > 2 and _shown(terrain, "flower") == flowers, "plant stroke: %d flowers, %d shown" % [flowers, _shown(terrain, "flower")])
	test._history(terrain).undo()
	test._expect(terrain.plant_counts()[4] == 0 and _shown(terrain, "flower") == 0, "undo did not remove the flowers")
	test._history(terrain).redo()
	test._expect(terrain.plant_counts()[4] == flowers and _shown(terrain, "flower") == flowers, "redo did not bring the flowers back")
	plugin.toolbar.set_erase(true)
	plugin.toolbar.set_radius(1.0)
	test._stroke(plugin, camera, centre, centre)
	test._expect(terrain.plant_counts()[4] < flowers and terrain.plant_counts()[4] > 0, "erasing near the centre left %d of %d flowers" % [terrain.plant_counts()[4], flowers])
	test._history(terrain).undo()
	plugin.toolbar.set_erase(false)
	plugin.toolbar.set_radius(4.0)


static func _cell(terrain: Variant, plugin: Variant, camera: Camera3D, at: Vector2) -> int:
	var hit: Variant = plugin.pick(camera, at)
	var g: Vector2 = terrain.grid_point(hit) if hit != null else Vector2.ZERO
	return roundi(g.y) * terrain.side + roundi(g.x)


static func _layers(test: EditorPlugin, plugin: Variant, terrain: Variant, camera: Camera3D, centre: Vector2) -> void:
	var tinted := _cell(terrain, plugin, camera, centre)
	plugin.toolbar.set_tool("tint")
	plugin.toolbar.set_color(Color(0, 0, 1))
	plugin.toolbar.set_strength(1.0)
	test._stroke(plugin, camera, centre, centre)
	test._expect(terrain.tint[tinted * 4 + 3] > 150 and terrain.tint[tinted * 4 + 2] > 200, "tint stroke left %s" % terrain.tint.slice(tinted * 4, tinted * 4 + 4))
	var at := centre + Vector2(40, 0)
	var cut := _cell(terrain, plugin, camera, at)
	plugin.toolbar.set_tool("hole")
	plugin.toolbar.set_radius(2.0)
	test._stroke(plugin, camera, at, at)
	test._expect(terrain.holes[cut] == 1, "the hole tool did not cut sample %d" % cut)
	test._history(terrain).undo()
	test._expect(terrain.holes[cut] == 0, "undo did not fill the hole")
	test._history(terrain).redo()
	test._expect(terrain.holes[cut] == 1, "redo did not cut the hole again")


static func _regions(test: EditorPlugin, plugin: Variant, terrain: Variant, camera: Camera3D, centre: Vector2) -> void:
	plugin.toolbar.set_tool("region")
	plugin.toolbar.set_region_name("Pass")
	test._stroke(plugin, camera, centre - Vector2(30, 20), centre + Vector2(30, 20))
	test._expect(terrain.regions.size() == 1 and terrain.regions[0]["name"] == "Pass", "region drag gave %s" % [terrain.regions])
	if terrain.regions.is_empty():
		return
	var region: Dictionary = terrain.regions[0]
	test._expect(region["x1"] > region["x0"] and region["z1"] > region["z0"], "the region has no area: %s" % region)
	test._history(terrain).undo()
	test._expect(terrain.regions.is_empty(), "undo did not remove the region")
	test._history(terrain).redo()
	test._expect(terrain.regions.size() == 1, "redo did not add the region again")
	var id: String = terrain.regions[0]["id"]
	test._expect(plugin.edit_regions("rename", id, "Pass North") and terrain.regions[0]["name"] == "Pass North", "renaming the region failed")
	test._history(terrain).undo()
	test._expect(terrain.regions[0]["name"] == "Pass", "undo did not restore the region name")
	test._history(terrain).redo()
	test._expect(terrain.regions[0]["name"] == "Pass North", "redo did not rename the region again")
