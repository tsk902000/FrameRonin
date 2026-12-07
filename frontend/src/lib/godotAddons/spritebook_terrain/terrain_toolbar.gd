@tool
extends HBoxContainer
## Brush settings shown in the 3D editor toolbar while a SpriteBook terrain is selected. Only the settings of the
## chosen tool are shown.

signal save_requested
signal region_renamed(id: String, label: String)
signal region_removed(id: String)

const TOOLS: PackedStringArray = ["off", "raise", "lower", "smooth", "flatten", "paint", "tint", "wetness", "hole", "plants", "region"]
## Tools that need paint layers in the terrain file.
const LAYER_TOOLS: PackedStringArray = ["paint", "tint", "wetness", "hole", "plants", "region"]
const PLANT_KINDS: PackedStringArray = ["mixed", "conifer", "broadleaf", "shrub", "rock", "flower"]
## Settings each tool shows.
const SHOWN := {
	"raise": ["strength"], "lower": ["strength"], "smooth": ["strength"], "flatten": ["strength", "target"],
	"paint": ["slot"], "tint": ["strength", "color", "erase"], "wetness": ["strength", "erase"], "hole": ["erase"],
	"plants": ["kind", "density", "erase"], "region": ["region"],
}
const COPY := {
	"en": {"off": "Select (no brush)", "raise": "Raise", "lower": "Lower", "smooth": "Smooth", "flatten": "Flatten",
		"paint": "Paint material", "tint": "Tint", "wetness": "Wetness", "hole": "Holes", "plants": "Plants", "region": "Regions",
		"radius": "Radius", "strength": "Strength %", "target": "Target %", "slot": "Material", "color": "Tint colour",
		"erase": "Erase / fill", "kind": "Plant", "density": "Per 100 m²", "region_name": "Region name",
		"rename": "Rename", "remove": "Remove", "no_regions": "No regions",
		"mixed": "Woodland mix", "conifer": "Conifer", "broadleaf": "Broadleaf", "shrub": "Shrub", "rock": "Rock", "flower": "Flowers",
		"save": "Save terrain", "saved": "Saved %s", "save_failed": "Could not save %s: %s", "no_paint": "No material slots in this file",
		"hint": "Click and drag to sculpt or paint; with Regions, drag a rectangle. [ and ] change the radius; Ctrl+click picks the flatten height.",
		"unsaved": "The SpriteBook terrain has unsaved sculpt or paint changes."},
	"zh": {"off": "选择（不使用笔刷）", "raise": "抬高", "lower": "降低", "smooth": "平滑", "flatten": "整平",
		"paint": "绘制材质", "tint": "着色", "wetness": "湿度", "hole": "洞", "plants": "植物", "region": "区域",
		"radius": "半径", "strength": "强度 %", "target": "目标 %", "slot": "材质", "color": "着色颜色",
		"erase": "擦除 / 填补", "kind": "植物", "density": "每 100 m²", "region_name": "区域名称",
		"rename": "重命名", "remove": "删除", "no_regions": "没有区域",
		"mixed": "混合林", "conifer": "针叶树", "broadleaf": "阔叶树", "shrub": "灌木", "rock": "岩石", "flower": "花",
		"save": "保存地形", "saved": "已保存 %s", "save_failed": "无法保存 %s：%s", "no_paint": "此文件没有材质槽",
		"hint": "按住拖动即可雕刻或绘制；选择“区域”时拖出一个矩形。[ 和 ] 调整半径；Ctrl+点击拾取整平高度。",
		"unsaved": "SpriteBook 地形有未保存的雕刻或绘制修改。"},
	"ja": {"off": "選択（ブラシなし）", "raise": "隆起", "lower": "掘削", "smooth": "平滑化", "flatten": "平坦化",
		"paint": "マテリアルを塗る", "tint": "色付け", "wetness": "湿り気", "hole": "穴", "plants": "植物", "region": "領域",
		"radius": "半径", "strength": "強さ %", "target": "目標 %", "slot": "マテリアル", "color": "色",
		"erase": "消去 / 埋める", "kind": "植物", "density": "100 m² あたり", "region_name": "領域名",
		"rename": "名前を変更", "remove": "削除", "no_regions": "領域なし",
		"mixed": "混交林", "conifer": "針葉樹", "broadleaf": "広葉樹", "shrub": "低木", "rock": "岩", "flower": "花",
		"save": "地形を保存", "saved": "%s を保存しました", "save_failed": "%s を保存できません：%s", "no_paint": "このファイルにはマテリアルスロットがありません",
		"hint": "ドラッグで編集します。領域は矩形をドラッグします。[ と ] で半径を変更、Ctrl+クリックで平坦化の高さを拾います。",
		"unsaved": "SpriteBook の地形に未保存の編集があります。"},
}

var tool := "raise"
var radius := 5.0
var strength := 0.2
var target := 0.5
var slot := 0
var color := Color(0.85, 0.55, 0.3)
var erase := false
var kind := "mixed"
var density := 2.0
var region_name := "Region"

var _tool_button: OptionButton
var _radius: SpinBox
var _slot: OptionButton
var _kind: OptionButton
var _erase: CheckBox
var _color: ColorPickerButton
var _regions: OptionButton
var _name: LineEdit
var _status: Label
## Controls of each setting, shown only for the tools that use it.
var _groups := {}
var _region_ids := PackedStringArray()
var _layers := true


## UI language of the editor: "zh", "ja" or "en".
static func language() -> String:
	var setting := str(EditorInterface.get_editor_settings().get_setting("interface/editor/editor_language"))
	return "zh" if setting.begins_with("zh") else "ja" if setting.begins_with("ja") else "en"


static func text(key: String) -> String:
	return COPY[language()].get(key, COPY["en"][key])


func _init() -> void:
	name = "SpriteBookTerrainToolbar"
	add_child(VSeparator.new())
	_tool_button = OptionButton.new()
	_tool_button.tooltip_text = text("hint")
	for id in TOOLS.size():
		_tool_button.add_item(text(TOOLS[id]), id)
	_tool_button.select(TOOLS.find(tool))
	_tool_button.item_selected.connect(func(index: int) -> void: set_tool(TOOLS[index]))
	add_child(_tool_button)
	_radius = _spin("radius", "radius", 1.0, 64.0, 1.0, radius, func(v: float) -> void: radius = v)
	_spin("strength", "strength", 1.0, 100.0, 1.0, strength * 100.0, func(v: float) -> void: strength = v / 100.0)
	_spin("target", "target", 0.0, 100.0, 0.5, target * 100.0, func(v: float) -> void: target = v / 100.0)
	_slot = _option("slot", PackedStringArray(), func(index: int) -> void: slot = index)
	_build_layer_controls()
	var save := Button.new()
	save.text = text("save")
	save.pressed.connect(func() -> void: save_requested.emit())
	add_child(save)
	_status = Label.new()
	add_child(_status)
	_refresh()


func _build_layer_controls() -> void:
	_color = ColorPickerButton.new()
	_color.color = color
	_color.custom_minimum_size = Vector2(32, 0)
	_color.tooltip_text = text("color")
	_color.color_changed.connect(func(value: Color) -> void: color = value)
	_add("color", _color)
	_erase = CheckBox.new()
	_erase.text = text("erase")
	_erase.toggled.connect(func(on: bool) -> void: erase = on)
	_add("erase", _erase)
	var kinds := PackedStringArray()
	for k in PLANT_KINDS:
		kinds.append(text(k))
	_kind = _option("kind", kinds, func(index: int) -> void: kind = PLANT_KINDS[index])
	_spin("density", "density", 0.2, 20.0, 0.2, density, func(v: float) -> void: density = v)
	_build_region_controls()


func _build_region_controls() -> void:
	_name = LineEdit.new()
	_name.placeholder_text = text("region_name")
	_name.text = region_name
	_name.custom_minimum_size = Vector2(110, 0)
	_name.text_changed.connect(func(value: String) -> void: region_name = value)
	_add("region", _name)
	_regions = _option("region", PackedStringArray(), func(_index: int) -> void: pass)
	var rename := Button.new()
	rename.text = text("rename")
	rename.pressed.connect(func() -> void: _emit_region(true))
	_add("region", rename)
	var remove := Button.new()
	remove.text = text("remove")
	remove.pressed.connect(func() -> void: _emit_region(false))
	_add("region", remove)


func _emit_region(rename: bool) -> void:
	var index := _regions.selected
	if index < 0 or index >= _region_ids.size():
		return
	if rename:
		region_renamed.emit(_region_ids[index], region_name)
	else:
		region_removed.emit(_region_ids[index])


func _add(group: String, control: Control) -> void:
	if not _groups.has(group):
		_groups[group] = []
	(_groups[group] as Array).append(control)
	add_child(control)


func _spin(group: String, label: String, low: float, high: float, step: float, value: float, changed: Callable) -> SpinBox:
	var caption := Label.new()
	caption.text = text(label)
	_add(group, caption)
	var spin := SpinBox.new()
	spin.min_value = low
	spin.max_value = high
	spin.step = step
	spin.value = value
	spin.value_changed.connect(changed)
	_add(group, spin)
	return spin


func _option(group: String, items: PackedStringArray, changed: Callable) -> OptionButton:
	var button := OptionButton.new()
	button.tooltip_text = text(group if group != "region" else "region_name")
	for item in items:
		button.add_item(item)
	button.item_selected.connect(changed)
	_add(group, button)
	return button


## Shows the settings of the chosen tool (the radius for every brush).
func _refresh() -> void:
	var shown: Array = SHOWN.get(tool, [])
	for group: String in _groups:
		var visible_now := shown.has(group) or (group == "radius" and tool != "off" and tool != "region")
		for control: Control in _groups[group]:
			control.visible = visible_now


## Fills the material list from the terrain's slot names (empty disables material painting and the layer tools).
func set_slots(names: PackedStringArray) -> void:
	_slot.clear()
	for name_text in names:
		_slot.add_item(name_text)
	slot = clampi(slot, 0, maxi(0, names.size() - 1))
	if not names.is_empty():
		_slot.select(slot)
	_slot.disabled = names.is_empty()
	_layers = not names.is_empty()
	for layer_tool in LAYER_TOOLS:
		_tool_button.set_item_disabled(TOOLS.find(layer_tool), names.is_empty())
	_slot.tooltip_text = text("slot") if not names.is_empty() else text("no_paint")
	if not _layers and LAYER_TOOLS.has(tool):
		set_tool("raise")


## Lists the terrain's named regions (dictionaries with id and name) for renaming and removal.
func set_regions(regions: Array) -> void:
	var keep := _region_ids[_regions.selected] if _regions.selected >= 0 and _regions.selected < _region_ids.size() else ""
	_regions.clear()
	_region_ids = PackedStringArray()
	for region: Dictionary in regions:
		_regions.add_item("%s (%s)" % [region["name"], region["id"]])
		_region_ids.append(region["id"])
	_regions.disabled = regions.is_empty()
	if regions.is_empty():
		_regions.add_item(text("no_regions"))
		return
	_regions.select(maxi(0, _region_ids.find(keep)))


func set_tool(value: String) -> void:
	if TOOLS.has(value) and (_layers or not LAYER_TOOLS.has(value)):
		tool = value
		_tool_button.select(TOOLS.find(value))
		_refresh()


func set_radius(value: float) -> void:
	_radius.value = clampf(value, _radius.min_value, _radius.max_value)


func set_strength(value: float) -> void:
	var spin := _groups["strength"][1] as SpinBox
	spin.value = clampf(value * 100.0, spin.min_value, spin.max_value)


func set_target(value: float) -> void:
	(_groups["target"][1] as SpinBox).value = clampf(value * 100.0, 0.0, 100.0)


func set_slot(index: int) -> void:
	if index >= 0 and index < _slot.item_count:
		_slot.select(index)
		slot = index


func set_color(value: Color) -> void:
	_color.color = value
	color = value


func set_erase(on: bool) -> void:
	_erase.button_pressed = on
	erase = on


func set_kind(value: String) -> void:
	if PLANT_KINDS.has(value):
		_kind.select(PLANT_KINDS.find(value))
		kind = value


func set_density(value: float) -> void:
	var spin := _groups["density"][1] as SpinBox
	spin.value = clampf(value, spin.min_value, spin.max_value)


func set_region_name(value: String) -> void:
	_name.text = value
	region_name = value


## Selects a listed region by id (for renaming or removing it).
func select_region(id: String) -> void:
	var index := _region_ids.find(id)
	if index >= 0:
		_regions.select(index)


func set_status(message: String) -> void:
	_status.text = message
