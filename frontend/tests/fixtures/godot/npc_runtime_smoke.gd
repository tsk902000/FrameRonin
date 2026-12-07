extends SceneTree
## Headless smoke test for the SpriteBook NPC runtime features of an exported demo level
## (built with runtime proxies, an NPC named "walker" with directional walk clips, at least
## one enemy, one talker or merchant and a player).
## Run: godot --headless --path <project> --script res://npc_runtime_smoke.gd
## Checks the quick-action bar, emote bubbles from dialogue tags and hits, healing items,
## the party hold order, directional clip playback with mirroring, and that enemy proxies
## load their NPC near the camera at the proxy's spot (spawn point and home) and count for
## the quest.

const MAIN := "res://main.tscn"
const SETTLE_SECONDS := 0.6
const STEP_SECONDS := 0.25
const PIXELS_PER_METER := 36.0

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _wait(seconds: float) -> void:
	await create_timer(seconds).timeout


func _check_action_bar(hud) -> void:
	_expect(hud.action_bar != null and hud.action_bar.get_child_count() == 5, "the action bar has no 5 buttons")
	for i in hud.action_buttons.size():
		_expect(str(hud.action_buttons[i].text).begins_with("%d " % (i + 1)), "button %d reads '%s'" % [i + 1, hud.action_buttons[i].text])


func _check_dialogue_emote(hud) -> void:
	var speaker = null
	for node in get_nodes_in_group("npc_interactable"):
		if node.has_method("show_emote") and not node.is_in_group("npc_enemy"):
			speaker = node
	_expect(speaker != null, "no talker or merchant to speak")
	if speaker == null:
		return
	hud.show_dialogue(speaker, PackedStringArray(["[love] Hello there", "[nope] plain"]))
	_expect(hud.dialogue_text.text == "Hello there", "tag not stripped: '%s'" % hud.dialogue_text.text)
	_expect(speaker.current_emote == "love", "speaker shows '%s', expected love" % speaker.current_emote)
	_expect(hud.portrait_emote.visible, "portrait emote hidden")
	_expect(speaker.get_node("Emote").visible, "emote bubble hidden")
	hud.next_page()
	_expect(hud.dialogue_text.text == "[nope] plain", "unknown tag removed: '%s'" % hud.dialogue_text.text)
	_expect(not hud.portrait_emote.visible, "portrait emote kept on a page without a tag")
	hud.next_page()


func _check_quick_actions(hud, player) -> void:
	var role = player.get_node("Role")
	_expect(hud.trigger_action("cheer") and player.current_emote == "happy", "cheer shows '%s'" % player.current_emote)
	hud.trigger_action("party")
	_expect(role.party_hold, "party order did not switch to hold")
	hud.trigger_action("party")
	_expect(not role.party_hold, "party order did not switch back to follow")
	_expect(not role.use_item(), "used an item from an empty bag")
	role.potions.append({"name": "Tea", "heal": 3})
	player.take_damage(4)
	var hurt: int = player.hp
	_expect(player.current_emote == player.emote_for("hurt"), "player hurt emote '%s'" % player.current_emote)
	hud.trigger_action("item")
	_expect(role.potions.is_empty() and player.hp == mini(player.max_hp, hurt + 3), "item did not heal: hp %d" % player.hp)
	player.heal(player.max_hp)
	role.buy({"name": "Bun", "price": 0, "heal": 2})
	_expect(role.potions.size() == 1, "a healing item bought at full HP was not kept")
	hud._refresh_actions()
	_expect(str(hud.action_buttons[2].text).ends_with("x1"), "the item button reads '%s'" % hud.action_buttons[2].text)


func _check_enemy(hud) -> void:
	var enemies := get_nodes_in_group("npc_enemy")
	_expect(not enemies.is_empty(), "no enemy instance")
	if enemies.is_empty():
		return
	var enemy = enemies[0]
	_expect(enemy.has_meta("npc_proxy"), "enemy is not loaded through a proxy")
	enemy.take_damage(1)
	_expect(enemy.dead or enemy.current_emote == "angry", "enemy hurt emote '%s'" % enemy.current_emote)
	var proxies := get_nodes_in_group("npc_proxy").filter(func(proxy): return proxy.role == "enemy")
	_expect(hud.enemies_total == proxies.size(), "quest counts %d enemies, %d enemy proxies" % [hud.enemies_total, proxies.size()])
	for proxy in proxies:
		_check_proxy_home(proxy)
	for proxy in get_nodes_in_group("npc_proxy"):
		_expect(proxy.is_active(), "proxy %s near the camera is not loaded" % proxy.name)


## A node's spot on the ground in metres, as the NPC bodies' planar_position() reports it.
func _planar(node) -> Vector2:
	var point = node.global_position
	return Vector2(point.x, point.z) if point is Vector3 else point / PIXELS_PER_METER


## A proxied enemy spawns at its proxy and keeps that spot as its spawn point and home.
func _check_proxy_home(proxy) -> void:
	if not proxy.is_active():
		return
	var npc = proxy.instance
	_expect(npc.spawn_position.is_equal_approx(proxy.position), "%s spawns at %s, its proxy is at %s" % [proxy.name, str(npc.spawn_position), str(proxy.position)])
	var home: Vector2 = npc.get_node("Role").home
	_expect(home.is_equal_approx(_planar(proxy)), "%s has home %s, its proxy is at %s" % [proxy.name, str(home), str(_planar(proxy))])


func _walk(walker, motion: Vector2) -> void:
	walker.move_planar(motion)
	await _wait(STEP_SECONDS)


func _check_directions() -> void:
	var walker = null
	for node in get_nodes_in_group("npc"):
		if str(node.npc_id) == "walker":
			walker = node
	_expect(walker != null, "no walker NPC")
	if walker == null:
		return
	var cases := [[Vector2(0, 2), "walk_down", false], [Vector2(0, -2), "walk_up", false], [Vector2(-2, 0), "walk_left", false],
		[Vector2(2, 0), "walk_left", true], [Vector2(-1.5, 1.5), "walk_down_left", false], [Vector2(1.5, 1.5), "walk_down_left", true]]
	for item in cases:
		await _walk(walker, item[0])
		_expect(String(walker.sprite.animation) == item[1] and walker.sprite.flip_h == item[2],
			"moving %s plays %s (flip %s), expected %s (flip %s)" % [str(item[0]), walker.sprite.animation, str(walker.sprite.flip_h), item[1], str(item[2])])
	await _walk(walker, Vector2.ZERO)
	_expect(String(walker.sprite.animation) == "idle_down_left", "idle after walking down-right plays %s" % walker.sprite.animation)


## An enemy whose attack clip has its own name ("slash") still plays its directional attack set.
func _check_named_attack() -> void:
	var brute = null
	for node in get_nodes_in_group("npc"):
		if str(node.npc_id) == "brute":
			brute = node
	_expect(brute != null, "no brute NPC")
	if brute == null:
		return
	var clip: String = brute.get_node("Role").attack_clip
	_expect(clip == "slash", "brute attacks with '%s', expected slash" % clip)
	for item in [["up", "slash_up"], ["down", "slash"]]:
		brute.facing_dir = item[0]
		brute.play_action(clip)
		_expect(String(brute.sprite.animation) == item[1], "brute attacking %s plays %s, expected %s" % [item[0], brute.sprite.animation, item[1]])


func _run() -> void:
	change_scene_to_file(MAIN)
	await _wait(SETTLE_SECONDS)
	var hud = get_first_node_in_group("npc_hud")
	var player = get_first_node_in_group("npc_player")
	_expect(hud != null and player != null, "no HUD or player")
	if hud and player:
		_check_action_bar(hud)
		_check_dialogue_emote(hud)
		_check_quick_actions(hud, player)
		_check_enemy(hud)
		await _check_directions()
		_check_named_attack()
	if failures.is_empty():
		print("NPC runtime smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("NPC runtime smoke: ", failure)
	quit(1)
