/**
 * Godot 4 scenes of a studio result: one per map object, with its collision, standing on a Y-sorted preview floor;
 * one per effect, whose hit area follows the frame on screen; and one per weapon design, held at its grip.
 */
import { godotString } from '../townLightsScript'
import { LAYER_ORDER, type Collision, type Point } from './collision'
import type { ResultRow } from './results'
import type { WeaponPoints } from './grips'
import type { EffectHit, MapShape } from './shapes'

const BODY: Readonly<Record<Collision, string>> = { solid: 'StaticBody2D', base: 'StaticBody2D', trigger: 'Area2D', none: 'Node2D' }

/**
 * Turns on the hit shape named after the frame the sprite shows, and turns them all off when an effect that plays
 * once has finished. Shapes change through set_deferred because a physics query may be running when the frame changes.
 */
const HIT_SCRIPT = [
  'extends Area2D',
  '',
  '## Turns on the hit shape of the frame the sprite shows; frames without one hit nothing.',
  '@onready var sprite: AnimatedSprite2D = get_node("../Sprite")',
  '',
  'func _ready() -> void:',
  '\tsprite.frame_changed.connect(show_frame)',
  '\tsprite.animation_finished.connect(stop_hitting)',
  '\tshow_frame()',
  '',
  'func show_frame() -> void:',
  '\tfor shape in get_children():',
  '\t\tshape.set_deferred("disabled", shape.name != "Frame%d" % sprite.frame)',
  '',
  'func stop_hitting() -> void:',
  '\tfor shape in get_children():',
  '\t\tshape.set_deferred("disabled", true)',
  '',
].join('\n')

function vectors(points: readonly Point[], left: number, top: number): string {
  return `PackedVector2Array(${points.flatMap(([x, y]) => [x - left, y - top]).join(', ')})`
}

/** A Godot node name from an export name: "wooden_barrel" → "WoodenBarrel". */
function nodeName(slug: string): string {
  return slug.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('') || 'Entry'
}

/** Node names of rows, unique among themselves ("a_b" and "a__b" would both be "AB"). */
export function nodeNames(rows: readonly ResultRow[]): Map<ResultRow, string> {
  const used = new Set<string>()
  return new Map(rows.map(row => {
    const base = nodeName(row.slug)
    let name = base
    for (let count = 2; used.has(name); count++) name = `${base}${count}`
    used.add(name)
    return [row, name]
  }))
}

function spriteNode(row: ResultRow, autoplay: boolean, extra: readonly string[] = []): string {
  return ['[node name="Sprite" type="AnimatedSprite2D" parent="."]', 'texture_filter = 1', 'sprite_frames = ExtResource("frames")',
    `animation = &"${row.slug}"`, autoplay ? `autoplay = "${row.slug}"` : '', ...extra].filter(Boolean).join('\n')
}

/**
 * Scene of one map object. Its origin is the middle of the object's base, so a parent with Y-sort draws characters
 * in front of or behind it by where they stand. A blocking object is a StaticBody2D and a trigger an Area2D, each
 * with a CollisionPolygon2D of the object's footprint; a flat or hanging one sits under or over the characters
 * through its z index.
 */
export function godotObjectScene(resource: string, { row, blocking, shape }: MapShape, name: string): string {
  const [width, height] = row.box
  const left = Math.floor(width / 2)
  const z = LAYER_ORDER[blocking.layer]
  return [
    '[gd_scene load_steps=2 format=3]',
    `[ext_resource type="SpriteFrames" path="${resource}" id="frames"]`,
    [`[node name="${name}" type="${BODY[blocking.collision]}"]`, z ? `z_index = ${z}` : '',
      `metadata/collision = "${blocking.collision}"`, `metadata/layer = "${blocking.layer}"`].filter(Boolean).join('\n'),
    spriteNode(row, row.loop, ['centered = false', `offset = Vector2(${-left}, ${-height})`]),
    shape && blocking.collision !== 'none' ? `[node name="Collision" type="CollisionPolygon2D" parent="."]\npolygon = ${vectors(shape, left, height)}` : '',
  ].filter(Boolean).join('\n\n') + '\n'
}

/** A Y-sorted scene with every map object standing on one base line, a tile apart. */
export function godotShowcase(shapes: readonly MapShape[], names: ReadonlyMap<ResultRow, string>, unit: number): string {
  const base = Math.max(...shapes.map(({ row }) => row.box[1]))
  let x = unit
  const nodes = shapes.map(({ row }, index) => {
    const at = x + Math.floor(row.box[0] / 2)
    x += row.box[0] + unit
    return `[node name="${names.get(row)}" parent="." instance=ExtResource("${index + 1}")]\nposition = Vector2(${at}, ${base + unit})`
  })
  return [
    `[gd_scene load_steps=${shapes.length + 1} format=3]`,
    ...shapes.map(({ row }, index) => `[ext_resource type="PackedScene" path="${row.slug}.tscn" id="${index + 1}"]`),
    '[node name="Preview" type="Node2D"]\ny_sort_enabled = true',
    ...nodes,
  ].join('\n\n') + '\n'
}

/**
 * Scene of one effect, centred on its origin, that plays when it enters the tree. With a hit area, a Hitbox Area2D
 * holds one CollisionPolygon2D per frame that hits (`Frame<n>`, all off at first) and a script turns on the one of
 * the frame on screen; `metadata/active_frames` lists those frames.
 */
export function godotEffectScene(resource: string, row: ResultRow, hit: EffectHit | undefined, name: string): string {
  const [width, height] = row.box
  const active = hit?.frames.flatMap((frame, index) => frame.active && frame.shape ? [{ index, shape: frame.shape }] : []) ?? []
  const shapes = active.map(({ index, shape }) =>
    `[node name="Frame${index}" type="CollisionPolygon2D" parent="Hitbox"]\npolygon = ${vectors(shape, width / 2, height / 2)}\ndisabled = true`)
  return [
    `[gd_scene load_steps=${active.length ? 3 : 2} format=3]`,
    `[ext_resource type="SpriteFrames" path="${resource}" id="frames"]`,
    active.length ? `[sub_resource type="GDScript" id="hit_script"]\nscript/source = ${godotString(HIT_SCRIPT)}` : '',
    `[node name="${name}" type="Node2D"]`,
    spriteNode(row, true),
    active.length ? `[node name="Hitbox" type="Area2D" parent="."]\nscript = SubResource("hit_script")\nmetadata/active_frames = PackedInt32Array(${active.map(item => item.index).join(', ')})` : '',
    ...shapes,
  ].filter(Boolean).join('\n\n') + '\n'
}

/**
 * Scene of one weapon design, with its origin at the grip: put it under a character's hand and it turns about the
 * grip. A Tip marker sits at the far end (none for a weapon held at its middle) and a Hitbox Area2D carries the
 * weapon's outline.
 */
export function godotWeaponScene(resource: string, row: ResultRow, frame: number, points: WeaponPoints, name: string): string {
  const [gx, gy] = points.grip
  return [
    '[gd_scene load_steps=2 format=3]',
    `[ext_resource type="SpriteFrames" path="${resource}" id="frames"]`,
    `[node name="${name}" type="Node2D"]`,
    spriteNode(row, false, [frame ? `frame = ${frame}` : '', 'centered = false', `offset = Vector2(${-gx}, ${-gy})`].filter(Boolean)),
    points.tip ? `[node name="Tip" type="Marker2D" parent="."]\nposition = Vector2(${points.tip[0] - gx}, ${points.tip[1] - gy})` : '',
    '[node name="Hitbox" type="Area2D" parent="."]',
    `[node name="Shape" type="CollisionPolygon2D" parent="Hitbox"]\npolygon = ${vectors(points.outline, gx, gy)}`,
  ].filter(Boolean).join('\n\n') + '\n'
}
