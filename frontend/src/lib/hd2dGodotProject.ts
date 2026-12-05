import { gridMotionData, type MotionData } from './npcMotion'
import JSZip from 'jszip'
import { rasterDimensions } from './rasterDimensions'

export function defaultClipRanges(columns: number, rows: readonly string[]) {
  return rows.map((name, row) => `${name} ${row * columns + 1}-${(row + 1) * columns}`).join('\n')
}

export function parseClipRanges(text: string, total: number) {
  const clips = new Map<string, number[]>()
  let count = 0
  for (const line of text.trim().split(/\r?\n/)) {
    if (!line.trim()) continue
    const match = /^([\p{L}\p{N}_-]+)\s+([\d,\s-]+)$/u.exec(line.trim())
    if (!match || clips.has(match[1])) throw new Error('Expected a unique animation name and frame ranges on each line')
    const frames: number[] = []
    for (const part of match[2].split(',')) {
      const range = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim())
      if (!range) throw new Error('Invalid frame range')
      const start = Number(range[1])
      const end = Number(range[2] ?? range[1])
      if (start < 1 || end < start || end > total) throw new Error(`Frame ranges must be within 1–${total}`)
      count += end - start + 1
      if (count > 16384) throw new Error('Too many animation frames')
      for (let cell = start; cell <= end; cell++) frames.push(cell - 1)
    }
    clips.set(match[1], frames)
  }
  if (!clips.size) throw new Error('Add at least one animation')
  return clips
}

export async function buildHd2dGodotProject(file: File, columns: number, rows: readonly string[], fps: number,
  ranges = defaultClipRanges(columns, rows), includeManifest = false) {
  if (!Number.isInteger(columns) || columns < 1 || columns > 64 || !rows.length || rows.length > 64 ||
      rows.some(name => !/^[a-z0-9_]+$/.test(name)) || new Set(rows).size !== rows.length ||
      !Number.isInteger(fps) || fps < 1 || fps > 60) throw new Error('Invalid animation layout')
  const clips = parseClipRanges(ranges, columns * rows.length)
  if (file.size > 64 * 1024 * 1024) throw new Error('Image exceeds 64 MiB')
  const bytes = await file.arrayBuffer()
  const encoded = rasterDimensions(bytes, file.type)
  if (encoded.width * encoded.height > 32_000_000) throw new Error('Image exceeds 32 megapixels')
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  let texture: ArrayBuffer
  try {
    if (width < columns || height < rows.length || width * height > 32_000_000) throw new Error('Invalid sheet dimensions')
    if (file.type === 'image/png' && width === encoded.width && height === encoded.height) {
      texture = bytes
    } else {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
      texture = await png.arrayBuffer()
    }
  } finally {
    bitmap.close()
  }

  const data = gridMotionData(width, height, columns, rows.length, clips, fps)
  const manifest = includeManifest ? new File([JSON.stringify(data, null, 2)], 'animation-data.json') : undefined
  return packMotionProject(texture, data, manifest, { columns, rows: rows.length })
}

/** A SpriteFrames .tres whose AtlasTexture regions point into one texture. */
export function spriteFramesResource(data: MotionData, texturePath: string, grid?: { columns: number; rows: number }): { text: string; maxWidth: number; maxHeight: number } {
  const subresources: string[] = []
  const regionIds = new Map<string, number>()
  let maxWidth = 1
  let maxHeight = 1
  const animations = data.animations.map(clip => {
    const frames = clip.frames.map(frame => {
      const region = [frame.x, frame.y, frame.width, frame.height].join(', ')
      let id = regionIds.get(region)
      if (id === undefined) {
        id = grid ? Math.ceil(frame.y * grid.rows / data.image.height) * grid.columns + Math.ceil(frame.x * grid.columns / data.image.width) : regionIds.size
        regionIds.set(region, id)
        subresources.push(`[sub_resource type="AtlasTexture" id="Atlas_${id}"]
atlas = ExtResource("1")
region = Rect2(${region})
filter_clip = true`)
      }
      maxWidth = Math.max(maxWidth, frame.width)
      maxHeight = Math.max(maxHeight, frame.height)
      return `{"duration": ${frame.duration * clip.fps}, "texture": SubResource("Atlas_${id}")}`
    })
    return `{"name": &${JSON.stringify(clip.name)}, "speed": ${Number.isInteger(clip.fps) ? clip.fps.toFixed(1) : clip.fps}, "loop": ${clip.loop}, "frames": [${frames.join(', ')}]}`
  })
  const text = [
    `[gd_resource type="SpriteFrames" load_steps=${subresources.length + 2} format=3]`,
    `[ext_resource type="Texture2D" path=${JSON.stringify(texturePath)} id="1"]`,
    ...subresources,
    `[resource]\nanimations = [${animations.join(',\n')}]\n`,
  ].join('\n\n')
  return { text, maxWidth, maxHeight }
}

export async function packMotionProject(texture: ArrayBuffer, data: MotionData, metadata?: File, grid?: { columns: number; rows: number }) {
  const { text: frames, maxWidth, maxHeight } = spriteFramesResource(data, 'res://character.png', grid)
  const scale = Math.min(300 / maxWidth, 220 / maxHeight)
  const zoom = scale >= 1 ? Math.min(8, Math.floor(scale)) : scale
  // Frame the full animation while keeping the imported pivot in sprite coordinates.
  const previewX = metadata ? 240 + (data.pivot.x - maxWidth / 2) * zoom : 240
  const previewY = metadata ? 175 + (data.pivot.y - maxHeight / 2) * zoom : 175
  const zip = new JSZip()
  zip.file('character.png', texture)
  if (metadata) zip.file('animation-data.json', await metadata.arrayBuffer())
  zip.file('character.tres', frames)
  zip.file('project.godot', `config_version=5
[application]
config/name="FrameRonin Character"
run/main_scene="res://preview.tscn"
config/features=PackedStringArray("4.0", "GL Compatibility")
[display]
window/size/viewport_width=480
window/size/viewport_height=320
window/stretch/mode="canvas_items"
[rendering]
renderer/rendering_method="gl_compatibility"
textures/default_filters/use_nearest_mipmap_filter=false
`)
  const firstAnimation = JSON.stringify(data.animations[0].name)
  zip.file('preview.tscn', `[gd_scene load_steps=3 format=3]

[ext_resource type="SpriteFrames" path="res://character.tres" id="1"]
[ext_resource type="Script" path="res://preview.gd" id="2"]

[node name="Preview" type="Node2D"]
script = ExtResource("2")

[node name="Character" type="AnimatedSprite2D" parent="."]
position = Vector2(${previewX}, ${previewY})
scale = Vector2(${zoom}, ${zoom})
texture_filter = 1
${metadata ? `centered = false\noffset = Vector2(${-data.pivot.x}, ${-data.pivot.y})\n` : ''}sprite_frames = ExtResource("1")
animation = &${firstAnimation}
autoplay = ${firstAnimation}

[node name="Animation" type="OptionButton" parent="."]
offset_left = 12.0
offset_top = 12.0
`)
  zip.file('preview.gd', `extends Node2D

@onready var character: AnimatedSprite2D = $Character
@onready var picker: OptionButton = $Animation

func _ready() -> void:
    for anim in character.sprite_frames.get_animation_names():
        picker.add_item(anim)
        if anim == character.animation:
            picker.select(picker.item_count - 1)
    picker.item_selected.connect(_select_animation)

func _select_animation(index: int) -> void:
    character.play(picker.get_item_text(index))
`)
  return zip.generateAsync({ type: 'blob' })
}
