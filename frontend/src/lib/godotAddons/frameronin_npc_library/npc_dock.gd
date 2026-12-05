@tool
extends VBoxContainer
## FrameRonin NPC Library dock: lists the frameronin-npc/1 entries under a folder with thumbnails, search and a
## role filter. Drag an NPC into the 2D or 3D viewport to place its exported scene under the mouse, or press
## "Add to scene" to place it at the centre of the view. The scene can be saved automatically after placing.

const NpcScan := preload("npc_scan.gd")
const NpcList := preload("npc_list.gd")
const SETTINGS := "frameronin_npc_library"
const DIMENSIONS: PackedStringArray = ["auto", "2d", "3d"]
const DROP_WINDOW_MS := 60000
const DROP_GRACE_MS := 1000
const FALLBACK_DISTANCE := 5.0
const COPY := {
	"en": {"folder": "Folder", "browse": "Browse…", "refresh": "Refresh", "search": "Search name, id or tag", "any_role": "All roles",
		"place_as": "Place as", "auto": "Auto (scene type)", "2d": "2D scene", "3d": "3D scene", "autosave": "Save scene after placing",
		"add": "Add to scene", "found": "%d NPC(s) in %s", "no_scene": "Open a scene first.", "no_match": "%s has no %s scene.",
		"wrong_parent": "%s cannot go into this scene type.", "placed": "Placed %s.", "saved": "Placed %s and saved the scene.",
		"save_failed": "Placed %s, but the scene could not be saved: save it once to choose a file.",
		"drag_hint": "Drag into the 2D or 3D viewport, or double-click to add.", "cannot_place": "Cannot place: %s", "action": "Add NPC %s",
		"player": "Player", "enemy": "Enemy", "party": "Party", "merchant": "Merchant", "talker": "Talker"},
	"zh": {"folder": "目录", "browse": "浏览…", "refresh": "刷新", "search": "搜索名称、ID 或标签", "any_role": "全部角色",
		"place_as": "放置为", "auto": "自动（按场景类型）", "2d": "2D 场景", "3d": "3D 场景", "autosave": "放置后自动保存场景",
		"add": "添加到场景", "found": "共 %d 个 NPC（%s）", "no_scene": "请先打开一个场景。", "no_match": "%s 没有 %s 场景。",
		"wrong_parent": "%s 不能放入这种场景。", "placed": "已放置 %s。", "saved": "已放置 %s 并保存场景。",
		"save_failed": "已放置 %s，但场景无法保存：请先手动保存一次以选择文件。",
		"drag_hint": "拖入 2D 或 3D 视口，或双击添加。", "cannot_place": "无法放置：%s", "action": "添加 NPC %s",
		"player": "玩家", "enemy": "敌人", "party": "队友", "merchant": "商人", "talker": "对话"},
	"ja": {"folder": "フォルダー", "browse": "参照…", "refresh": "更新", "search": "名前・ID・タグで検索", "any_role": "すべての役割",
		"place_as": "配置形式", "auto": "自動（シーンの種類）", "2d": "2D シーン", "3d": "3D シーン", "autosave": "配置後にシーンを保存",
		"add": "シーンに追加", "found": "NPC %d 体（%s）", "no_scene": "先にシーンを開いてください。", "no_match": "%s には %s シーンがありません。",
		"wrong_parent": "%s はこの種類のシーンに置けません。", "placed": "%s を配置しました。", "saved": "%s を配置してシーンを保存しました。",
		"save_failed": "%s を配置しましたが、シーンを保存できません。一度保存してファイルを選んでください。",
		"drag_hint": "2D/3D ビューポートへドラッグするか、ダブルクリックで追加します。", "cannot_place": "配置できません：%s", "action": "NPC %s を追加",
		"player": "プレイヤー", "enemy": "敵", "party": "仲間", "merchant": "商人", "talker": "会話"},
}

var undo_redo: EditorUndoRedoManager
var entries: Array[Dictionary] = []
var shown: Array[Dictionary] = []
var last_placed: Node
var last_status := ""

var _root_edit: LineEdit
var _search: LineEdit
var _role: OptionButton
var _dimension: OptionButton
var _autosave: CheckBox
var _list: NpcList
var _status: Label
var _dialog: EditorFileDialog
var _pending_drop := {}
var _refresh_queued := false
var _thumbnails := {} # sprite path -> {"stamp": modified time and preview frame, "texture": Texture2D or null}


static func text(key: String) -> String:
	var setting := str(EditorInterface.get_editor_settings().get_setting("interface/editor/editor_language"))
	var lang := "zh" if setting.begins_with("zh") else "ja" if setting.begins_with("ja") else "en"
	return COPY[lang].get(key, COPY["en"][key])


func _init() -> void:
	name = "NPC Library"
	_build_ui()


func _build_ui() -> void:
	var folder_row := HBoxContainer.new()
	add_child(folder_row)
	_root_edit = LineEdit.new()
	_root_edit.text = _setting("root", "res://npcs")
	_root_edit.tooltip_text = text("folder")
	_root_edit.size_flags_horizontal = SIZE_EXPAND_FILL
	_root_edit.text_submitted.connect(func(_value: String) -> void: refresh())
	folder_row.add_child(_root_edit)
	folder_row.add_child(_button(text("browse"), _browse))
	folder_row.add_child(_button(text("refresh"), refresh))
	var filter_row := HBoxContainer.new()
	add_child(filter_row)
	_search = LineEdit.new()
	_search.placeholder_text = text("search")
	_search.clear_button_enabled = true
	_search.size_flags_horizontal = SIZE_EXPAND_FILL
	_search.text_changed.connect(func(_value: String) -> void: _fill_list())
	filter_row.add_child(_search)
	_role = OptionButton.new()
	_role.add_item(text("any_role"))
	for role in NpcScan.ROLES:
		_role.add_item(text(role))
	_role.item_selected.connect(func(_index: int) -> void: _fill_list())
	filter_row.add_child(_role)
	_build_placement_row()
	_build_list()


func _build_placement_row() -> void:
	var row := HBoxContainer.new()
	add_child(row)
	var label := Label.new()
	label.text = text("place_as")
	row.add_child(label)
	_dimension = OptionButton.new()
	for dimension_id in DIMENSIONS:
		_dimension.add_item(text(dimension_id))
	_dimension.select(maxi(0, DIMENSIONS.find(str(_setting("dimension", "auto")))))
	_dimension.item_selected.connect(func(index: int) -> void: _store("dimension", DIMENSIONS[index]))
	row.add_child(_dimension)
	_autosave = CheckBox.new()
	_autosave.text = text("autosave")
	_autosave.button_pressed = bool(_setting("autosave", true))
	_autosave.toggled.connect(func(on: bool) -> void: _store("autosave", on))
	row.add_child(_autosave)


func _build_list() -> void:
	_list = NpcList.new()
	_list.icon_mode = ItemList.ICON_MODE_TOP
	_list.fixed_icon_size = Vector2i(56, 56)
	_list.max_columns = 0
	_list.same_column_width = true
	_list.fixed_column_width = 92
	_list.size_flags_vertical = SIZE_EXPAND_FILL
	_list.custom_minimum_size = Vector2(0, 220)
	_list.tooltip_text = text("drag_hint")
	_list.drag_source = drag_data_for
	_list.item_activated.connect(func(index: int) -> void: add_to_scene(shown[index]))
	add_child(_list)
	add_child(_button(text("add"), _add_selected))
	_status = Label.new()
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(_status)


func _button(label: String, pressed: Callable) -> Button:
	var button := Button.new()
	button.text = label
	button.pressed.connect(pressed)
	return button


func _setting(key: String, fallback: Variant) -> Variant:
	return EditorInterface.get_editor_settings().get_project_metadata(SETTINGS, key, fallback)


func _store(key: String, value: Variant) -> void:
	EditorInterface.get_editor_settings().set_project_metadata(SETTINGS, key, value)


func _browse() -> void:
	if _dialog == null:
		_dialog = EditorFileDialog.new()
		_dialog.file_mode = EditorFileDialog.FILE_MODE_OPEN_DIR
		_dialog.access = EditorFileDialog.ACCESS_RESOURCES
		_dialog.dir_selected.connect(set_root)
		add_child(_dialog)
	_dialog.current_dir = _root_edit.text
	_dialog.popup_file_dialog()


## Shows the NPCs under another folder (remembered per project).
func set_root(dir: String) -> void:
	_root_edit.text = dir
	refresh()


func root_folder() -> String:
	return _root_edit.text.strip_edges()


## Rescans the folder for NPC entries.
func refresh() -> void:
	_refresh_queued = false
	_store("root", root_folder())
	entries = _with_thumbnails(NpcScan.scan(root_folder()))
	_fill_list()
	_set_status(text("found") % [entries.size(), root_folder()])


## Copies of the entries with their "thumbnail". A sprite is decoded once and reused by later rescans while the
## file and the preview frame are unchanged.
func _with_thumbnails(scanned: Array[Dictionary]) -> Array[Dictionary]:
	var cache := {}
	var result: Array[Dictionary] = []
	for entry in scanned:
		var item := entry.duplicate()
		item["thumbnail"] = _cached_thumbnail(entry, cache)
		result.append(item)
	_thumbnails = cache
	return result


func _cached_thumbnail(entry: Dictionary, cache: Dictionary) -> Texture2D:
	var path: String = entry["sprite"]
	if path.is_empty():
		return null
	var stamp := "%d|%s" % [FileAccess.get_modified_time(path), entry["frame"]]
	var cached: Dictionary = _thumbnails.get(path, {})
	var texture: Texture2D = cached["texture"] if cached.get("stamp") == stamp else NpcScan.thumbnail(entry)
	cache[path] = {"stamp": stamp, "texture": texture}
	return texture


## Rescans once on the next idle frame (for bursts of file-system changes).
func refresh_soon() -> void:
	if not _refresh_queued:
		_refresh_queued = true
		refresh.call_deferred()


func _fill_list() -> void:
	var role := "" if _role.selected <= 0 else NpcScan.ROLES[_role.selected - 1]
	var matching: Array[Dictionary] = []
	for entry in entries:
		if NpcScan.matches(entry, _search.text, role):
			matching.append(entry)
	shown = matching
	_list.clear()
	for entry in shown:
		var icon: Texture2D = entry.get("thumbnail")
		var index := _list.add_item(str(entry["name"]), icon)
		var issues: PackedStringArray = entry["issues"]
		var role_label := text(entry["role"]) if str(entry["role"]) != "" else "-"
		_list.set_item_tooltip(index, "%s · %s · %s%s" % [entry["id"], role_label, " / ".join(_scene_labels(entry)),
			("\n" + "\n".join(issues)) if not issues.is_empty() else ""])
		if str(entry["scene_2d"]).is_empty() and str(entry["scene_3d"]).is_empty():
			_list.set_item_custom_fg_color(index, Color(1, 1, 1, 0.45))


func _scene_labels(entry: Dictionary) -> PackedStringArray:
	var labels := PackedStringArray()
	for dimension_id in ["2d", "3d"]:
		if not str(entry["scene_" + dimension_id]).is_empty():
			labels.append(dimension_id.to_upper())
	return labels


func dimension() -> String:
	return DIMENSIONS[maxi(0, _dimension.selected)]


## Sets "Place as" to "auto", "2d" or "3d".
func set_dimension(value: String) -> void:
	if DIMENSIONS.has(value):
		_dimension.select(DIMENSIONS.find(value))
		_store("dimension", value)


func set_autosave(on: bool) -> void:
	_autosave.button_pressed = on


## Scene file to place for an entry, following the "Place as" choice and the edited scene.
func scene_for(entry: Dictionary) -> String:
	return NpcScan.scene_for(entry, dimension(), EditorInterface.get_edited_scene_root())


## Drag data for a shown item: the scene file, like the FileSystem dock. Null (and a status message) when it cannot be placed.
func drag_data_for(index: int) -> Variant:
	if index < 0 or index >= shown.size():
		return null
	var entry := shown[index]
	var path := scene_for(entry)
	if path.is_empty():
		_set_status(text("no_match") % [entry["name"], dimension().to_upper() if dimension() != "auto" else "2D/3D"])
		return null
	var root := EditorInterface.get_edited_scene_root()
	_pending_drop = {"path": path, "name": entry["name"], "root": root.get_instance_id() if root != null else 0,
		"until": Time.get_ticks_msec() + DROP_WINDOW_MS}
	return {"type": "files", "files": PackedStringArray([path]), "from": self}


func _notification(what: int) -> void:
	if what == NOTIFICATION_DRAG_END and not _pending_drop.is_empty():
		_end_drag(get_viewport() != null and get_viewport().gui_is_drag_successful())


## A cancelled drag places nothing. After a drop, the node the editor adds for it still counts for a moment.
func _end_drag(successful: bool) -> void:
	if not successful:
		_pending_drop = {}
		return
	var pending := _pending_drop.duplicate()
	pending["until"] = mini(int(pending["until"]), Time.get_ticks_msec() + DROP_GRACE_MS)
	_pending_drop = pending


func _add_selected() -> void:
	var picked := _list.get_selected_items()
	if not picked.is_empty():
		add_to_scene(shown[picked[0]])


## Instances the entry's scene into the edited scene (one undo step) at `at` (a global Vector3 or Vector2), or at the
## centre of the current view. Returns the new node, or null with the reason in the status line.
func add_to_scene(entry: Dictionary, at: Variant = null) -> Node:
	var root := EditorInterface.get_edited_scene_root()
	var path := scene_for(entry) if root != null else ""
	if root == null or path.is_empty():
		_set_status(text("no_scene") if root == null else text("no_match") % [entry["name"], dimension().to_upper()])
		return null
	var packed := load(path) as PackedScene
	var instance := packed.instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE) if packed != null else null
	if instance == null:
		_set_status(text("cannot_place") % path)
		return null
	var parent := _parent_for(root, instance)
	if parent == null:
		instance.free()
		_set_status(text("wrong_parent") % entry["name"])
		return null
	instance.name = str(entry["id"])
	_place(instance, parent, at)
	_pending_drop = {} # placed here, not dropped from a drag
	undo_redo.create_action(text("action") % entry["name"], UndoRedo.MERGE_DISABLE, root)
	undo_redo.add_do_method(parent, "add_child", instance, true)
	undo_redo.add_do_method(instance, "set_owner", root)
	undo_redo.add_do_reference(instance)
	undo_redo.add_undo_method(parent, "remove_child", instance)
	undo_redo.commit_action()
	EditorInterface.get_selection().clear()
	EditorInterface.get_selection().add_node(instance)
	_after_placed(instance, str(entry["name"]))
	return instance


## The selected node when it fits the instance (3D under Node3D, 2D under CanvasItem), else the scene root if it fits.
func _parent_for(root: Node, instance: Node) -> Node:
	var candidates: Array[Node] = []
	for node in EditorInterface.get_selection().get_selected_nodes():
		if node == root or root.is_ancestor_of(node):
			candidates.append(node)
	candidates.append(root)
	for node in candidates:
		if (instance is Node3D and node is Node3D) or (instance is CanvasItem and node is CanvasItem):
			return node
	return root if not (root is Node3D or root is CanvasItem) else null


func _place(instance: Node, parent: Node, at: Variant) -> void:
	if instance is Node3D:
		var point: Vector3 = at if at is Vector3 else view_centre_3d()
		(instance as Node3D).position = (parent as Node3D).to_local(point) if parent is Node3D else point
	elif instance is Node2D:
		var point: Vector2 = at if at is Vector2 else view_centre_2d()
		(instance as Node2D).position = (parent as Node2D).to_local(point) if parent is Node2D else point


## Ground under the centre of the first 3D view: a physics hit, else the y = 0 plane, else 5 m ahead.
func view_centre_3d() -> Vector3:
	var viewport := EditorInterface.get_editor_viewport_3d(0)
	var camera := viewport.get_camera_3d()
	var centre := Vector2(viewport.size) / 2.0
	var from := camera.project_ray_origin(centre)
	var dir := camera.project_ray_normal(centre)
	var root := EditorInterface.get_edited_scene_root() as Node3D
	var space := root.get_world_3d().direct_space_state if root != null and root.is_inside_tree() else null
	if space != null:
		var hit := space.intersect_ray(PhysicsRayQueryParameters3D.create(from, from + dir * 1000.0))
		if not hit.is_empty():
			return hit["position"]
	var ground: Variant = Plane(Vector3.UP, 0.0).intersects_ray(from, dir)
	return ground if ground != null else from + dir * FALLBACK_DISTANCE


## Centre of the 2D view in canvas coordinates.
func view_centre_2d() -> Vector2:
	var viewport := EditorInterface.get_editor_viewport_2d()
	return viewport.global_canvas_transform.affine_inverse() * (Vector2(viewport.size) / 2.0)


## Called for every node added to the tree: a drop of the last dragged NPC into the edited scene counts as placed.
func note_node_added(node: Node) -> void:
	if _pending_drop.is_empty():
		return
	if node == EditorInterface.get_edited_scene_root():
		_pending_drop = {} # a scene is being opened or its tab shown: the nodes that follow were not dropped
		return
	if node.scene_file_path != _pending_drop["path"]:
		return
	if Time.get_ticks_msec() > int(_pending_drop["until"]):
		_pending_drop = {}
		return
	_check_drop.call_deferred(node, str(_pending_drop["name"]))


func _check_drop(node: Node, label: String) -> void:
	var root := EditorInterface.get_edited_scene_root()
	if _pending_drop.is_empty() or not is_instance_valid(node) or root == null or node.owner != root:
		return
	if root.get_instance_id() != int(_pending_drop["root"]) or node.scene_file_path != _pending_drop["path"] or node == last_placed:
		return
	_pending_drop = {}
	_after_placed(node, label)


func _after_placed(node: Node, label: String) -> void:
	last_placed = node
	if not _autosave.button_pressed:
		_set_status(text("placed") % label)
		return
	var root := EditorInterface.get_edited_scene_root()
	var error := EditorInterface.save_scene() if root != null and not root.scene_file_path.is_empty() else ERR_FILE_BAD_PATH
	_set_status((text("saved") if error == OK else text("save_failed")) % label)


func _set_status(message: String) -> void:
	last_status = message
	_status.text = message
