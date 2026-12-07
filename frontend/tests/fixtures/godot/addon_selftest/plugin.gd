@tool
extends EditorPlugin
## Test-only plugin (tests/e2e/godot-addons.spec.ts, terrain-addon-layers.spec.ts): drives the SpriteBook add-ons
## inside a headless editor. res://selftest.json picks the task ("terrain", "terrain_layers" in
## terrain_layers_task.gd, "npc" or "building") and its expectations. The plugin prints
## "Add-on editor self-test: OK" or the failures and quits the editor with exit code 0 or 1.
## Add-on nodes and plugins are held in untyped variables because their scripts differ per task.

const VIEW_SIZE := 200
const TerrainLayersTask := preload("terrain_layers_task.gd")

var failures := PackedStringArray()


func _enter_tree() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _frames(count: int) -> void:
	for i in count:
		await get_tree().process_frame


func _run() -> void:
	if not FileAccess.file_exists("res://selftest.json"):
		return # the import pass loads plugins too; the test writes selftest.json only for the editor run
	await _frames(2)
	while EditorInterface.get_resource_filesystem().is_scanning():
		await get_tree().process_frame
	var config: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://selftest.json"))
	match str(config["task"]):
		"terrain": await _terrain(config)
		"terrain_layers": await TerrainLayersTask.run(self, config)
		"npc": await _npc(config)
		"building": await _building(config)
		_: _expect(false, "unknown task")
	if failures.is_empty():
		print("Add-on editor self-test: OK (%s)" % config["task"])
		get_tree().quit(0)
		return
	for failure in failures:
		printerr("Add-on editor self-test failure: " + failure)
	get_tree().quit(1)


## The enabled EditorPlugin whose script path ends with `suffix`.
func _plugin(suffix: String) -> Variant:
	for node in get_tree().root.find_children("*", "EditorPlugin", true, false):
		var script := node.get_script() as Script
		if script != null and script.resource_path.ends_with(suffix):
			return node
	return null


func _history(object: Object) -> UndoRedo:
	var manager := get_undo_redo()
	return manager.get_history_undo_redo(manager.get_object_history_id(object))


func _open(path: String) -> Node:
	EditorInterface.open_scene_from_path(path)
	await _frames(3)
	return EditorInterface.get_edited_scene_root()


# ---------- terrain: brush through _forward_3d_gui_input, undo, save ----------

func _mouse_button(position: Vector2, pressed: bool) -> InputEventMouseButton:
	var event := InputEventMouseButton.new()
	event.button_index = MOUSE_BUTTON_LEFT
	event.pressed = pressed
	event.position = position
	return event


func _mouse_motion(position: Vector2) -> InputEventMouseMotion:
	var event := InputEventMouseMotion.new()
	event.position = position
	event.button_mask = MOUSE_BUTTON_MASK_LEFT
	return event


func _stroke(plugin: Variant, camera: Camera3D, from: Vector2, to: Vector2) -> void:
	_expect(plugin._forward_3d_gui_input(camera, _mouse_button(from, true)) == AFTER_GUI_INPUT_STOP, "the brush did not take the mouse press")
	_expect(plugin._forward_3d_gui_input(camera, _mouse_motion(to)) == AFTER_GUI_INPUT_STOP, "the brush did not take the drag")
	_expect(plugin._forward_3d_gui_input(camera, _mouse_button(to, false)) == AFTER_GUI_INPUT_STOP, "the brush did not take the release")


func _top_camera(terrain: Variant) -> Camera3D:
	var view := SubViewport.new()
	view.size = Vector2i(VIEW_SIZE, VIEW_SIZE)
	view.own_world_3d = true
	var camera := Camera3D.new()
	view.add_child(camera)
	EditorInterface.get_base_control().add_child(view)
	camera.global_transform = Transform3D(Basis.looking_at(Vector3.DOWN, Vector3.FORWARD), terrain.to_global(Vector3(0.0, terrain.relief + 40.0, 0.0)))
	return camera


## The terrain task edits config.terrain (default "Terrain") in config.scene (default res://main.tscn).
func _terrain(config: Dictionary) -> void:
	var scene := str(config.get("scene", "res://main.tscn"))
	var root := await _open(scene)
	var terrain = root.get_node_or_null(str(config.get("terrain", "Terrain")))
	var plugin = _plugin("spritebook_terrain/plugin.gd")
	_expect(plugin != null and terrain != null and terrain.has_method("is_loaded") and terrain.is_loaded(), "terrain or terrain plugin missing")
	if plugin == null or terrain == null or not terrain.has_method("is_loaded") or not terrain.is_loaded():
		return
	_expect(plugin._handles(terrain), "the terrain plugin does not handle SpriteBookTerrain")
	EditorInterface.get_selection().clear()
	EditorInterface.get_selection().add_node(terrain)
	EditorInterface.edit_node(terrain)
	await _frames(2)
	_expect(plugin.toolbar.visible, "the brush toolbar is hidden while the terrain is selected")
	var camera := _top_camera(terrain)
	await _frames(1)
	var centre := Vector2(VIEW_SIZE / 2.0, VIEW_SIZE / 2.0)
	var grid: Vector2 = terrain.grid_point(terrain.to_global(Vector3.ZERO))
	var index: int = roundi(grid.y) * terrain.side + roundi(grid.x)
	var before: float = terrain.heights[index]
	plugin.toolbar.set_tool("raise")
	plugin.toolbar.set_radius(4.0)
	plugin.toolbar.set_strength(0.5)
	_expect(plugin._forward_3d_gui_input(camera, _mouse_motion(centre)) == AFTER_GUI_INPUT_PASS, "hovering consumed the input")
	_stroke(plugin, camera, centre, centre + Vector2(12.0, 0.0))
	var after: float = terrain.heights[index]
	_expect(after > before + 0.1 and terrain.is_dirty(), "raise brush: %.3f -> %.3f" % [before, after])
	var key := InputEventKey.new()
	key.keycode = KEY_BRACKETRIGHT
	key.pressed = true
	_expect(plugin._forward_3d_gui_input(camera, key) == AFTER_GUI_INPUT_STOP and is_equal_approx(plugin.toolbar.radius, 5.0), "] did not grow the brush")
	_history(terrain).undo()
	_expect(is_equal_approx(terrain.heights[index], before), "undo did not restore the height")
	_history(terrain).redo()
	_expect(is_equal_approx(terrain.heights[index], after), "redo did not reapply the stroke")
	await _terrain_paint_and_save(config, plugin, terrain, camera, centre, index, after)
	await _terrain_save_from_other_tab(plugin, terrain, camera, centre, index, scene)
	camera.get_parent().queue_free()


## Edits left in a scene tab that is no longer shown are still reported (quit, closing that tab) and Save All writes them.
func _terrain_save_from_other_tab(plugin: Variant, terrain: Variant, camera: Camera3D, centre: Vector2, index: int, scene: String) -> void:
	var height: float = terrain.heights[index]
	plugin.toolbar.set_tool("lower")
	_stroke(plugin, camera, centre, centre)
	var lowered: float = terrain.heights[index]
	_expect(lowered < height and terrain.is_dirty(), "lower brush: %.3f -> %.3f" % [height, lowered])
	var other := await _open("res://other.tscn")
	_expect(other != null and other.scene_file_path == "res://other.tscn" and not terrain.is_inside_tree(), "other.tscn did not replace main.tscn in the editor")
	_expect(plugin._get_unsaved_status("") != "", "terrain edits in a hidden scene tab are not reported on quit")
	_expect(plugin._get_unsaved_status(scene) != "", "closing %s does not report its terrain edits" % scene)
	_expect(plugin._get_unsaved_status("res://other.tscn") == "", "closing other.tscn reports the terrain edits of main.tscn")
	EditorInterface.save_all_scenes()
	await _frames(2)
	var saved: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(terrain.data_path))
	_expect(absf(float(saved["heights"][index]) - lowered) < 1e-5, "Save All from other.tscn saved height %s, expected %s" % [saved["heights"][index], lowered])
	_expect(not terrain.is_dirty() and plugin._get_unsaved_status("") == "", "terrain still dirty after Save All from another tab")


func _terrain_paint_and_save(config: Dictionary, plugin: Variant, terrain: Variant, camera: Camera3D, centre: Vector2, index: int, height: float) -> void:
	var slot: int = config["slot"]
	plugin.toolbar.set_tool("paint")
	plugin.toolbar.set_slot(slot)
	_stroke(plugin, camera, centre, centre)
	_expect(terrain.materials[index] == slot, "paint brush wrote slot %d, expected %d" % [terrain.materials[index], slot])
	_expect(plugin._get_unsaved_status("") != "", "unsaved terrain edits are not reported")
	_expect(EditorInterface.save_scene() == OK, "saving the scene failed")
	await _frames(2)
	var saved: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(terrain.data_path))
	_expect(absf(float(saved["heights"][index]) - height) < 1e-5, "saved height %s, expected %s" % [saved["heights"][index], height])
	_expect(Marshalls.base64_to_raw(saved["paint"]["material"])[index] == slot, "saved material slot differs")
	_expect(not terrain.is_dirty() and plugin._get_unsaved_status("") == "", "terrain still dirty after saving the scene")
	var control := Image.load_from_file(ProjectSettings.globalize_path(terrain.control_map_paths()[slot / 4]))
	var side: int = terrain.side
	var weight: float = control.get_pixel(index % side, index / side)[slot % 4]
	_expect(weight > 0.9, "control map weight of the painted slot is %.2f" % weight)


# ---------- NPC dock: scan, drag data, add to scene, autosave, undo ----------

func _npc(config: Dictionary) -> void:
	var root := await _open("res://main.tscn")
	var plugin = _plugin("spritebook_npc_library/plugin.gd")
	_expect(plugin != null and plugin.dock != null, "NPC dock missing")
	if plugin == null:
		return
	var dock = plugin.dock
	var scan: GDScript = load("res://addons/spritebook_npc_library/npc_scan.gd")
	dock.set_root("res://npcs")
	_expect(dock.entries.size() == int(config["count"]), "dock lists %d NPCs, expected %d" % [dock.entries.size(), config["count"]])
	for entry: Dictionary in dock.entries:
		_expect(entry["issues"].is_empty() and entry["scene_2d"] != "" and entry["scene_3d"] != "", "%s: %s" % [entry["id"], entry["issues"]])
	dock.set_dimension("auto")
	var first: Dictionary = dock.shown[0]
	_expect(dock.scene_for(first) == first["scene_3d"], "Auto did not pick the 3D scene in a 3D level")
	var flat := Node2D.new()
	_expect(scan.scene_for(first, "auto", flat) == first["scene_2d"], "Auto did not pick the 2D scene in a 2D level")
	flat.free()
	_expect(scan.thumbnail(first) != null, "no thumbnail for %s" % first["id"])
	var icon: Variant = first.get("thumbnail")
	_expect(icon != null, "the dock has no thumbnail for %s" % first["id"])
	dock.refresh()
	_expect(dock.shown[0].get("thumbnail") == icon, "a rescan decoded the unchanged sprite of %s again" % first["id"])
	var data: Dictionary = dock.drag_data_for(0)
	_expect(data.get("type") == "files" and Array(data.get("files", [])) == [first["scene_3d"]], "drag data is %s" % data)
	await _npc_place(dock, root, first)
	await _npc_drop(dock, root)
	await _npc_no_false_drops(dock, root)


func _npc_place(dock: Variant, root: Node, entry: Dictionary) -> void:
	dock.set_autosave(true)
	var placed = dock.add_to_scene(entry, Vector3(2.0, 0.0, 3.0))
	_expect(placed != null and placed.owner == root and placed.global_position.distance_to(Vector3(2.0, 0.0, 3.0)) < 0.001, "Add to scene did not place the NPC at (2, 0, 3)")
	if placed == null:
		return
	_expect(placed.scene_file_path == entry["scene_3d"], "placed %s" % placed.scene_file_path)
	var saved := FileAccess.get_file_as_string("res://main.tscn")
	_expect(saved.contains('[node name="%s" parent="." instance=' % placed.name), "the scene was not saved after placing")
	_history(root).undo()
	_expect(placed.get_parent() == null, "undo did not remove the placed NPC")
	_history(root).redo()
	_expect(placed.get_parent() == root, "redo did not put the NPC back")


## What the 3D viewport does with the dock's drag data on drop: instance the file under the scene root.
func _npc_drop(dock: Variant, root: Node) -> void:
	var data: Dictionary = dock.drag_data_for(1)
	var instance := (load(data["files"][0]) as PackedScene).instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	root.add_child(instance, true)
	instance.owner = root
	await _frames(2)
	_expect(dock.last_placed == instance, "the dock did not notice the dropped NPC")
	_expect(FileAccess.get_file_as_string("res://main.tscn").contains('[node name="%s" parent="."' % instance.name), "the scene was not saved after the drop")


## A cancelled drag, and scenes opened or shown while a drag is armed, must not count as drops (no autosave).
func _npc_no_false_drops(dock: Variant, root: Node) -> void:
	var placed: Node = dock.last_placed
	var data: Dictionary = dock.drag_data_for(0)
	var path: String = data["files"][0]
	dock.force_drag(data, null)
	dock.get_viewport().gui_cancel_drag()
	var late := (load(path) as PackedScene).instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	root.add_child(late, true)
	late.owner = root
	await _frames(2)
	_expect(dock.last_placed == placed, "a node added after a cancelled drag counted as a drop")
	root.remove_child(late)
	late.free()
	# A drag whose end the dock never sees: opening a scene that holds the NPC, then showing main.tscn again.
	_write_scene_with(path, "res://npc_other.tscn")
	dock.drag_data_for(0)
	await _open("res://npc_other.tscn")
	_expect(dock.last_placed == placed, "opening a scene that holds the dragged NPC counted as a drop")
	await _open("res://main.tscn")
	_expect(dock.last_placed == placed, "showing main.tscn again counted its NPCs as a drop")


## Writes a 3D scene holding one instance of the scene `npc`.
func _write_scene_with(npc: String, file: String) -> void:
	var scene_root := Node3D.new()
	scene_root.name = "Other"
	var instance := (load(npc) as PackedScene).instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	scene_root.add_child(instance)
	instance.owner = scene_root
	var packed := PackedScene.new()
	_expect(packed.pack(scene_root) == OK and ResourceSaver.save(packed, file) == OK, "could not write " + file)
	scene_root.free()


# ---------- building node: Inspector edits, recipe paste, undo, save ----------

func _building(config: Dictionary) -> void:
	var root := await _open("res://settlement.tscn")
	var plugin = _plugin("spritebook_building/plugin.gd")
	var building = root.get_node("Buildings").get_child(0)
	_expect(plugin != null and building != null and building.part_count > 0, "building or building plugin missing")
	if plugin == null or building == null:
		return
	_expect(plugin.inspector._can_handle(building), "the inspector plugin does not handle SpriteBookBuilding")
	var parts: int = building.part_count
	var floors: int = building.floors
	var manager := get_undo_redo()
	manager.create_action("floors")
	manager.add_do_property(building, "floors", floors + 1)
	manager.add_undo_property(building, "floors", floors)
	manager.commit_action()
	await _frames(2)
	_expect(building.part_count > parts, "an Inspector edit of floors did not rebuild (%d -> %d)" % [parts, building.part_count])
	_history(building).undo()
	await _frames(2)
	_expect(building.floors == floors and building.part_count == parts, "undo did not rebuild the original building")
	await _building_recipes(config, plugin, building)
	building.floors = floors + 1
	await _frames(2)
	_expect(EditorInterface.save_scene() == OK, "saving the settlement failed")
	var saved := FileAccess.get_file_as_string("res://settlement.tscn")
	_expect(saved.contains("floors = %d" % (floors + 1)), "the new floor count was not saved")
	_expect(not saved.contains('type="MeshInstance3D" parent="Buildings/'), "generated building meshes were saved into the scene")


func _building_recipes(config: Dictionary, plugin: Variant, building: Variant) -> void:
	var original: String = building.class_id
	_expect(plugin.inspector.paste_recipe(building, config["pasteRecipe"]) == plugin.inspector.text("pasted"), "pasting a web recipe failed")
	await _frames(2)
	_expect(building.class_id == config["pasteClass"] and building.part_count > 0, "pasted class is %s" % building.class_id)
	_history(building).undo()
	await _frames(2)
	_expect(building.class_id == original, "undo did not restore the class")
	var refused: String = plugin.inspector.paste_recipe(building, "not json")
	_expect(refused != plugin.inspector.text("pasted") and building.class_id == original, "invalid recipe text was accepted")
