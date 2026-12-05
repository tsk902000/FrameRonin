// Godot 4 export of library NPCs. writeNpcScene() writes one reusable NPC scene
// (2D or 3D) plus the shared runtime, so other exporters (for example a combined
// Wuxia project) can instance heroes, companions, rivals and merchants.
import type JSZip from 'jszip'
import { spriteFramesResource } from './hd2dGodotProject'
import type { MotionData } from './npcMotion'
import { defaultWeapon, effectiveEmotes, entryAttackClip, frameDuration, NPC_STANDARD_CLIPS, resolveClip, type NpcEntry, type NpcGameplay, type NpcGrip, type NpcRole } from './npcLibrary'
import { emoteStrip } from './npcEmoteArt'
import { npcJsonText, type NpcRecord } from './npcLibraryArchive'
import { formatNpcIssue, validateNpcEntry } from './npcLibraryValidate'
import { findWeapon, weaponPng, WEAPONS } from './npcWeapons'
import { npcBodyScripts } from './npcGodotBodyScripts'
import { npcRoleScripts } from './npcGodotRoleScripts'
import { npcHudScene, npcHudScript } from './npcGodotHud'
import { NPC_PROXY_SCRIPTS, npcProxyScripts } from './npcGodotProxy'
import { NAVIGATION_2D_GD, NAVIGATION_2D_SCRIPT } from './npcNavigation2d'

export type NpcSceneDimension = '2d' | '3d'
export const NPC_RUNTIME_DIR = 'npc_runtime'
export const NPC_2D_HEIGHT = 64
export const NPC_3D_HEIGHT = 1.9

export interface NpcSceneInfo {
  id: string
  role: NpcRole
  scenePath: string
  framesPath: string
  folder: string
}

const s = (value: string) => JSON.stringify(value)
const f = (value: number) => Number.isInteger(value) ? value.toFixed(1) : String(Number(value.toFixed(5)))
const i = (value: number) => String(Math.round(value))
const vec2 = (x: number, y: number) => `Vector2(${f(x)}, ${f(y)})`
const vec3 = (x: number, y: number, z: number) => `Vector3(${f(x)}, ${f(y)}, ${f(z)})`
const strings = (values: readonly string[]) => `PackedStringArray(${values.map(s).join(', ')})`
export const godotOrigin = (x: number, y: number, z: number): string => `Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${f(x)}, ${f(y)}, ${f(z)})`

export function checkGodotDir(path: string, label: string): string {
  const clean = path.replace(/^\/+|\/+$/g, '')
  if (!/^[A-Za-z0-9_][A-Za-z0-9_/-]{0,120}$/.test(clean) || clean.split('/').some(part => !part || part === '..')) {
    throw new Error(`Invalid ${label}: ${path}`)
  }
  return clean
}

/** Clips in a stable order (standard clips first) as MotionData for the SpriteFrames writer. */
export function npcMotionData(entry: NpcEntry): MotionData {
  const standard = NPC_STANDARD_CLIPS as readonly string[]
  const names = [...standard.filter(name => entry.clips[name]), ...Object.keys(entry.clips).filter(name => !standard.includes(name))]
  return {
    version: 1, image: { file: 'sprite.png', width: entry.sheet.width, height: entry.sheet.height }, pivot: entry.pivot,
    animations: names.map(name => {
      const clip = entry.clips[name]
      return { name, label: name, fps: clip.fps, loop: clip.loop,
        frames: clip.frames.map(frame => ({ x: frame.x, y: frame.y, width: frame.w, height: frame.h, duration: frameDuration(clip, frame) })) }
    }),
  }
}

/** Writes the shared body, role and HUD scripts and returns their res:// folder. Safe to call repeatedly. */
export function writeNpcRuntime(zip: JSZip, runtimeDir = NPC_RUNTIME_DIR): string {
  const dir = checkGodotDir(runtimeDir, 'runtime folder')
  const base = `res://${dir}`
  const bodies = npcBodyScripts()
  const roles = npcRoleScripts(base)
  zip.file(`${dir}/npc_body_2d.gd`, bodies.body2d)
  zip.file(`${dir}/npc_body_3d.gd`, bodies.body3d)
  zip.file(`${dir}/npc_role.gd`, roles.base)
  Object.entries(roles.roles).forEach(([role, text]) => zip.file(`${dir}/roles/npc_${role}.gd`, text))
  zip.file(`${dir}/npc_hud.gd`, npcHudScript())
  zip.file(`${dir}/npc_hud.tscn`, npcHudScene(`${base}/npc_hud.gd`))
  zip.file(`${dir}/emotes.png`, emoteStrip().png)
  const proxies = npcProxyScripts()
  zip.file(`${dir}/${NPC_PROXY_SCRIPTS['2d']}`, proxies['2d'])
  zip.file(`${dir}/${NPC_PROXY_SCRIPTS['3d']}`, proxies['3d'])
  zip.file(`${dir}/${NAVIGATION_2D_SCRIPT}`, NAVIGATION_2D_GD)
  return base
}

async function writeWeapons(zip: JSZip, dir: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const weapon = findWeapon(id)
    if (weapon && !zip.file(`${dir}/weapons/${id}.png`)) zip.file(`${dir}/weapons/${id}.png`, await weaponPng(weapon, true))
  }
}

function roleProperties(g: NpcGameplay, pool: readonly string[]): string[] {
  switch (g.role) {
    case 'player': return [`speed = ${f(g.speed)}`, `run_multiplier = ${f(g.runMultiplier)}`, `camera_distance = ${f(g.cameraDistance)}`,
      `attack_damage = ${i(g.attackDamage)}`, `attack_range = ${f(g.attackRange)}`, `coins = ${i(g.startCoins)}`]
    case 'enemy': return [`damage = ${i(g.damage)}`, `speed = ${f(g.speed)}`, `aggro_radius = ${f(g.aggroRadius)}`, `attack_range = ${f(g.attackRange)}`,
      `attack_cooldown = ${f(g.attackCooldown)}`, `attack_clip = ${s(g.attackClip)}`, `defeat = ${s(g.defeat)}`, `drop_coins = ${i(g.dropCoins)}`]
    case 'party': return [`damage = ${i(g.damage)}`, `speed = ${f(g.speed)}`, `follow_distance = ${f(g.followDistance)}`, `join_radius = ${f(g.joinRadius)}`,
      `weapon_mode = ${s(g.weaponMode)}`, ...(pool.length ? [`weapon_pool = [${pool.map(id => `ExtResource(${s(id)})`).join(', ')}]`] : [])]
    case 'merchant': return [`interact_distance = ${f(g.interactRadius)}`,
      `items = [${g.items.map(item => `{"name": ${s(item.name)}, "price": ${i(item.price)}, "heal": ${i(item.heal)}}`).join(', ')}]`]
    case 'talker': return [`interact_distance = ${f(g.interactRadius)}`]
  }
}

function gripVector(grip: NpcGrip, pivot: { x: number; y: number }): string {
  return vec3(grip.x - pivot.x, grip.y - pivot.y, grip.angle)
}

/** Godot dictionary text for the entry's directional clip sets, or null without any. */
function directionClips(entry: NpcEntry): string | null {
  const sets = Object.entries(entry.directions?.clips ?? {}).filter(([, set]) => set && Object.keys(set).length)
  if (!sets.length) return null
  return `{${sets.map(([action, set]) => `${s(action)}: {${Object.entries(set ?? {}).map(([dir, clip]) => `${s(dir)}: ${s(clip)}`).join(', ')}}`).join(', ')}}`
}

function bodyProperties(entry: NpcEntry): string[] {
  const g = entry.gameplay
  const weapon = entry.weapon ?? defaultWeapon(entry, '')
  const frames = Object.entries(weapon.frames).map(([clip, list]) =>
    `${s(clip)}: [${list.map(grip => grip ? gripVector(grip, entry.pivot) : 'null').join(', ')}]`)
  const clipMap = NPC_STANDARD_CLIPS.flatMap(action => {
    const clip = resolveClip(entry, action)
    return clip !== action ? [`${s(action)}: ${s(clip)}`] : []
  })
  return [
    `npc_id = ${s(entry.id)}`, `display_name = ${s(entry.meta.displayName)}`,
    `max_hp = ${i('hp' in g ? g.hp : 10)}`, `dialogue_lines = ${strings(entry.dialogue.lines)}`,
    `voice_lang = ${s(entry.dialogue.voiceLang)}`, `sprite_pivot = ${vec2(entry.pivot.x, entry.pivot.y)}`,
    `attack_clip = ${s(entryAttackClip(entry))}`, `weapon_grip = ${gripVector(weapon.grip, entry.pivot)}`,
    `weapon_frames = {${frames.join(', ')}}`, `weapon_swing = ${f(weapon.swing)}`,
    ...(clipMap.length ? [`clip_map = {${clipMap.join(', ')}}`] : []),
    ...(directionClips(entry) ? [`direction_clips = ${directionClips(entry)}`] : []),
    `emotes = {${Object.entries(effectiveEmotes(entry)).map(([trigger, emote]) => `${s(trigger)}: ${s(emote)}`).join(', ')}}`,
  ]
}

interface SceneParts {
  entry: NpcEntry
  framesPath: string
  runtime: string
  weaponId: string | null
  pool: readonly string[]
  frameHeight: number
  firstClip: string
}

function resourceLines(parts: SceneParts, bodyScript: string): string[] {
  const { entry, framesPath, runtime, weaponId, pool } = parts
  return [
    `[ext_resource type="Script" path=${s(`${runtime}/${bodyScript}`)} id="1_body"]`,
    `[ext_resource type="Script" path=${s(`${runtime}/roles/npc_${entry.gameplay.role}.gd`)} id="2_role"]`,
    `[ext_resource type="SpriteFrames" path=${s(framesPath)} id="3_frames"]`,
    ...(weaponId ? [`[ext_resource type="Texture2D" path=${s(`${runtime}/weapons/${weaponId}.png`)} id="4_weapon"]`] : []),
    ...pool.map(id => `[ext_resource type="Texture2D" path=${s(`${runtime}/weapons/${id}.png`)} id=${s(`pool_${id}`)}]`),
  ]
}

const SHADOW = `[sub_resource type="Gradient" id="ShadowGradient"]
colors = PackedColorArray(0, 0, 0, 0.5, 0, 0, 0, 0)

[sub_resource type="GradientTexture2D" id="ShadowTexture"]
gradient = SubResource("ShadowGradient")
fill = 1
fill_from = Vector2(0.5, 0.5)
fill_to = Vector2(1, 0.5)`

function header(resources: string[], subResources: number): string {
  return `[gd_scene load_steps=${resources.length + subResources + 1} format=3]\n\n${resources.join('\n')}\n`
}

function roleNode(parts: SceneParts): string {
  const props = roleProperties(parts.entry.gameplay, parts.pool.map(id => `pool_${id}`)).join('\n')
  return `[node name="Role" type="Node" parent="."]\nscript = ExtResource("2_role")\n${props}\n`
}

const SUB_RESOURCES_3D = `[sub_resource type="CapsuleShape3D" id="Capsule"]
radius = 0.35
height = 1.7

${SHADOW}

[sub_resource type="StandardMaterial3D" id="ShadowMaterial"]
transparency = 1
shading_mode = 0
albedo_texture = SubResource("ShadowTexture")

[sub_resource type="PlaneMesh" id="ShadowMesh"]
material = SubResource("ShadowMaterial")
size = Vector2(1.1, 0.7)`

function bodyNodes3d(entry: NpcEntry): string {
  return `[node name=${s(entry.id)} type="CharacterBody3D"]
script = ExtResource("1_body")
${bodyProperties(entry).join('\n')}

[node name="Collision" type="CollisionShape3D" parent="."]
transform = ${godotOrigin(0, 0.85, 0)}
shape = SubResource("Capsule")

[node name="Shadow" type="MeshInstance3D" parent="."]
transform = ${godotOrigin(0, 0.02, 0)}
cast_shadow = 0
mesh = SubResource("ShadowMesh")`
}

function spriteNodes3d(parts: SceneParts): string {
  const { entry, weaponId, frameHeight, firstClip } = parts
  const px = NPC_3D_HEIGHT / frameHeight
  const weaponScale = entry.weapon?.scale ?? defaultWeapon(entry, '').scale
  return `[node name="Sprite" type="AnimatedSprite3D" parent="."]
centered = false
offset = ${vec2(-entry.pivot.x, entry.pivot.y - frameHeight)}
pixel_size = ${f(px)}
billboard = 2
alpha_cut = 1
texture_filter = 0
sprite_frames = ExtResource("3_frames")
animation = &${s(firstClip)}
autoplay = ${s(firstClip)}

[node name="Weapon" type="Sprite3D" parent="."]
visible = ${weaponId ? 'true' : 'false'}
pixel_size = ${f(px * weaponScale)}
alpha_cut = 1
texture_filter = 0
${weaponId ? 'texture = ExtResource("4_weapon")\n' : ''}`
}

function tagNode3d(entry: NpcEntry): string {
  return `[node name="Tag" type="Label3D" parent="."]
transform = ${godotOrigin(0, NPC_3D_HEIGHT + 0.3, 0)}
billboard = 1
no_depth_test = true
pixel_size = 0.004
font_size = 40
outline_size = 10
text = ${s(entry.meta.displayName)}`
}

function scene3d(parts: SceneParts): string {
  return `${header(resourceLines(parts, 'npc_body_3d.gd'), 5)}
${SUB_RESOURCES_3D}

${bodyNodes3d(parts.entry)}

${spriteNodes3d(parts)}
${tagNode3d(parts.entry)}

${roleNode(parts)}`
}

function scene2d(parts: SceneParts): string {
  const { entry, weaponId, frameHeight, firstClip } = parts
  const scale = NPC_2D_HEIGHT / frameHeight
  const weaponScale = entry.weapon?.scale ?? defaultWeapon(entry, '').scale
  return `${header(resourceLines(parts, 'npc_body_2d.gd'), 3)}
[sub_resource type="CircleShape2D" id="Feet"]
radius = 10.0

${SHADOW}

[node name=${s(entry.id)} type="CharacterBody2D"]
motion_mode = 1
script = ExtResource("1_body")
${bodyProperties(entry).join('\n')}

[node name="Collision" type="CollisionShape2D" parent="."]
position = Vector2(0, -6)
shape = SubResource("Feet")

[node name="Shadow" type="Sprite2D" parent="."]
scale = Vector2(0.6, 0.25)
texture = SubResource("ShadowTexture")

[node name="Sprite" type="AnimatedSprite2D" parent="."]
texture_filter = 1
scale = ${vec2(scale, scale)}
centered = false
offset = ${vec2(-entry.pivot.x, -entry.pivot.y)}
sprite_frames = ExtResource("3_frames")
animation = &${s(firstClip)}
autoplay = ${s(firstClip)}

[node name="Weapon" type="Sprite2D" parent="Sprite"]
visible = ${weaponId ? 'true' : 'false'}
texture_filter = 1
scale = ${vec2(weaponScale, weaponScale)}
${weaponId ? 'texture = ExtResource("4_weapon")\n' : ''}
[node name="Tag" type="Label" parent="."]
offset_left = -80.0
offset_top = ${f(-NPC_2D_HEIGHT - 24)}
offset_right = 80.0
offset_bottom = ${f(-NPC_2D_HEIGHT - 4)}
theme_override_font_sizes/font_size = 11
horizontal_alignment = 1
text = ${s(entry.meta.displayName)}

${roleNode(parts)}`
}

/**
 * Writes <basePath>/<id>/ with sprite.png, npc.json, <id>.frames.tres and the
 * <id>.2d.tscn or <id>.3d.tscn scene, plus the shared runtime and weapons.
 */
export async function writeNpcScene(zip: JSZip, record: NpcRecord, dimension: NpcSceneDimension, basePath = 'npcs', runtimeDir = NPC_RUNTIME_DIR): Promise<NpcSceneInfo> {
  const { entry: checked, issues } = validateNpcEntry(record.npc)
  if (!checked) throw new Error(`${record.npc.id || 'NPC'}: ${issues.slice(0, 3).map(formatNpcIssue).join('; ')}`)
  const entry = checked
  const folder = `${checkGodotDir(basePath, 'NPC folder')}/${entry.id}`
  const runtime = writeNpcRuntime(zip, runtimeDir)
  const motion = npcMotionData(entry)
  const framesPath = `res://${folder}/${entry.id}.frames.tres`
  zip.file(`${folder}/sprite.png`, record.sprite)
  zip.file(`${folder}/npc.json`, npcJsonText({ npc: entry, pack: record.pack, sprite: record.sprite, savedAt: record.savedAt }))
  zip.file(`${folder}/${entry.id}.frames.tres`, spriteFramesResource(motion, `res://${folder}/sprite.png`).text)
  const weaponId = entry.weapon && findWeapon(entry.weapon.id) ? entry.weapon.id : null
  const pool = entry.gameplay.role === 'party' && entry.gameplay.weaponMode === 'random' ? WEAPONS.map(weapon => weapon.id) : []
  await writeWeapons(zip, checkGodotDir(runtimeDir, 'runtime folder'), [...(weaponId ? [weaponId] : []), ...pool])
  const firstClip = motion.animations[0]
  const parts: SceneParts = { entry, framesPath, runtime, weaponId, pool,
    frameHeight: firstClip?.frames[0]?.height ?? entry.sheet.height, firstClip: firstClip?.name ?? 'idle' }
  const scenePath = `${folder}/${entry.id}.${dimension}.tscn`
  zip.file(scenePath, dimension === '3d' ? scene3d(parts) : scene2d(parts))
  return { id: entry.id, role: entry.gameplay.role, scenePath: `res://${scenePath}`, framesPath, folder }
}
