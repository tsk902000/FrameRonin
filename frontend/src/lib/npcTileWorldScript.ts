// GDScript for the NPC tile-world sample: an endless TileMapLayer filled chunk by
// chunk around the camera from seeded value noise, with y-sorted props and trees
// that fade while the player walks behind them.
import { WORLD_PROPS, WORLD_TILE, WORLD_TILES } from './npcTileWorldArt'

const at = (name: typeof WORLD_TILES[number]) => `Vector2i(${WORLD_TILES.indexOf(name)}, 0)`
const region = ([x, y, w, h]: readonly number[]) => `Rect2(${x}, ${y}, ${w}, ${h})`

export const WORLD_GD = `extends Node2D
## FrameRonin endless tile world (original sample). Ground cells are filled chunk by
## chunk around the camera from seeded value noise and erased again far behind it.
## Trees, bushes and rocks are y-sorted with the characters; a tree in front of the
## player fades so the player stays visible. Deep water blocks movement.

const TILE := ${WORLD_TILE}
const CHUNK := 16
const GRASS := ${at('grass')}
const GRASS_DARK := ${at('grass_dark')}
const FLOWERS := ${at('flowers')}
const PATH := ${at('path')}
const SAND := ${at('sand')}
const SHALLOW := ${at('shallow')}
const DEEP := ${at('deep')}
const STONE := ${at('stone')}
const TILE_COUNT := ${WORLD_TILES.length}
## Cells around the origin that are always dry land, so the party starts on grass.
const CLEARING := 10
const PROP_REGIONS := {"tree": ${region(WORLD_PROPS.tree)}, "bush": ${region(WORLD_PROPS.bush)}, "rock": ${region(WORLD_PROPS.rock)}}

@export var world_seed := 1
## Chunks kept filled around the camera in every direction.
@export var view_chunks := 2
## Chunks further than this from the camera are erased.
@export var keep_chunks := 3
@export var props_path: NodePath
@export var actors_path: NodePath

@onready var ground: TileMapLayer = $Ground
var props: Node2D = null
var chunks := {}
var prop_textures := {}

func _ready() -> void:
    ground.tile_set = _make_tileset()
    props = get_node_or_null(props_path)
    prop_textures = _make_prop_textures()
    var actors := get_node_or_null(actors_path)
    if actors:
        for actor in actors.get_children():
            actor.position = nearest_walkable(actor.position)
    update_chunks()

func _process(_delta: float) -> void:
    update_chunks()
    _fade_trees()

func _make_tileset() -> TileSet:
    var tiles := TileSet.new()
    tiles.tile_size = Vector2i(TILE, TILE)
    tiles.add_physics_layer()
    var source := TileSetAtlasSource.new()
    source.texture = load("res://world/tiles.png")
    source.texture_region_size = Vector2i(TILE, TILE)
    tiles.add_source(source, 0)
    for x in TILE_COUNT:
        source.create_tile(Vector2i(x, 0))
    var h := TILE / 2.0
    var data := source.get_tile_data(DEEP, 0)
    data.add_collision_polygon(0)
    data.set_collision_polygon_points(0, 0, PackedVector2Array([Vector2(-h, -h), Vector2(h, -h), Vector2(h, h), Vector2(-h, h)]))
    return tiles

func _make_prop_textures() -> Dictionary:
    var sheet: Texture2D = load("res://world/props.png")
    var textures := {}
    for kind in PROP_REGIONS:
        var texture := AtlasTexture.new()
        texture.atlas = sheet
        texture.region = PROP_REGIONS[kind]
        textures[kind] = texture
    return textures

func _hash(x: int, y: int, salt: int) -> float:
    var h: int = ((x * 73856093) ^ (y * 19349663) ^ ((world_seed + salt) * 83492791)) & 0x7fffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0x7fffffff
    h = h ^ (h >> 16)
    return float(h & 0xffff) / 65535.0

func _value_noise(x: float, y: float, salt: int) -> float:
    var x0 := floori(x)
    var y0 := floori(y)
    var tx := smoothstep(0.0, 1.0, x - x0)
    var ty := smoothstep(0.0, 1.0, y - y0)
    var a := lerpf(_hash(x0, y0, salt), _hash(x0 + 1, y0, salt), tx)
    var b := lerpf(_hash(x0, y0 + 1, salt), _hash(x0 + 1, y0 + 1, salt), tx)
    return lerpf(a, b, ty)

## Atlas coordinates of the ground tile at a cell; the same seed always gives the same world.
func terrain_at(cell: Vector2i) -> Vector2i:
    var height := _value_noise(cell.x / 14.0, cell.y / 14.0, 1) * 0.7 + _value_noise(cell.x / 5.0, cell.y / 5.0, 2) * 0.3
    if cell.length() >= CLEARING:
        if height < 0.3:
            return DEEP
        if height < 0.36:
            return SHALLOW
        if height < 0.4:
            return SAND
    if absf(_value_noise(cell.x / 9.0, cell.y / 9.0, 3) - 0.5) < 0.035:
        return PATH
    if height > 0.78:
        return STONE
    var detail := _hash(cell.x, cell.y, 4)
    if detail < 0.05:
        return FLOWERS
    return GRASS_DARK if detail < 0.3 else GRASS

func prop_at(cell: Vector2i, terrain: Vector2i) -> String:
    if (terrain != GRASS and terrain != GRASS_DARK) or cell.length() < 6.0:
        return ""
    var roll := _hash(cell.x, cell.y, 5)
    if roll < 0.03:
        return "tree"
    if roll < 0.045:
        return "rock"
    if roll < 0.06:
        return "bush"
    return ""

func cell_of(point: Vector2) -> Vector2i:
    return Vector2i(floori(point.x / TILE), floori(point.y / TILE))

func is_walkable(cell: Vector2i) -> bool:
    var terrain := terrain_at(cell)
    return terrain != DEEP and terrain != SHALLOW and prop_at(cell, terrain) == ""

## The centre of the nearest walkable cell (or the point itself when it is walkable).
func nearest_walkable(point: Vector2) -> Vector2:
    var start := cell_of(point)
    if is_walkable(start):
        return point
    for radius in range(1, 40):
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                if maxi(absi(dx), absi(dy)) != radius:
                    continue
                var cell := start + Vector2i(dx, dy)
                if is_walkable(cell):
                    return Vector2(cell * TILE) + Vector2(TILE / 2.0, TILE / 2.0)
    return point

func _camera_center() -> Vector2:
    var camera := get_viewport().get_camera_2d()
    return camera.get_screen_center_position() if camera else Vector2.ZERO

func chunk_of(point: Vector2) -> Vector2i:
    var size := float(TILE * CHUNK)
    return Vector2i(floori(point.x / size), floori(point.y / size))

## Fills the chunks around the camera and erases the ones that fell out of range.
func update_chunks() -> void:
    var here := chunk_of(_camera_center())
    for dy in range(-view_chunks, view_chunks + 1):
        for dx in range(-view_chunks, view_chunks + 1):
            var key := here + Vector2i(dx, dy)
            if not chunks.has(key):
                _fill_chunk(key)
    for key in chunks.keys():
        if absi(key.x - here.x) > keep_chunks or absi(key.y - here.y) > keep_chunks:
            _clear_chunk(key)

func _fill_chunk(key: Vector2i) -> void:
    var placed: Array = []
    for y in CHUNK:
        for x in CHUNK:
            var cell := key * CHUNK + Vector2i(x, y)
            var terrain := terrain_at(cell)
            ground.set_cell(cell, 0, terrain)
            var kind := prop_at(cell, terrain)
            if kind != "" and props:
                placed.append(_spawn_prop(kind, cell))
    chunks[key] = placed

func _clear_chunk(key: Vector2i) -> void:
    for node in chunks[key]:
        if is_instance_valid(node):
            node.queue_free()
    for y in CHUNK:
        for x in CHUNK:
            ground.erase_cell(key * CHUNK + Vector2i(x, y))
    chunks.erase(key)

func _spawn_prop(kind: String, cell: Vector2i) -> Node2D:
    var body := StaticBody2D.new()
    body.name = "%s_%d_%d" % [kind, cell.x, cell.y]
    body.position = Vector2(cell * TILE) + Vector2(TILE / 2.0, TILE * 0.85)
    body.set_meta("prop", kind)
    var sprite := Sprite2D.new()
    sprite.texture = prop_textures[kind]
    sprite.centered = false
    sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    var size: Vector2 = PROP_REGIONS[kind].size
    sprite.offset = Vector2(-size.x / 2.0, -size.y + 4.0)
    body.add_child(sprite)
    if kind != "bush":
        var shape := CollisionShape2D.new()
        var circle := CircleShape2D.new()
        circle.radius = 8.0 if kind == "tree" else 12.0
        shape.shape = circle
        body.add_child(shape)
    props.add_child(body)
    return body

## Trees between the camera and the player turn see-through.
func _fade_trees() -> void:
    var player = get_tree().get_first_node_in_group("npc_player")
    if player == null or props == null:
        return
    var p: Vector2 = player.global_position
    for prop in props.get_children():
        if str(prop.get_meta("prop", "")) != "tree":
            continue
        var sprite: Sprite2D = prop.get_child(0)
        var covering: bool = prop.position.y > p.y and prop.position.y - p.y < 90.0 and absf(prop.position.x - p.x) < 34.0
        sprite.modulate.a = move_toward(sprite.modulate.a, 0.45 if covering else 1.0, 0.08)
`
