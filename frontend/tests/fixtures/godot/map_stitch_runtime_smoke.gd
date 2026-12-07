extends SceneTree
## Headless smoke test for a SpriteBook Map Stitch Godot export (streamed or static).
## The export must hold five 1000x600 tiles in a row (keys 0,0 to 4,0) and, on tile 0,0, a collision square
## (100,100)-(200,200), an adjust region (400,100)-(600,300) and an occlusion region (700,100)-(900,300).
## Run: godot --headless --path <project> --script res://map_stitch_runtime_smoke.gd

const NEAR := Vector2(500, 450)
const FAR := Vector2(4500, 450)
const MIDDLE := Vector2(2500, 450)
const BEHIND_ADJUST := Vector2(500, 250)
const BY_WALL := Vector2(150, 212)
const IN_OCCLUSION := Vector2(800, 200)

var failures := PackedStringArray()


func _initialize() -> void:
    _run.call_deferred()


func _expect(ok: bool, what: String) -> void:
    if not ok:
        failures.append(what)


func _frames(count: int) -> void:
    for i in count:
        await process_frame


func _wait_loaded(streamer: Node, keys: Array) -> bool:
    for i in 600:
        var loaded: PackedStringArray = streamer.loaded_keys()
        var ready := true
        for key in keys:
            ready = ready and loaded.has(key)
        if ready:
            return true
        await process_frame
    return false


func _check_streaming(map: Node2D, player: Node2D) -> void:
    var streamer := map.get_node("Tiles")
    player.global_position = NEAR
    _expect(await _wait_loaded(streamer, ["0,0", "1,0"]), "near tiles did not load: %s" % [streamer.loaded_keys()])
    var live: PackedStringArray = streamer.live_keys()
    _expect(not live.has("3,0") and not live.has("4,0"), "far tiles loaded at the start: %s" % [live])
    player.global_position = FAR
    _expect(await _wait_loaded(streamer, ["3,0", "4,0"]), "tiles near the far end did not load: %s" % [streamer.loaded_keys()])
    await _frames(3)
    live = streamer.live_keys()
    _expect(not live.has("0,0") and not live.has("1,0"), "tiles left behind were not freed: %s" % [live])
    var ground := streamer.get_node("Ground")
    _expect(ground.get_child_count() <= 3, "ground keeps %d sprites" % ground.get_child_count())
    # Walking back streams lower tiles in after 3,0; they must still draw below it, in index order.
    player.global_position = MIDDLE
    _expect(await _wait_loaded(streamer, ["2,0", "3,0"]), "middle tiles did not load: %s" % [streamer.loaded_keys()])
    _expect(_drawn_in_index_order(ground), "streamed tiles are not drawn in index order")
    var index: Dictionary = (load("res://map_tiles.json") as JSON).data
    for tile in index["tiles"]:
        _expect(ResourceLoader.exists(tile["preview"]), "missing editor preview " + str(tile["preview"]))


## Tiles sit in a row in index order, so their sprites must be drawn left to right.
func _drawn_in_index_order(ground: Node) -> bool:
    var last := -INF
    for child in ground.get_children():
        if child.is_queued_for_deletion():
            continue
        var x: float = (child as Node2D).position.x
        if x < last:
            return false
        last = x
    return true


func _check_static(map: Node2D) -> void:
    _expect(not map.has_node("Tiles"), "static export has a streamer")
    _expect(map.get_node("Ground").get_child_count() == 5, "static export does not show five ground tiles")


func _npc() -> CharacterBody2D:
    var npc := CharacterBody2D.new()
    var sprite := Sprite2D.new()
    sprite.name = "Sprite"
    sprite.texture = PlaceholderTexture2D.new()
    npc.add_child(sprite)
    npc.add_to_group("npc")
    return npc


func _check_regions(map: Node2D, player: Node2D) -> void:
    player.global_position = BEHIND_ADJUST
    await _frames(3)
    _expect(map.ghost_count() == 1, "no ghost behind the adjust region (%d)" % map.ghost_count())
    player.global_position = NEAR
    await _frames(3)
    _expect(map.ghost_count() == 0, "ghost shown in front of the adjust region")
    player.global_position = BY_WALL
    await _frames(3)
    _expect(map.wall_hint_count() == 1, "no air-wall hint beside the collision square")
    player.global_position = FAR
    await _frames(3)
    _expect(map.wall_hint_count() == 0, "air-wall hint shown far from walls")
    var stranger := Node2D.new()
    map.add_child(stranger)
    stranger.global_position = IN_OCCLUSION
    await _frames(3)
    _expect(map.faded_count() == 0, "an actor outside the groups faded the occlusion")
    var npc := _npc()
    map.get_node("Sorted").add_child(npc)
    npc.global_position = IN_OCCLUSION
    await _frames(3)
    _expect(map.faded_count() == 1, "an NPC-group actor did not fade the occlusion")
    npc.global_position = BEHIND_ADJUST
    await _frames(3)
    _expect(map.ghost_count() == 1, "an NPC-group actor got no ghost")
    await _check_toggles(map, player, npc)


func _check_toggles(map: Node2D, player: Node2D, npc: Node2D) -> void:
    map.show_adjust_ghost = false
    await _frames(2)
    _expect(map.ghost_count() == 0, "ghost shown with show_adjust_ghost off")
    player.global_position = BY_WALL
    map.show_air_wall_hint = false
    await _frames(2)
    _expect(map.wall_hint_count() == 0, "wall hint shown with show_air_wall_hint off")
    npc.global_position = IN_OCCLUSION
    map.enable_runtime_regions = false
    await _frames(2)
    _expect(map.faded_count() == 0, "occlusion faded with runtime regions off")
    map.enable_runtime_regions = true
    await _frames(2)
    _expect(map.faded_count() == 1, "occlusion fade did not come back")


func _run() -> void:
    var map := (load("res://Map.tscn") as PackedScene).instantiate() as Node2D
    root.add_child(map)
    await _frames(3)
    var player := map.get_node("Sorted/Player") as Node2D
    _expect(player.is_in_group("player"), "the exported player is not in the player group")
    if map.has_node("Tiles"):
        await _check_streaming(map, player)
    else:
        _check_static(map)
    await _check_regions(map, player)
    if failures.is_empty():
        print("Map stitch runtime smoke: OK (%s)" % ("streamed" if map.has_node("Tiles") else "static"))
        quit(0)
    else:
        for failure in failures:
            printerr("FAIL: " + failure)
        quit(1)
