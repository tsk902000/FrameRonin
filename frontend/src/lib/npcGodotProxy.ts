// Runtime proxies for SpriteBook NPC scenes. A proxy is a light marker that keeps
// the NPC's spawn point and instantiates the full NPC scene only while it is on
// screen or close to the camera; far away it frees the scene again and keeps the
// NPC's state (HP, defeat, position) so it comes back as it was left. An instance
// that is off screen but still inside the keep range has its processing paused.

const PROXY_SHARED = `
@export var scene: PackedScene
## The NPC's gameplay role (enemy, merchant, talker); the HUD counts enemy proxies for the quest.
@export var role := "talker"
## Metres from the camera within which the NPC is instantiated even off screen.
@export var activate_distance := 24.0
## Metres from the camera beyond which an off-screen NPC is freed again.
@export var deactivate_distance := 32.0
@export var check_interval := 0.25

var instance = null
var state := {}
## True once the NPC has left for good (for example an enemy that faded out when defeated).
var done := false
var notifier = null
var check_timer := 0.0

func _enter_tree() -> void:
    add_to_group("npc_proxy")

func _ready() -> void:
    notifier = _make_notifier()
    add_child(notifier)
    notifier.screen_entered.connect(refresh)
    refresh.call_deferred()

func _process(delta: float) -> void:
    check_timer -= delta
    if check_timer <= 0.0:
        check_timer = check_interval
        refresh()

func is_active() -> bool:
    return instance != null and is_instance_valid(instance)

func is_paused() -> bool:
    return is_active() and instance.process_mode == Node.PROCESS_MODE_DISABLED

func _on_screen() -> bool:
    if is_active():
        var watcher = instance.get_node_or_null("ProxyNotifier")
        return watcher != null and watcher.is_on_screen()
    return notifier != null and notifier.is_on_screen()

## Spawns, frees or pauses the NPC for the current camera.
func refresh() -> void:
    if done or scene == null:
        return
    var seen := _on_screen()
    var distance := camera_distance()
    if not is_active():
        if seen or distance <= activate_distance:
            _spawn()
        return
    if not seen and distance > deactivate_distance:
        _despawn()
        return
    var paused := not seen and distance > activate_distance
    instance.process_mode = Node.PROCESS_MODE_DISABLED if paused else Node.PROCESS_MODE_INHERIT

## The NPC is placed before it enters the tree so its _ready records this spot as its
## spawn point (and an enemy's home). It shares this proxy's parent, so local positions match.
func _spawn() -> void:
    instance = scene.instantiate()
    instance.set_meta("npc_proxy", self)
    instance.name = String(name) + "_npc"
    instance.position = state.get("position", position)
    get_parent().add_child(instance)
    var watcher = _make_notifier()
    watcher.name = "ProxyNotifier"
    instance.add_child(watcher)
    instance.tree_exiting.connect(_on_instance_gone)
    _restore()

func _role_with_home():
    var role = instance.get_node_or_null("Role")
    return role if role != null and "home" in role else null

func _restore() -> void:
    if state.is_empty():
        return
    instance.hp = int(state.get("hp", instance.max_hp))
    instance.spawn_position = state.get("spawn", instance.spawn_position)
    var role = _role_with_home()
    if role != null and state.has("home"):
        role.home = state["home"]
    if bool(state.get("dead", false)):
        instance.dead = true
        instance.lie_down()
    instance._update_tag()

func _despawn() -> void:
    var role = _role_with_home()
    state = {"hp": instance.hp, "dead": instance.dead, "position": instance.position, "spawn": instance.spawn_position}
    if role != null:
        state["home"] = role.home
    instance.tree_exiting.disconnect(_on_instance_gone)
    instance.queue_free()
    instance = null

func _on_instance_gone() -> void:
    instance = null
    done = true
`

const PROXY_3D = `extends Node3D
## SpriteBook NPC runtime proxy (3D). Holds an NPC scene and instantiates it only near the camera.
${PROXY_SHARED}
func _make_notifier():
    var watcher := VisibleOnScreenNotifier3D.new()
    watcher.aabb = AABB(Vector3(-1.0, 0.0, -1.0), Vector3(2.0, 2.5, 2.0))
    return watcher

func camera_distance() -> float:
    var camera := get_viewport().get_camera_3d()
    if camera == null:
        return 0.0
    var point: Vector3 = instance.global_position if is_active() else global_position
    return point.distance_to(camera.global_position)
`

const PROXY_2D = `extends Node2D
## SpriteBook NPC runtime proxy (2D). Holds an NPC scene and instantiates it only near the camera.
const PIXELS_PER_METER := 36.0
${PROXY_SHARED}
func _make_notifier():
    var watcher := VisibleOnScreenNotifier2D.new()
    watcher.rect = Rect2(-40.0, -90.0, 80.0, 100.0)
    return watcher

func camera_distance() -> float:
    var camera := get_viewport().get_camera_2d()
    if camera == null:
        return 0.0
    var point: Vector2 = instance.global_position if is_active() else global_position
    return point.distance_to(camera.get_screen_center_position()) / PIXELS_PER_METER
`

export const NPC_PROXY_SCRIPTS = { '2d': 'npc_proxy_2d.gd', '3d': 'npc_proxy_3d.gd' } as const

/** The proxy scripts keyed by dimension. */
export function npcProxyScripts(): { '2d': string; '3d': string } {
  return { '2d': PROXY_2D, '3d': PROXY_3D }
}

/** Roles that stay full instances: the player owns the camera and party members follow it everywhere. */
export const UNPROXIED_ROLES: readonly string[] = ['player', 'party']
