// Original Godot 4.3+ sample: library NPCs (player, party, enemies, merchants,
// talkers) in an endless chunk-generated TileMapLayer world with a following camera,
// y-sorted props and runtime proxies that load NPCs only near the camera.
import JSZip from 'jszip'
import { switchRole } from './npcLibrary'
import type { NpcRecord } from './npcLibraryArchive'
import { NPC_RUNTIME_DIR, writeNpcScene, type NpcSceneInfo } from './npcGodotScene'
import { proxied, proxyNode, proxyResource, singlePlayer } from './npcGodotProject'
import { worldArt } from './npcTileWorldArt'
import { WORLD_GD } from './npcTileWorldScript'
import { navigation2dScene } from './npcNavigation2d'

const MAX_WORLD_NPCS = 32
const PIXELS_PER_METER = 36
const GOLDEN_ANGLE = 137.5 * Math.PI / 180

export interface TileWorldOptions { seed?: number }

/** Every record keeps its role, except that exactly one becomes the player (the first player, or else the first NPC). */
export function worldCast(records: readonly NpcRecord[]): NpcRecord[] {
  const cast = singlePlayer(records)
  if (cast.some(record => record.npc.gameplay.role === 'player')) return cast
  return cast.map((record, i) => i === 0 ? { ...record, npc: { ...record.npc, gameplay: switchRole(record.npc.gameplay, 'player') } } : record)
}

/** Roles with their own placement; every other role (merchants, talkers) shares one townsfolk spiral. */
const PLACED_ROLES: readonly string[] = ['player', 'party', 'enemy']

/**
 * Start positions in metres: the player at the origin, party members beside it, merchants and talkers a few metres
 * away on one shared spiral (so no two start on the same spot) and enemies spread outwards on a golden-angle spiral
 * (14 m, then 12 m further each), so most start far from the camera and are loaded by their proxies only when the
 * player comes near.
 */
export function worldPlaces(roles: readonly string[]): Array<{ x: number; z: number }> {
  const count = new Map<string, number>()
  return roles.map(role => {
    const group = PLACED_ROLES.includes(role) ? role : 'townsfolk'
    const k = count.get(group) ?? 0
    count.set(group, k + 1)
    const ring = (radius: number, offset: number) => ({
      x: Math.round(Math.cos(offset + k * GOLDEN_ANGLE) * radius * 10) / 10, z: Math.round(Math.sin(offset + k * GOLDEN_ANGLE) * radius * 10) / 10,
    })
    if (role === 'player') return { x: 0, z: 0 }
    if (role === 'party') return { x: (k % 2 ? -1 : 1) * (1.5 + Math.floor(k / 2)), z: 1 }
    if (role === 'enemy') return ring(14 + k * 12, 0.6)
    return ring(5 + k * 2.5, 2.1)
  })
}

/** Side in pixels of the square around the camera whose navigation polygon is baked (the filled chunks around it). */
export const TILE_WORLD_NAVIGATION_SIZE = 2304

function mainScene(scenes: readonly NpcSceneInfo[], seed: number): string {
  const places = worldPlaces(scenes.map(scene => scene.role))
  const navigation = navigation2dScene({ runtimeDir: NPC_RUNTIME_DIR, followCamera: TILE_WORLD_NAVIGATION_SIZE })
  const ext = [
    '[ext_resource type="Script" path="res://world/world.gd" id="world"]',
    `[ext_resource type="PackedScene" path="res://${NPC_RUNTIME_DIR}/npc_hud.tscn" id="hud"]`,
    proxyResource('2d'),
    navigation.ext,
    ...scenes.map((scene, n) => `[ext_resource type="PackedScene" path=${JSON.stringify(scene.scenePath)} id="npc_${n}"]`),
  ]
  const actors = scenes.map((scene, n) => {
    const placement = `position = Vector2(${places[n].x * PIXELS_PER_METER}, ${places[n].z * PIXELS_PER_METER})`
    return proxied(scene, { proxies: true })
      ? proxyNode(scene.id, 'YSort/Actors', `npc_${n}`, scene.role, '2d', placement)
      : `[node name=${JSON.stringify(scene.id)} parent="YSort/Actors" instance=ExtResource("npc_${n}")]\n${placement}\n`
  })
  return `[gd_scene load_steps=${ext.length + 2} format=3]

${ext.join('\n')}

${navigation.sub}
[node name="Main" type="Node2D"]

[node name="World" type="Node2D" parent="."]
script = ExtResource("world")
world_seed = ${seed}
props_path = NodePath("../YSort/Props")
actors_path = NodePath("../YSort/Actors")

[node name="Ground" type="TileMapLayer" parent="World"]
z_index = -10
texture_filter = 1

${navigation.node}
[node name="YSort" type="Node2D" parent="."]
y_sort_enabled = true

[node name="Props" type="Node2D" parent="YSort"]
y_sort_enabled = true

[node name="Actors" type="Node2D" parent="YSort"]
y_sort_enabled = true

${actors.join('\n')}
[node name="HUD" parent="." instance=ExtResource("hud")]
`
}

const PROJECT = `config_version=5

[application]
config/name="SpriteBook NPC Tile World"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.3", "GL Compatibility")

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
`

const README = `SpriteBook NPC tile world (Godot 4.3 or later)

An original sample: your library NPCs in an endless top-down world.
- world/world.gd fills a TileMapLayer chunk by chunk (16 x 16 tiles) around the camera from seeded value noise and
  erases chunks far behind it, so the map never ends. Change World > world_seed for another world.
- Trees, bushes and rocks share a y-sorted layer with the characters; a tree in front of the player fades.
- The player's camera follows it. Party members follow and fight; enemies, merchants and talkers are runtime proxies
  (npc_runtime/npc_proxy_2d.gd) that load the NPC scene only near the camera and free it far away.
- Navigation: a NavigationRegion2D (npc_runtime/npc_navigation_2d.gd) bakes the walkable ground around the camera
  from the trees, rocks and deep water, and again whenever the camera has moved on; NPCs path around them with
  NavigationAgent2D.
Controls: WASD or arrows move, Shift runs, E talks, J or Space attacks, 1-5 quick actions, R restarts after defeat.
The tiles and props are original art drawn by SpriteBook; replace world/tiles.png and world/props.png with your own.
`

/** A runnable 2D project with every chosen NPC in the endless tile world. */
export async function buildNpcTileWorldProject(records: readonly NpcRecord[], options: TileWorldOptions = {}): Promise<Blob> {
  if (!records.length) throw new Error('Choose at least one NPC')
  if (records.length > MAX_WORLD_NPCS) throw new Error(`Choose at most ${MAX_WORLD_NPCS} NPCs`)
  const seed = options.seed !== undefined && Number.isInteger(options.seed) && options.seed >= 0 && options.seed <= 999_999 ? options.seed : 1
  const zip = new JSZip()
  const scenes: NpcSceneInfo[] = []
  for (const record of worldCast(records)) scenes.push(await writeNpcScene(zip, record, '2d', 'npcs', NPC_RUNTIME_DIR))
  const art = worldArt()
  zip.file('world/tiles.png', art.tiles)
  zip.file('world/props.png', art.props)
  zip.file('world/world.gd', WORLD_GD)
  zip.file('main.tscn', mainScene(scenes, seed))
  zip.file('project.godot', PROJECT)
  zip.file('README.txt', README)
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
