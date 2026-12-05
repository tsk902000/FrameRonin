import JSZip from 'jszip'
import { clipPart, projectClips } from './rigMotions'
import type { RigKey, RigPart, RigPose, RigProject } from './rig'

function layout(project: RigProject) {
  const parts = project.parts.map((part, index) => {
    const label = part.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48)
    return { part, index, name: `Part_${index + 1}_${label}`, parent: '', path: '' }
  })
  const byId = new Map(parts.map(entry => [entry.part.id, entry]))
  const ordered: typeof parts = []
  const visiting = new Set<string>()
  function visit(entry: typeof parts[number]) {
    if (entry.path) return
    if (visiting.has(entry.part.id)) throw new Error('Circular rig hierarchy')
    visiting.add(entry.part.id)
    const parent = entry.part.parentId === null ? undefined : byId.get(entry.part.parentId)
    if (entry.part.parentId !== null && !parent) throw new Error('Missing parent bone')
    if (parent) visit(parent)
    entry.parent = parent?.path || 'Skeleton'
    entry.path = entry.parent + '/' + entry.name
    visiting.delete(entry.part.id)
    ordered.push(entry)
  }
  parts.forEach(visit)
  return { parts, ordered, byId }
}

interface TimelineKey { time: number; x: number; y: number; rotation: number; scaleX: number; scaleY: number }

function timeline(part: RigPart, duration: number): TimelineKey[] {
  const full = (key: RigKey): TimelineKey => ({ time: key.time, x: key.x, y: key.y, rotation: key.rotation, scaleX: key.scaleX ?? 1, scaleY: key.scaleY ?? 1 })
  const keys = [full({ time: 0, x: part.x, y: part.y, rotation: part.rotation, scaleX: part.scaleX, scaleY: part.scaleY }), ...part.keys.map(full)]
  const sorted = [...new Map(keys.map(key => [key.time, key])).values()].sort((a, b) => a.time - b.time)
  const last = sorted[sorted.length - 1]
  if (last.time < duration) sorted.push({ ...last, time: duration })
  return sorted
}

/** True when any part is scaled in its setup pose or a key, so scale tracks are worth writing. */
function usesScale(project: RigProject): boolean {
  const scaled = (pose: RigPose) => (pose.scaleX ?? 1) !== 1 || (pose.scaleY ?? 1) !== 1
  return project.parts.some(part => scaled(part) || part.keys.some(scaled))
    || (project.clips ?? []).some(clip => Object.values(clip.tracks).some(keys => keys.some(scaled)))
}

function addTextures(zip: JSZip, parts: ReturnType<typeof layout>['parts']) {
  const prefix = 'data:image/png;base64,'
  for (const { name, part } of parts) {
    if (!part.image.startsWith(prefix)) throw new Error(`Expected an embedded PNG for ${part.name}`)
    zip.file(`images/${name}.png`, part.image.slice(prefix.length), { base64: true })
  }
}

export async function exportRigGodot(project: RigProject): Promise<Blob> {
  const zip = new JSZip()
  const { parts, ordered } = layout(project)
  addTextures(zip, parts)
  zip.file('project.godot', [
    'config_version=5', '', '[application]', 'config/name="Sprite Rig"',
    'run/main_scene="res://Rig.tscn"', '', '[display]',
    `window/size/viewport_width=${project.width}`, `window/size/viewport_height=${project.height}`,
    'window/stretch/mode="canvas_items"', '', '[rendering]', 'renderer/rendering_method="gl_compatibility"', '',
  ].join('\n'))
  const lines = ['[gd_scene format=3]', '']
  for (const { name } of parts) {
    lines.push(`[ext_resource type="Texture2D" path="res://images/${name}.png" id="${name}"]`)
  }
  const clips = projectClips(project)
  const properties = usesScale(project) ? ['position', 'rotation', 'scale'] as const : ['position', 'rotation'] as const
  for (const [i,clip] of clips.entries()) {
  lines.push('', `[sub_resource type="Animation" id="Motion${i}"]`, `resource_name = "${clip.name}"`,
    `length = ${clip.duration}`, 'loop_mode = 1')
  let track = 0
  for (const { part, path } of parts) {
    const keys = timeline(clipPart(clip, part), clip.duration)
    for (const property of properties) {
      const values = keys.map(key => property === 'position' ? `Vector2(${key.x}, ${key.y})`
        : property === 'scale' ? `Vector2(${key.scaleX}, ${key.scaleY})` : (key.rotation * Math.PI / 180).toFixed(12))
      const prefix = `tracks/${track++}`
      lines.push(`${prefix}/type = "value"`, `${prefix}/path = NodePath("${path}:${property}")`,
        `${prefix}/interp = 1`, `${prefix}/loop_wrap = false`,
        `${prefix}/keys = {"times": PackedFloat32Array(${keys.map(key => key.time).join(', ')}), "transitions": PackedFloat32Array(${keys.map(() => 1).join(', ')}), "update": 0, "values": [${values.join(', ')}]}`)
    }
  }
  }
  const resources = clips.map((clip,i) => `&"${clip.name}": SubResource("Motion${i}")`).join(', ')
  lines.push('', '[sub_resource type="AnimationLibrary" id="Library"]', `_data = {${resources}}`,
    '', '[node name="Rig" type="Node2D"]', 'texture_filter = 1', '', '[node name="Skeleton" type="Skeleton2D" parent="."]')
  for (const { part, index, name, parent, path } of ordered) {
    const radians = part.rotation * Math.PI / 180
    const c = Math.cos(radians), s = Math.sin(radians)
    lines.push('', `[node name="${name}" type="Bone2D" parent="${parent}"]`,
      `position = Vector2(${part.x}, ${part.y})`, `rotation = ${radians}`,
      ...((part.scaleX ?? 1) !== 1 || (part.scaleY ?? 1) !== 1 ? [`scale = Vector2(${part.scaleX ?? 1}, ${part.scaleY ?? 1})`] : []),
      `rest = Transform2D(${c}, ${s}, ${-s}, ${c}, ${part.x}, ${part.y})`, 'auto_calculate_length_and_angle = false',
      '', `[node name="Sprite" type="Sprite2D" parent="${path}"]`, `texture = ExtResource("${name}")`,
      ...(part.visible === false ? ['visible = false'] : []),
      'centered = false', `offset = Vector2(${-part.pivotX}, ${-part.pivotY})`, 'z_as_relative = false', `z_index = ${index}`)
  }
  lines.push('', '[node name="AnimationPlayer" type="AnimationPlayer" parent="."]',
    'libraries = {&"": SubResource("Library")}', `autoplay = "${project.activeClip??'motion'}"`, '')
  zip.file('Rig.tscn', lines.join('\n'))
  return zip.generateAsync({ type: 'blob' })
}

export async function exportRigSpine(project: RigProject): Promise<Blob> {
  const zip = new JSZip()
  const { parts, ordered, byId } = layout(project)
  addTextures(zip, parts)
  const bones = ordered.map(({ part, name }) => ({
    name, parent: part.parentId === null ? 'root' : byId.get(part.parentId)!.name,
    x: part.x, y: -part.y, rotation: -part.rotation,
    ...((part.scaleX ?? 1) !== 1 ? { scaleX: part.scaleX } : {}), ...((part.scaleY ?? 1) !== 1 ? { scaleY: part.scaleY } : {}),
  }))
  const scaled = usesScale(project)
  const attachments = Object.fromEntries(parts.map(({ name, part }) => [name, { [name]: {
    type: 'region', width: part.width, height: part.height,
    x: part.width / 2 - part.pivotX, y: part.pivotY - part.height / 2,
  } }]))
  const animations = Object.fromEntries(projectClips(project).map(clip => {
    const animatedBones = Object.fromEntries(parts.map(({ name, part }) => {
    const keys = timeline(clipPart(clip, part),clip.duration)
    // Spine scale keys multiply the setup scale, so they are written relative to it.
    return [name, {
      translate: keys.map(key => ({ time: key.time, x: key.x - part.x, y: part.y - key.y })),
      rotate: keys.map(key => ({ time: key.time, value: part.rotation - key.rotation })),
      ...(scaled ? { scale: keys.map(key => ({ time: key.time, x: key.scaleX / (part.scaleX ?? 1), y: key.scaleY / (part.scaleY ?? 1) })) } : {}),
    }]
  }))
    return [clip.name,{bones:animatedBones}]
  }))
  zip.file('rig.json', JSON.stringify({
    skeleton: { spine: '4.2.00', images: './images/' }, bones: [{ name: 'root' }, ...bones],
    slots: parts.map(({ name, part }) => ({ name, bone: name, ...(part.visible === false ? {} : { attachment: name }) })),
    skins: [{ name: 'default', attachments }], animations,
  }, null, 2))
  const pages = parts.map(({ name, part }) => [
    `images/${name}.png`, `size: ${part.width}, ${part.height}`, 'filter: Nearest, Nearest',
    'pma: false', name, `bounds: 0, 0, ${part.width}, ${part.height}`,
  ].join('\n'))
  zip.file('rig.atlas', pages.join('\n\n') + '\n')
  return zip.generateAsync({ type: 'blob' })
}
