/** Locally authored GDScript and project files for the playable Map Stitch Godot 4.3+ export. */

export interface PlayerScriptOptions {
  characterPaths: readonly string[]
  frameCount: number
  speed: number
  sideView: boolean
}

function gdString(value: string): string {
  return JSON.stringify(value)
}

export function playerScript(options: PlayerScriptOptions): string {
  const paths = options.characterPaths.map(gdString).join(', ')
  return `extends CharacterBody2D
## Map Stitch player. WASD / arrow keys move, Q / E switch character, mouse wheel zooms.
## In side-scrolling maps W, Up or Space jumps.

const CHARACTERS: Array[String] = [${paths}]
const FRAME_COUNT := ${options.frameCount}
const SPEED := ${options.speed.toFixed(1)}
const SIDE_VIEW := ${options.sideView ? 'true' : 'false'}
const GRAVITY := 1400.0
const JUMP_SPEED := 620.0
const ZOOM_STEP := 1.15
const ZOOM_MIN := 0.2
const ZOOM_MAX := 8.0
const FRAME_SECONDS := 0.12

var character_index := 0
var frame_clock := 0.0
var walking := false
var sheets: Array[Texture2D] = []

@onready var sprite: Sprite2D = $Sprite
@onready var camera: Camera2D = $Camera


func _ready() -> void:
\t# The runtime regions script and the tile streamer follow actors in this group.
\tadd_to_group("player")
\tif not SIDE_VIEW:
\t\tmotion_mode = CharacterBody2D.MOTION_MODE_FLOATING
\tfor path in CHARACTERS:
\t\tsheets.append(load(path + "-idle.png") as Texture2D)
\t\tsheets.append(load(path + "-walk.png") as Texture2D)
\t_apply_texture()


func _physics_process(delta: float) -> void:
\tvar x_axis := _axis(KEY_A, KEY_LEFT, KEY_D, KEY_RIGHT)
\tif SIDE_VIEW:
\t\tvelocity.x = x_axis * SPEED
\t\tvelocity.y += GRAVITY * delta
\t\tvar jump := Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP) or Input.is_key_pressed(KEY_SPACE)
\t\tif jump and is_on_floor():
\t\t\tvelocity.y = -JUMP_SPEED
\telse:
\t\tvar direction := Vector2(x_axis, _axis(KEY_W, KEY_UP, KEY_S, KEY_DOWN))
\t\tvelocity = direction.normalized() * SPEED
\tmove_and_slide()
\tif x_axis != 0.0:
\t\tsprite.flip_h = x_axis < 0.0
\tvar moving := absf(velocity.x) > 1.0 or (not SIDE_VIEW and absf(velocity.y) > 1.0)
\t_animate(delta, moving)


func _axis(negative_a: Key, negative_b: Key, positive_a: Key, positive_b: Key) -> float:
\tvar value := 0.0
\tif Input.is_key_pressed(negative_a) or Input.is_key_pressed(negative_b):
\t\tvalue -= 1.0
\tif Input.is_key_pressed(positive_a) or Input.is_key_pressed(positive_b):
\t\tvalue += 1.0
\treturn value


func _animate(delta: float, moving: bool) -> void:
\tif moving != walking:
\t\twalking = moving
\t\tframe_clock = 0.0
\t\t_apply_texture()
\tframe_clock += delta
\tsprite.frame = int(frame_clock / FRAME_SECONDS) % FRAME_COUNT


func _apply_texture() -> void:
\tvar index := character_index * 2 + (1 if walking else 0)
\tif index >= sheets.size() or sheets[index] == null:
\t\treturn
\tsprite.texture = sheets[index]
\tsprite.hframes = FRAME_COUNT
\tsprite.frame = 0


func _cycle(step: int) -> void:
\tvar count := CHARACTERS.size()
\tif count < 2:
\t\treturn
\tcharacter_index = posmod(character_index + step, count)
\t_apply_texture()


func _zoom(factor: float) -> void:
\tvar value := clampf(camera.zoom.x * factor, ZOOM_MIN, ZOOM_MAX)
\tcamera.zoom = Vector2(value, value)


func _unhandled_input(event: InputEvent) -> void:
\tvar key := event as InputEventKey
\tif key != null and key.pressed and not key.echo:
\t\tif key.keycode == KEY_Q:
\t\t\t_cycle(-1)
\t\telif key.keycode == KEY_E:
\t\t\t_cycle(1)
\t\treturn
\tvar button := event as InputEventMouseButton
\tif button != null and button.pressed:
\t\tif button.button_index == MOUSE_BUTTON_WHEEL_UP:
\t\t\t_zoom(ZOOM_STEP)
\t\telif button.button_index == MOUSE_BUTTON_WHEEL_DOWN:
\t\t\t_zoom(1.0 / ZOOM_STEP)
`
}

export function projectGodot(name: string, pixelCrisp: boolean): string {
  return [
    'config_version=5',
    '',
    '[application]',
    `config/name=${gdString(name)}`,
    'run/main_scene="res://Map.tscn"',
    '',
    '[display]',
    'window/size/viewport_width=1280',
    'window/size/viewport_height=720',
    '',
    '[rendering]',
    'renderer/rendering_method="gl_compatibility"',
    `textures/canvas_textures/default_texture_filter=${pixelCrisp ? 0 : 1}`,
    '',
  ].join('\n')
}

export function readmeText(characterNames: readonly string[], spawnFound: boolean, streaming = false): string {
  return [
    'SpriteBook Map Stitch - Godot 4.3+ project',
    '',
    '1. Unzip, open Godot 4.3 or newer and import project.godot.',
    '2. Press F5 to run Map.tscn.',
    '   WASD / arrow keys: move   Q / E: switch character   Mouse wheel: zoom',
    '   Side-scrolling maps: W, Up or Space jumps.',
    '3. Drawn regions: collision blocks the player, adjust regions sort against the player by their lowest point,',
    '   occlusion regions draw above the player and fade while it stands inside, top regions always draw above.',
    '4. map_stitch_godot.json lets SpriteBook Map Stitch restore this map ("Load Godot").',
    '5. The Map root runs scripts/map_runtime_regions.gd. Inspector toggles: enable_runtime_regions, fade_occlusion,',
    '   show_adjust_ghost (translucent character over adjust regions) and show_air_wall_hint (dotted collision outline).',
    '   It follows every Node2D in the groups listed in actor_groups: player, Player, npc_player and npc',
    '   (SpriteBook NPC library bodies), so NPCs you add fade occlusions too.',
    streaming
      ? '6. Tiles stream at runtime (Tiles node, scripts/map_tile_streamer.gd): tiles near actors and the camera load on worker\n'
        + '   threads and distant tiles are freed. The editor shows the 25% previews in previews/. Tune tile_window_radius,\n'
        + '   max_tile_window_keys and max_async_loads_per_tick in the Inspector; untick streaming_enabled to load every tile.'
      : '',
    '',
    `Characters: ${characterNames.join(', ')}. Original SpriteBook artwork, see characters/LICENSE.txt.`,
    spawnFound ? '' : 'Warning: no walkable spawn point was found. Leave open ground or adjust collision regions, then export again.',
  ].join('\n')
}
