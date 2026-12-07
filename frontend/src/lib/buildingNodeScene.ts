// Editable buildings for town exports: with the SpriteBook Building add-on, each building is written as a
// SpriteBookBuilding node (the add-on's parametric StaticBody3D) that carries its recipe parameters as Inspector
// properties and rebuilds its own meshes, collision and lamps in Godot, instead of baked part nodes.
import type { BuildParams, TownItem } from './buildingTypes'
import { GODOT_ADDON_DIRS } from './godotAddons'

export const BUILDING_NODE_SCRIPT = `res://addons/${GODOT_ADDON_DIRS.building}/building_node.gd`
export const BUILDING_SCRIPT_ID = 'SpriteBookBuilding'

/** Light and eave settings shared by every building of a town scene. */
export interface EditableBuildingOptions { night: boolean; glow: boolean; curvedEaves: boolean; wallTexture: boolean }

const float = (n: number): string => {
  if (!Number.isFinite(n)) throw Error('Building parameter is not a finite number')
  const v = Number(n.toFixed(6))
  return Number.isInteger(v) ? v.toFixed(1) : String(v)
}
const whole = (n: number): string => String(Math.trunc(n))
const colour = (hex: string): string => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error(`Invalid colour ${hex}`)
  return `Color(${[1, 3, 5].map(i => float(parseInt(hex.slice(i, i + 2), 16) / 255)).join(', ')}, 1.0)`
}

/** Inspector properties of a SpriteBookBuilding for a class, its parameters and its detail seed. */
export function buildingProperties(classId: string, p: BuildParams, seed: number): string[] {
  return [
    `class_id = ${JSON.stringify(classId)}`, `detail_seed = ${whole(seed)}`,
    `width = ${float(p.width)}`, `depth = ${float(p.depth)}`, `floors = ${whole(p.floors)}`, `floor_height = ${float(p.floorHeight)}`,
    `plinth = ${float(p.plinth)}`, `roof = ${JSON.stringify(p.roof)}`, `roof_pitch = ${float(p.roofPitch)}`, `overhang = ${float(p.overhang)}`,
    `eave_curve = ${float(p.eaveCurve)}`, `double_eave = ${p.doubleEave}`, `windows = ${whole(p.windows)}`, `window_size = ${float(p.windowSize)}`,
    `door = ${JSON.stringify(p.door)}`, `balcony = ${p.balcony}`, `columns = ${p.columns}`, `signboard = ${p.sign}`, `chimney = ${p.chimney}`,
    `lanterns = ${p.lanterns}`, `wall_color = ${colour(p.wall)}`, `tile_color = ${colour(p.tile)}`, `trim_color = ${colour(p.trim)}`,
    `accent_color = ${colour(p.accent)}`,
  ]
}

/** Node block of one editable building at `transform` (Godot Transform3D text) under `parent`. */
export function editableBuildingNode(item: TownItem, name: string, parent: string, transform: string, footing: number, o: EditableBuildingOptions): string {
  if (!item.params) throw Error(`Building ${item.id} has no parameters`)
  return [
    `[node name="${name}" type="StaticBody3D" parent="${parent}"]`,
    `transform = ${transform}`,
    `script = ExtResource("${BUILDING_SCRIPT_ID}")`,
    `metadata/spritebook_id = "${item.id}"`,
    `metadata/spritebook_class = "${item.classId}"`,
    ...buildingProperties(item.classId, item.params, item.seed ?? 0),
    `curved_eaves = ${o.curvedEaves}`, `night = ${o.night}`, `glow = ${o.glow}`, `footing_depth = ${float(footing)}`,
    ...(o.wallTexture ? ['wall_texture = ExtResource("WallTexture")'] : []),
  ].join('\n')
}

/** ext_resource line for the building script, written once per town scene. */
export function buildingScriptResource(): string {
  return `[ext_resource type="Script" path="${BUILDING_NODE_SCRIPT}" id="${BUILDING_SCRIPT_ID}"]`
}
