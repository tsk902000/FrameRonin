// NavigationRegion2D for 2D NPC exports (original SpriteBook GDScript): the navigation polygon is baked when the level
// starts from its static colliders (StaticBody2D obstacles, TileMapLayer tiles with collision), inside a fixed area or
// around the camera in endless worlds. NPC roles path on it with NavigationAgent2D (npc_role.gd steer_toward).

export const NAVIGATION_2D_SCRIPT = 'npc_navigation_2d.gd'
/** Group the navigation polygon parses for source geometry; the region script puts its source node into it. */
export const NAVIGATION_2D_GROUP = 'spritebook_navigation_2d'
/** Bake grid cell in pixels (the 2D navigation map gets the same cell size). */
const CELL_PIXELS = 2
/** Clearance around obstacles in pixels: the 10 px feet circle of a 2D NPC plus a margin. */
const AGENT_RADIUS_PIXELS = 12

export const NAVIGATION_2D_GD = `extends NavigationRegion2D
## Walkable area for SpriteBook 2D NPCs. The navigation polygon is baked on a worker thread from the static colliders
## under source_path (StaticBody2D obstacles and TileMapLayer tiles with collision) inside bake_rect (global pixels),
## or, with follow_camera, inside follow_size around the current Camera2D for endless worlds; it bakes again once the
## camera has moved rebake_distance pixels. Call rebake() after moving obstacles. NavigationAgent2D nodes of SpriteBook
## NPC roles path on it; the roles walk straight until it is ready, and in levels without one.

@export var source_path: NodePath = ^".."
@export var bake_rect := Rect2(-640, -640, 1280, 1280)
@export var follow_camera := false
@export var follow_size := Vector2(2304, 2304)
@export var rebake_distance := 256.0
@export var bake_on_ready := true

var _baking := false
var _again := false
var _area := Rect2()

func _ready() -> void:
\tif navigation_polygon == null:
\t\tpush_warning("NavigationRegion2D has no NavigationPolygon to bake")
\t\treturn
\tvar source := get_node_or_null(source_path)
\tif source:
\t\tsource.add_to_group(navigation_polygon.source_geometry_group_name)
\tNavigationServer2D.map_set_cell_size(get_world_2d().navigation_map, navigation_polygon.cell_size)
\tbake_finished.connect(_on_bake_finished)
\tif bake_on_ready:
\t\trebake.call_deferred()

func _process(_delta: float) -> void:
\tif not follow_camera or _baking or navigation_polygon == null:
\t\treturn
\tif _area.has_area() and _camera_center().distance_to(_area.get_center()) < rebake_distance:
\t\treturn
\trebake()

## The global rectangle baked next: bake_rect, or follow_size around the camera.
func bake_area() -> Rect2:
\tif not follow_camera:
\t\treturn bake_rect
\treturn Rect2(_camera_center() - follow_size / 2.0, follow_size)

## The global rectangle of the last bake.
func baked_area() -> Rect2:
\treturn _area

## Bakes the navigation polygon again on a worker thread (queued when a bake is running).
func rebake() -> void:
\tif navigation_polygon == null:
\t\treturn
\tif _baking:
\t\t_again = true
\t\treturn
\t_baking = true
\t_area = bake_area()
\tvar to_local := get_global_transform().affine_inverse()
\tvar corners := PackedVector2Array([_area.position, Vector2(_area.end.x, _area.position.y), _area.end, Vector2(_area.position.x, _area.end.y)])
\tnavigation_polygon.clear_outlines()
\tnavigation_polygon.add_outline(to_local * corners)
\tbake_navigation_polygon(true)

func _on_bake_finished() -> void:
\t_baking = false
\tif _again:
\t\t_again = false
\t\trebake()

func _camera_center() -> Vector2:
\tvar camera := get_viewport().get_camera_2d()
\treturn camera.get_screen_center_position() if camera else global_position
`

export interface Navigation2DSettings {
  /** res:// folder of the NPC runtime (npc_navigation_2d.gd lives there). */
  runtimeDir: string
  /** Global pixel rectangle to bake (x, y, width, height); ignored with followCamera. */
  rect?: readonly [number, number, number, number]
  /** Bake around the camera (endless worlds); size of the square in pixels. */
  followCamera?: number
}

/** Text pieces of a Navigation (NavigationRegion2D) node for a hand-written .tscn: ext_resource, sub_resource and node. */
export interface Navigation2DScene { ext: string; sub: string; node: string }

/** The Navigation node of a 2D level under "." (ext_resource id "nav2d", sub_resource id "NavigationPolygon2D"). */
export function navigation2dScene(s: Navigation2DSettings): Navigation2DScene {
  const props = s.followCamera
    ? ['follow_camera = true', `follow_size = Vector2(${s.followCamera}, ${s.followCamera})`]
    : s.rect ? [`bake_rect = Rect2(${s.rect.join(', ')})`] : []
  return {
    ext: `[ext_resource type="Script" path="res://${s.runtimeDir}/${NAVIGATION_2D_SCRIPT}" id="nav2d"]`,
    sub: ['[sub_resource type="NavigationPolygon" id="NavigationPolygon2D"]', 'parsed_geometry_type = 1', 'source_geometry_mode = 1',
      `source_geometry_group_name = &"${NAVIGATION_2D_GROUP}"`, `cell_size = ${CELL_PIXELS}.0`, `agent_radius = ${AGENT_RADIUS_PIXELS}.0`, ''].join('\n'),
    node: ['[node name="Navigation" type="NavigationRegion2D" parent="."]', 'navigation_polygon = SubResource("NavigationPolygon2D")',
      'script = ExtResource("nav2d")', ...props, ''].join('\n'),
  }
}
