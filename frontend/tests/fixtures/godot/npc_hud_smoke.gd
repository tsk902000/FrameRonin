extends SceneTree
## Headless smoke test for an exported SpriteBook NPC demo project.
## Run: godot --headless --path <project> --script res://npc_hud_smoke.gd
## Checks that each run has exactly one runtime HUD inside the level, that
## reloading the level (R after defeat) starts with a fresh quest and no toast,
## and that a player with a clip_map plays the mapped idle clip.

const MAIN := "res://main.tscn"
const SETTLE_SECONDS := 0.6
const RUNS := 3

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _settle() -> void:
	await create_timer(SETTLE_SECONDS).timeout


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _single_hud(run: int):
	var huds := get_nodes_in_group("npc_hud")
	_expect(huds.size() == 1, "run %d: expected 1 npc_hud, found %d %s" % [run, huds.size(), str(huds.map(func(node): return str(node.get_path())))])
	if huds.is_empty():
		return null
	var hud = huds[0]
	_expect(current_scene != null and current_scene.is_ancestor_of(hud), "run %d: HUD %s is not inside the level" % [run, str(hud.get_path())])
	return hud


func _check_fresh(run: int, hud) -> void:
	var enemies := get_nodes_in_group("npc_enemy").size()
	var fresh := "%s %d/%d" % [hud.t("quest"), 0, enemies]
	_expect(enemies > 0, "run %d: the level has no enemy" % run)
	_expect(hud.quest_label.text == fresh, "run %d: quest is '%s', expected '%s'" % [run, hud.quest_label.text, fresh])
	_expect(not (hud.toast_label.visible and hud.toast_label.text == hud.t("defeated")), "run %d: defeat toast carried over" % run)


func _check_clip_map(run: int) -> void:
	var player = get_first_node_in_group("npc_player")
	if player == null or not player.clip_map.has("idle"):
		return
	var idle := str(player.clip_map["idle"])
	_expect(String(player.sprite.animation) == idle, "run %d: idle plays '%s', expected mapped '%s'" % [run, player.sprite.animation, idle])


func _defeat_everyone(run: int, hud) -> void:
	var player = get_first_node_in_group("npc_player")
	_expect(player != null, "run %d: no player" % run)
	for enemy in get_nodes_in_group("npc_enemy"):
		enemy.take_damage(enemy.hp, player)
	await _settle()
	_expect(hud.quest_label.text == hud.t("done"), "run %d: quest after kills is '%s'" % [run, hud.quest_label.text])
	if player:
		player.take_damage(player.hp)
	await _settle()
	_expect(hud.toast_label.visible and hud.toast_label.text == hud.t("defeated"), "run %d: no defeat toast" % run)


func _run() -> void:
	change_scene_to_file(MAIN)
	await _settle()
	for run in range(1, RUNS + 1):
		var hud = _single_hud(run)
		if hud == null:
			break
		_check_fresh(run, hud)
		_check_clip_map(run)
		await _defeat_everyone(run, hud)
		if run < RUNS:
			reload_current_scene()
			await _settle()
	if failures.is_empty():
		print("NPC HUD smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("NPC HUD smoke: ", failure)
	quit(1)
