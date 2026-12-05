@tool
extends EditorInspectorPlugin
## Inspector buttons for a FrameRoninBuilding: rebuild, load the class's standard parameters, and copy or paste the
## recipe JSON. Loading parameters is one undo step.

const BuildingNode := preload("building_node.gd")
const COPY := {
	"en": {"rebuild": "Rebuild", "defaults": "Use class defaults", "copy": "Copy recipe", "paste": "Paste recipe",
		"copied": "Recipe copied.", "pasted": "Recipe applied.", "invalid": "Not a building recipe: %s", "action": "FrameRonin building: %s"},
	"zh": {"rebuild": "重新生成", "defaults": "使用类型默认参数", "copy": "复制配方", "paste": "粘贴配方",
		"copied": "已复制配方。", "pasted": "已应用配方。", "invalid": "不是建筑配方：%s", "action": "FrameRonin 建筑：%s"},
	"ja": {"rebuild": "再生成", "defaults": "クラスの既定値を使う", "copy": "レシピをコピー", "paste": "レシピを貼り付け",
		"copied": "レシピをコピーしました。", "pasted": "レシピを適用しました。", "invalid": "建物レシピではありません：%s", "action": "FrameRonin 建物：%s"},
}

var undo_redo: EditorUndoRedoManager


static func text(key: String) -> String:
	var setting := str(EditorInterface.get_editor_settings().get_setting("interface/editor/editor_language"))
	var lang := "zh" if setting.begins_with("zh") else "ja" if setting.begins_with("ja") else "en"
	return COPY[lang].get(key, COPY["en"][key])


func _can_handle(object: Object) -> bool:
	return object is BuildingNode


func _parse_begin(object: Object) -> void:
	var building := object as BuildingNode
	var box := VBoxContainer.new()
	var row := HFlowContainer.new()
	var status := Label.new()
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var rebuild := func() -> void: building.regenerate()
	var defaults := func() -> void: apply_properties(building, building.class_default_properties(), text("defaults"))
	var copy := func() -> void: status.text = copy_recipe(building)
	var paste := func() -> void: status.text = paste_recipe(building, DisplayServer.clipboard_get())
	row.add_child(_button(text("rebuild"), rebuild))
	row.add_child(_button(text("defaults"), defaults))
	row.add_child(_button(text("copy"), copy))
	row.add_child(_button(text("paste"), paste))
	box.add_child(row)
	box.add_child(status)
	add_custom_control(box)


func _button(label: String, pressed: Callable) -> Button:
	var button := Button.new()
	button.text = label
	button.pressed.connect(pressed)
	return button


## Sets several properties as one undo step.
func apply_properties(building: BuildingNode, values: Dictionary, label: String) -> void:
	if values.is_empty():
		return
	var before := building.current_properties()
	undo_redo.create_action(text("action") % label, UndoRedo.MERGE_DISABLE, building)
	for property: String in values:
		undo_redo.add_do_property(building, property, values[property])
		undo_redo.add_undo_property(building, property, before.get(property))
	undo_redo.commit_action()


## Puts the building's recipe JSON on the clipboard; returns the status message.
func copy_recipe(building: BuildingNode) -> String:
	DisplayServer.clipboard_set(building.recipe_json())
	return text("copied")


## Applies recipe JSON (one undo step); returns the status message.
func paste_recipe(building: BuildingNode, clipboard: String) -> String:
	var recipe := BuildingNode.Catalog.read_recipe(clipboard)
	if recipe.has("error"):
		return text("invalid") % recipe["error"]
	apply_properties(building, building.properties_for(recipe), text("paste"))
	return text("pasted")
