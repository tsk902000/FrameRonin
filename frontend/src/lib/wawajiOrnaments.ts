import JSZip from 'jszip'

/**
 * Nine-slice ornament extraction: cut named rectangles out of a frame, patch the holes in the base
 * by extending the surrounding edges, and describe how to pin the pieces back in Godot.
 */
export interface OrnamentRect { name: string; x: number; y: number; w: number; h: number }
export interface SliceMargins { left: number; top: number; right: number; bottom: number }
export type HorizontalPin = 'left' | 'center' | 'right'
export type VerticalPin = 'top' | 'center' | 'bottom'

const MAX_ORNAMENTS = 64
const NAME = /^[A-Za-z0-9_-]{1,40}$/

export function cleanResDir(value: string): string {
  const dir = value.trim().replace(/\\/g, '/')
  if (!/^res:\/\/[A-Za-z0-9_./-]*$/.test(dir) || dir.split('/').some(part => part === '..')) throw new Error('res-dir')
  return dir.endsWith('/') ? dir : dir + '/'
}

/** One ornament per line: `name, x, y, w, h`. Blank lines and # comments are ignored. */
export function parseOrnaments(text: string, width: number, height: number): OrnamentRect[] {
  const rects: OrnamentRect[] = []
  const names = new Set<string>()
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    const parts = line.split(/[,\s]+/).filter(Boolean)
    const [name, ...numbers] = parts
    const values = numbers.map(Number)
    if (parts.length !== 5 || !NAME.test(name) || values.some(v => !Number.isInteger(v))) throw new Error(`line ${index + 1}`)
    const [x, y, w, h] = values
    if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height) throw new Error(`line ${index + 1}`)
    if (names.has(name)) throw new Error(`line ${index + 1}`)
    names.add(name)
    rects.push({ name, x, y, w, h })
  })
  if (rects.length > MAX_ORNAMENTS) throw new Error('too-many')
  return rects
}

function pixel(image: ImageData, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]]
}

function mix(a: readonly number[], b: readonly number[], t: number): number[] {
  return a.map((value, i) => value + (b[i] - value) * t)
}

/** Fill each rectangle from its outside border: blend a horizontal and a vertical edge interpolation. */
export function patchBase(source: ImageData, rects: readonly OrnamentRect[]): ImageData {
  const out = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  const { width, height } = source
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const left = r.x > 0 ? pixel(source, r.x - 1, y) : undefined
        const right = r.x + r.w < width ? pixel(source, r.x + r.w, y) : undefined
        const top = r.y > 0 ? pixel(source, x, r.y - 1) : undefined
        const bottom = r.y + r.h < height ? pixel(source, x, r.y + r.h) : undefined
        const tx = (x - r.x + 1) / (r.w + 1), ty = (y - r.y + 1) / (r.h + 1)
        const horizontal = left && right ? mix(left, right, tx) : left ?? right
        const vertical = top && bottom ? mix(top, bottom, ty) : top ?? bottom
        const value = horizontal && vertical ? mix(horizontal, vertical, 0.5) : horizontal ?? vertical ?? [0, 0, 0, 0]
        out.data.set(value.map(Math.round), (y * width + x) * 4)
      }
    }
  }
  return out
}

/** Ornaments in the outer thirds follow that edge when the frame stretches; the middle third stays centred. */
export function ornamentPins(rect: OrnamentRect, width: number, height: number): { h: HorizontalPin; v: VerticalPin } {
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2
  const h: HorizontalPin = cx < width / 3 ? 'left' : cx > width * 2 / 3 ? 'right' : 'center'
  const v: VerticalPin = cy < height / 3 ? 'top' : cy > height * 2 / 3 ? 'bottom' : 'center'
  return { h, v }
}

function anchorLines(start: number, size: number, total: number, pin: string, axis: 'x' | 'y'): string[] {
  const anchor = pin === 'left' || pin === 'top' ? 0 : pin === 'center' ? 0.5 : 1
  const origin = total * anchor
  const [a, b] = axis === 'x' ? ['left', 'right'] : ['top', 'bottom']
  return [`anchor_${a} = ${anchor}`, `anchor_${b} = ${anchor}`, `offset_${a} = ${(start - origin).toFixed(1)}`, `offset_${b} = ${(start + size - origin).toFixed(1)}`]
}

export function ornamentScene(rects: readonly OrnamentRect[], width: number, height: number, margins: SliceMargins, resDir: string, baseFile: string): string {
  const ext = [`[ext_resource type="Texture2D" path="${resDir}${baseFile}" id="1_base"]`,
    ...rects.map((r, i) => `[ext_resource type="Texture2D" path="${resDir}ornaments/${r.name}.png" id="${i + 2}_${r.name}"]`)]
  const root = ['[node name="Frame" type="NinePatchRect"]', 'texture_filter = 1', `offset_right = ${width}.0`, `offset_bottom = ${height}.0`,
    'texture = ExtResource("1_base")', `patch_margin_left = ${margins.left}`, `patch_margin_top = ${margins.top}`,
    `patch_margin_right = ${margins.right}`, `patch_margin_bottom = ${margins.bottom}`]
  const children = rects.map((r, i) => {
    const pins = ornamentPins(r, width, height)
    return [`[node name="${r.name}" type="TextureRect" parent="."]`, ...anchorLines(r.x, r.w, width, pins.h, 'x'),
      ...anchorLines(r.y, r.h, height, pins.v, 'y'), `texture = ExtResource("${i + 2}_${r.name}")`].join('\n')
  })
  return [`[gd_scene load_steps=${ext.length + 1} format=3]`, ext.join('\n'), root.join('\n'), ...children].join('\n\n') + '\n'
}

/** GDScript that re-pins ornament nodes on any NinePatchRect from the .slice.json data. */
export function ornamentSnippet(resDir: string, sliceFile: string): string {
  return `# SpriteBook ornament re-pin. Attach to a NinePatchRect; ornaments follow the slice.json pins.
extends NinePatchRect

const SLICE_PATH := "${resDir}${sliceFile}"

func _ready() -> void:
\tvar data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(SLICE_PATH))
\tvar margins: Dictionary = data["margins"]
\ttexture = load("${resDir}" + str(data["image"]))
\ttexture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
\tpatch_margin_left = int(margins["left"])
\tpatch_margin_top = int(margins["top"])
\tpatch_margin_right = int(margins["right"])
\tpatch_margin_bottom = int(margins["bottom"])
\tfor item in data["ornaments"]:
\t\tvar piece := TextureRect.new()
\t\tpiece.name = str(item["name"])
\t\tpiece.texture = load("${resDir}" + str(item["file"]))
\t\tvar pin: Dictionary = item["pin"]
\t\t_pin(piece, float(item["x"]), float(item["w"]), float(data["width"]), str(pin["h"]), true)
\t\t_pin(piece, float(item["y"]), float(item["h"]), float(data["height"]), str(pin["v"]), false)
\t\tadd_child(piece)

func _pin(piece: Control, start: float, size: float, total: float, pin: String, horizontal: bool) -> void:
\tvar anchor := 0.0 if pin in ["left", "top"] else (0.5 if pin == "center" else 1.0)
\tvar origin := total * anchor
\tif horizontal:
\t\tpiece.anchor_left = anchor
\t\tpiece.anchor_right = anchor
\t\tpiece.offset_left = start - origin
\t\tpiece.offset_right = start + size - origin
\telse:
\t\tpiece.anchor_top = anchor
\t\tpiece.anchor_bottom = anchor
\t\tpiece.offset_top = start - origin
\t\tpiece.offset_bottom = start + size - origin
`
}

function cropImage(source: ImageData, r: OrnamentRect): ImageData {
  const out = new ImageData(r.w, r.h)
  for (let y = 0; y < r.h; y++) {
    const start = ((r.y + y) * source.width + r.x) * 4
    out.data.set(source.data.subarray(start, start + r.w * 4), y * r.w * 4)
  }
  return out
}

export type PngEncoder = (image: ImageData) => Promise<Blob>

export async function buildOrnamentZip(source: ImageData, rects: readonly OrnamentRect[], margins: SliceMargins, resDirInput: string, stem: string, encode: PngEncoder): Promise<Blob> {
  if (!rects.length) throw new Error('no-ornaments')
  const resDir = cleanResDir(resDirInput)
  const { width, height } = source
  const zip = new JSZip()
  const baseFile = `${stem}_base.png`
  const sliceFile = `${stem}.slice.json`
  zip.file(baseFile, await encode(patchBase(source, rects)))
  for (const r of rects) zip.file(`ornaments/${r.name}.png`, await encode(cropImage(source, r)))
  zip.file(sliceFile, JSON.stringify({
    format: 'spritebook-slice', version: 1, image: baseFile, width, height, margins,
    ornaments: rects.map(r => ({ ...r, file: `ornaments/${r.name}.png`, pin: ornamentPins(r, width, height) })),
  }, null, 2))
  zip.file(`${stem}_frame.tscn`, ornamentScene(rects, width, height, margins, resDir, baseFile))
  zip.file('repin_ornaments.gd', ornamentSnippet(resDir, sliceFile))
  return zip.generateAsync({ type: 'blob' })
}
