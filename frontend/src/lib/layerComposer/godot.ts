import { spriteFramesResource } from '../hd2dGodotProject'
import type { MotionData } from '../npcMotion'
import { round3 } from './geometry'
import type { ResolvedTransform, Viewport } from './types'

/** Godot 4 text resources for the Smart Layer Composer export (one SpriteFrames per layer + a combined scene). */

export const GODOT_LAYERS = ['character', 'weapon', 'effect', 'occlusion'] as const
export type GodotLayer = (typeof GODOT_LAYERS)[number]

const NODE_NAMES: Record<GodotLayer, string> = { character: 'Character', weapon: 'Weapon', effect: 'Effect', occlusion: 'Occlusion' }

export interface LayerAnimation {
  action: string
  fps: number
  loop: boolean
  frameCount: number
  columns: number
  viewport: Viewport
}

/** SpriteFrames whose AtlasTexture regions point into one packed layer sheet. */
export function layerSpriteFrames(anim: LayerAnimation, texturePath: string): string {
  const { width, height } = anim.viewport
  const cols = Math.max(1, anim.columns)
  const data: MotionData = {
    version: 1,
    image: { file: texturePath, width: cols * width, height: Math.ceil(anim.frameCount / cols) * height },
    pivot: { x: 0, y: 0 },
    animations: [{
      name: anim.action,
      label: anim.action,
      fps: anim.fps,
      loop: anim.loop,
      frames: Array.from({ length: anim.frameCount }, (_, i) => ({
        x: (i % cols) * width, y: Math.floor(i / cols) * height, width, height, duration: 1 / anim.fps,
      })),
    }],
  }
  return spriteFramesResource(data, texturePath).text
}

function vector(x: number, y: number): string {
  return `Vector2(${round3(x)}, ${round3(y)})`
}

/** One AnimatedSprite2D per layer, stacked character → weapon → effect → occlusion. */
export function layerCompositeScene(anim: LayerAnimation, layers: readonly GodotLayer[]): string {
  const action = `&${JSON.stringify(anim.action)}`
  const resources = layers.map((layer, i) => `[ext_resource type="SpriteFrames" path="res://layers/${layer}.tres" id="${i + 2}_${layer}"]`)
  const nodes = layers.map((layer, i) => [
    `[node name="${NODE_NAMES[layer]}" type="AnimatedSprite2D" parent="."]`,
    'texture_filter = 1',
    `sprite_frames = ExtResource("${i + 2}_${layer}")`,
    `animation = ${action}`,
    'centered = false',
    // The character frame's top-left corner is the scene origin.
    `offset = ${vector(anim.viewport.originX, anim.viewport.originY)}`,
  ].join('\n'))
  return [
    `[gd_scene load_steps=${layers.length + 2} format=3]`,
    '[ext_resource type="Script" path="res://layer_composite.gd" id="1_script"]',
    ...resources,
    `[node name="LayerComposite" type="Node2D"]\nscript = ExtResource("1_script")\nanimation_name = ${action}`,
    ...nodes,
    '',
  ].join('\n\n')
}

export const LAYER_COMPOSITE_SCRIPT = `extends Node2D
## Plays the layers exported by SpriteBook's Smart Layer Composer in lockstep.
## Children are drawn in order: Character, Weapon, Effect, Occlusion. The occlusion
## layer repeats the character pixels that must cover the weapon.

@export var animation_name: StringName = &""
@export var autoplay := true


func layers() -> Array[AnimatedSprite2D]:
	var result: Array[AnimatedSprite2D] = []
	for child in get_children():
		if child is AnimatedSprite2D:
			result.append(child)
	return result


func _ready() -> void:
	var lead := get_node_or_null("Character") as AnimatedSprite2D
	if lead != null:
		lead.frame_changed.connect(_sync_frames)
	if autoplay:
		play_layers(animation_name)


func play_layers(clip: StringName = &"") -> void:
	for layer in layers():
		layer.play(clip if clip != &"" else layer.animation)


func stop_layers() -> void:
	for layer in layers():
		layer.stop()


func _sync_frames() -> void:
	var lead := get_node("Character") as AnimatedSprite2D
	for layer in layers():
		if layer != lead and layer.frame != lead.frame:
			layer.frame = lead.frame
`

/** The weapon of one frame as a Node2D whose origin is the pivot (character-frame coordinates). */
export function weaponCompositeScene(t: ResolvedTransform, texturePath: string): string {
  return [
    '[gd_scene load_steps=2 format=3]',
    `[ext_resource type="Texture2D" path="${texturePath}" id="1_weapon"]`,
    [
      '[node name="WeaponComposite" type="Node2D"]',
      `position = ${vector(t.x + t.pivotX, t.y + t.pivotY)}`,
      `rotation = ${round3(t.rotationRad)}`,
      `scale = ${vector(t.scale, t.scale)}`,
    ].join('\n'),
    [
      '[node name="Weapon" type="Sprite2D" parent="."]',
      'texture_filter = 1',
      'texture = ExtResource("1_weapon")',
      'centered = false',
      `position = ${vector(-t.pivotX, -t.pivotY)}`,
    ].join('\n'),
    '',
  ].join('\n\n')
}

export function previewScene(viewport: Viewport): string {
  const zoom = Math.max(1, Math.min(6, Math.floor(Math.min(400 / viewport.width, 280 / viewport.height))))
  const x = 240 + (viewport.originX + viewport.width / 2) * -zoom
  const y = 170 + (viewport.originY + viewport.height / 2) * -zoom
  return [
    '[gd_scene load_steps=2 format=3]',
    '[ext_resource type="PackedScene" path="res://LayerComposite.tscn" id="1_composite"]',
    '[node name="Preview" type="Node2D"]',
    `[node name="LayerComposite" parent="." instance=ExtResource("1_composite")]\nposition = ${vector(x, y)}\nscale = ${vector(zoom, zoom)}`,
    '',
  ].join('\n\n')
}

export function godotProjectFile(name: string): string {
  return `config_version=5

[application]
config/name=${JSON.stringify(name)}
run/main_scene="res://preview.tscn"
config/features=PackedStringArray("4.0", "GL Compatibility")

[display]
window/size/viewport_width=480
window/size/viewport_height=340
window/stretch/mode="canvas_items"

[rendering]
renderer/rendering_method="gl_compatibility"
textures/canvas_textures/default_texture_filter=0
`
}
