@tool
extends HBoxContainer
## Brush settings shown in the 3D editor toolbar while a FrameRonin terrain is selected.

signal save_requested

const TOOLS: PackedStringArray = ["off", "raise", "lower", "smooth", "flatten", "paint"]
const COPY := {
	"en": {"off": "Select (no brush)", "raise": "Raise", "lower": "Lower", "smooth": "Smooth", "flatten": "Flatten",
		"paint": "Paint material", "radius": "Radius", "strength": "Strength %", "target": "Target %", "slot": "Material",
		"save": "Save terrain", "saved": "Saved %s", "save_failed": "Could not save %s: %s", "no_paint": "No material slots in this file",
		"hint": "Click and drag to sculpt. [ and ] change the radius; Ctrl+click picks the flatten height.",
		"unsaved": "The FrameRonin terrain has unsaved sculpt or paint changes."},
	"zh": {"off": "选择（不使用笔刷）", "raise": "抬高", "lower": "降低", "smooth": "平滑", "flatten": "整平",
		"paint": "绘制材质", "radius": "半径", "strength": "强度 %", "target": "目标 %", "slot": "材质",
		"save": "保存地形", "saved": "已保存 %s", "save_failed": "无法保存 %s：%s", "no_paint": "此文件没有材质槽",
		"hint": "按住拖动即可雕刻。[ 和 ] 调整半径；Ctrl+点击拾取整平高度。",
		"unsaved": "FrameRonin 地形有未保存的雕刻或绘制修改。"},
	"ja": {"off": "選択（ブラシなし）", "raise": "隆起", "lower": "掘削", "smooth": "平滑化", "flatten": "平坦化",
		"paint": "マテリアルを塗る", "radius": "半径", "strength": "強さ %", "target": "目標 %", "slot": "マテリアル",
		"save": "地形を保存", "saved": "%s を保存しました", "save_failed": "%s を保存できません：%s", "no_paint": "このファイルにはマテリアルスロットがありません",
		"hint": "ドラッグで編集します。[ と ] で半径を変更、Ctrl+クリックで平坦化の高さを拾います。",
		"unsaved": "FrameRonin の地形に未保存の編集があります。"},
}

var tool := "raise"
var radius := 5.0
var strength := 0.2
var target := 0.5
var slot := 0

var _tool_button: OptionButton
var _radius: SpinBox
var _strength: SpinBox
var _target: SpinBox
var _slot: OptionButton
var _status: Label


## UI language of the editor: "zh", "ja" or "en".
static func language() -> String:
	var setting := str(EditorInterface.get_editor_settings().get_setting("interface/editor/editor_language"))
	return "zh" if setting.begins_with("zh") else "ja" if setting.begins_with("ja") else "en"


static func text(key: String) -> String:
	return COPY[language()].get(key, COPY["en"][key])


func _init() -> void:
	name = "FrameRoninTerrainToolbar"
	add_child(VSeparator.new())
	_tool_button = OptionButton.new()
	_tool_button.tooltip_text = text("hint")
	for id in TOOLS.size():
		_tool_button.add_item(text(TOOLS[id]), id)
	_tool_button.select(TOOLS.find(tool))
	_tool_button.item_selected.connect(func(index: int) -> void: tool = TOOLS[index])
	add_child(_tool_button)
	_radius = _spin("radius", 1.0, 64.0, 1.0, radius, func(v: float) -> void: radius = v)
	_strength = _spin("strength", 1.0, 100.0, 1.0, strength * 100.0, func(v: float) -> void: strength = v / 100.0)
	_target = _spin("target", 0.0, 100.0, 0.5, target * 100.0, func(v: float) -> void: target = v / 100.0)
	_slot = OptionButton.new()
	_slot.tooltip_text = text("slot")
	_slot.item_selected.connect(func(index: int) -> void: slot = index)
	add_child(_slot)
	var save := Button.new()
	save.text = text("save")
	save.pressed.connect(func() -> void: save_requested.emit())
	add_child(save)
	_status = Label.new()
	add_child(_status)


func _spin(label: String, low: float, high: float, step: float, value: float, changed: Callable) -> SpinBox:
	var caption := Label.new()
	caption.text = text(label)
	add_child(caption)
	var spin := SpinBox.new()
	spin.min_value = low
	spin.max_value = high
	spin.step = step
	spin.value = value
	spin.value_changed.connect(changed)
	add_child(spin)
	return spin


## Fills the material list from the terrain's slot names (empty disables material painting).
func set_slots(names: PackedStringArray) -> void:
	_slot.clear()
	for name_text in names:
		_slot.add_item(name_text)
	slot = clampi(slot, 0, maxi(0, names.size() - 1))
	if not names.is_empty():
		_slot.select(slot)
	_slot.disabled = names.is_empty()
	_tool_button.set_item_disabled(TOOLS.find("paint"), names.is_empty())
	_slot.tooltip_text = text("slot") if not names.is_empty() else text("no_paint")


func set_tool(value: String) -> void:
	if TOOLS.has(value):
		tool = value
		_tool_button.select(TOOLS.find(value))


func set_radius(value: float) -> void:
	_radius.value = clampf(value, _radius.min_value, _radius.max_value)


func set_strength(value: float) -> void:
	_strength.value = clampf(value * 100.0, _strength.min_value, _strength.max_value)


func set_target(value: float) -> void:
	_target.value = clampf(value * 100.0, 0.0, 100.0)


func set_slot(index: int) -> void:
	if index >= 0 and index < _slot.item_count:
		_slot.select(index)
		slot = index


func set_status(message: String) -> void:
	_status.text = message
