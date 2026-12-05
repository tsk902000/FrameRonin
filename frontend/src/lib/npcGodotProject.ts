// A runnable Godot 4 demo level containing the chosen library NPCs, their role
// scripts and the runtime HUD. Each NPC also stays a reusable scene of its own.
import JSZip from 'jszip'
import { enableEditorPlugins, writeGodotAddon, type GodotAddonFiles } from './godotAddons'
import { switchRole, type NpcRole } from './npcLibrary'
import type { NpcRecord } from './npcLibraryArchive'
import { godotOrigin, NPC_RUNTIME_DIR, writeNpcScene, type NpcSceneDimension, type NpcSceneInfo } from './npcGodotScene'

const MAX_PROJECT_NPCS = 32
const PIXELS_PER_METER = 36

/** Only the first player keeps the player role; extra players become talkers. */
export function singlePlayer(records: readonly NpcRecord[]): NpcRecord[] {
  let seen = false
  return records.map(record => {
    if (record.npc.gameplay.role !== 'player') return record
    if (!seen) {
      seen = true
      return record
    }
    return { ...record, npc: { ...record.npc, gameplay: switchRole(record.npc.gameplay, 'talker') } }
  })
}

/** Ground positions in metres, grouped by role: player in front, enemies behind. */
export function layoutNpcs(roles: readonly NpcRole[]): Array<{ x: number; z: number }> {
  const counters = new Map<string, number>()
  const rows: Record<NpcRole, { z: number; spacing: number }> = {
    player: { z: 4, spacing: 3 }, party: { z: 5.5, spacing: 2 }, merchant: { z: 0, spacing: 3.5 },
    talker: { z: 0, spacing: 3.5 }, enemy: { z: -8, spacing: 3 },
  }
  return roles.map(role => {
    const group = role === 'talker' ? 'merchant' : role
    const index = counters.get(group) ?? 0
    counters.set(group, index + 1)
    const side = index % 2 === 0 ? 1 : -1
    const step = Math.ceil(index / 2)
    const offset = role === 'party' ? side * (step + 1) * rows.party.spacing : side * step * rows[role].spacing
    return { x: role === 'merchant' || role === 'talker' ? offset + 2 : offset, z: rows[role].z }
  })
}

function projectFile(dimension: NpcSceneDimension): string {
  return `config_version=5

[application]
config/name="FrameRonin NPC Scene"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.2", "GL Compatibility")

[audio]
general/text_to_speech=true

[display]
window/size/viewport_width=1280
window/size/viewport_height=720
window/stretch/mode="canvas_items"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
textures/canvas_textures/default_texture_filter=0
${dimension === '2d' ? 'environment/defaults/default_clear_color=Color(0.31, 0.44, 0.3, 1)\n' : ''}`
}

function instances(scenes: readonly NpcSceneInfo[], dimension: NpcSceneDimension): { resources: string[]; nodes: string[] } {
  const places = layoutNpcs(scenes.map(scene => scene.role))
  return {
    resources: scenes.map((scene, n) => `[ext_resource type="PackedScene" path=${JSON.stringify(scene.scenePath)} id="npc_${n}"]`),
    nodes: scenes.map((scene, n) => {
      const { x, z } = places[n]
      const placement = dimension === '3d' ? `transform = ${godotOrigin(x, 0.05, z)}` : `position = Vector2(${x * PIXELS_PER_METER}, ${z * PIXELS_PER_METER})`
      return `[node name=${JSON.stringify(scene.id)} parent="NPCs" instance=ExtResource("npc_${n}")]\n${placement}\n`
    }),
  }
}

function mainScene3d(scenes: readonly NpcSceneInfo[]): string {
  const { resources, nodes } = instances(scenes, '3d')
  const overview = scenes.some(scene => scene.role === 'player') ? '' : `
[node name="OverviewCamera" type="Camera3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 0.755, 0.656, 0, -0.656, 0.755, 0, 14, 16)
current = true
`
  return `[gd_scene load_steps=${resources.length + 6} format=3]

${resources.join('\n')}
[ext_resource type="PackedScene" path="res://${NPC_RUNTIME_DIR}/npc_hud.tscn" id="hud"]

[sub_resource type="BoxShape3D" id="GroundShape"]
size = Vector3(60, 1, 60)

[sub_resource type="StandardMaterial3D" id="GroundMaterial"]
albedo_color = Color(0.37, 0.52, 0.33, 1)

[sub_resource type="BoxMesh" id="GroundMesh"]
material = SubResource("GroundMaterial")
size = Vector3(60, 1, 60)

[sub_resource type="Environment" id="Sky"]
background_mode = 1
background_color = Color(0.56, 0.72, 0.86, 1)
ambient_light_source = 2
ambient_light_color = Color(0.85, 0.86, 0.92, 1)
ambient_light_energy = 0.7

[node name="Main" type="Node3D"]

[node name="Environment" type="WorldEnvironment" parent="."]
environment = SubResource("Sky")

[node name="Sun" type="DirectionalLight3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 0.643, 0.766, 0, -0.766, 0.643, 0, 10, 0)
shadow_enabled = true

[node name="Ground" type="StaticBody3D" parent="."]
transform = ${godotOrigin(0, -0.5, 0)}

[node name="Shape" type="CollisionShape3D" parent="Ground"]
shape = SubResource("GroundShape")

[node name="Mesh" type="MeshInstance3D" parent="Ground"]
mesh = SubResource("GroundMesh")

[node name="NPCs" type="Node3D" parent="."]

${nodes.join('\n')}
[node name="HUD" parent="." instance=ExtResource("hud")]
${overview}`
}

function mainScene2d(scenes: readonly NpcSceneInfo[]): string {
  const { resources, nodes } = instances(scenes, '2d')
  const overview = scenes.some(scene => scene.role === 'player') ? '' : `
[node name="OverviewCamera" type="Camera2D" parent="."]
zoom = Vector2(1.5, 1.5)
`
  return `[gd_scene load_steps=${resources.length + 2} format=3]

${resources.join('\n')}
[ext_resource type="PackedScene" path="res://${NPC_RUNTIME_DIR}/npc_hud.tscn" id="hud"]

[node name="Main" type="Node2D"]

[node name="NPCs" type="Node2D" parent="."]
y_sort_enabled = true

${nodes.join('\n')}
[node name="HUD" parent="." instance=ExtResource("hud")]
${overview}`
}

const README = `FrameRonin NPC scene (Godot 4.2 or later)

Import project.godot in the Godot Project Manager and run it.
Controls: WASD or arrows move, Shift runs, E talks, trades or recruits, J or Space attacks, R restarts after defeat.

Each NPC is a reusable scene in npcs/<id>/ (drag <id>.2d.tscn or <id>.3d.tscn into any level).
The scene's Role node holds the gameplay parameters; npc.json keeps the library data.
Scripts live in npc_runtime/: npc_body_2d.gd, npc_body_3d.gd, npc_role.gd, roles/*.gd and npc_hud.gd.
Text-to-speech voice lines use the operating system voices for each NPC's language.
`

const ADDON_README = `
NPC Library dock (addons/frameronin_npc_library, enabled in project.godot): every NPC has both <id>.2d.tscn and
<id>.3d.tscn. Drag an NPC from the "NPC Library" dock into the 2D or 3D viewport to place it under the mouse.
`

/**
 * A runnable project with every chosen NPC placed in one level. With `addon` (the FrameRonin NPC Library add-on
 * files) each NPC also gets its scene for the other dimension and the dock is included and enabled.
 */
export async function buildNpcGodotProject(records: readonly NpcRecord[], dimension: NpcSceneDimension, addon?: GodotAddonFiles): Promise<Blob> {
  if (!records.length) throw new Error('Choose at least one NPC')
  if (records.length > MAX_PROJECT_NPCS) throw new Error(`Choose at most ${MAX_PROJECT_NPCS} NPCs`)
  const zip = new JSZip()
  const scenes: NpcSceneInfo[] = []
  for (const record of singlePlayer(records)) {
    if (addon) await writeNpcScene(zip, record, dimension === '3d' ? '2d' : '3d', 'npcs', NPC_RUNTIME_DIR)
    scenes.push(await writeNpcScene(zip, record, dimension, 'npcs', NPC_RUNTIME_DIR))
  }
  if (addon) writeGodotAddon(zip, 'npc', addon)
  zip.file('project.godot', addon ? enableEditorPlugins(projectFile(dimension), ['npc']) : projectFile(dimension))
  zip.file('main.tscn', dimension === '3d' ? mainScene3d(scenes) : mainScene2d(scenes))
  zip.file('README.txt', README + (addon ? ADDON_README : ''))
  return zip.generateAsync({ type: 'blob' })
}
