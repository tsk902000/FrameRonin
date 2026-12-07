// GDScript role behaviours for SpriteBook NPC scenes. Each role is a child node
// named "Role" under a 2D or 3D NPC body and talks to the runtime HUD through
// the "npc_hud" group, so any combination of NPCs can share one level.

function roleBase(): string {
  return `extends Node
## Base for SpriteBook NPC roles. The parent is an NPC body (2D or 3D).

@onready var body = get_parent()
## Re-plan the navigation path when the target moves further than this (metres).
const REPATH_DISTANCE := 0.75
## Pixels per metre of a 2D body that does not say (npc_body_2d.gd has PIXELS_PER_METER).
const DEFAULT_PIXELS_PER_METER := 36.0
## NavigationAgent3D under a 3D body or NavigationAgent2D under a 2D body, once the level has a navigation map.
var _agent: Node = null
var _agent_target := Vector2.INF

func role_name() -> String:
    return "talker"

func _ready() -> void:
    body.add_to_group("npc_" + role_name())
    if interact_radius() > 0.0:
        body.add_to_group("npc_interactable")

func interact_radius() -> float:
    return 0.0

func interact(_player) -> void:
    pass

func find_player():
    return get_tree().get_first_node_in_group("npc_player")

func hud():
    return get_tree().get_first_node_in_group("npc_hud")

func distance_to_body(other) -> float:
    var a: Vector2 = body.planar_position()
    var b: Vector2 = other.planar_position()
    return a.distance_to(b)

func direction_to_body(other) -> Vector2:
    var offset: Vector2 = other.planar_position() - body.planar_position()
    return offset.normalized() if offset.length() > 0.001 else Vector2.ZERO

## Unit direction towards a planar target: along a NavigationAgent3D or NavigationAgent2D path when the level has a
## baked navigation map (a SpriteBook world, terrain or 2D level with obstacles), otherwise straight, as in levels
## without navigation.
func steer_toward(target: Vector2) -> Vector2:
    var offset: Vector2 = target - body.planar_position()
    if offset.length() < 0.001:
        return Vector2.ZERO
    var agent := _navigation_agent()
    if agent == null:
        return offset.normalized()
    if _agent_target.distance_to(target) > REPATH_DISTANCE:
        _agent_target = target
        _aim_agent(agent, target)
    var step: Vector2 = _next_planar(agent) - body.planar_position()
    return step.normalized() if step.length() > 0.05 else offset.normalized()

func steer_to_body(other) -> Vector2:
    return steer_toward(other.planar_position())

func _pixels_per_meter() -> float:
    var value = body.get("PIXELS_PER_METER")
    return float(value) if value != null else DEFAULT_PIXELS_PER_METER

func _aim_agent(agent: Node, target: Vector2) -> void:
    if agent is NavigationAgent3D:
        (agent as NavigationAgent3D).target_position = Vector3(target.x, (body as Node3D).global_position.y, target.y)
    else:
        (agent as NavigationAgent2D).target_position = target * _pixels_per_meter()

## The next path corner in planar metres.
func _next_planar(agent: Node) -> Vector2:
    if agent is NavigationAgent3D:
        var next: Vector3 = (agent as NavigationAgent3D).get_next_path_position()
        return Vector2(next.x, next.z)
    return (agent as NavigationAgent2D).get_next_path_position() / _pixels_per_meter()

## A navigation agent under the body (3D or 2D), made once the level's navigation map holds a region; null until then.
func _navigation_agent() -> Node:
    if _agent != null:
        return _agent
    if not body.is_inside_tree():
        return null
    if body is Node3D:
        var map: RID = (body as Node3D).get_world_3d().navigation_map
        if NavigationServer3D.map_get_iteration_id(map) == 0 or NavigationServer3D.map_get_regions(map).is_empty():
            return null
        var agent_3d := NavigationAgent3D.new()
        agent_3d.path_desired_distance = 0.6
        agent_3d.target_desired_distance = 0.5
        _agent = agent_3d
    elif body is Node2D:
        var map_2d: RID = (body as Node2D).get_world_2d().navigation_map
        if NavigationServer2D.map_get_iteration_id(map_2d) == 0 or NavigationServer2D.map_get_regions(map_2d).is_empty():
            return null
        var agent_2d := NavigationAgent2D.new()
        agent_2d.path_desired_distance = 0.6 * _pixels_per_meter()
        agent_2d.target_desired_distance = 0.5 * _pixels_per_meter()
        _agent = agent_2d
    else:
        return null
    body.add_child(_agent)
    return _agent

func say(on_close: Callable = Callable()) -> void:
    var h = hud()
    if h:
        h.show_dialogue(body, body.dialogue_lines, on_close)
`
}

function playerRole(base: string): string {
  return `extends "${base}/npc_role.gd"
## Player: WASD/arrows move, Shift runs, E talks or trades, J/Space attacks;
## 1-5 (or the HUD action bar) attack, talk, use an item, tell the party to hold or
## follow, and cheer.

const QUICK_ACTIONS := ["attack", "talk", "item", "party", "cheer"]

@export var speed := 4.0
@export var run_multiplier := 1.75
@export var camera_distance := 8.0
@export var attack_damage := 2
@export var attack_range := 1.6
@export var coins := 20
var inventory: Array[String] = []
## Healing items bought at full health, used with the "item" quick action.
var potions: Array = []
## Party members stay where they are while this is true.
var party_hold := false
var interact_requested := false
var attack_requested := false

func role_name() -> String:
    return "player"

func _ready() -> void:
    super._ready()
    body.attach_camera.call_deferred(camera_distance)
    body.defeated.connect(_on_defeated)
    _ensure_hud.call_deferred()

## Adds a HUD only when the level has none. It goes into the current scene so a
## reload frees it together with the level.
func _ensure_hud() -> void:
    if hud() != null:
        return
    var scene: PackedScene = load("${base}/npc_hud.tscn")
    var level: Node = get_tree().current_scene
    var parent: Node = level if level != null else get_tree().root
    parent.add_child(scene.instantiate())

func _unhandled_input(event: InputEvent) -> void:
    var key_event := event as InputEventKey
    if key_event == null or not key_event.pressed or key_event.echo:
        return
    var key: int = key_event.physical_keycode
    if body.dead and key == KEY_R:
        get_tree().reload_current_scene()
        return
    var h = hud()
    if h and h.handle_key(key):
        get_viewport().set_input_as_handled()
        return
    var slot := key - KEY_1
    if slot >= 0 and slot < QUICK_ACTIONS.size():
        quick_action(QUICK_ACTIONS[slot])
    elif key == KEY_E:
        interact_requested = true
    elif key == KEY_J or key == KEY_SPACE:
        attack_requested = true

## One quick-bar action: attack, talk, item, party (hold or follow) or cheer.
func quick_action(action: String) -> void:
    match action:
        "attack":
            attack_requested = true
        "talk":
            interact_requested = true
        "item":
            use_item()
        "party":
            toggle_party_hold()
        "cheer":
            cheer()

func use_item() -> bool:
    var h = hud()
    if potions.is_empty():
        if h:
            h.toast(h.t("no_item"))
        return false
    var item: Dictionary = potions.pop_front()
    body.heal(int(item.get("heal", 0)))
    if h:
        h.toast("%s %s" % [h.t("used"), str(item.get("name", ""))])
    return true

func toggle_party_hold() -> void:
    party_hold = not party_hold
    var h = hud()
    if h:
        h.toast(h.t("hold") if party_hold else h.t("follow"))

func cheer() -> void:
    body.show_emote("happy")
    for member in get_tree().get_nodes_in_group("npc_party_member"):
        member.show_emote("music")

func _physics_process(_delta: float) -> void:
    var h = hud()
    if body.dead or (h and h.is_blocking()):
        body.move_planar(Vector2.ZERO)
        return
    var direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
    direction.x += float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
    direction.y += float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
    direction = direction.limit_length()
    body.running = Input.is_physical_key_pressed(KEY_SHIFT)
    body.move_planar(direction * speed * (run_multiplier if body.running else 1.0))
    if interact_requested:
        interact_requested = false
        try_interact()
    if attack_requested:
        attack_requested = false
        attack()

func try_interact() -> void:
    var best = null
    var best_distance := INF
    for other in get_tree().get_nodes_in_group("npc_interactable"):
        if other == body or other.dead:
            continue
        var role = other.get_node_or_null("Role")
        if role == null:
            continue
        var d := distance_to_body(other)
        if d <= role.interact_radius() and d < best_distance:
            best = role
            best_distance = d
    if best:
        best.body.face_toward(body.planar_position())
        body.face_toward(best.body.planar_position())
        best.body.trigger_emote("greet")
        best.interact(body)

func attack() -> void:
    body.play_action("attack")
    for enemy in get_tree().get_nodes_in_group("npc_enemy"):
        if not enemy.dead and distance_to_body(enemy) <= attack_range:
            enemy.face_toward(body.planar_position())
            enemy.take_damage(attack_damage, body)

func buy(item: Dictionary) -> bool:
    var price := int(item.get("price", 0))
    if coins < price:
        return false
    coins -= price
    var restore := int(item.get("heal", 0))
    if restore > 0 and body.hp < body.max_hp:
        body.heal(restore)
    elif restore > 0:
        potions.append(item.duplicate())
    else:
        inventory.append(str(item.get("name", "")))
    return true

func add_coins(amount: int) -> void:
    coins += amount
    body.spawn_float_text("+%d" % amount, Color(1.0, 0.85, 0.3))

func _on_defeated() -> void:
    body.lie_down()
    var h = hud()
    if h:
        h.player_defeated()
`
}

function enemyRole(base: string): string {
  return `extends "${base}/npc_role.gd"
## Enemy: chases the player inside the aggro radius and attacks in range.

@export var damage := 1
@export var speed := 2.5
@export var aggro_radius := 6.0
@export var attack_range := 1.3
@export var attack_cooldown := 1.2
@export var attack_clip := "attack"
@export_enum("vanish", "corpse", "drop") var defeat := "vanish"
@export var drop_coins := 3
var cooldown := 0.0
var home := Vector2.ZERO
var chasing := false

func role_name() -> String:
    return "enemy"

func _ready() -> void:
    super._ready()
    home = body.planar_position()
    body.defeated.connect(_on_defeated)

func _physics_process(delta: float) -> void:
    if body.dead:
        return
    cooldown = maxf(0.0, cooldown - delta)
    var player = find_player()
    if player == null or player.dead:
        _return_home()
        return
    var d := distance_to_body(player)
    if d <= attack_range:
        body.move_planar(Vector2.ZERO)
        body.face_toward(player.planar_position())
        if cooldown == 0.0:
            cooldown = attack_cooldown
            body.play_action(attack_clip)
            player.take_damage(damage, body)
    elif d <= aggro_radius:
        if not chasing:
            chasing = true
            body.trigger_emote("aggro")
        body.move_planar(steer_to_body(player) * speed)
    else:
        chasing = false
        _return_home()

func _return_home() -> void:
    var offset: Vector2 = home - body.planar_position()
    body.move_planar(steer_toward(home) * speed * 0.6 if offset.length() > 0.4 else Vector2.ZERO)

func _on_defeated() -> void:
    var h = hud()
    if h:
        h.enemy_defeated(body)
    var player = find_player()
    if player and not player.dead:
        player.trigger_emote("victory")
    if defeat == "drop" and player and player.has_node("Role"):
        player.get_node("Role").add_coins(drop_coins)
    if defeat == "corpse":
        body.lie_down()
    else:
        body.vanish()
`
}

function partyRole(base: string): string {
  return `extends "${base}/npc_role.gd"
## Party member: joins when the player comes near, follows and helps in fights.

@export var damage := 1
@export var speed := 4.0
@export var follow_distance := 1.8
@export var join_radius := 3.0
@export_enum("assigned", "random") var weapon_mode := "assigned"
@export var weapon_pool: Array = []
var joined := false
var cooldown := 0.0

func role_name() -> String:
    return "party"

func interact_radius() -> float:
    return join_radius

func _ready() -> void:
    super._ready()
    if weapon_mode == "random" and not weapon_pool.is_empty():
        body.set_weapon_texture.call_deferred(weapon_pool.pick_random())

func interact(_player) -> void:
    join()
    say()

func join() -> void:
    if joined:
        return
    joined = true
    body.add_to_group("npc_party_member")
    body.trigger_emote("join")
    var h = hud()
    if h:
        h.member_joined(body)

func _physics_process(delta: float) -> void:
    if body.dead:
        return
    cooldown = maxf(0.0, cooldown - delta)
    var player = find_player()
    if player == null:
        body.move_planar(Vector2.ZERO)
        return
    var d := distance_to_body(player)
    if not joined:
        body.move_planar(Vector2.ZERO)
        if d <= join_radius:
            join()
        return
    if _fight():
        return
    var leader = player.get_node_or_null("Role")
    if leader and leader.get("party_hold"):
        body.move_planar(Vector2.ZERO)
        return
    body.running = d > follow_distance * 2.5
    body.move_planar(steer_to_body(player) * speed * (1.6 if body.running else 1.0) if d > follow_distance else Vector2.ZERO)

func _fight() -> bool:
    var enemy = null
    var nearest := 4.0
    for other in get_tree().get_nodes_in_group("npc_enemy"):
        var d := distance_to_body(other)
        if not other.dead and d < nearest:
            enemy = other
            nearest = d
    if enemy == null:
        return false
    if nearest > 1.3:
        body.move_planar(steer_to_body(enemy) * speed)
        return true
    body.move_planar(Vector2.ZERO)
    body.face_toward(enemy.planar_position())
    if cooldown == 0.0 and damage > 0:
        cooldown = 1.0
        body.play_action("attack")
        enemy.take_damage(damage, body)
    return true
`
}

function merchantRole(base: string): string {
  return `extends "${base}/npc_role.gd"
## Merchant: talks, then opens the shop window with the item list.

@export var interact_distance := 2.5
## Each item is {"name": String, "price": int, "heal": int}.
@export var items: Array = []

func role_name() -> String:
    return "merchant"

func interact_radius() -> float:
    return interact_distance

func interact(player) -> void:
    var h = hud()
    if h == null:
        return
    var shopper = player.get_node_or_null("Role")
    say(func(): h.open_shop(body, items, shopper))
`
}

function talkerRole(base: string): string {
  return `extends "${base}/npc_role.gd"
## Talker: shows its dialogue lines with a portrait and optional voice.

@export var interact_distance := 2.5

func role_name() -> String:
    return "talker"

func interact_radius() -> float:
    return interact_distance

func interact(_player) -> void:
    say()
`
}

export type NpcRoleScriptName = 'player' | 'enemy' | 'party' | 'merchant' | 'talker'

/** Role scripts keyed by role; base is the res:// folder holding npc_role.gd and the HUD. */
export function npcRoleScripts(base: string): { base: string; roles: Record<NpcRoleScriptName, string> } {
  return {
    base: roleBase(),
    roles: { player: playerRole(base), enemy: enemyRole(base), party: partyRole(base), merchant: merchantRole(base), talker: talkerRole(base) },
  }
}
