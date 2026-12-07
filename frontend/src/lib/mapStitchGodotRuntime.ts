/**
 * Locally authored GDScript for the Map Stitch Godot export: a reusable runtime-regions component for the map root
 * and a tile streamer that keeps only the tiles near the actors and the camera in memory.
 */

/** Groups whose Node2D members count as actors: the exported player and SpriteBook NPC library bodies. */
export const GODOT_ACTOR_GROUPS: readonly string[] = ['player', 'Player', 'npc_player', 'npc']

function groupList(): string {
  return GODOT_ACTOR_GROUPS.map(group => JSON.stringify(group)).join(', ')
}

export function runtimeRegionsScript(): string {
  return `extends Node2D
## SpriteBook Map Stitch runtime regions. Attach to the map root (any Node2D that holds the region nodes).
## - Occlusion: overlays linked from an Area2D (metadata "target") fade while an actor stands inside the area.
## - Adjust ghost: an actor standing behind an adjust sprite (metadata "region_polygon") gets a translucent
##   copy of its sprite drawn above the region, so the player never loses sight of the character.
## - Air-wall hint: collision polygons next to an actor are outlined with a dotted line.
## Actors are the Node2D members of actor_groups. Every feature has an Inspector toggle.

@export var enable_runtime_regions := true
@export var fade_occlusion := true
@export_range(0.0, 1.0) var occlusion_alpha := 0.45
@export var show_adjust_ghost := true
@export_range(0.0, 1.0) var ghost_alpha := 0.45
@export var show_air_wall_hint := true
@export var wall_hint_distance := 24.0
@export var wall_hint_color := Color(1.0, 0.86, 0.3, 0.9)
@export var actor_groups: PackedStringArray = [${groupList()}]
@export var collision_root: NodePath = ^"Collision"
@export var occlusion_root: NodePath = ^"OcclusionAreas"
@export var sorted_root: NodePath = ^"Sorted"

const GHOST_Z := 5
const HINT_Z := 20
const DASH_LENGTH := 6.0

var _walls: Array[PackedVector2Array] = []
var _occlusions: Array[Dictionary] = []
var _adjusts: Array[Dictionary] = []
var _ghosts := {}
var _hinted: Array[PackedVector2Array] = []
var _ghost_layer: Node2D
var _hint_layer: Node2D


func _ready() -> void:
    _ghost_layer = _layer("RuntimeGhosts", GHOST_Z)
    _hint_layer = _layer("RuntimeWallHints", HINT_Z)
    _hint_layer.draw.connect(_draw_hints)
    refresh_regions()


func _layer(layer_name: String, z: int) -> Node2D:
    var layer := Node2D.new()
    layer.name = layer_name
    layer.z_index = z
    add_child(layer)
    return layer


## Re-read the region nodes (call after adding or moving regions at runtime).
func refresh_regions() -> void:
    _walls.clear()
    _occlusions.clear()
    _adjusts.clear()
    for node in _descendants(get_node_or_null(collision_root)):
        if node is CollisionPolygon2D:
            _walls.append(node.global_transform * node.polygon)
    for node in _descendants(get_node_or_null(occlusion_root)):
        if node is Area2D and node.has_meta("target"):
            _add_occlusion(node)
    for node in _descendants(get_node_or_null(sorted_root)):
        if node is Sprite2D and node.has_meta("region_polygon"):
            var polygon: PackedVector2Array = node.get_meta("region_polygon")
            _adjusts.append({"polygon": global_transform * polygon, "baseline": node.global_position.y})


func _add_occlusion(area: Area2D) -> void:
    var target := area.get_node_or_null(area.get_meta("target")) as CanvasItem
    for child in area.get_children():
        if child is CollisionPolygon2D and target != null:
            _occlusions.append({"polygon": child.global_transform * child.polygon, "target": target})


func _descendants(root: Node) -> Array[Node]:
    var out: Array[Node] = []
    if root == null:
        return out
    for child in root.get_children():
        out.append(child)
        out.append_array(_descendants(child))
    return out


func _actors() -> Array[Node2D]:
    var out: Array[Node2D] = []
    var seen := {}
    for group in actor_groups:
        for node in get_tree().get_nodes_in_group(group):
            if node is Node2D and not seen.has(node.get_instance_id()):
                seen[node.get_instance_id()] = true
                out.append(node)
    return out


func _process(_delta: float) -> void:
    var actors := _actors()
    _update_occlusion(actors)
    _update_ghosts(actors)
    _update_wall_hints(actors)


func _update_occlusion(actors: Array[Node2D]) -> void:
    var active := enable_runtime_regions and fade_occlusion
    for region in _occlusions:
        var target: CanvasItem = region["target"]
        if not is_instance_valid(target):
            continue
        var inside := active and _any_inside(actors, region["polygon"])
        target.modulate.a = occlusion_alpha if inside else 1.0


func _any_inside(actors: Array[Node2D], polygon: PackedVector2Array) -> bool:
    for actor in actors:
        if Geometry2D.is_point_in_polygon(actor.global_position, polygon):
            return true
    return false


func _behind_adjust(actor: Node2D) -> bool:
    for region in _adjusts:
        var feet := actor.global_position
        if feet.y < float(region["baseline"]) and Geometry2D.is_point_in_polygon(feet, region["polygon"]):
            return true
    return false


func _actor_sprite(actor: Node2D) -> Node2D:
    var named := actor.get_node_or_null("Sprite")
    if named is Sprite2D or named is AnimatedSprite2D:
        return named
    for child in actor.get_children():
        if child is Sprite2D or child is AnimatedSprite2D:
            return child
    return null


func _update_ghosts(actors: Array[Node2D]) -> void:
    var active := enable_runtime_regions and show_adjust_ghost
    var alive := {}
    for actor in actors:
        var sprite := _actor_sprite(actor)
        if sprite == null:
            continue
        var id := actor.get_instance_id()
        alive[id] = true
        var ghost: Node2D = _ghosts.get(id)
        if ghost == null:
            ghost = sprite.duplicate(0) as Node2D
            ghost.z_as_relative = false
            ghost.z_index = GHOST_Z
            _ghost_layer.add_child(ghost)
            _ghosts[id] = ghost
        _sync_ghost(ghost, sprite)
        ghost.visible = active and _behind_adjust(actor)
    for id in _ghosts.keys():
        if not alive.has(id):
            _ghosts[id].queue_free()
            _ghosts.erase(id)


func _sync_ghost(ghost: Node2D, sprite: Node2D) -> void:
    ghost.global_transform = sprite.global_transform
    ghost.modulate = Color(1.0, 1.0, 1.0, ghost_alpha)
    ghost.set("flip_h", sprite.get("flip_h"))
    ghost.set("offset", sprite.get("offset"))
    if sprite is AnimatedSprite2D:
        ghost.set("sprite_frames", sprite.sprite_frames)
        ghost.set("animation", sprite.animation)
    else:
        ghost.set("texture", sprite.get("texture"))
        ghost.set("hframes", sprite.get("hframes"))
        ghost.set("vframes", sprite.get("vframes"))
    ghost.set("frame", sprite.get("frame"))


func _update_wall_hints(actors: Array[Node2D]) -> void:
    var next: Array[PackedVector2Array] = []
    if enable_runtime_regions and show_air_wall_hint:
        for wall in _walls:
            for actor in actors:
                if _near_wall(actor.global_position, wall):
                    next.append(wall)
                    break
    if next != _hinted:
        _hinted = next
        _hint_layer.queue_redraw()


func _near_wall(point: Vector2, wall: PackedVector2Array) -> bool:
    if Geometry2D.is_point_in_polygon(point, wall):
        return true
    for i in wall.size():
        var closest := Geometry2D.get_closest_point_to_segment(point, wall[i], wall[(i + 1) % wall.size()])
        if point.distance_to(closest) <= wall_hint_distance:
            return true
    return false


func _draw_hints() -> void:
    var inverse := _hint_layer.get_global_transform().affine_inverse()
    for wall in _hinted:
        var points := inverse * wall
        for i in points.size():
            _hint_layer.draw_dashed_line(points[i], points[(i + 1) % points.size()], wall_hint_color, 2.0, DASH_LENGTH)


## Actors currently shown as a ghost above an adjust region.
func ghost_count() -> int:
    var count := 0
    for ghost in _ghosts.values():
        if ghost.visible:
            count += 1
    return count


## Collision polygons currently outlined.
func wall_hint_count() -> int:
    return _hinted.size()


## Occlusion overlays currently faded.
func faded_count() -> int:
    var count := 0
    for region in _occlusions:
        if is_instance_valid(region["target"]) and region["target"].modulate.a < 1.0:
            count += 1
    return count
`
}

export interface TileStreamerSettings {
  radius: number
  maxKeys: number
  maxLoadsPerTick: number
}

export const DEFAULT_STREAMER_SETTINGS: TileStreamerSettings = { radius: 1, maxKeys: 12, maxLoadsPerTick: 4 }

export function tileStreamerScript(): string {
  return `@tool
extends Node2D
## SpriteBook Map Stitch tile streamer. Reads the tile index (index_path), keeps the tiles within
## tile_window_radius tiles of every actor and inside the camera view loaded, requests their textures on
## worker threads (ResourceLoader.load_threaded_request) and frees tiles that leave the window.
## In the editor it shows the small preview textures so the scene opens quickly.

@export_file("*.json") var index_path := "res://map_tiles.json"
@export var streaming_enabled := true
@export_range(0, 8) var tile_window_radius := 1
@export_range(1, 256) var max_tile_window_keys := 12
@export_range(1, 32) var max_async_loads_per_tick := 4
@export var include_camera_view := true
@export var show_previews_while_loading := true
@export var actor_groups: PackedStringArray = [${groupList()}]

var _tiles: Array[Dictionary] = []
var _unit := Vector2(256, 256)
var _ground: Node2D
var _objects: Node2D
var _live := {}
var _pending := {}
var _queue: Array[String] = []


func _ready() -> void:
    _ground = _container("Ground", -10)
    _objects = _container("Objects", -1)
    _read_index()
    if Engine.is_editor_hint() or not streaming_enabled:
        for tile in _tiles:
            _attach(tile, Engine.is_editor_hint())


func _container(container_name: String, z: int) -> Node2D:
    var node := Node2D.new()
    node.name = container_name
    node.z_index = z
    add_child(node)
    return node


func _read_index() -> void:
    var data = null
    var resource = load(index_path)
    if resource is JSON:
        data = resource.data
    elif FileAccess.file_exists(index_path):
        data = JSON.parse_string(FileAccess.get_file_as_string(index_path))
    if typeof(data) != TYPE_DICTIONARY or typeof(data.get("tiles")) != TYPE_ARRAY:
        push_warning("Map tile index is missing or invalid: " + index_path)
        return
    var unit = data.get("unit", [256, 256])
    _unit = Vector2(maxf(1.0, float(unit[0])), maxf(1.0, float(unit[1])))
    for raw in data["tiles"]:
        var rect = raw.get("rect", [0, 0, 0, 0])
        # The index lists tiles bottom to top; "order" keeps that stacking whatever order tiles stream in.
        var tile := {"key": str(raw.get("key", "")), "rect": Rect2(rect[0], rect[1], rect[2], rect[3]), "order": _tiles.size()}
        for field in ["image", "object", "preview", "object_preview"]:
            tile[field] = str(raw.get(field, ""))
        _tiles.append(tile)


func _process(_delta: float) -> void:
    if Engine.is_editor_hint() or not streaming_enabled:
        return
    var wanted := _wanted_keys()
    for key in _live.keys():
        if not wanted.has(key):
            _detach(key)
    for tile in _tiles:
        if wanted.has(tile["key"]) and not _live.has(tile["key"]):
            _attach(tile, false)
    _pump()


func _focus_rects() -> Array[Rect2]:
    var rects: Array[Rect2] = []
    var reach := _unit * float(tile_window_radius)
    var seen := {}
    for group in actor_groups:
        for node in get_tree().get_nodes_in_group(group):
            if node is Node2D and not seen.has(node.get_instance_id()):
                seen[node.get_instance_id()] = true
                rects.append(Rect2(to_local(node.global_position) - reach, reach * 2.0))
    var camera := get_viewport().get_camera_2d()
    if include_camera_view and camera != null:
        var size := get_viewport_rect().size / camera.zoom
        rects.append(Rect2(to_local(camera.get_screen_center_position()) - size / 2.0, size))
    return rects


func _wanted_keys() -> Dictionary:
    var focus := _focus_rects()
    var scored: Array = []
    for tile in _tiles:
        var rect: Rect2 = tile["rect"]
        var best := INF
        for area in focus:
            if rect.intersects(area, true):
                best = minf(best, rect.get_center().distance_to(area.get_center()))
        if best < INF:
            scored.append([best, tile["key"]])
    scored.sort_custom(func(a, b): return a[0] < b[0])
    var wanted := {}
    for item in scored.slice(0, max_tile_window_keys):
        wanted[item[1]] = true
    return wanted


func _attach(tile: Dictionary, preview_only: bool) -> void:
    var entry := {"ground": _sprite(_ground, tile, "image", "preview", preview_only)}
    if tile["object"] != "":
        entry["object"] = _sprite(_objects, tile, "object", "object_preview", preview_only)
    _live[tile["key"]] = entry


func _sprite(parent: Node2D, tile: Dictionary, field: String, preview_field: String, preview_only: bool) -> Sprite2D:
    var sprite := Sprite2D.new()
    sprite.centered = false
    sprite.position = tile["rect"].position
    sprite.set_meta("full_path", tile[field])
    sprite.set_meta("tile_size", tile["rect"].size)
    sprite.set_meta("order", tile["order"])
    parent.add_child(sprite)
    _restack(parent, sprite)
    var preview: String = tile[preview_field]
    if (preview_only or show_previews_while_loading) and preview != "" and ResourceLoader.exists(preview):
        _show(sprite, load(preview) as Texture2D)
    if preview_only:
        return sprite
    if not streaming_enabled:
        _show(sprite, load(tile[field]) as Texture2D)
        sprite.set_meta("full_loaded", true)
    elif not _pending.has(tile[field]) and not _queue.has(tile[field]):
        _queue.append(tile[field])
    return sprite


## Overlapping tiles must draw in index order (as the stitch does), not in the order they were streamed in.
func _restack(parent: Node2D, sprite: Sprite2D) -> void:
    var order: int = sprite.get_meta("order")
    for child in parent.get_children():
        if child != sprite and int(child.get_meta("order", 0)) > order:
            parent.move_child(sprite, child.get_index())
            return


func _show(sprite: Sprite2D, texture: Texture2D) -> void:
    if texture == null:
        return
    sprite.texture = texture
    var size: Vector2 = sprite.get_meta("tile_size")
    sprite.scale = size / texture.get_size()


func _detach(key: String) -> void:
    for sprite in _live[key].values():
        sprite.queue_free()
    _live.erase(key)


func _pump() -> void:
    var started := 0
    while started < max_async_loads_per_tick and not _queue.is_empty():
        var path: String = _queue.pop_front()
        if not _path_live(path):
            continue
        if ResourceLoader.load_threaded_request(path, "Texture2D") == OK:
            _pending[path] = true
            started += 1
        else:
            push_warning("Map tile could not be requested: " + path)
    for path in _pending.keys():
        var status := ResourceLoader.load_threaded_get_status(path)
        if status == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
            continue
        _pending.erase(path)
        if status == ResourceLoader.THREAD_LOAD_LOADED:
            _apply(path, ResourceLoader.load_threaded_get(path) as Texture2D)
        else:
            push_warning("Map tile failed to load: " + path)


func _exit_tree() -> void:
    # A threaded request stays cached in ResourceLoader until it is collected, so collect what is still loading.
    for path in _pending.keys():
        var texture := ResourceLoader.load_threaded_get(path) as Texture2D
        if texture != null:
            _apply(path, texture)
    _pending.clear()


func _path_live(path: String) -> bool:
    for entry in _live.values():
        for sprite in entry.values():
            if sprite.get_meta("full_path") == path and not sprite.get_meta("full_loaded", false):
                return true
    return false


func _apply(path: String, texture: Texture2D) -> void:
    for entry in _live.values():
        for sprite in entry.values():
            if sprite.get_meta("full_path") == path:
                _show(sprite, texture)
                sprite.set_meta("full_loaded", true)


## Tiles that currently have a sprite (preview or full texture).
func live_keys() -> PackedStringArray:
    return PackedStringArray(_live.keys())


## Tiles whose full-size ground texture is shown.
func loaded_keys() -> PackedStringArray:
    var out := PackedStringArray()
    for key in _live.keys():
        if _live[key]["ground"].get_meta("full_loaded", false):
            out.append(key)
    return out
`
}
