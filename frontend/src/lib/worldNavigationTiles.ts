// navigation_tiles.gd for region-tiled world exports (original FrameRonin GDScript): one NavigationRegion3D per loaded
// terrain region, each baked on a worker thread from that region's ground and obstacles, joined by the navigation map.
import { navigationCellSize, navigationMeshProps, type NavigationSettings } from './worldNavigation'
import type { SceneText } from './worldGodotScene'

export const NAVIGATION_TILES_SCRIPT = 'navigation_tiles.gd'
/** Group whose static colliders (buildings, walls placed by the game) the tiles bake in as obstacles. */
export const NAVIGATION_OBSTACLE_GROUP = 'frameronin_navigation_obstacles'

export const NAVIGATION_TILES_GD = `extends Node3D
## Tiled navigation of a region-tiled FrameRonin world (needs Godot 4.3 or later). Every loaded terrain region gets its
## own NavigationRegion3D (Tile_X_Z), baked on a worker thread from that region's ground (the TerrainData heights, holes
## left out) with \`border\` metres of its neighbours, the trunks and rocks of the vegetation standing there, and the
## static colliders of nodes in obstacle_group. Each tile ends exactly on the region edge (border_size), so the
## navigation map joins neighbouring tiles. A tile bakes when its region loads and is freed when the region unloads;
## run-time terrain edits (TerrainData terrain_changed) bake the tiles they touch again after rebake_delay seconds.
## NavigationAgent3D nodes path across the loaded tiles; FrameRonin NPC roles walk straight until a tile is ready.

## Emitted when a tile's navigation mesh is in place.
signal tile_baked(coords: Vector2i)

## Template of every tile: voxel sizes, agent size, slope and climb, and the height band (filter_baking_aabb y range).
@export var navigation_mesh: NavigationMesh
@export var regions_path: NodePath = ^"../Terrain"
@export var data_path: NodePath = ^"../TerrainData"
@export var vegetation_path: NodePath = ^"../Vegetation"
## Nodes in this group (with their children) add their static colliders to the tiles they stand in.
@export var obstacle_group := &"${NAVIGATION_OBSTACLE_GROUP}"
## Metres of neighbouring ground every tile bakes with, so its edges meet its neighbours' edges.
@export var border := 4.0
## False: nothing bakes until rebake() is called.
@export var bake_on_ready := true
@export var rebake_delay := 0.5

## Baked tiles by region coordinates (Vector2i -> NavigationRegion3D).
var tiles := {}
var _active := false
var _baking := {}
var _again := {}
var _dirty := {}
var _scheduled := false
## Vegetation obstacles per tile: x, z, radius, bottom and height of each trunk or rock.
var _plants := {}
var _loader: Node = null
var _data: Node = null

func _ready() -> void:
\tif navigation_mesh == null:
\t\tpush_warning("Tiled navigation has no NavigationMesh template")
\t\treturn
\t_loader = get_node_or_null(regions_path)
\t_data = get_node_or_null(data_path)
\tif _loader == null or _data == null or not _loader.has_signal("region_loaded"):
\t\tpush_warning("Tiled navigation needs the region loader and TerrainData")
\t\treturn
\tvar map := get_world_3d().navigation_map
\tNavigationServer3D.map_set_cell_size(map, navigation_mesh.cell_size)
\tNavigationServer3D.map_set_cell_height(map, navigation_mesh.cell_height)
\t_loader.connect("region_loaded", bake_tile)
\t_loader.connect("region_unloaded", _drop_tile)
\tif _data.has_signal("terrain_changed"):
\t\t_data.connect("terrain_changed", _on_terrain_changed)
\tif bake_on_ready:
\t\trebake.call_deferred()

## Bakes every tile of the loaded regions (again); from now on tiles follow region loads and terrain edits.
func rebake() -> void:
\tif _loader == null or _data == null or not _data.call("load_data"):
\t\treturn
\t_active = true
\t_index_plants()
\tfor coords in _loader.loaded.keys():
\t\tbake_tile(coords)

## Number of baked tiles.
func tile_count() -> int:
\treturn tiles.size()

## True while any tile is baking.
func is_baking() -> bool:
\treturn not _baking.is_empty()

## Bakes the tile of one loaded region on a worker thread (queued again when it is already baking).
func bake_tile(coords: Vector2i) -> void:
\tif not _active or not _loader.loaded.has(coords):
\t\treturn
\tif _baking.has(coords):
\t\t_again[coords] = true
\t\treturn
\tvar mesh := _tile_mesh(coords)
\tvar source := NavigationMeshSourceGeometryData3D.new()
\t_add_ground(source, coords)
\t_add_plants(source, coords)
\tif not get_tree().get_nodes_in_group(obstacle_group).is_empty():
\t\tvar parse := NavigationMesh.new()
\t\tparse.geometry_parsed_geometry_type = NavigationMesh.PARSED_GEOMETRY_STATIC_COLLIDERS
\t\tparse.geometry_source_geometry_mode = NavigationMesh.SOURCE_GEOMETRY_GROUPS_WITH_CHILDREN
\t\tparse.geometry_source_group_name = obstacle_group
\t\tNavigationServer3D.parse_source_geometry_data(parse, source, self)
\t_baking[coords] = true
\tNavigationServer3D.bake_from_source_geometry_data_async(mesh, source, _on_baked.bind(coords, mesh))

func _on_baked(coords: Vector2i, mesh: NavigationMesh) -> void:
\t_baking.erase(coords)
\tif not is_inside_tree():
\t\treturn
\tif _loader.loaded.has(coords):
\t\tvar region: NavigationRegion3D = tiles.get(coords)
\t\tif region == null:
\t\t\tregion = NavigationRegion3D.new()
\t\t\tregion.name = "Tile_%d_%d" % [coords.x, coords.y]
\t\t\tadd_child(region)
\t\t\ttiles[coords] = region
\t\tregion.navigation_mesh = mesh
\t\ttile_baked.emit(coords)
\tif _again.has(coords):
\t\t_again.erase(coords)
\t\tbake_tile(coords)

func _drop_tile(coords: Vector2i) -> void:
\t_dirty.erase(coords)
\t_again.erase(coords)
\tvar region: Node = tiles.get(coords)
\tif region:
\t\ttiles.erase(coords)
\t\tregion.queue_free()

## Region edge (metres, snapped to the voxel grid so neighbouring tiles share it) of region index i along one axis.
func _edge(i: int) -> float:
\tvar span: float = _loader.span
\treturn snappedf(-span / 2.0 + i * span / int(_loader.count), navigation_mesh.cell_size)

## The template with this tile's baking box: the region grown by the border, which border_size cuts off again.
func _tile_mesh(coords: Vector2i) -> NavigationMesh:
\tvar mesh := navigation_mesh.duplicate() as NavigationMesh
\tvar pad := ceilf(border / mesh.cell_size) * mesh.cell_size
\tvar band := navigation_mesh.filter_baking_aabb
\tvar x0 := _edge(coords.x)
\tvar z0 := _edge(coords.y)
\tmesh.border_size = pad
\tmesh.filter_baking_aabb = AABB(Vector3(x0 - pad, band.position.y, z0 - pad), Vector3(_edge(coords.x + 1) - x0 + pad * 2.0, band.size.y, _edge(coords.y + 1) - z0 + pad * 2.0))
\treturn mesh

## Ground triangles (Godot's clockwise front faces) of the region and the border around it; cells at a hole are left out.
func _add_ground(source: NavigationMeshSourceGeometryData3D, coords: Vector2i) -> void:
\tvar side: int = _data.side
\tvar span: float = _data.span
\tvar relief: float = _data.relief
\tvar heights: PackedFloat32Array = _data.heights
\tvar holes := PackedByteArray()
\tif "holes" in _data and (_data.get("holes") as PackedByteArray).size() == side * side:
\t\tholes = _data.get("holes")
\tvar reach := ceili(border / (span / (side - 1))) + 1
\tvar rect: Rect2i = (_loader.region_rect(coords) as Rect2i).grow(reach).intersection(Rect2i(0, 0, side, side))
\tvar faces := PackedVector3Array()
\tfor z in range(rect.position.y, rect.end.y - 1):
\t\tfor x in range(rect.position.x, rect.end.x - 1):
\t\t\tvar i := z * side + x
\t\t\tif not holes.is_empty() and (holes[i] != 0 or holes[i + 1] != 0 or holes[i + side] != 0 or holes[i + side + 1] != 0):
\t\t\t\tcontinue
\t\t\tvar a := _ground(heights, side, span, relief, x, z)
\t\t\tvar b := _ground(heights, side, span, relief, x + 1, z)
\t\t\tvar c := _ground(heights, side, span, relief, x, z + 1)
\t\t\tvar d := _ground(heights, side, span, relief, x + 1, z + 1)
\t\t\tfaces.append_array(PackedVector3Array([a, b, c, b, d, c]))
\tsource.add_faces(faces, Transform3D.IDENTITY)

static func _ground(heights: PackedFloat32Array, side: int, span: float, relief: float, x: int, z: int) -> Vector3:
\treturn Vector3((float(x) / (side - 1) - 0.5) * span, heights[z * side + x] * relief, (float(z) / (side - 1) - 0.5) * span)

## Trunks and rocks standing in the tile's baking box, as projected obstructions (they grow by the agent radius).
func _add_plants(source: NavigationMeshSourceGeometryData3D, coords: Vector2i) -> void:
\tvar plants: PackedFloat32Array = _plants.get(coords, PackedFloat32Array())
\tfor k in range(0, plants.size() - 4, 5):
\t\tvar outline := PackedVector3Array()
\t\tfor s in 8:
\t\t\tvar angle := TAU * s / 8.0
\t\t\toutline.append(Vector3(plants[k] + cos(angle) * plants[k + 2], 0.0, plants[k + 1] + sin(angle) * plants[k + 2]))
\t\t# A metre below the plant's foot, so the ground under it is caught wherever the voxels round it.
\t\tsource.add_projected_obstruction(outline, plants[k + 3] - 1.0, plants[k + 4] + 1.0, false)

## Sorts the vegetation colliders (metadata/colliders: x, y, z, radius, height; height 0 is a sphere) into the tiles
## whose baking box they stand in.
func _index_plants() -> void:
\t_plants.clear()
\tvar vegetation := get_node_or_null(vegetation_path) as Node3D
\tif vegetation == null:
\t\treturn
\tvar count: int = _loader.count
\tvar span: float = _loader.span
\tfor child in vegetation.get_children():
\t\tvar instance := child as MultiMeshInstance3D
\t\tif instance == null or not instance.has_meta("colliders"):
\t\t\tcontinue
\t\tvar data: PackedFloat32Array = instance.get_meta("colliders")
\t\tfor k in range(0, data.size() - 4, 5):
\t\t\tvar at := to_local(vegetation.to_global(instance.transform * Vector3(data[k], data[k + 1], data[k + 2])))
\t\t\tvar radius := data[k + 3]
\t\t\tvar tall := data[k + 4] if data[k + 4] > 0.0 else radius * 2.0
\t\t\tvar reach := radius + border
\t\t\tvar x0 := clampi(floori((at.x - reach) / span * count + count / 2.0), 0, count - 1)
\t\t\tvar x1 := clampi(floori((at.x + reach) / span * count + count / 2.0), 0, count - 1)
\t\t\tvar z0 := clampi(floori((at.z - reach) / span * count + count / 2.0), 0, count - 1)
\t\t\tvar z1 := clampi(floori((at.z + reach) / span * count + count / 2.0), 0, count - 1)
\t\t\tfor tz in range(z0, z1 + 1):
\t\t\t\tfor tx in range(x0, x1 + 1):
\t\t\t\t\tvar tile := Vector2i(tx, tz)
\t\t\t\t\tif not _plants.has(tile):
\t\t\t\t\t\t_plants[tile] = PackedFloat32Array()
\t\t\t\t\t(_plants[tile] as PackedFloat32Array).append_array(PackedFloat32Array([at.x, at.z, radius, at.y - tall / 2.0, tall]))

## Marks the tiles an edit touches (with their border) and bakes them again after rebake_delay seconds.
func _on_terrain_changed(rect: Rect2i) -> void:
\tif not _active:
\t\treturn
\tvar reach := ceili(border / (float(_loader.span) / (int(_loader.side) - 1))) + 1
\tfor coords in _loader.loaded.keys():
\t\tif (_loader.region_rect(coords) as Rect2i).grow(reach).intersects(rect.grow(1)):
\t\t\t_dirty[coords] = true
\tif _dirty.is_empty() or _scheduled:
\t\treturn
\t_scheduled = true
\tawait get_tree().create_timer(rebake_delay).timeout
\t_scheduled = false
\tfor coords in _dirty.keys():
\t\tbake_tile(coords)
\t_dirty.clear()
`

/**
 * Voxel size of navigation tiles: the map's voxel size rounded to 1/64 m, which floats hold exactly, so tile edges,
 * borders (border_size) and agent sizes land on whole voxels in every tile.
 */
export const tileCellSize = (span: number): number => Math.max(1, Math.round(navigationCellSize(span) * 64)) / 64

/**
 * Largest contour simplification error (voxels) of a tile: Godot bakes tile-aligned edges with border_size only at 1.0
 * or below (the default 1.3 may pull a tile's edge off the region border, so neighbours would not meet).
 */
export const TILE_EDGE_MAX_ERROR = 1

/** Adds the tiled Navigation node (navigation_tiles.gd with its NavigationMesh template) to a region-tiled world scene. */
export function addTiledNavigation(scene: SceneText, s: NavigationSettings): void {
  const script = scene.ext('Script', `res://${s.dir}/${NAVIGATION_TILES_SCRIPT}`)
  const props = [...navigationMeshProps(s, tileCellSize(s.span)), `edge_max_error = ${TILE_EDGE_MAX_ERROR.toFixed(1)}`]
  const mesh = scene.sub('NavigationMesh', 'NavigationMesh', props)
  scene.node('Navigation', { type: 'Node3D' }, s.parent, ['script = ' + script, 'navigation_mesh = ' + mesh])
}
