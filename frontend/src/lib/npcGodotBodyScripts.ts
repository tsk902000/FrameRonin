// GDScript for FrameRonin NPC bodies. The 2D and 3D bodies expose the same API
// (planar_position, move_planar, play_action, take_damage, portrait...) so the
// role scripts in npcGodotRoleScripts.ts work in either dimension. Distances
// are metres in both; the 2D body converts with PIXELS_PER_METER.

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

var hp := 10
var dead := false
var running := false
var desired_motion := Vector2.ZERO
var action_playing := false
var spawn_position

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
    var dx: float = target.x - planar_position().x
    if absf(dx) > 0.05:
        set_facing(dx < 0.0)

func set_facing(left: bool) -> void:
    if sprite.flip_h != left:
        sprite.flip_h = left
        _on_frame_changed()

func has_clip(clip: String) -> bool:
    return sprite.sprite_frames != null and sprite.sprite_frames.has_animation(clip)

## The clip mapped to a gameplay action, or the clip of that name.
func resolve_clip(clip: String) -> String:
    var mapped := str(clip_map.get(clip, clip))
    return mapped if has_clip(mapped) else clip

func play_loop(clip: String) -> void:
    var chosen := resolve_clip(clip)
    if not has_clip(chosen) and clip == "run":
        chosen = resolve_clip("walk")
    if not has_clip(chosen):
        chosen = resolve_clip("idle")
    if not has_clip(chosen):
        chosen = String(sprite.sprite_frames.get_animation_names()[0])
    if String(sprite.animation) != chosen or not sprite.is_playing():
        sprite.play(chosen)

func play_action(clip: String) -> bool:
    var chosen := resolve_clip(clip)
    if dead or not has_clip(chosen):
        return false
    action_playing = true
    sprite.play(chosen)
    if sprite.sprite_frames.get_animation_loop(chosen):
        get_tree().create_timer(0.6).timeout.connect(func(): action_playing = false)
    return true

func _on_animation_finished() -> void:
    action_playing = false

func _choose_motion_clip(motion: Vector2) -> void:
    if absf(motion.x) > 0.05:
        set_facing(motion.x < 0.0)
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
        dead = true
        desired_motion = Vector2.ZERO
        defeated.emit()
    else:
        play_action("hit")

func heal(amount: int) -> void:
    if dead or amount <= 0:
        return
    hp = mini(max_hp, hp + amount)
    spawn_float_text("+%d" % amount, Color(0.45, 1.0, 0.55))
    _update_tag()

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
    if global_position.y < -30.0:
        position = spawn_position
        velocity = Vector3.ZERO
    if not dead and not action_playing:
        _choose_motion_clip(motion)
    _update_weapon()

func sprite_height() -> float:
    var texture := portrait()
    return (float(texture.get_height()) if texture else 64.0) * sprite.pixel_size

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

func _physics_process(_delta: float) -> void:
    var motion := Vector2.ZERO if dead else desired_motion
    velocity = motion * PIXELS_PER_METER
    move_and_slide()
    if not dead and not action_playing:
        _choose_motion_clip(motion)

func sprite_height() -> float:
    var texture := portrait()
    return (float(texture.get_height()) if texture else 64.0) * sprite.scale.y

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
