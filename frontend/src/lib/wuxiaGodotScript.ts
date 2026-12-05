// GDScript and text for the combined Wuxia Dream Godot project (original FrameRonin code).
// Replaces the earlier stand-alone wuxiaScene.gd: movement, follow, shop and combat now come from
// the shared NPC runtime (npc_runtime/), and this script only grounds the actors and paces the duel.
import type { WuxiaLang } from './wuxiaProject'

export const WUXIA_MAIN_GD = `extends Node3D
## FrameRonin Wuxia Dream level: the generated world, the town under World/Sites/<site>/Town
## and the roster under Actors (Hero, Companion, Rival, Merchant).
## On start every actor is put on the ground through World/TerrainData. The rival keeps to
## itself until the companion has joined the hero. Quests, story, martial arts and
## cultivation systems are yours to build on top of this scene.

## Main street of the town in global coordinates, from the road entrance to the far end.
@export var street := PackedVector3Array()
@export var hint_start := ""
@export var hint_duel := ""
@export var hint_done := ""

@onready var terrain = $World/TerrainData
@onready var hint: Label = $Hint/Message
var rival_aggro := 0.0
var duel_open := false

func _ready() -> void:
\tfor actor in $Actors.get_children():
\t\tplace_on_ground(actor as Node3D)
\tvar role = rival_role()
\tif role:
\t\trival_aggro = role.aggro_radius
\t\trole.aggro_radius = 0.0
\thint.text = hint_start

## Global height of the ground (terrain or the flattened town pad) under a position.
func ground_height(at: Vector3) -> float:
\treturn terrain.get_height(at)

func place_on_ground(actor: Node3D) -> void:
\tif actor == null:
\t\treturn
\tvar at := actor.global_position
\tactor.global_position = Vector3(at.x, ground_height(at) + 0.05, at.z)
\tif "spawn_position" in actor:
\t\tactor.set("spawn_position", actor.position)

func rival_role():
\treturn get_node_or_null("Actors/Rival/Role")

func _process(_delta: float) -> void:
\tif not duel_open:
\t\tif not get_tree().get_nodes_in_group("npc_party_member").is_empty():
\t\t\topen_duel()
\telif hint.text == hint_duel:
\t\tvar rival = get_node_or_null("Actors/Rival")
\t\tif rival == null or rival.dead:
\t\t\thint.text = hint_done

## Lets the rival pick a fight; called once the companion has joined.
func open_duel() -> void:
\tduel_open = true
\tvar role = rival_role()
\tif role:
\t\trole.aggro_radius = rival_aggro
\thint.text = hint_duel
`

export interface WuxiaHints { start: string; duel: string; done: string }

const HINTS: Readonly<Record<WuxiaLang, WuxiaHints>> = {
  zh: { start: '沿街走走：找到{companion}结伴，在{merchant}那里歇脚。', duel: '{rival}已在街尾等你。', done: '这条街暂时太平了。接下来的故事由你来写。' },
  en: { start: 'Walk the street: team up with {companion} and rest at {merchant}’s.', duel: '{rival} is waiting at the end of the street.', done: 'The street is quiet for now. The next chapter is yours to write.' },
  ja: { start: '通りを歩こう：{companion}と組み、{merchant}の店でひと休み。', duel: '{rival}が通りの奥で待っている。', done: '通りはひとまず静かになった。続きの物語はあなた次第。' },
}

type HintName = 'companion' | 'rival' | 'merchant'

export function wuxiaHints(lang: WuxiaLang, names: Readonly<Record<HintName, string>>): WuxiaHints {
  const fill = (text: string) => text.replace(/\{(companion|rival|merchant)\}/g, (_, key: HintName) => names[key])
  const base = HINTS[lang]
  return { start: fill(base.start), duel: fill(base.duel), done: fill(base.done) }
}

export function wuxiaProjectGodot(): string {
  return `config_version=5

[application]
config/name="FrameRonin Wuxia Dream"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.2", "GL Compatibility")

[audio]
general/text_to_speech=true

[display]
window/size/viewport_width=1280
window/size/viewport_height=720

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
textures/canvas_textures/default_texture_filter=0
`
}

export const WUXIA_README = `FrameRonin Wuxia Dream (Godot 4.2 or later)

Import project.godot in the Godot Project Manager and run main.tscn.
Controls: WASD or arrows move, Shift runs, E talks, trades or recruits, J or Space attacks, R restarts after defeat.

main.tscn
  World        world/world.tscn: terrain with collision, water, roads, vegetation, sites and hotspots.
  World/Sites/<site>/Town   town/settlement.tscn, turned to face the road; buildings stand on the flattened pad.
               Its TownLights node lights the door lamps and window glow when Environment.time_of_day turns to night.
  Environment  world/environment.tscn: sky, fog, sun with a day/night cycle and optional rain or snow.
  Actors       Hero (player), Companion (party), Rival (enemy) and Merchant (shop) from actors/<id>/<id>.3d.tscn.
  HUD          npc_runtime/npc_hud.tscn: party status, dialogue, shop and quest tracker.
  Hint         A one-line goal that changes once the companion joins and the rival is beaten.

wuxia/wuxia_main.gd grounds every actor through World/TerrainData.get_height() and opens the duel
after the companion joins. wuxia/project.wuxia.json is the Wuxia Dream project; load it again in FrameRonin.
Add *.json to the export filter of your export preset so terrain_data.gd can read its files in exported builds.

Quests, story, martial arts, cultivation and economy systems are not included; build them on this scene.
`
