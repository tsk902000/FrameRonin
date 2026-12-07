// NavigationRegion3D for world, terrain and Wuxia exports (original SpriteBook GDScript): the navigation mesh is
// baked when the scene starts from the static colliders under the world root, above the water line.
import type { SceneText } from './worldGodotScene'

/** Group the navigation mesh parses for source geometry; the region script puts the world root into it. */
export const NAVIGATION_GROUP = 'spritebook_navigation'
export const NAVIGATION_SCRIPT = 'navigation.gd'

export const NAVIGATION_GD = `extends NavigationRegion3D
## Walkable area for SpriteBook NPCs. When the scene starts, the navigation mesh is baked on a worker thread from
## the static colliders under source_path (terrain, town buildings, tree trunks and rocks), above the water line
## set by the mesh's filter_baking_aabb. NavigationAgent3D nodes path on it; SpriteBook NPC roles walk straight
## until it is ready, and in levels without one. When the TerrainData node under source_path reports a run-time
## edit (terrain_changed), or a region-tiled Terrain loads, frees or rebuilds regions (regions_changed), the mesh is
## baked again after rebake_delay seconds.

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
\t\tvar regions := source.get_node_or_null("Terrain")
\t\tif regions and regions.has_signal("regions_changed"):
\t\t\tregions.connect("regions_changed", _on_terrain_changed)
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

/**
 * Columns per side of the bake grid at most: 4000² = 16M columns, about half of Godot's 30M crash-prevention limit
 * (above it the bake is aborted with an error).
 */
export const MAX_NAVIGATION_COLUMNS = 4000
/** Height voxels at most, below the 8191 that Recast's 13-bit span heights can hold. */
export const MAX_NAVIGATION_LAYERS = 8000
/** Headroom above the highest ground for buildings and trees, in metres. */
const NAVIGATION_HEADROOM = 80
const AGENT_HEIGHT = 2
const AGENT_RADIUS = 0.4
const AGENT_CLIMB = 0.5

/** Width of the baked area: the map plus a metre on each side. */
const bakeWidth = (span: number): number => span + 2

/**
 * Voxel size of the navigation mesh: fine enough for town lanes, coarser on large maps so baking stays quick, and
 * never so fine that the bake grid passes MAX_NAVIGATION_COLUMNS per side (exportScale 16 maps).
 */
export function navigationCellSize(span: number): number {
  const fine = Math.min(2, Math.max(0.25, Math.round(span / 1024 * 20) / 20))
  return Math.max(fine, Math.ceil(bakeWidth(span) / MAX_NAVIGATION_COLUMNS * 20) / 20)
}

/** Voxel height: 0.25 m, doubled until the baked height range fits in MAX_NAVIGATION_LAYERS. */
export function navigationCellHeight(range: number): number {
  let height = 0.25
  while (range / height >= MAX_NAVIGATION_LAYERS) height *= 2
  return height
}

/** Rounds up to whole voxels: Recast rounds agent sizes to the grid, so values on it lose nothing (and log nothing). */
const onGrid = (value: number, voxel: number): number => Math.ceil(value / voxel - 1e-9) * voxel

/** Adds a Navigation (NavigationRegion3D) node with its NavigationMesh to a scene. */
export function addNavigation(scene: SceneText, s: NavigationSettings): void {
  const script = scene.ext('Script', `res://${s.dir}/${NAVIGATION_SCRIPT}`)
  const mesh = scene.sub('NavigationMesh', 'NavigationMesh', navigationMeshProps(s))
  scene.node('Navigation', { type: 'NavigationRegion3D' }, s.parent, ['navigation_mesh = ' + mesh, 'script = ' + script])
}

/**
 * NavigationMesh properties for a map: voxel sizes, agent size, slope and climb, and filter_baking_aabb over the whole
 * map from just above the water line up to the highest ground plus headroom (tiled navigation keeps its height band).
 */
export function navigationMeshProps(s: Pick<NavigationSettings, 'span' | 'relief' | 'waterLevel'>, cell: number = navigationCellSize(s.span)): string[] {
  const floor = s.waterLevel > 0 ? s.waterLevel + 0.15 : -1
  const range = s.relief + NAVIGATION_HEADROOM - floor
  const layer = navigationCellHeight(range)
  // Neighbouring voxels on a slope differ by up to a cell times its gradient; a climb of half a cell keeps slopes of
  // about 26 degrees connected when large maps need cells over a metre wide.
  const climb = onGrid(Math.max(AGENT_CLIMB, cell / 2), layer)
  const half = bakeWidth(s.span) / 2
  return [
    'geometry_parsed_geometry_type = 1', 'geometry_source_geometry_mode = 1', `geometry_source_group_name = &"${NAVIGATION_GROUP}"`,
    `cell_size = ${num(cell)}`, `cell_height = ${num(layer)}`, `agent_height = ${num(onGrid(AGENT_HEIGHT, layer))}`,
    `agent_radius = ${num(onGrid(AGENT_RADIUS, cell))}`, `agent_max_climb = ${num(climb)}`, 'agent_max_slope = 40.0',
    `filter_baking_aabb = AABB(${num(-half)}, ${num(floor)}, ${num(-half)}, ${num(half * 2)}, ${num(range)}, ${num(half * 2)})`,
  ]
}
