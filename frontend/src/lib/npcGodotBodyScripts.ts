// GDScript for FrameRonin NPC bodies. The 2D and 3D bodies expose the same API
// (planar_position, move_planar, play_action, take_damage, portrait, show_emote...)
// so the role scripts in npcGodotRoleScripts.ts work in either dimension. Distances
// are metres in both; the 2D body converts with PIXELS_PER_METER.
import { NPC_EMOTES } from './npcLibrary'
import { EMOTE_CELL } from './npcEmoteArt'

const EMOTE_IDS = `[${NPC_EMOTES.map(id => JSON.stringify(id)).join(', ')}]`

const SHARED = `
signal damaged(amount: int)
signal defeated

@export var npc_id := ""
@export var display_name := ""
@export var max_hp := 10
@export var dialogue_lines := PackedStringArray()
@export var voice_lang := ""
@export var sprite_pivot := Vector2.ZERO
@export var attack_clip := "attack"
## Weapon grip in sprite pixels from the pivot; z is the angle in degrees.
@export var weapon_grip := Vector3.ZERO
## Clip name -> Array of Vector3 grips (or null) overriding the default per frame.
@export var weapon_frames := {}
@export var weapon_swing := 0.0
## Gameplay action (idle, walk, run, attack, hit) -> clip name in the SpriteFrames.
@export var clip_map := {}
## Gameplay action -> {direction: clip} for 4- or 8-direction sheets. Directions are
## down, left, right, up, down_left, down_right, up_left and up_right on screen; a
## missing side plays the opposite side mirrored.
@export var direction_clips := {}
## Trigger (greet, aggro, hurt, defeat, join, trade, victory) -> emote id or "none".
@export var emotes := {}

const EMOTE_IDS := ${EMOTE_IDS}
const EMOTE_CELL := ${EMOTE_CELL}
const OCTANTS := ["right", "down_right", "down", "down_left", "left", "up_left", "up", "up_right"]
const DIRECTION_FALLBACK := {
    "down": ["down", "down_right", "down_left", "right", "left"], "up": ["up", "up_right", "up_left", "right", "left"],
    "left": ["left", "down_left", "up_left", "down", "up"], "right": ["right", "down_right", "up_right", "down", "up"],
    "down_left": ["down_left", "left", "down"], "down_right": ["down_right", "right", "down"],
    "up_left": ["up_left", "left", "up"], "up_right": ["up_right", "right", "up"],
}
const DIRECTION_MIRROR := {"left": "right", "right": "left", "down_left": "down_right", "down_right": "down_left",
    "up_left": "up_right", "up_right": "up_left", "down": "down", "up": "up"}

var hp := 10
var dead := false
var running := false
var desired_motion := Vector2.ZERO
var action_playing := false
var spawn_position
## Screen direction the body faces (see OCTANTS), used by directional clips.
var facing_dir := "down"
var face_left := false
var current_emote := ""
var emote_timer := 0.0
var emote_node = null
var emote_atlas: Texture2D = null

@onready var sprite = $Sprite
@onready var weapon = get_node_or_null("WEAPON_PATH")
@onready var tag = get_node_or_null("Tag")

func _ready() -> void:
    hp = max_hp
    spawn_position = position
    add_to_group("npc")
    sprite.animation_finished.connect(_on_animation_finished)
    sprite.frame_changed.connect(_on_frame_changed)
    sprite.animation_changed.connect(_on_frame_changed)
    _update_tag()
    play_loop("idle")
    _on_frame_changed()

func move_planar(velocity_mps: Vector2) -> void:
    desired_motion = velocity_mps

func face_toward(target: Vector2) -> void:
    var offset: Vector2 = target - planar_position()
    if absf(offset.x) > 0.05:
        set_facing(offset.x < 0.0)
    set_motion_facing(offset)

func set_facing(left: bool) -> void:
    face_left = left
    _set_flip(left)

func _set_flip(flip: bool) -> void:
    if sprite.flip_h != flip:
        sprite.flip_h = flip
        _on_frame_changed()

## Screen direction name of a screen-space vector (y down), in eight sectors.
func direction_name(v: Vector2) -> String:
    return OCTANTS[posmod(int(round(v.angle() / (PI / 4.0))), 8)]

func set_motion_facing(motion: Vector2) -> void:
    if motion.length() > 0.05:
        facing_dir = direction_name(screen_vector(motion))

## [clip, flip] for an action with a directional set, or [] to use the plain clip.
func _directional(action: String) -> Array:
    if not direction_clips.has(action):
        return []
    var options: Dictionary = direction_clips[action]
    for candidate in DIRECTION_FALLBACK.get(facing_dir, [facing_dir]):
        var clip := str(options.get(candidate, ""))
        if clip != "" and has_clip(clip):
            return [clip, false]
        var mirror := str(DIRECTION_MIRROR.get(candidate, candidate))
        var mirrored := str(options.get(mirror, ""))
        if mirror != candidate and mirrored != "" and has_clip(mirrored):
            return [mirrored, true]
    return []

func has_clip(clip: String) -> bool:
    return sprite.sprite_frames != null and sprite.sprite_frames.has_animation(clip)

## The clip mapped to a gameplay action, or the clip of that name.
func resolve_clip(clip: String) -> String:
    var mapped := str(clip_map.get(clip, clip))
    return mapped if has_clip(mapped) else clip

func play_loop(clip: String) -> void:
    var action := clip
    if action == "run" and not direction_clips.has("run") and not has_clip(resolve_clip("run")):
        action = "walk"
    var pick := _directional(action)
    if pick.size() == 2:
        _set_flip(bool(pick[1]))
        if String(sprite.animation) != str(pick[0]) or not sprite.is_playing():
            sprite.play(str(pick[0]))
        return
    _set_flip(face_left)
    var chosen := resolve_clip(clip)
    if not has_clip(chosen) and clip == "run":
        chosen = resolve_clip("walk")
    if not has_clip(chosen):
        chosen = resolve_clip("idle")
    if not has_clip(chosen):
        chosen = String(sprite.sprite_frames.get_animation_names()[0])
    if String(sprite.animation) != chosen or not sprite.is_playing():
        sprite.play(chosen)

## The gameplay action whose directional set plays \`clip\`: the clip's own name, the action mapped to it, or
## "attack" for the attack clip, which an enemy may name anything (its role passes that name).
func _action_of(clip: String) -> String:
    if direction_clips.has(clip):
        return clip
    for action in clip_map:
        if str(clip_map[action]) == clip and direction_clips.has(action):
            return str(action)
    if direction_clips.has("attack") and (clip == attack_clip or resolve_clip(clip) == attack_clip):
        return "attack"
    return clip

func play_action(clip: String) -> bool:
    var pick := _directional(_action_of(clip))
    var chosen := str(pick[0]) if pick.size() == 2 else resolve_clip(clip)
    if dead or not has_clip(chosen):
        return false
    action_playing = true
    _set_flip(bool(pick[1]) if pick.size() == 2 else face_left)
    sprite.play(chosen)
    if sprite.sprite_frames.get_animation_loop(chosen):
        get_tree().create_timer(0.6).timeout.connect(func(): action_playing = false)
    return true

func _on_animation_finished() -> void:
    action_playing = false

func _choose_motion_clip(motion: Vector2) -> void:
    if absf(motion.x) > 0.05:
        set_facing(motion.x < 0.0)
    set_motion_facing(motion)
    if motion.length() < 0.1:
        play_loop("idle")
    elif running:
        play_loop("run")
    else:
        play_loop("walk")

func portrait() -> Texture2D:
    if sprite.sprite_frames == null:
        return null
    var idle := resolve_clip("idle")
    var clip := idle if has_clip(idle) else String(sprite.sprite_frames.get_animation_names()[0])
    return sprite.sprite_frames.get_frame_texture(clip, 0)

func take_damage(amount: int, _source = null) -> void:
    if dead or amount <= 0:
        return
    hp = maxi(0, hp - amount)
    damaged.emit(amount)
    spawn_float_text("-%d" % amount, Color(1.0, 0.35, 0.3))
    sprite.modulate = Color(1.0, 0.45, 0.45)
    create_tween().tween_property(sprite, "modulate", Color.WHITE, 0.25)
    _update_tag()
    if hp == 0:
        trigger_emote("defeat")
        dead = true
        desired_motion = Vector2.ZERO
        defeated.emit()
    else:
        trigger_emote("hurt")
        play_action("hit")

func heal(amount: int) -> void:
    if dead or amount <= 0:
        return
    hp = mini(max_hp, hp + amount)
    spawn_float_text("+%d" % amount, Color(0.45, 1.0, 0.55))
    _update_tag()

func emote_for(trigger: String) -> String:
    return str(emotes.get(trigger, "none"))

func trigger_emote(trigger: String) -> void:
    show_emote(emote_for(trigger))

## Shows an emote bubble (see EMOTE_IDS) above the head for a few seconds.
func show_emote(emote: String, seconds: float = 1.8) -> void:
    var index := EMOTE_IDS.find(emote)
    if index < 0:
        return
    if emote_atlas == null:
        var path := str(get_script().resource_path).get_base_dir() + "/emotes.png"
        emote_atlas = load(path) if ResourceLoader.exists(path) else null
    if emote_atlas == null:
        return
    var texture := AtlasTexture.new()
    texture.atlas = emote_atlas
    texture.region = Rect2(index * EMOTE_CELL, 0, EMOTE_CELL, EMOTE_CELL)
    var bubble = _emote_bubble()
    bubble.texture = texture
    bubble.visible = true
    current_emote = emote
    emote_timer = seconds

func _update_emote(delta: float) -> void:
    if emote_timer <= 0.0:
        return
    emote_timer -= delta
    if emote_timer <= 0.0 and emote_node:
        emote_node.visible = false
        current_emote = ""

func vanish() -> void:
    $Collision.set_deferred("disabled", true)
    var tween := create_tween()
    tween.tween_property(sprite, "modulate:a", 0.0, 0.6)
    tween.tween_callback(queue_free)

func lie_down() -> void:
    $Collision.set_deferred("disabled", true)
    var hit := resolve_clip("hit")
    if has_clip(hit):
        sprite.play(hit)
    sprite.modulate = Color(0.55, 0.55, 0.6, 0.85)
    if tag:
        tag.visible = false

func set_weapon_texture(texture: Texture2D) -> void:
    if weapon == null:
        return
    weapon.texture = texture
    weapon.visible = texture != null
    _update_weapon()

func current_grip() -> Vector3:
    var clip := String(sprite.animation)
    var frame: int = sprite.frame
    if weapon_frames.has(clip):
        var list: Array = weapon_frames[clip]
        if frame < list.size() and list[frame] != null:
            return list[frame]
    if clip == resolve_clip(attack_clip) and weapon_swing > 0.0:
        var count: int = sprite.sprite_frames.get_frame_count(clip)
        if count > 1:
            var t := float(frame) / float(count - 1)
            return Vector3(weapon_grip.x, weapon_grip.y, weapon_grip.z - weapon_swing * 0.5 + weapon_swing * t)
    return weapon_grip

func _update_tag() -> void:
    if tag == null:
        return
    tag.text = display_name if hp >= max_hp else "%s  HP %d/%d" % [display_name, hp, max_hp]

func _on_frame_changed() -> void:
    if sprite.sprite_frames == null:
        return
    var texture: Texture2D = sprite.sprite_frames.get_frame_texture(sprite.animation, sprite.frame)
    if texture:
        var size := texture.get_size()
        var x := (sprite_pivot.x - size.x) if sprite.flip_h else -sprite_pivot.x
        sprite.offset = Vector2(x, PIVOT_Y)
    _update_weapon()
`

const BODY_3D = `extends CharacterBody3D
## FrameRonin NPC body (3D). Role behaviour lives in the child node "Role".
${SHARED.replace('WEAPON_PATH', 'Weapon').replace('PIVOT_Y', 'sprite_pivot.y - size.y')}
const GRAVITY := 18.0
## Metres the weapon sits in front of the billboard so the two quads never z-fight.
const WEAPON_DEPTH := 0.01

func planar_position() -> Vector2:
    return Vector2(global_position.x, global_position.z)

func _physics_process(delta: float) -> void:
    var motion := Vector2.ZERO if dead else desired_motion
    velocity.x = motion.x
    velocity.z = motion.y
    if not is_on_floor():
        velocity.y -= GRAVITY * delta
    move_and_slide()
    _update_emote(delta)
    if global_position.y < -30.0:
        position = spawn_position
        velocity = Vector3.ZERO
    if not dead and not action_playing:
        _choose_motion_clip(motion)
    _update_weapon()

func sprite_height() -> float:
    var texture := portrait()
    return (float(texture.get_height()) if texture else 64.0) * sprite.pixel_size

## A planar velocity seen from the current camera: x to the right of the screen, y down the screen.
func screen_vector(planar: Vector2) -> Vector2:
    var camera := get_viewport().get_camera_3d()
    if camera == null:
        return planar
    var right := Vector2(camera.global_transform.basis.x.x, camera.global_transform.basis.x.z)
    var forward := Vector2(-camera.global_transform.basis.z.x, -camera.global_transform.basis.z.z)
    if right.length() < 0.001 or forward.length() < 0.001:
        return planar
    return Vector2(planar.dot(right.normalized()), -planar.dot(forward.normalized()))

func _emote_bubble():
    if emote_node == null:
        emote_node = Sprite3D.new()
        emote_node.name = "Emote"
        emote_node.billboard = BaseMaterial3D.BILLBOARD_ENABLED
        emote_node.no_depth_test = true
        emote_node.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
        emote_node.pixel_size = 0.02
        add_child(emote_node)
    emote_node.position = Vector3(0.0, sprite_height() + 0.75, 0.0)
    return emote_node

func attach_camera(distance: float) -> void:
    var camera := Camera3D.new()
    camera.name = "FollowCamera"
    add_child(camera)
    camera.position = Vector3(0.0, distance * 0.75, distance)
    camera.look_at(global_position + Vector3(0.0, 1.0, 0.0), Vector3.UP)
    camera.current = true

func spawn_float_text(text: String, color: Color) -> void:
    var label := Label3D.new()
    label.text = text
    label.modulate = color
    label.font_size = 56
    label.outline_size = 12
    label.pixel_size = 0.008
    label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    label.no_depth_test = true
    get_parent().add_child(label)
    label.position = position + Vector3(0.0, sprite_height() + 0.2, 0.0)
    var tween := label.create_tween()
    tween.set_parallel(true)
    tween.tween_property(label, "position:y", label.position.y + 0.9, 0.8)
    tween.tween_property(label, "modulate:a", 0.0, 0.8)
    tween.chain().tween_callback(label.queue_free)

func _update_weapon() -> void:
    if weapon == null or not weapon.visible or weapon.texture == null:
        return
    var grip := current_grip()
    var right := Vector3.RIGHT
    var camera := get_viewport().get_camera_3d()
    if camera:
        right = camera.global_transform.basis.x
        right.y = 0.0
        right = right.normalized() if right.length() > 0.001 else Vector3.RIGHT
    # Toward the camera; taken before the flip, which would point it away.
    var toward := right.cross(Vector3.UP)
    if sprite.flip_h:
        right = -right
    var px: float = sprite.pixel_size
    var b := Basis(right, Vector3.UP, right.cross(Vector3.UP)) * Basis(Vector3.BACK, deg_to_rad(-grip.z))
    var origin: Vector3 = sprite.global_position + right * grip.x * px + Vector3.UP * (-grip.y) * px + toward * WEAPON_DEPTH
    weapon.global_transform = Transform3D(b, origin)
`

const BODY_2D = `extends CharacterBody2D
## FrameRonin NPC body (2D, top-down). Role behaviour lives in the child node "Role".
${SHARED.replace('WEAPON_PATH', 'Sprite/Weapon').replace('PIVOT_Y', '-sprite_pivot.y')}
const PIXELS_PER_METER := 36.0

func planar_position() -> Vector2:
    return global_position / PIXELS_PER_METER

func _physics_process(delta: float) -> void:
    var motion := Vector2.ZERO if dead else desired_motion
    velocity = motion * PIXELS_PER_METER
    move_and_slide()
    _update_emote(delta)
    if not dead and not action_playing:
        _choose_motion_clip(motion)

func sprite_height() -> float:
    var texture := portrait()
    return (float(texture.get_height()) if texture else 64.0) * sprite.scale.y

## Top-down 2D: screen space is planar space.
func screen_vector(planar: Vector2) -> Vector2:
    return planar

func _emote_bubble():
    if emote_node == null:
        emote_node = Sprite2D.new()
        emote_node.name = "Emote"
        emote_node.z_index = 60
        emote_node.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
        add_child(emote_node)
    emote_node.position = Vector2(0.0, -sprite_height() - 42.0)
    return emote_node

func attach_camera(distance: float) -> void:
    var camera := Camera2D.new()
    camera.name = "FollowCamera"
    camera.zoom = Vector2.ONE * clampf(16.0 / distance, 0.5, 4.0)
    camera.position_smoothing_enabled = true
    add_child(camera)
    camera.make_current()

func spawn_float_text(text: String, color: Color) -> void:
    var label := Label.new()
    label.text = text
    label.modulate = color
    label.z_index = 100
    label.add_theme_font_size_override("font_size", 14)
    label.add_theme_constant_override("outline_size", 4)
    label.add_theme_color_override("font_outline_color", Color.BLACK)
    get_parent().add_child(label)
    label.position = position + Vector2(-10.0, -sprite_height() - 18.0)
    var tween := label.create_tween()
    tween.set_parallel(true)
    tween.tween_property(label, "position:y", label.position.y - 28.0, 0.8)
    tween.tween_property(label, "modulate:a", 0.0, 0.8)
    tween.chain().tween_callback(label.queue_free)

func _update_weapon() -> void:
    if weapon == null or not weapon.visible or weapon.texture == null:
        return
    var grip := current_grip()
    var face := -1.0 if sprite.flip_h else 1.0
    weapon.position = Vector2(grip.x * face, grip.y)
    weapon.rotation = deg_to_rad(grip.z) * face
    weapon.scale = Vector2(absf(weapon.scale.x) * face, weapon.scale.y)
`

export function npcBodyScripts(): { body2d: string; body3d: string } {
  return { body2d: BODY_2D, body3d: BODY_3D }
}
