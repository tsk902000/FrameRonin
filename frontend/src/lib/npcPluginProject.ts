import JSZip from 'jszip'
import { zipSource } from './npcLibraryArchive'
import { downloadPublicFile } from './downloadPublicFile'

const limit = 64 * 1024 * 1024
export const npcOfficialZip = 'https://frameronin.com/pay/NPC%E6%8F%92%E4%BB%B6%E9%9D%92%E6%98%A5rmversion.zip'
export function fetchNpcLite(signal: AbortSignal) {
  return downloadPublicFile(npcOfficialZip, signal, limit, 'NPC-Lite.zip', 'application/zip')
}

export async function inspectNpcProject(file: File) {
  const archive = await zipSource(file)
  const files = archive.paths.filter(path => !path.split('/').some(part => part.startsWith('.') || part === '__MACOSX'))
  const projects = files.filter(path => /(^|\/)project\.godot$/.test(path))
  if (projects.length > 1) throw Error('Choose a ZIP containing a single project or add-on.')
  const root = projects[0]?.slice(0, -'project.godot'.length) ?? ''
  const paths = files.filter(path => path.startsWith(root)).map(path => path.slice(root.length))
  const manifests = paths.filter(path => /(^|\/)plugin\.cfg$/.test(path))
  const manifest = manifests.find(path => path === 'addons/npc_library_tool/plugin.cfg') ??
    (manifests.length === 1 ? manifests[0] : undefined)
  if (!manifest) throw Error('Choose an NPC plugin ZIP containing a single identifiable plugin.cfg.')
  const config = projects.length ? await (await archive.read(projects[0], 128 * 1024)).text() : ''
  const plugin = await (await archive.read(root + manifest, 128 * 1024)).text()
  const namedSheets = paths.filter(path => /(^|\/)sprite\.png$/i.test(path))
  const sheets = (namedSheets.length ? namedSheets : paths.filter(path => /\.png$/i.test(path))).sort()
  return {
    sheets, scenes: paths.filter(p => p.endsWith('.tscn')).sort(), projectPath: projects[0] ?? root + manifest,
    name: /^config\/name="([^"\r\n]+)"/m.exec(config)?.[1] ?? /^name="([^"\r\n]+)"/m.exec(plugin)?.[1] ?? file.name,
    engine: /^config\/features=PackedStringArray\("([\d.]+)"/m.exec(config)?.[1],
    version: /^version="([^"\r\n]+)"/m.exec(plugin)?.[1],
    async loadSheet(path: string) {
      if (!sheets.includes(path)) throw Error('Unknown sprite sheet.')
      const blob = await archive.read(root + path, 8 << 20)
      const header = new DataView(await blob.slice(0, 24).arrayBuffer())
      if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(12) !== 0x49484452) throw Error('Invalid PNG sheet.')
      const width = header.getUint32(16), height = header.getUint32(20)
      if (!width || !height || width * height > 16_777_216 || Math.max(width,height) > 8192) throw Error('PNG dimensions exceed preview limits.')
      return { blob: blob.slice(0, blob.size, 'image/png'), width, height }
    },
  }
}

export type NpcProject = Awaited<ReturnType<typeof inspectNpcProject>>
export type NpcSheet = Awaited<ReturnType<NpcProject['loadSheet']>>

export async function exportNpcAnimation(sheet: NpcSheet, columns: number, rows: number, row: number, fps: number) {
  if (![columns, rows, fps].every(n => Number.isInteger(n) && n >= 1 && n <= 64) ||
      !Number.isInteger(row) || row < 1 || row > rows || sheet.width % columns || sheet.height % rows) throw Error('Grid must divide the sheet into whole frames.')
  const w = sheet.width / columns, h = sheet.height / rows
  const frames = Array.from({length: columns}, (_, i) => i)
  const textures = frames.map(i => `[sub_resource type="AtlasTexture" id="Frame${i}"]
atlas = ExtResource("1")
region = Rect2(${w*i}, ${h*(row-1)}, ${w}, ${h})`).join('\n\n')
  const scene = `[gd_scene load_steps=${columns+3} format=3]
[ext_resource type="Texture2D" path="res://sheet.png" id="1"]
${textures}
[sub_resource type="SpriteFrames" id="Animation"]
animations = [{"frames":[${frames.map(i=>`{"duration":1.0,"texture":SubResource("Frame${i}")}`).join(',')}],"loop":true,"name":&"preview","speed":${fps}.0}]
[node name="Preview" type="AnimatedSprite2D"]
position = Vector2(${w/2}, ${h/2})
texture_filter = 1
sprite_frames = SubResource("Animation")
animation = &"preview"
autoplay = "preview"
`
  const zip = new JSZip()
  zip.file('sheet.png', await sheet.blob.arrayBuffer())
  zip.file('Preview.tscn', scene)
  zip.file('project.godot', `config_version=5
[application]
config/name="NPC Animation Preview"
run/main_scene="res://Preview.tscn"
[display]
window/size/viewport_width=${w}
window/size/viewport_height=${h}
window/size/window_width_override=${Math.max(w,320)}
window/size/window_height_override=${Math.round(Math.max(w,320)*h/w)}
window/stretch/mode="viewport"
[rendering]
renderer/rendering_method="gl_compatibility"
`)
  return zip.generateAsync({type:'blob'})
}
