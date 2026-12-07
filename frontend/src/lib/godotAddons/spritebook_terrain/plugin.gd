@tool
extends EditorPlugin
## SpriteBook Terrain: sculpt (raise, lower, smooth, flatten), paint material slots, tint, wetness and holes, paint
## and erase plants, and draw named regions on a SpriteBookTerrain node in the 3D viewport. Each stroke (or region
## edit) is one undo step; saving the scene writes the terrain data files.

const TerrainNode := preload("terrain_node.gd")
const Toolbar := preload("terrain_toolbar.gd")
const CURSOR_HEIGHT := 0.05

var toolbar: Toolbar
var _terrain: TerrainNode
var _stroke := {}
var _cursor: MeshInstance3D


func _enter_tree() -> void:
	toolbar = Toolbar.new()
	toolbar.visible = false
	toolbar.save_requested.connect(func() -> void: save_terrain(_terrain))
	toolbar.region_renamed.connect(func(id: String, label: String) -> void: edit_regions("rename", id, label))
	toolbar.region_removed.connect(func(id: String) -> void: edit_regions("remove", id, ""))
	add_control_to_container(CONTAINER_SPATIAL_EDITOR_MENU, toolbar)


func _exit_tree() -> void:
	end_stroke()
	_remove_cursor()
	remove_control_from_container(CONTAINER_SPATIAL_EDITOR_MENU, toolbar)
	toolbar.queue_free()
	toolbar = null


func _handles(object: Object) -> bool:
	return object is TerrainNode


func _edit(object: Object) -> void:
	end_stroke()
	_remove_cursor()
	_terrain = object as TerrainNode
	if _terrain != null:
		toolbar.set_slots(_terrain.slot_names if _terrain.has_paint() else PackedStringArray())
		toolbar.set_regions(_terrain.regions)


func _make_visible(visible: bool) -> void:
	toolbar.visible = visible
	if not visible:
		end_stroke()
		_remove_cursor()


func _forward_3d_gui_input(camera: Camera3D, event: InputEvent) -> int:
	if not _active():
		return AFTER_GUI_INPUT_PASS
	if event is InputEventKey:
		return _key(event as InputEventKey)
	if not event is InputEventMouse:
		return AFTER_GUI_INPUT_PASS
	var hit: Variant = pick(camera, (event as InputEventMouse).position)
	_show_cursor(hit)
	if event is InputEventMouseButton:
		return _button(event as InputEventMouseButton, hit)
	if event is InputEventMouseMotion and not _stroke.is_empty():
		if hit != null:
			_continue_stroke(_terrain.grid_point(hit))
		return AFTER_GUI_INPUT_STOP
	return AFTER_GUI_INPUT_PASS


func _active() -> bool:
	return _terrain != null and is_instance_valid(_terrain) and _terrain.is_inside_tree() and _terrain.is_loaded() \
		and toolbar.tool != "off"


## Global point on the terrain under a viewport position, or null.
func pick(camera: Camera3D, position: Vector2) -> Variant:
	return _terrain.ray_hit(camera.project_ray_origin(position), camera.project_ray_normal(position))


func _key(event: InputEventKey) -> int:
	if not event.pressed:
		return AFTER_GUI_INPUT_PASS
	if event.keycode == KEY_BRACKETLEFT or event.keycode == KEY_BRACKETRIGHT:
		toolbar.set_radius(toolbar.radius + (1.0 if event.keycode == KEY_BRACKETRIGHT else -1.0))
		return AFTER_GUI_INPUT_STOP
	return AFTER_GUI_INPUT_PASS


func _button(event: InputEventMouseButton, hit: Variant) -> int:
	if event.button_index != MOUSE_BUTTON_LEFT:
		return AFTER_GUI_INPUT_PASS
	if not event.pressed:
		if _stroke.is_empty():
			return AFTER_GUI_INPUT_PASS
		end_stroke()
		return AFTER_GUI_INPUT_STOP
	if hit == null:
		return AFTER_GUI_INPUT_PASS
	if event.ctrl_pressed and toolbar.tool == "flatten":
		var local := _terrain.to_local(hit)
		toolbar.set_target(_terrain.local_height(local.x, local.z) / maxf(_terrain.relief, 0.0001))
		return AFTER_GUI_INPUT_STOP
	begin_stroke(_terrain.grid_point(hit))
	return AFTER_GUI_INPUT_STOP


# ---------- strokes ----------

## Starts a stroke with one dab at grid point `at` using the toolbar settings.
func begin_stroke(at: Vector2) -> void:
	end_stroke()
	_stroke = {"before": _terrain.snapshot(), "last": at, "start": at, "terrain": _terrain, "tool": toolbar.tool}
	_dab(at, at, true)


func _continue_stroke(at: Vector2) -> void:
	_dab(_stroke["last"], at, false)
	_stroke["last"] = at


func _dab(from: Vector2, to: Vector2, first: bool) -> void:
	var terrain: TerrainNode = _stroke["terrain"]
	var tool: String = _stroke["tool"]
	if tool == "region":
		_stroke["corner"] = to
	elif tool == "paint":
		terrain.paint_stroke(from, to, toolbar.radius, toolbar.slot, first)
	elif tool == "plants":
		terrain.paint_plants_stroke(from, to, toolbar.radius, toolbar.kind, toolbar.density, toolbar.erase, first)
	elif tool == "tint" or tool == "wetness" or tool == "hole":
		terrain.paint_layer_stroke(from, to, tool, toolbar.radius, toolbar.strength, toolbar.color, toolbar.erase, first)
	else:
		terrain.sculpt_stroke(from, to, tool, toolbar.radius, toolbar.strength, toolbar.target, first)


## Finishes the current stroke (a region drag adds the region): rebuilds the collision, re-grounds what stands on
## the terrain and records one undo step.
func end_stroke() -> void:
	if _stroke.is_empty():
		return
	var terrain: TerrainNode = _stroke["terrain"]
	var before: Dictionary = _stroke["before"]
	var tool: String = _stroke["tool"]
	var stroke := _stroke
	_stroke = {}
	if not is_instance_valid(terrain):
		return
	if tool == "region":
		terrain.add_region(stroke["start"], stroke.get("corner", stroke["start"]), toolbar.region_name)
		toolbar.set_regions(terrain.regions)
	terrain.end_stroke()
	_record(terrain, tool, before)


## One undo step from `before` to the terrain's current state; none when nothing changed (a click with no effect,
## or a region drag without a name).
func _record(terrain: TerrainNode, tool: String, before: Dictionary) -> void:
	if TerrainNode.same_state(before, terrain.snapshot()):
		return
	var undo := get_undo_redo()
	undo.create_action("SpriteBook terrain: " + Toolbar.text(tool), UndoRedo.MERGE_DISABLE, terrain)
	undo.add_do_method(terrain, "restore", terrain.snapshot())
	undo.add_undo_method(terrain, "restore", before)
	undo.add_do_method(self, "_show_regions", terrain)
	undo.add_undo_method(self, "_show_regions", terrain)
	undo.commit_action(false)


func _show_regions(terrain: TerrainNode) -> void:
	if terrain == _terrain and toolbar != null:
		toolbar.set_regions(terrain.regions)


## Renames ("rename") or removes ("remove") a region of the selected terrain as one undo step.
func edit_regions(action: String, id: String, label: String) -> bool:
	if _terrain == null or not is_instance_valid(_terrain):
		return false
	var before := _terrain.snapshot()
	var done := _terrain.rename_region(id, label) if action == "rename" else _terrain.remove_region(id)
	if done:
		toolbar.set_regions(_terrain.regions)
		_record(_terrain, "region", before)
	return done


# ---------- saving ----------

## Saves one terrain's data files, reports the result in the toolbar and lets the editor reimport the maps.
func save_terrain(terrain: TerrainNode) -> Error:
	if terrain == null or not is_instance_valid(terrain) or not terrain.is_loaded():
		return ERR_UNCONFIGURED
	end_stroke()
	var error := terrain.save()
	if error == OK:
		toolbar.set_status(Toolbar.text("saved") % terrain.data_path.get_file())
		EditorInterface.get_resource_filesystem().scan()
	else:
		var message := Toolbar.text("save_failed") % [terrain.data_path, error_string(error)]
		toolbar.set_status(message)
		push_error(message)
	return error


## Terrains with unsaved edits in every open scene, including scene tabs that are not shown.
func dirty_terrains() -> Array[TerrainNode]:
	var candidates: Array = []
	candidates.append_array(TerrainNode.editor_terrains())
	var root := EditorInterface.get_edited_scene_root()
	if root != null: # also the shown scene, in case the registry was reset by a script reload
		candidates.append_array([root] + root.find_children("*", "Node3D", true, false))
	var found: Array[TerrainNode] = []
	for node: Variant in candidates:
		if node is TerrainNode and (node as TerrainNode).is_dirty() and not found.has(node):
			found.append(node)
	return found


## Path of the scene file a terrain is edited in (the root of its owner chain).
static func scene_of(terrain: Node) -> String:
	var root := terrain
	while root.owner != null:
		root = root.owner
	return root.scene_file_path


## Godot calls this when any scene is saved (and on Save All) without saying which scene, so every terrain with
## unsaved edits, in any open scene tab, is written. A terrain's file is its own data, not part of a scene.
func _save_external_data() -> void:
	for terrain in dirty_terrains():
		save_terrain(terrain)


## Called on quit (for_scene empty: any open scene) and when a scene tab closes (for_scene: that scene's file).
func _get_unsaved_status(for_scene: String) -> String:
	for terrain in dirty_terrains():
		if for_scene.is_empty() or scene_of(terrain) == for_scene:
			return Toolbar.text("unsaved")
	return ""


# ---------- brush cursor ----------

func _show_cursor(hit: Variant) -> void:
	if hit == null:
		if _cursor != null and is_instance_valid(_cursor):
			_cursor.visible = false
		return
	if _cursor == null or not is_instance_valid(_cursor):
		_cursor = _make_cursor()
		_terrain.add_child(_cursor, false, Node.INTERNAL_MODE_BACK)
	var world_radius := toolbar.radius * _terrain.grid_step()
	_cursor.visible = true
	_cursor.global_position = (hit as Vector3) + Vector3.UP * CURSOR_HEIGHT
	_cursor.scale = Vector3(world_radius, 1.0, world_radius)


func _make_cursor() -> MeshInstance3D:
	var ring := TorusMesh.new()
	ring.inner_radius = 0.94
	ring.outer_radius = 1.0
	ring.rings = 48
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.no_depth_test = true
	material.albedo_color = Color(1.0, 0.85, 0.3)
	ring.material = material
	var cursor := MeshInstance3D.new()
	cursor.name = "SpriteBookBrushCursor"
	cursor.mesh = ring
	cursor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return cursor


func _remove_cursor() -> void:
	if _cursor != null and is_instance_valid(_cursor):
		if _cursor.get_parent() != null:
			_cursor.get_parent().remove_child(_cursor)
		_cursor.free()
	_cursor = null
