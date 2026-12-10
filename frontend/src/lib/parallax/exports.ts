/**
 * Exports of a background: a ZIP of its layers with a manifest that any engine can read, and a Godot 4 scene with
 * one Parallax2D per layer. (The Unity package is in unity.ts.)
 */
import JSZip from 'jszip'
import type { Lang } from '../../i18n/locales'
import { encodePng, imageDataToCanvas } from '../imageFileInput'
import { canvasFile } from '../spriteCanvas'
import { godotString } from '../townLightsScript'
import type { ParallaxResult } from './results'
import { inFront } from './types'
import { flatCanvas, type DrawnLayer } from './view'

/** Z index (Godot) and sorting order (Unity) where the layers behind the game begin, and where those in front of it do. */
export const BEHIND_ORDER = -100
export const FRONT_ORDER = 100
/** View widths that a layer's copies must cover, so a wider window or a zoomed-out camera still shows no gap. */
const COVER = 2

const NOTE: Readonly<Record<Lang, string>> = {
  en: 'The layers folder has one PNG per layer, numbered from the back. parallax.json lists them in that order with their size, speed and drift. To draw a layer, slide it left by (camera × speed − drift × seconds), wrapped to its width, put its top edge at "top" and repeat it to the right until the view is covered. Speed is the share of the camera’s travel the layer follows: 0 stays fixed on screen, 1 moves with the ground. Layers marked inFront move faster than the ground and are drawn over the game. flat.png shows all layers together; when every layer repeats at the same width it repeats too, so it can serve as a single looping background (for example in RPG Maker’s img/parallaxes).',
  zh: 'layers 文件夹中每个图层一个 PNG，从最远处开始编号。parallax.json 按相同顺序列出它们的尺寸、速度与漂移。绘制图层时，将其向左平移（镜头位置 × 速度 − 漂移 × 秒数）并按图层宽度取余，顶边放在 "top" 处，然后向右重复直到铺满画面。速度是图层跟随镜头移动的比例：0 表示固定在屏幕上，1 表示与地面同步。标记为 inFront 的图层比地面移动得更快，绘制在游戏内容之前。flat.png 是所有图层合成的画面；当所有图层的重复宽度相同时，它本身也可以循环，可作为单张循环背景使用（例如放入 RPG Maker 的 img/parallaxes）。',
  ja: 'layers フォルダーにはレイヤーごとに PNG が 1 枚ずつ、奥から順に番号付きで入っています。parallax.json には同じ順番でサイズ・速度・ドリフトが記載されています。レイヤーを描くときは、（カメラ位置 × 速度 − ドリフト × 秒数）をレイヤー幅で割った余りだけ左へずらし、上端を "top" に合わせ、画面が埋まるまで右へ繰り返します。速度はカメラの移動にレイヤーが追従する割合です：0 は画面に固定、1 は地面と同じ動きです。inFront のレイヤーは地面より速く動き、ゲームの手前に描かれます。flat.png は全レイヤーを重ねた 1 枚で、すべてのレイヤーの繰り返し幅が同じ場合はそれ自体もループするので、1 枚のループ背景として使えます（例：RPGツクールの img/parallaxes）。',
}

const GODOT_NOTE: Readonly<Record<Lang, string>> = {
  en: 'Needs Godot 4.3 or newer. Copy this folder into your project and add {name}.tscn to a scene that has a Camera2D: each layer is a Parallax2D that follows the camera at its own speed, repeats sideways and stays fixed to the top of the screen. The layers are made for a {w}×{h} px view, so set the project’s viewport to that size (Project Settings → Display → Window, with stretch mode "canvas_items" or "viewport"), or zoom the camera. Layers behind the game have z indexes from {behind}; layers in front of it from {front}. {name}_demo.tscn pans a camera across the background so you can see it move.',
  zh: '需要 Godot 4.3 或更高版本。将此文件夹复制到项目中，并把 {name}.tscn 添加到带有 Camera2D 的场景：每个图层是一个 Parallax2D，以各自的速度跟随镜头、横向重复，并固定在屏幕顶部。图层按 {w}×{h} 像素的画面制作，请将项目视口设为该尺寸（项目设置 → 显示 → 窗口，拉伸模式选 "canvas_items" 或 "viewport"），或缩放镜头。位于游戏后方的图层 z 索引从 {behind} 开始，位于前方的从 {front} 开始。{name}_demo.tscn 会让镜头横向移动，方便查看效果。',
  ja: 'Godot 4.3 以降が必要です。このフォルダーをプロジェクトにコピーし、Camera2D のあるシーンに {name}.tscn を追加してください。各レイヤーは Parallax2D で、それぞれの速度でカメラに追従し、横方向に繰り返され、画面の上端に固定されます。レイヤーは {w}×{h} px の画面用なので、プロジェクトのビューポートをそのサイズにする（プロジェクト設定 → 表示 → ウィンドウ、ストレッチモードは "canvas_items" か "viewport"）か、カメラをズームしてください。ゲームの奥のレイヤーの Z インデックスは {behind} から、手前のレイヤーは {front} から始まります。{name}_demo.tscn はカメラを横に動かして動きを確認できます。',
}

/** Base file name of a background: its name in ASCII, or "background". */
export function exportName(result: ParallaxResult): string {
  const safe = result.name.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return safe || 'background'
}

/** Where a layer's PNG sits in every export, numbered from the back. */
export function layerFile(result: ParallaxResult, index: number): string {
  return `layers/${String(index + 1).padStart(2, '0')}_${result.layers[index]!.slug}.png`
}

/** Draw order of every layer: behind the game from BEHIND_ORDER up, in front of it from FRONT_ORDER up. */
export function layerOrders(result: ParallaxResult): number[] {
  let behind = 0, front = 0
  return result.layers.map(layer => inFront(layer.speed) ? FRONT_ORDER + front++ : BEHIND_ORDER + behind++)
}

/** The layers as the preview and the flat picture draw them. `images` holds every layer as it repeats. */
export function drawnLayers(result: ParallaxResult, images: readonly ImageData[]): DrawnLayer[] {
  return result.layers.map((layer, index) => ({ canvas: imageDataToCanvas(images[index]!), speed: layer.speed, drift: layer.drift }))
}

/** parallax.json: the view and every layer, back to front, with its file, size, place and movement. */
export function parallaxManifest(result: ParallaxResult, images: readonly ImageData[]): string {
  return JSON.stringify({
    format: 'spritebook-parallax', version: 1, name: result.name, view: { width: result.view[0], height: result.view[1] },
    layers: result.layers.map((layer, index) => {
      const { width, height } = images[index]!
      return {
        name: layer.slug, label: layer.label, file: layerFile(result, index), kind: layer.kind, width, height, top: result.view[1] - height,
        speed: layer.speed, drift: layer.drift, repeat: layer.wrap, inFront: inFront(layer.speed),
      }
    }),
  }, null, 2)
}

async function addLayers(zip: JSZip, result: ParallaxResult, images: readonly ImageData[]): Promise<void> {
  for (const [index, image] of images.entries()) zip.file(layerFile(result, index), await encodePng(image))
}

/** ZIP of a background: one PNG per layer, a flat picture of them all, parallax.json and a note. */
export async function parallaxZip(result: ParallaxResult, images: readonly ImageData[], lang: Lang): Promise<Blob> {
  const zip = new JSZip()
  await addLayers(zip, result, images)
  zip.file('flat.png', await canvasFile(flatCanvas(drawnLayers(result, images), result.view), 'flat.png'))
  zip.file('parallax.json', parallaxManifest(result, images))
  zip.file('README.txt', NOTE[lang] + '\n')
  return zip.generateAsync({ type: 'blob' })
}

/** A Godot node name from an export name: "far_hills" → "FarHills". */
function nodeName(slug: string): string {
  return slug.split(/[_-]+/).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('') || 'Layer'
}

/** Node names of the layers, unique among themselves ("layer_1" and "layer1" would both be "Layer1"). */
function nodeNames(slugs: readonly string[]): string[] {
  const used = new Set<string>()
  return slugs.map(slug => {
    const base = nodeName(slug)
    let name = base
    for (let count = 2; used.has(name); count++) name = `${base}${count}`
    used.add(name)
    return name
  })
}

function vector(x: number, y: number): string {
  const number = (value: number) => String(Math.round(value * 10000) / 10000)
  return `Vector2(${number(x)}, ${number(y)})`
}

/**
 * The background as a Godot 4.3+ scene: a Node2D with one Parallax2D per layer, back to front. A layer follows the
 * camera sideways at its speed and not at all up and down, so it stays fixed to the top of the screen; it repeats at
 * its own width, drifts by autoscroll, and sorts behind or in front of the game by its z index.
 */
export function godotParallaxScene(result: ParallaxResult, images: readonly ImageData[]): string {
  const names = nodeNames(result.layers.map(layer => layer.slug))
  const orders = layerOrders(result)
  const textures = result.layers.map((_, index) => `[ext_resource type="Texture2D" path="${layerFile(result, index)}" id="layer_${index + 1}"]`)
  const nodes = result.layers.flatMap((layer, index) => {
    const { width, height } = images[index]!
    const copies = Math.max(1, Math.ceil(result.view[0] * COVER / width))
    const top = result.view[1] - height
    return [
      [
        `[node name="${names[index]}" type="Parallax2D" parent="."]`, `z_index = ${orders[index]}`, `scroll_scale = ${vector(layer.speed, 0)}`,
        `repeat_size = ${vector(width, 0)}`, layer.drift ? `autoscroll = ${vector(layer.drift, 0)}` : '', copies > 1 ? `repeat_times = ${copies}` : '',
      ].filter(Boolean).join('\n'),
      [
        `[node name="Sprite" type="Sprite2D" parent="${names[index]}"]`, top ? `position = ${vector(0, top)}` : '',
        `texture = ExtResource("layer_${index + 1}")`, 'centered = false',
      ].filter(Boolean).join('\n'),
    ]
  })
  return [
    `[gd_scene load_steps=${result.layers.length + 1} format=3]`,
    ...textures,
    `[node name="${nodeName(exportName(result).toLowerCase())}" type="Node2D"]\ntexture_filter = 1`,
    ...nodes,
  ].join('\n\n') + '\n'
}

/** Camera script of the demo scene: pans to the right, with the view scaled to fill the window's height. */
function panScript(viewHeight: number): string {
  return [
    'extends Camera2D',
    '',
    '## Pans to the right so the layers can be seen moving. The view is scaled so the background fills the height of the window.',
    '@export var speed := 60.0',
    '',
    'func _ready() -> void:',
    `\tzoom = Vector2.ONE * (get_viewport_rect().size.y / ${viewHeight}.0)`,
    '',
    'func _process(delta: float) -> void:',
    '\tposition.x += speed * delta',
    '',
  ].join('\n')
}

/** A scene that shows the background under a camera that pans across it. */
export function godotDemoScene(result: ParallaxResult): string {
  const name = exportName(result)
  return [
    '[gd_scene load_steps=3 format=3]',
    `[ext_resource type="PackedScene" path="${name}.tscn" id="background"]`,
    `[sub_resource type="GDScript" id="pan"]\nscript/source = ${godotString(panScript(result.view[1]))}`,
    '[node name="Demo" type="Node2D"]',
    '[node name="Background" parent="." instance=ExtResource("background")]',
    // The camera's position is the top left corner of the view, which is where the layers hang from.
    '[node name="Camera" type="Camera2D" parent="."]\nanchor_mode = 0\nscript = SubResource("pan")',
  ].join('\n\n') + '\n'
}

/** Godot ZIP: the layers, the background scene, a demo scene and a note. */
export async function godotParallaxZip(result: ParallaxResult, images: readonly ImageData[], lang: Lang): Promise<Blob> {
  const name = exportName(result)
  const zip = new JSZip()
  await addLayers(zip, result, images)
  zip.file(`${name}.tscn`, godotParallaxScene(result, images))
  zip.file(`${name}_demo.tscn`, godotDemoScene(result))
  const note = GODOT_NOTE[lang].replaceAll('{name}', name).replace('{w}', String(result.view[0])).replace('{h}', String(result.view[1]))
    .replace('{behind}', String(BEHIND_ORDER)).replace('{front}', String(FRONT_ORDER))
  zip.file('README.txt', note + '\n')
  return zip.generateAsync({ type: 'blob' })
}
