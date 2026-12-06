import JSZip from 'jszip'
import type { MotionData } from './npcMotion'
import { spriteFramesResource } from './hd2dGodotProject'
import { loopPlaylist, validLoop, type LoopRange } from './sequenceSelection'

export interface SheetFrameInfo {
  width: number
  height: number
  delay: number
}

export interface NamedSheetFrame {
  index: number
  x: number
  y: number
  w: number
  h: number
  durationMs: number
}

export interface NamedSheetJson {
  action: string
  image: string
  columns: number
  rows: number
  frameWidth: number
  frameHeight: number
  frames: NamedSheetFrame[]
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/
export const MAX_ACTION_NAME = 64

export type ActionNameProblem = 'empty' | 'long' | 'characters' | 'reserved' | 'trailing'

/** Checks that `name` is usable as a file name on Windows, macOS and Linux. */
export function actionNameProblem(name: string): ActionNameProblem | null {
  if (!name.trim()) return 'empty'
  if (name.length > MAX_ACTION_NAME) return 'long'
  if (FORBIDDEN.test(name)) return 'characters'
  if (/[. ]$/.test(name) || /^\s/.test(name)) return 'trailing'
  if (RESERVED.test(name)) return 'reserved'
  return null
}

/** Atlas rectangles (reading order, `columns` per row) with each frame's duration. */
export function namedSheetJson(action: string, frames: readonly SheetFrameInfo[], columns: number): NamedSheetJson {
  if (!frames.length) throw new Error('No frames')
  const frameWidth = frames[0]!.width
  const frameHeight = frames[0]!.height
  return {
    action, image: `${action}.png`, columns, rows: Math.ceil(frames.length / columns), frameWidth, frameHeight,
    frames: frames.map((frame, index) => ({
      index, x: (index % columns) * frameWidth, y: Math.floor(index / columns) * frameHeight, w: frame.width, h: frame.height, durationMs: frame.delay,
    })),
  }
}

interface HashRect { x: number; y: number; w: number; h: number }

/** One frame in the TexturePacker / Aseprite "hash" layout. */
export interface HashFrame {
  frame: HashRect
  rotated: false
  trimmed: false
  spriteSourceSize: HashRect
  sourceSize: { w: number; h: number }
  duration: number
}

export interface HashFrameTag {
  name: string
  from: number
  to: number
  direction: 'forward'
}

/**
 * Named export JSON: `frames` and `meta` follow the TexturePacker / Aseprite hash schema so engine importers
 * (Phaser, PixiJS, Aseprite importers for Godot and Unity) can read it; the FrameRonin sheet fields stay at the
 * top level, with the per-frame rectangles moved to `cells`.
 */
export interface NamedSpriteJson extends Omit<NamedSheetJson, 'frames'> {
  frames: Record<string, HashFrame>
  meta: {
    app: string
    version: string
    image: string
    format: 'RGBA8888'
    size: { w: number; h: number }
    scale: string
    frameTags: HashFrameTag[]
  }
  cells: NamedSheetFrame[]
}

export const NAMED_EXPORT_VERSION = '1.0'

/** `<action>_000`-style frame keys, zero-padded to at least three digits. */
export function namedFrameKey(action: string, index: number, total: number): string {
  return `${action}_${String(index).padStart(Math.max(3, String(total - 1).length), '0')}`
}

export function namedSpriteJson(action: string, frames: readonly SheetFrameInfo[], columns: number): NamedSpriteJson {
  const sheet = namedSheetJson(action, frames, columns)
  const hash: Record<string, HashFrame> = {}
  for (const cell of sheet.frames) {
    hash[namedFrameKey(action, cell.index, sheet.frames.length)] = {
      frame: { x: cell.x, y: cell.y, w: cell.w, h: cell.h }, rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: cell.w, h: cell.h }, sourceSize: { w: cell.w, h: cell.h }, duration: cell.durationMs,
    }
  }
  const { frames: cells, ...fields } = sheet
  return {
    ...fields, frames: hash, cells,
    meta: {
      app: 'FrameRonin', version: NAMED_EXPORT_VERSION, image: sheet.image, format: 'RGBA8888',
      size: { w: sheet.columns * sheet.frameWidth, h: sheet.rows * sheet.frameHeight }, scale: '1',
      frameTags: [{ name: action, from: 0, to: cells.length - 1, direction: 'forward' }],
    },
  }
}

function sequenceMotion(json: NamedSheetJson): MotionData {
  return {
    version: 1, image: { file: 'sequence.png', width: json.columns * json.frameWidth, height: json.rows * json.frameHeight },
    pivot: { x: Math.round(json.frameWidth / 2), y: json.frameHeight },
    animations: [{ name: 'sequence', label: json.action, fps: 10, loop: true,
      frames: json.frames.map(frame => ({ x: frame.x, y: frame.y, width: frame.w, height: frame.h, duration: frame.durationMs / 1000 })) }],
  }
}

const PROJECT = (name: string) => `config_version=5
[application]
config/name=${JSON.stringify(`FrameRonin ${name}`)}
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.0", "GL Compatibility")
[display]
window/size/viewport_width=480
window/size/viewport_height=320
window/stretch/mode="canvas_items"
[rendering]
renderer/rendering_method="gl_compatibility"
`

const SCENE = (zoom: number) => `[gd_scene load_steps=3 format=3]

[ext_resource type="SpriteFrames" path="res://sequence.tres" id="1"]
[ext_resource type="Script" path="res://loop_player.gd" id="2"]

[node name="Main" type="Node2D"]

[node name="Player" type="AnimatedSprite2D" parent="."]
position = Vector2(240, 160)
scale = Vector2(${zoom}, ${zoom})
texture_filter = 1
sprite_frames = ExtResource("1")
animation = &"sequence"
script = ExtResource("2")

[node name="Info" type="Label" parent="."]
offset_left = 8.0
offset_top = 8.0
`

const SCRIPT = (delays: readonly number[], loop: LoopRange | null) => `extends AnimatedSprite2D
## Plays the intro frames, repeats LOOP_START..LOOP_END LOOP_COUNT times (1 = no repeat), then the rest.
## The sheet itself stores every frame once; the repetition lives only in this script.

const DELAYS_MS: Array[int] = [${delays.join(', ')}]
const LOOP_START := ${loop ? loop.start : -1}
const LOOP_END := ${loop ? loop.end : -1}
const LOOP_COUNT := ${loop ? loop.count : 1}

var playlist: PackedInt32Array = PackedInt32Array()
var cursor := 0
var elapsed_ms := 0.0


static func build_playlist() -> PackedInt32Array:
	var order := PackedInt32Array()
	var has_loop := LOOP_START >= 0 and LOOP_END >= LOOP_START and LOOP_END < DELAYS_MS.size()
	for index in DELAYS_MS.size():
		if has_loop and index == LOOP_START:
			for _pass in LOOP_COUNT:
				for loop_index in range(LOOP_START, LOOP_END + 1):
					order.append(loop_index)
		elif not has_loop or index < LOOP_START or index > LOOP_END:
			order.append(index)
	return order


func _ready() -> void:
	playlist = build_playlist()
	stop()
	frame = playlist[0]
	var info := get_node_or_null("../Info") as Label
	if info:
		info.text = "%d frames, playlist %d" % [DELAYS_MS.size(), playlist.size()]


func _process(delta: float) -> void:
	elapsed_ms += delta * 1000.0
	while elapsed_ms >= DELAYS_MS[playlist[cursor]]:
		elapsed_ms -= DELAYS_MS[playlist[cursor]]
		cursor = (cursor + 1) % playlist.size()
		frame = playlist[cursor]
`

/** Godot 4 example project: the sheet as SpriteFrames plus a script that replays the loop range. */
export async function sequenceGodotExample(sheet: Blob, json: NamedSheetJson, loop: LoopRange | null): Promise<Blob> {
  const total = json.frames.length
  const active = validLoop(loop, total) ? loop : null
  const { text, maxWidth, maxHeight } = spriteFramesResource(sequenceMotion(json), 'res://sequence.png', { columns: json.columns, rows: json.rows })
  const fit = Math.min(400 / maxWidth, 260 / maxHeight)
  const zoom = fit >= 1 ? Math.min(8, Math.floor(fit)) : Number(fit.toFixed(3))
  const zip = new JSZip()
  zip.file('project.godot', PROJECT(json.action))
  zip.file('sequence.png', await sheet.arrayBuffer())
  zip.file('sequence.tres', text)
  zip.file('main.tscn', SCENE(zoom))
  zip.file('loop_player.gd', SCRIPT(json.frames.map(frame => Math.max(10, Math.round(frame.durationMs))), active))
  zip.file('sequence.json', JSON.stringify({ ...json, image: 'sequence.png', loop: active, playlist: loopPlaylist(total, active) }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}
