@tool
extends EditorPlugin
## FrameRonin Terrain: sculpt (raise, lower, smooth, flatten) and paint material slots on a FrameRoninTerrain node
## in the 3D viewport. Each stroke is one undo step; saving the scene writes the terrain data files.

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
	_stroke = {"before": _terrain.snapshot(), "last": at, "terrain": _terrain, "tool": toolbar.tool}
	_dab(at, at, true)


func _continue_stroke(at: Vector2) -> void:
	_dab(_stroke["last"], at, false)
	_stroke["last"] = at


func _dab(from: Vector2, to: Vector2, first: bool) -> void:
	var terrain: TerrainNode = _stroke["terrain"]
	if _stroke["tool"] == "paint":
		terrain.paint_stroke(from, to, toolbar.radius, toolbar.slot, first)
	else:
		terrain.sculpt_stroke(from, to, _stroke["tool"], toolbar.radius, toolbar.strength, toolbar.target, first)


## Finishes the current stroke: rebuilds the collision and records one undo step.
func end_stroke() -> void:
	if _stroke.is_empty():
		return
	var terrain: TerrainNode = _stroke["terrain"]
	var before: Dictionary = _stroke["before"]
	var tool: String = _stroke["tool"]
	_stroke = {}
	if not is_instance_valid(terrain):
		return
	terrain.end_stroke()
	var undo := get_undo_redo()
	undo.create_action("FrameRonin terrain: " + Toolbar.text(tool), UndoRedo.MERGE_DISABLE, terrain)
	undo.add_do_method(terrain, "restore", terrain.snapshot())
	undo.add_undo_method(terrain, "restore", before)
	undo.commit_action(false)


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
	cursor.name = "FrameRoninBrushCursor"
	cursor.mesh = ring
	cursor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return cursor


func _remove_cursor() -> void:
	if _cursor != null and is_instance_valid(_cursor):
		if _cursor.get_parent() != null:
			_cursor.get_parent().remove_child(_cursor)
		_cursor.free()
	_cursor = null
