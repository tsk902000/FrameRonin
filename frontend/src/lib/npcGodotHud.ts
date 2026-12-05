// GDScript for the FrameRonin NPC runtime HUD: party status with portraits and
// HP bars, a quest tracker, a paged dialogue panel with portrait, emote tags and
// optional text-to-speech, a shop window, a numbered quick-action bar and short
// notices. Roles call it via "npc_hud".
import { NPC_EMOTES } from './npcLibrary'
import { EMOTE_CELL } from './npcEmoteArt'

const HUD_TEXT = `const TEXT := {
    "en": {"controls": "WASD move | Shift run | E talk | J attack", "next": "E: next", "shop": "Shop", "buy": "Buy", "close": "Close",
        "coins": "coins", "quest": "Defeat enemies", "done": "All enemies defeated", "joined": "joined the party",
        "bought": "Bought", "poor": "Not enough coins", "defeated": "Defeated - press R to restart",
        "act_attack": "Attack", "act_talk": "Talk", "act_item": "Item", "act_hold": "Party: hold", "act_follow": "Party: follow", "act_cheer": "Cheer",
        "no_item": "No healing item", "used": "Used", "hold": "The party holds position", "follow": "The party follows you"},
    "zh": {"controls": "WASD 移动 | Shift 奔跑 | E 对话 | J 攻击", "next": "E：继续", "shop": "商店", "buy": "购买", "close": "关闭",
        "coins": "铜钱", "quest": "击败敌人", "done": "敌人已全部击败", "joined": "加入了队伍",
        "bought": "已购买", "poor": "铜钱不足", "defeated": "已倒下，按 R 重新开始",
        "act_attack": "攻击", "act_talk": "对话", "act_item": "道具", "act_hold": "队伍：原地待命", "act_follow": "队伍：跟随", "act_cheer": "欢呼",
        "no_item": "没有回复道具", "used": "使用了", "hold": "队伍原地待命", "follow": "队伍跟随你"},
    "ja": {"controls": "WASD 移動 | Shift 走る | E 話す | J 攻撃", "next": "E：次へ", "shop": "店", "buy": "買う", "close": "閉じる",
        "coins": "銭", "quest": "敵を倒す", "done": "敵を全て倒した", "joined": "が仲間になった",
        "bought": "購入", "poor": "お金が足りない", "defeated": "倒れた - R で再開",
        "act_attack": "攻撃", "act_talk": "話す", "act_item": "道具", "act_hold": "仲間：待機", "act_follow": "仲間：同行", "act_cheer": "喝采",
        "no_item": "回復道具がない", "used": "使った", "hold": "仲間はその場で待機", "follow": "仲間がついてくる"},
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
    _build_actions()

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
    var controls := _corner_label(Control.PRESET_BOTTOM_LEFT, 12, -74, 600, -50)
    controls.text = t("controls")

## Numbered quick actions (keys 1-5 or a click): attack, talk, item, party order, cheer.
func _build_actions() -> void:
    action_bar = HBoxContainer.new()
    action_bar.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
    action_bar.offset_left = 12
    action_bar.offset_top = -46
    action_bar.offset_right = 760
    action_bar.offset_bottom = -8
    action_bar.add_theme_constant_override("separation", 6)
    add_child(action_bar)
    for action in ACTIONS:
        var button := Button.new()
        button.focus_mode = Control.FOCUS_NONE
        button.pressed.connect(trigger_action.bind(action))
        action_bar.add_child(button)
        action_buttons.append(button)
    _refresh_actions()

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
    portrait_emote = TextureRect.new()
    portrait_emote.custom_minimum_size = Vector2(36, 36)
    portrait_emote.size = Vector2(36, 36)
    portrait_emote.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    portrait_emote.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    portrait_emote.position = Vector2(72, -4)
    portrait_emote.visible = false
    portrait_rect.add_child(portrait_emote)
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
    speaker_node = speaker
    on_dialogue_closed = on_close
    speaker_label.text = str(speaker.display_name)
    portrait_rect.texture = speaker.portrait()
    dialogue_panel.visible = true
    _show_page()

func _show_page() -> void:
    var parsed := split_emote(pages[page])
    dialogue_text.text = parsed[1]
    speak(parsed[1], voice)
    _show_page_emote(parsed[0])

## [emote, text] for a line that may start with an emote tag such as "[love] Thank you!".
func split_emote(line: String) -> Array:
    var tag := RegEx.create_from_string("^[[]([a-z]+)[]] *")
    var found := tag.search(line)
    if found and EMOTE_IDS.has(found.get_string(1)):
        return [found.get_string(1), line.substr(found.get_end())]
    return ["", line]

func _show_page_emote(emote: String) -> void:
    portrait_emote.visible = false
    if emote == "":
        return
    if is_instance_valid(speaker_node) and speaker_node.has_method("show_emote"):
        speaker_node.show_emote(emote, 2.5)
    var atlas = _emote_atlas()
    if atlas == null:
        return
    var texture := AtlasTexture.new()
    texture.atlas = atlas
    texture.region = Rect2(EMOTE_IDS.find(emote) * EMOTE_CELL, 0, EMOTE_CELL, EMOTE_CELL)
    portrait_emote.texture = texture
    portrait_emote.visible = true

func _emote_atlas():
    var path := str(get_script().resource_path).get_base_dir() + "/emotes.png"
    return load(path) if ResourceLoader.exists(path) else null

func next_page() -> void:
    page += 1
    if page < pages.size():
        _show_page()
        return
    dialogue_panel.visible = false
    portrait_emote.visible = false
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
    shop_merchant = merchant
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
    var bought: bool = shopper.buy(item)
    toast("%s %s" % [t("bought"), str(item.get("name", ""))] if bought else t("poor"))
    if bought and is_instance_valid(shop_merchant):
        shop_merchant.trigger_emote("trade")
    _refresh_coins()
    _refresh_actions()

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
        enemies_total = _count_enemies()
    _refresh_party()
    _refresh_quest()
    _refresh_actions()

## Enemies in the level: placed enemies plus enemy proxies (whose NPC may not be instantiated yet).
func _count_enemies() -> int:
    var count := 0
    for enemy in get_tree().get_nodes_in_group("npc_enemy"):
        if not enemy.has_meta("npc_proxy"):
            count += 1
    for proxy in get_tree().get_nodes_in_group("npc_proxy"):
        if str(proxy.get("role")) == "enemy":
            count += 1
    return count

## Runs one quick action for the player; false while a dialogue or shop is open.
func trigger_action(action: String) -> bool:
    var role = _player_role()
    if is_blocking() or role == null or role.body.dead:
        return false
    role.quick_action(action)
    _refresh_actions()
    return true

func _player_role():
    var player = get_tree().get_first_node_in_group("npc_player")
    return player.get_node_or_null("Role") if player else null

func _refresh_actions() -> void:
    var role = _player_role()
    action_bar.visible = role != null
    for i in ACTIONS.size():
        var key: String = ACTIONS[i]
        var text := t("act_" + key)
        if key == "item" and role:
            text = "%s x%d" % [text, role.potions.size()]
        elif key == "party":
            text = t("act_follow") if role and role.party_hold else t("act_hold")
        action_buttons[i].text = "%d %s" % [i + 1, text]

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

const EMOTE_IDS = `[${NPC_EMOTES.map(id => JSON.stringify(id)).join(', ')}]`

export function npcHudScript(): string {
  return `extends CanvasLayer
## FrameRonin NPC runtime HUD.

${HUD_TEXT}

const ACTIONS := ["attack", "talk", "item", "party", "cheer"]
const EMOTE_IDS := ${EMOTE_IDS}
const EMOTE_CELL := ${EMOTE_CELL}

var lang := "en"
var party_box: VBoxContainer
var action_bar: HBoxContainer
var action_buttons: Array = []
var portrait_emote: TextureRect
var speaker_node = null
var shop_merchant = null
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
