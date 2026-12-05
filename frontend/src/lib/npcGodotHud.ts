// GDScript for the FrameRonin NPC runtime HUD: party status with portraits and
// HP bars, a quest tracker, a paged dialogue panel with portrait and optional
// text-to-speech, a shop window and short notices. Roles call it via "npc_hud".

const HUD_TEXT = `const TEXT := {
    "en": {"controls": "WASD move | Shift run | E talk | J attack", "next": "E: next", "shop": "Shop", "buy": "Buy", "close": "Close",
        "coins": "coins", "quest": "Defeat enemies", "done": "All enemies defeated", "joined": "joined the party",
        "bought": "Bought", "poor": "Not enough coins", "defeated": "Defeated - press R to restart"},
    "zh": {"controls": "WASD 移动 | Shift 奔跑 | E 对话 | J 攻击", "next": "E：继续", "shop": "商店", "buy": "购买", "close": "关闭",
        "coins": "铜钱", "quest": "击败敌人", "done": "敌人已全部击败", "joined": "加入了队伍",
        "bought": "已购买", "poor": "铜钱不足", "defeated": "已倒下，按 R 重新开始"},
    "ja": {"controls": "WASD 移動 | Shift 走る | E 話す | J 攻撃", "next": "E：次へ", "shop": "店", "buy": "買う", "close": "閉じる",
        "coins": "銭", "quest": "敵を倒す", "done": "敵を全て倒した", "joined": "が仲間になった",
        "bought": "購入", "poor": "お金が足りない", "defeated": "倒れた - R で再開"},
}`

const HUD_BUILD = `
## Joins the group before any sibling _ready runs, so roles never add a second HUD.
func _enter_tree() -> void:
    add_to_group("npc_hud")

func _ready() -> void:
    layer = 10
    var locale := OS.get_locale_language()
    lang = locale if TEXT.has(locale) else "en"
    _build_status()
    _build_dialogue()
    _build_shop()

func t(key: String) -> String:
    return str(TEXT[lang].get(key, key))

func _corner_label(preset: int, left: float, top: float, right: float, bottom: float) -> Label:
    var label := Label.new()
    label.set_anchors_preset(preset)
    label.offset_left = left
    label.offset_top = top
    label.offset_right = right
    label.offset_bottom = bottom
    label.add_theme_constant_override("outline_size", 6)
    label.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.8))
    add_child(label)
    return label

func _build_status() -> void:
    var panel := PanelContainer.new()
    panel.position = Vector2(12, 12)
    add_child(panel)
    party_box = VBoxContainer.new()
    panel.add_child(party_box)
    quest_label = _corner_label(Control.PRESET_TOP_RIGHT, -360, 12, -12, 40)
    quest_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
    toast_label = _corner_label(Control.PRESET_CENTER_TOP, -300, 64, 300, 96)
    toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    toast_label.visible = false
    var controls := _corner_label(Control.PRESET_BOTTOM_LEFT, 12, -34, 600, -10)
    controls.text = t("controls")

func _build_dialogue() -> void:
    dialogue_panel = PanelContainer.new()
    dialogue_panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
    dialogue_panel.offset_left = 24
    dialogue_panel.offset_right = -24
    dialogue_panel.offset_top = -170
    dialogue_panel.offset_bottom = -44
    dialogue_panel.visible = false
    add_child(dialogue_panel)
    var row := HBoxContainer.new()
    row.add_theme_constant_override("separation", 14)
    dialogue_panel.add_child(row)
    portrait_rect = TextureRect.new()
    portrait_rect.custom_minimum_size = Vector2(104, 104)
    portrait_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    portrait_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
    portrait_rect.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    row.add_child(portrait_rect)
    var column := VBoxContainer.new()
    column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    row.add_child(column)
    speaker_label = Label.new()
    speaker_label.add_theme_color_override("font_color", Color(1.0, 0.86, 0.5))
    column.add_child(speaker_label)
    dialogue_text = RichTextLabel.new()
    dialogue_text.size_flags_vertical = Control.SIZE_EXPAND_FILL
    dialogue_text.scroll_active = false
    column.add_child(dialogue_text)
    var hint := Label.new()
    hint.text = t("next")
    hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
    column.add_child(hint)

func _build_shop() -> void:
    shop_panel = PanelContainer.new()
    shop_panel.set_anchors_preset(Control.PRESET_CENTER)
    shop_panel.offset_left = -190
    shop_panel.offset_right = 190
    shop_panel.offset_top = -150
    shop_panel.offset_bottom = 150
    shop_panel.visible = false
    add_child(shop_panel)
    var column := VBoxContainer.new()
    shop_panel.add_child(column)
    shop_title = Label.new()
    column.add_child(shop_title)
    shop_coins = Label.new()
    column.add_child(shop_coins)
    shop_list = ItemList.new()
    shop_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
    shop_list.item_activated.connect(_buy_index)
    column.add_child(shop_list)
    var buttons := HBoxContainer.new()
    column.add_child(buttons)
    var buy := Button.new()
    buy.text = t("buy")
    buy.pressed.connect(_buy_selected)
    buttons.add_child(buy)
    var close := Button.new()
    close.text = t("close")
    close.pressed.connect(close_shop)
    buttons.add_child(close)
`

const HUD_RUNTIME = `
func is_blocking() -> bool:
    return dialogue_panel.visible or shop_panel.visible

func handle_key(key: int) -> bool:
    if dialogue_panel.visible:
        if key == KEY_E or key == KEY_ENTER or key == KEY_SPACE or key == KEY_KP_ENTER:
            next_page()
        return true
    if shop_panel.visible:
        if key == KEY_ESCAPE or key == KEY_E:
            close_shop()
        return true
    return false

func show_dialogue(speaker, lines: PackedStringArray, on_close: Callable = Callable()) -> void:
    pages = lines if lines.size() > 0 else PackedStringArray(["..."])
    page = 0
    voice = str(speaker.voice_lang)
    on_dialogue_closed = on_close
    speaker_label.text = str(speaker.display_name)
    portrait_rect.texture = speaker.portrait()
    dialogue_panel.visible = true
    _show_page()

func _show_page() -> void:
    dialogue_text.text = pages[page]
    speak(pages[page], voice)

func next_page() -> void:
    page += 1
    if page < pages.size():
        _show_page()
        return
    dialogue_panel.visible = false
    if voice != "" and DisplayServer.tts_is_speaking():
        DisplayServer.tts_stop()
    var callback := on_dialogue_closed
    on_dialogue_closed = Callable()
    if callback.is_valid():
        callback.call()

func speak(text: String, voice_lang: String) -> void:
    if voice_lang == "" or not ProjectSettings.get_setting("audio/general/text_to_speech", false):
        return
    var voices := DisplayServer.tts_get_voices_for_language(voice_lang.substr(0, 2))
    if voices.is_empty():
        return
    DisplayServer.tts_stop()
    DisplayServer.tts_speak(text, voices[0])

func open_shop(merchant, items: Array, buyer) -> void:
    shop_items = items
    shopper = buyer
    shop_title.text = "%s - %s" % [merchant.display_name, t("shop")]
    shop_list.clear()
    for item in items:
        shop_list.add_item("%s   %d %s" % [str(item.get("name", "?")), int(item.get("price", 0)), t("coins")])
    _refresh_coins()
    shop_panel.visible = true
    if shop_list.item_count > 0:
        shop_list.select(0)
    shop_list.grab_focus()

func _buy_index(index: int) -> void:
    if shopper == null or index < 0 or index >= shop_items.size():
        return
    var item: Dictionary = shop_items[index]
    toast("%s %s" % [t("bought"), str(item.get("name", ""))] if shopper.buy(item) else t("poor"))
    _refresh_coins()

func _buy_selected() -> void:
    var selected := shop_list.get_selected_items()
    if selected.size() > 0:
        _buy_index(selected[0])

func close_shop() -> void:
    shop_panel.visible = false

func _refresh_coins() -> void:
    shop_coins.text = "%d %s" % [int(shopper.coins), t("coins")] if shopper else ""

func toast(text: String) -> void:
    toast_label.text = text
    toast_label.visible = true
    toast_timer = 2.5

func member_joined(member) -> void:
    toast("%s %s" % [member.display_name, t("joined")])

func enemy_defeated(_enemy) -> void:
    enemies_defeated += 1
    _refresh_quest()

func player_defeated() -> void:
    toast(t("defeated"))
    toast_timer = 9999.0

func _process(delta: float) -> void:
    if toast_timer > 0.0:
        toast_timer -= delta
        if toast_timer <= 0.0:
            toast_label.visible = false
    refresh_timer -= delta
    if refresh_timer > 0.0:
        return
    refresh_timer = 0.2
    if enemies_total < 0:
        enemies_total = get_tree().get_nodes_in_group("npc_enemy").size()
    _refresh_party()
    _refresh_quest()

func _refresh_quest() -> void:
    quest_label.visible = enemies_total > 0
    if enemies_total > 0:
        quest_label.text = t("done") if enemies_defeated >= enemies_total else "%s %d/%d" % [t("quest"), enemies_defeated, enemies_total]

func _refresh_party() -> void:
    var player = get_tree().get_first_node_in_group("npc_player")
    var members: Array = []
    if player:
        members.append(player)
    members.append_array(get_tree().get_nodes_in_group("npc_party_member"))
    for key in status_rows.keys():
        if not is_instance_valid(key) or not members.has(key):
            status_rows[key].queue_free()
            status_rows.erase(key)
    for member in members:
        if not status_rows.has(member):
            status_rows[member] = _status_row(member)
        _update_row(status_rows[member], member, member == player)

func _status_row(member) -> HBoxContainer:
    var row := HBoxContainer.new()
    var face := TextureRect.new()
    face.custom_minimum_size = Vector2(32, 32)
    face.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    face.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
    face.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    face.texture = member.portrait()
    row.add_child(face)
    var column := VBoxContainer.new()
    row.add_child(column)
    column.add_child(Label.new())
    var bar := ProgressBar.new()
    bar.custom_minimum_size = Vector2(120, 8)
    bar.show_percentage = false
    column.add_child(bar)
    party_box.add_child(row)
    return row

func _update_row(row: HBoxContainer, member, is_player: bool) -> void:
    var column := row.get_child(1)
    var label := column.get_child(0) as Label
    var bar := column.get_child(1) as ProgressBar
    var text := "%s  %d/%d" % [member.display_name, member.hp, member.max_hp]
    if is_player and member.has_node("Role"):
        text += "   %d %s" % [int(member.get_node("Role").coins), t("coins")]
    label.text = text
    bar.max_value = member.max_hp
    bar.value = member.hp
`

export function npcHudScript(): string {
  return `extends CanvasLayer
## FrameRonin NPC runtime HUD.

${HUD_TEXT}

var lang := "en"
var party_box: VBoxContainer
var quest_label: Label
var toast_label: Label
var dialogue_panel: PanelContainer
var portrait_rect: TextureRect
var speaker_label: Label
var dialogue_text: RichTextLabel
var shop_panel: PanelContainer
var shop_title: Label
var shop_coins: Label
var shop_list: ItemList
var pages := PackedStringArray()
var page := 0
var voice := ""
var on_dialogue_closed := Callable()
var shop_items: Array = []
var shopper = null
var enemies_total := -1
var enemies_defeated := 0
var refresh_timer := 0.0
var toast_timer := 0.0
var status_rows := {}
${HUD_BUILD}${HUD_RUNTIME}`
}

export function npcHudScene(scriptPath: string): string {
  return `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path=${JSON.stringify(scriptPath)} id="1_hud"]

[node name="NpcHud" type="CanvasLayer"]
script = ExtResource("1_hud")
`
}
