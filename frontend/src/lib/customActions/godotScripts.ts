/**
 * Original GDScript for One Image Custom Godot 4 projects. Sources are written with four-space
 * indentation for readability and converted to tabs, which Godot's script editor uses by default.
 */
function tabs(source: string): string {
  return source.replace(/^(?: {4})+/gm, match => '\t'.repeat(match.length / 4)).trimStart()
}

export const CHARACTER_GD = tabs(`
extends Node2D
## One character made of synchronized layers. CharacterBack owns the playback clock;
## Weapon and CharacterFront copy its animation, frame and progress every frame.

const Data = preload("res://game_data.gd")

@export var animation: StringName = &""
@export var weapon_visible: bool = true:
    set(value):
        weapon_visible = value
        if is_node_ready():
            _apply_weapon()

var weapon_choice: Dictionary = {}

@onready var back: AnimatedSprite2D = $CharacterBack
@onready var weapon: AnimatedSprite2D = get_node_or_null("Weapon")
@onready var front: AnimatedSprite2D = get_node_or_null("CharacterFront")


func _ready() -> void:
    if animation == &"" or not back.sprite_frames.has_animation(animation):
        animation = back.sprite_frames.get_animation_names()[0]
    play(animation)


func _process(_delta: float) -> void:
    _sync_layers()


func has_action(action: StringName) -> bool:
    return back.sprite_frames.has_animation(action)


func play(action: StringName) -> void:
    if not has_action(action):
        push_warning("Unknown action: %s" % action)
        return
    animation = action
    back.stop()
    back.play(action)
    _apply_weapon()
    _sync_layers()


func pause() -> void:
    back.pause()


func resume() -> void:
    back.play()


func is_playing() -> bool:
    return back.is_playing()


func current_action() -> StringName:
    return back.animation


func duration(action: StringName) -> float:
    var frames: SpriteFrames = back.sprite_frames
    var total := 0.0
    for index in frames.get_frame_count(action):
        total += frames.get_frame_duration(action, index)
    return total / maxf(frames.get_animation_speed(action), 0.001)


func weapon_type(action: StringName = &"") -> String:
    var key := String(action if action != &"" else back.animation)
    return String(Data.ACTION_WEAPON.get(key, ""))


func weapon_label() -> String:
    var type := weapon_type()
    var variants: Array = Data.VARIANTS.get(type, [])
    if variants.is_empty() or weapon == null:
        return ""
    return String(variants[_weapon_index(type)]["label"])


func step_weapon(step: int, type: String = "") -> String:
    var chosen := type if type != "" else weapon_type()
    var variants: Array = Data.VARIANTS.get(chosen, [])
    if variants.is_empty() or weapon == null:
        return ""
    weapon_choice[chosen] = posmod(_weapon_index(chosen) + step, variants.size())
    _apply_weapon()
    return String(variants[int(weapon_choice[chosen])]["label"])


func _weapon_index(type: String) -> int:
    var variants: Array = Data.VARIANTS.get(type, [])
    var fallback := int(Data.ACTION_WEAPON_INDEX.get(String(back.animation), 0))
    return clampi(int(weapon_choice.get(type, fallback)), 0, maxi(variants.size() - 1, 0))


func _apply_weapon() -> void:
    if weapon == null:
        return
    var type := weapon_type()
    var variants: Array = Data.VARIANTS.get(type, [])
    weapon.visible = weapon_visible and not variants.is_empty()
    if variants.is_empty():
        return
    var frames: SpriteFrames = load(String(variants[_weapon_index(type)]["frames"]))
    if weapon.sprite_frames != frames:
        weapon.sprite_frames = frames
    _sync_layers()


func _sync_layers() -> void:
    for layer in [weapon, front]:
        if layer == null or layer.sprite_frames == null:
            continue
        if layer.animation != back.animation:
            layer.animation = back.animation
        layer.set_frame_and_progress(back.frame, back.frame_progress)
`)

export const CONTROLS_GD = tabs(`
extends Node2D
## Keyboard play: W/A/S/D move, hold Shift to run, the skill keys play actions and
## [ / ] switch weapon appearances. Key settings rebinds any action and saves it.
## Two movement keys together move diagonally and play the sheet's three-quarter rows
## (down-left, up-left) when it has them; right-hand headings play the left-hand rows turned over.

const Data = preload("res://game_data.gd")
const WALK_SPEED := 140.0
const RUN_SPEED := 260.0
const DIAGONAL_HOLD := 0.08
const ZOOM := 3.0
const MAX_SKILLS := 18
const SAVE_PATH := "user://spritebook_controls.cfg"
const MOVES := ["move_up", "move_left", "move_down", "move_right", "sprint", "weapon_prev", "weapon_next"]

@onready var player: CharacterBody2D = $Player
var characters: Dictionary = {}
var facing := "down"
var mirrored := false
var diagonal := ""
var diagonal_input := Vector2.ZERO
var diagonal_hold := 0.0
var diagonal_shown := false
var busy := 0.0
var active_name := ""
var last_weapon_type := ""
var status: Label
var rebinding := ""
var bind_buttons: Dictionary = {}


func _ready() -> void:
    for child in player.get_children():
        if child.has_method("play"):
            characters[String(child.name)] = child
    _load_bindings()
    _build_ui()
    player.position = get_viewport_rect().size * Vector2(0.5, 0.62)
    _locomotion(false, false)
    get_viewport().size_changed.connect(queue_redraw)


func _draw() -> void:
    var area := get_viewport_rect().size
    draw_rect(Rect2(Vector2.ZERO, area), Color(0.15, 0.18, 0.21))
    for x in range(0, int(area.x) + 1, 32):
        draw_line(Vector2(x, 0), Vector2(x, area.y), Color(0.21, 0.25, 0.29))
    for y in range(0, int(area.y) + 1, 32):
        draw_line(Vector2(0, y), Vector2(area.x, y), Color(0.21, 0.25, 0.29))


func _physics_process(delta: float) -> void:
    var input := Input.get_vector("move_left", "move_right", "move_up", "move_down")
    var running := Input.is_action_pressed("sprint")
    if input != Vector2.ZERO:
        _update_facing(input, delta)
    else:
        diagonal_hold = 0.0
    player.velocity = input * (RUN_SPEED if running else WALK_SPEED)
    player.move_and_slide()
    var area := get_viewport_rect().size
    player.position = player.position.clamp(Vector2(32, 180), area - Vector2(32, 16))
    if busy > 0.0:
        busy -= delta
        if busy > 0.0:
            return
    _locomotion(input != Vector2.ZERO, running)


func _update_facing(input: Vector2, delta: float) -> void:
    if absf(input.x) >= absf(input.y):
        facing = "left"
        mirrored = input.x > 0.0
    else:
        facing = "down" if input.y > 0.0 else "up"
        mirrored = false
    # A heading within 22.5 degrees of a diagonal counts as that diagonal.
    if posmod(roundi(input.angle() / (PI / 4.0)), 2) == 1:
        diagonal = "down_left" if input.y > 0.0 else "up_left"
        diagonal_input = input
        diagonal_hold = DIAGONAL_HOLD
        return
    # Two keys are never let go in the same instant, so a diagonal outlasts one of its own two keys by a moment and
    # the character stops facing the way it was walking. A key that turns it away ends the diagonal at once.
    diagonal_hold -= delta
    if diagonal_hold <= 0.0 or input.dot(diagonal_input) <= 0.0:
        diagonal = ""


## The headings to look for a row under, nearest first, each with whether its row is turned over to face right.
func _headings() -> Array:
    var headings: Array = [[facing, mirrored], ["down", false]]
    if diagonal != "":
        headings.push_front([diagonal, diagonal_input.x > 0.0])
    return headings


## Which side the character is shown facing. A diagonal that was pressed counts only while one of its rows is on
## screen: a sheet without three-quarter rows shows the four-way heading, and a skill follows what is shown.
func _facing_right() -> bool:
    return diagonal_input.x > 0.0 if diagonal_shown else mirrored


## A row drawn facing left, or three-quarters left, is turned over to face right; one drawn facing down or up never is.
func _flips(view: String, to_the_right: bool) -> bool:
    return to_the_right and view != "down" and view != "up"


func _locomotion(moving: bool, running: bool) -> void:
    var kinds: Array = ["idle"]
    if moving:
        kinds = ["run", "walk", "idle"] if running else ["walk", "idle"]
    # A sheet rarely holds every row: a heading it lacks borrows the nearest one, and a run it lacks is walked.
    for kind in kinds:
        for heading in _headings():
            var key := "%s_%s" % [kind, heading[0]]
            if Data.LOCOMOTION.has(key):
                var entry: Array = Data.LOCOMOTION[key]
                diagonal_shown = diagonal != "" and String(heading[0]) == diagonal
                _show(String(entry[0]), StringName(entry[1]), _flips(String(entry[2]), bool(heading[1])), false)
                return


func _show(node_name: String, action: StringName, flip: bool, restart: bool) -> void:
    var character = characters.get(node_name)
    if character == null:
        return
    for other in characters.values():
        other.visible = other == character
    character.scale = Vector2(-ZOOM if flip else ZOOM, ZOOM)
    if restart or active_name != node_name or character.current_action() != action:
        character.play(action)
    active_name = node_name


func _play_skill(index: int) -> void:
    if index >= Data.SKILLS.size():
        return
    var skill: Array = Data.SKILLS[index]
    var character = characters.get(String(skill[0]))
    if character == null:
        return
    _show(String(skill[0]), StringName(skill[1]), _flips(String(skill[3]), _facing_right()), true)
    busy = character.duration(StringName(skill[1]))
    var type: String = character.weapon_type()
    if type != "":
        last_weapon_type = type
    status.text = "%s · %s" % [_key_text("skill_%d" % (index + 1)), String(skill[2])]


func _switch_weapon(step: int) -> void:
    var character = characters.get(active_name)
    if character == null:
        return
    var type: String = character.weapon_type()
    if type == "":
        type = last_weapon_type
    var label: String = character.step_weapon(step, type)
    if label != "":
        last_weapon_type = type
        status.text = String(Data.TEXT["weapon"]) + label


func _unhandled_input(event: InputEvent) -> void:
    if rebinding != "":
        return
    for index in mini(Data.SKILLS.size(), MAX_SKILLS):
        if event.is_action_pressed("skill_%d" % (index + 1)):
            _play_skill(index)
            get_viewport().set_input_as_handled()
            return
    if event.is_action_pressed("weapon_prev"):
        _switch_weapon(-1)
    elif event.is_action_pressed("weapon_next"):
        _switch_weapon(1)


func _input(event: InputEvent) -> void:
    if rebinding == "":
        return
    var key := event as InputEventKey
    if key == null or not key.pressed or key.echo:
        return
    _bind(rebinding, key.physical_keycode if key.physical_keycode != KEY_NONE else key.keycode)
    _save_bindings()
    rebinding = ""
    _refresh_buttons()
    get_viewport().set_input_as_handled()


func _bind(action: String, code: Key) -> void:
    var event := InputEventKey.new()
    event.physical_keycode = code
    InputMap.action_erase_events(action)
    InputMap.action_add_event(action, event)


func _bindable() -> Array:
    var actions: Array = MOVES.duplicate()
    for index in mini(Data.SKILLS.size(), MAX_SKILLS):
        actions.append("skill_%d" % (index + 1))
    return actions


func _load_bindings() -> void:
    var config := ConfigFile.new()
    if config.load(SAVE_PATH) != OK or not config.has_section("keys"):
        return
    for action in config.get_section_keys("keys"):
        var code := int(config.get_value("keys", action, 0))
        if InputMap.has_action(action) and code > 0:
            _bind(action, code as Key)


func _save_bindings() -> void:
    var config := ConfigFile.new()
    for action in _bindable():
        for item in InputMap.action_get_events(action):
            var key := item as InputEventKey
            if key != null:
                config.set_value("keys", action, int(key.physical_keycode if key.physical_keycode != KEY_NONE else key.keycode))
                break
    config.save(SAVE_PATH)


func _key_text(action: String) -> String:
    for item in InputMap.action_get_events(action):
        var key := item as InputEventKey
        if key != null:
            return OS.get_keycode_string(key.physical_keycode if key.physical_keycode != KEY_NONE else key.keycode)
    return "-"


func _action_label(action: String) -> String:
    if action.begins_with("skill_"):
        var skill: Array = Data.SKILLS[int(action.trim_prefix("skill_")) - 1]
        return String(skill[2])
    return String(Data.TEXT.get(action, action))


func _start_rebind(action: String, button: Button) -> void:
    rebinding = action
    button.text = String(Data.TEXT["press_key"])


func _refresh_buttons() -> void:
    for action in bind_buttons:
        bind_buttons[action].text = _key_text(action)


func _build_ui() -> void:
    var layer := CanvasLayer.new()
    add_child(layer)
    var panel := PanelContainer.new()
    panel.position = Vector2(12, 12)
    layer.add_child(panel)
    var rows := VBoxContainer.new()
    panel.add_child(rows)
    var hint := Label.new()
    hint.text = String(Data.TEXT["controls_hint"])
    rows.add_child(hint)
    status = Label.new()
    rows.add_child(status)
    var bar := HBoxContainer.new()
    rows.add_child(bar)
    var settings := CheckButton.new()
    settings.text = String(Data.TEXT["settings"])
    bar.add_child(settings)
    var preview := Button.new()
    preview.text = String(Data.TEXT["to_preview"])
    preview.pressed.connect(func() -> void: get_tree().change_scene_to_file("res://preview.tscn"))
    bar.add_child(preview)
    var grid := GridContainer.new()
    grid.columns = 4
    grid.visible = false
    rows.add_child(grid)
    settings.toggled.connect(func(open: bool) -> void: grid.visible = open)
    for action in _bindable():
        var label := Label.new()
        label.text = _action_label(action)
        grid.add_child(label)
        var button := Button.new()
        button.custom_minimum_size = Vector2(72, 0)
        button.pressed.connect(_start_rebind.bind(action, button))
        bind_buttons[action] = button
        grid.add_child(button)
    _refresh_buttons()
`)

export const PREVIEW_GD = tabs(`
extends Node2D
## Animation preview: choose an action, pause, replay, zoom and switch weapon appearances.

const Data = preload("res://game_data.gd")

var characters: Dictionary = {}
var zoom := 3.0
var picker: OptionButton
var weapon_label: Label
var playback: Button
var current_name := ""


func _ready() -> void:
    for child in get_children():
        if child.has_method("play"):
            characters[String(child.name)] = child
    _build_ui()
    _select(0)
    get_viewport().size_changed.connect(_layout)
    _layout()


func _draw() -> void:
    var area := get_viewport_rect().size
    draw_rect(Rect2(Vector2.ZERO, area), Color(0.2, 0.22, 0.25))
    draw_line(Vector2(0, area.y * 0.72), Vector2(area.x, area.y * 0.72), Color(0.32, 0.35, 0.39), 2.0)


func _layout() -> void:
    var area := get_viewport_rect().size
    for character in characters.values():
        character.position = Vector2(area.x * 0.5, area.y * 0.72)
        character.scale = Vector2(zoom, zoom)
    queue_redraw()


func _button(parent: Node, text: String, callback: Callable) -> Button:
    var button := Button.new()
    button.text = text
    button.pressed.connect(callback)
    parent.add_child(button)
    return button


func _build_ui() -> void:
    var layer := CanvasLayer.new()
    add_child(layer)
    var panel := PanelContainer.new()
    panel.position = Vector2(12, 12)
    layer.add_child(panel)
    var rows := VBoxContainer.new()
    panel.add_child(rows)
    var top := HBoxContainer.new()
    rows.add_child(top)
    picker = OptionButton.new()
    picker.custom_minimum_size = Vector2(260, 0)
    for entry in Data.PREVIEW:
        picker.add_item(String(entry[2]))
    picker.item_selected.connect(_select)
    top.add_child(picker)
    playback = _button(top, String(Data.TEXT["pause"]), _toggle)
    _button(top, String(Data.TEXT["replay"]), _replay)
    var tools := HBoxContainer.new()
    rows.add_child(tools)
    _button(tools, "-", func() -> void: _zoom(zoom / 1.25))
    _button(tools, "+", func() -> void: _zoom(zoom * 1.25))
    _button(tools, "[", func() -> void: _step_weapon(-1))
    _button(tools, "]", func() -> void: _step_weapon(1))
    weapon_label = Label.new()
    tools.add_child(weapon_label)
    var weapon_toggle := CheckButton.new()
    weapon_toggle.text = String(Data.TEXT["show_weapon"])
    weapon_toggle.button_pressed = true
    weapon_toggle.toggled.connect(_show_weapon)
    tools.add_child(weapon_toggle)
    _button(rows, String(Data.TEXT["to_controls"]), func() -> void: get_tree().change_scene_to_file("res://controls.tscn"))


func _current():
    return characters.get(current_name)


func _select(index: int) -> void:
    if index < 0 or index >= Data.PREVIEW.size():
        return
    var entry: Array = Data.PREVIEW[index]
    current_name = String(entry[0])
    for key in characters:
        characters[key].visible = key == current_name
    var character = _current()
    if character != null:
        character.play(StringName(entry[1]))
    picker.select(index)
    _update_weapon_label()


func _toggle() -> void:
    var character = _current()
    if character == null:
        return
    if character.is_playing():
        character.pause()
    else:
        character.resume()


func _replay() -> void:
    _select(picker.selected)


func _zoom(value: float) -> void:
    zoom = clampf(value, 0.5, 12.0)
    _layout()


func _step_weapon(step: int) -> void:
    var character = _current()
    if character != null:
        character.step_weapon(step)
    _update_weapon_label()


func _show_weapon(shown: bool) -> void:
    for character in characters.values():
        character.weapon_visible = shown


func _update_weapon_label() -> void:
    var character = _current()
    var label := ""
    if character != null:
        label = character.weapon_label()
    weapon_label.text = String(Data.TEXT["weapon"]) + label if label != "" else ""


func _process(_delta: float) -> void:
    var character = _current()
    if character != null and playback != null:
        playback.text = String(Data.TEXT["pause"]) if character.is_playing() else String(Data.TEXT["play"])


func _unhandled_input(event: InputEvent) -> void:
    if event.is_action_pressed("weapon_prev"):
        _step_weapon(-1)
    elif event.is_action_pressed("weapon_next"):
        _step_weapon(1)
`)
