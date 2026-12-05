// NavigationRegion3D for world, terrain and Wuxia exports (original FrameRonin GDScript): the navigation mesh is
// baked when the scene starts from the static colliders under the world root, above the water line.
import type { SceneText } from './worldGodotScene'

/** Group the navigation mesh parses for source geometry; the region script puts the world root into it. */
export const NAVIGATION_GROUP = 'frameronin_navigation'
export const NAVIGATION_SCRIPT = 'navigation.gd'

export const NAVIGATION_GD = `extends NavigationRegion3D
## Walkable area for FrameRonin NPCs. When the scene starts, the navigation mesh is baked on a worker thread from
## the static colliders under source_path (terrain, town buildings, tree trunks and rocks), above the water line
## set by the mesh's filter_baking_aabb. NavigationAgent3D nodes path on it; FrameRonin NPC roles walk straight
## until it is ready, and in levels without one. When the TerrainData node under source_path reports a run-time
## edit (terrain_changed), the mesh is baked again after rebake_delay seconds.

@export var source_path: NodePath = ^".."
@export var bake_on_ready := true
@export var rebake_delay := 0.75

var _again := false
var _scheduled := false

func _ready() -> void:
\tif navigation_mesh == null:
\t\tpush_warning("NavigationRegion3D has no NavigationMesh to bake")
\t\treturn
\tvar source := get_node_or_null(source_path)
\tif source:
\t\tsource.add_to_group(navigation_mesh.geometry_source_group_name)
\t\tvar data := source.get_node_or_null("TerrainData")
\t\tif data and data.has_signal("terrain_changed"):
\t\t\tdata.connect("terrain_changed", _on_terrain_changed)
\tvar map := get_world_3d().navigation_map
\tNavigationServer3D.map_set_cell_size(map, navigation_mesh.cell_size)
\tNavigationServer3D.map_set_cell_height(map, navigation_mesh.cell_height)
\tbake_finished.connect(_on_bake_finished)
\tif bake_on_ready:
\t\trebake.call_deferred()

## Bakes the navigation mesh again on a worker thread (queued when a bake is running).
func rebake() -> void:
\tif is_baking():
\t\t_again = true
\t\treturn
\tbake_navigation_mesh(true)

func _on_bake_finished() -> void:
\tif _again:
\t\t_again = false
\t\trebake()

func _on_terrain_changed(_rect: Rect2i) -> void:
\tif _scheduled:
\t\treturn
\t_scheduled = true
\tawait get_tree().create_timer(rebake_delay).timeout
\t_scheduled = false
\trebake()
`

export interface NavigationSettings {
  /** res:// folder holding navigation.gd. */
  dir: string
  /** Parent node path in the scene (usually '.'). */
  parent: string
  /** Map width in metres (the area is centred on the origin). */
  span: number
  /** Highest ground in metres above the origin. */
  relief: number
  /** Ground at or below this height (metres) is left out: the sea floor is not walkable. */
  waterLevel: number
}

const num = (n: number): string => {
  const v = Math.round(n * 1000) / 1000
  return Object.is(v, -0) ? '0' : String(v)
}

/** Voxel size of the navigation mesh: fine enough for town lanes, coarser on very large maps so baking stays quick. */
export function navigationCellSize(span: number): number {
  return Math.min(2, Math.max(0.25, Math.round(span / 1024 * 20) / 20))
}

/** Adds a Navigation (NavigationRegion3D) node with its NavigationMesh to a scene. */
export function addNavigation(scene: SceneText, s: NavigationSettings): void {
  const script = scene.ext('Script', `res://${s.dir}/${NAVIGATION_SCRIPT}`)
  const cell = navigationCellSize(s.span)
  // Recast rounds the agent size up to whole voxels; keep it on the grid so nothing is lost (and nothing is logged).
  const radius = Math.ceil(0.4 / cell - 1e-9) * cell
  const floor = s.waterLevel > 0 ? s.waterLevel + 0.15 : -1
  const half = s.span / 2 + 1
  const mesh = scene.sub('NavigationMesh', 'NavigationMesh', [
    'geometry_parsed_geometry_type = 1', 'geometry_source_geometry_mode = 1', `geometry_source_group_name = &"${NAVIGATION_GROUP}"`,
    `cell_size = ${num(cell)}`, 'cell_height = 0.25', 'agent_height = 2.0', `agent_radius = ${num(radius)}`,
    'agent_max_climb = 0.5', 'agent_max_slope = 40.0',
    `filter_baking_aabb = AABB(${num(-half)}, ${num(floor)}, ${num(-half)}, ${num(half * 2)}, ${num(s.relief + 80 - floor)}, ${num(half * 2)})`,
  ])
  scene.node('Navigation', { type: 'NavigationRegion3D' }, s.parent, ['navigation_mesh = ' + mesh, 'script = ' + script])
}
