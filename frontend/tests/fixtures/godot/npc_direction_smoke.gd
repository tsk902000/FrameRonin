extends SceneTree
## Headless check of a directional NPC registered from Action Pack or Perfect Eight Directions
## (driven by tests/e2e/npc-directional-register.spec.ts).
## Run: godot --headless --path <project> --script res://npc_direction_smoke.gd
## res://direction_expect.json lists checks, each naming an NPC with [planar x, planar z, clip, mirrored] cases
## that the browser preview computed; moving the NPC that way must play the same clip with the same mirroring.
## (A single {npc, cases} object is read as one check.)

const MAIN := "res://main.tscn"
const EXPECT := "res://direction_expect.json"
const SETTLE_SECONDS := 0.6
const STEP_SECONDS := 0.25

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _find(id: String):
	for node in get_nodes_in_group("npc"):
		if str(node.npc_id) == id:
			return node
	return null


func _check_cases(npc, cases: Array) -> void:
	for item: Array in cases:
		npc.move_planar(Vector2(float(item[0]), float(item[1])))
		await create_timer(STEP_SECONDS).timeout
		_expect(String(npc.sprite.animation) == str(item[2]) and npc.sprite.flip_h == bool(item[3]),
			"moving (%s, %s) plays %s (flip %s), expected %s (flip %s)" % [item[0], item[1], npc.sprite.animation, str(npc.sprite.flip_h), item[2], str(item[3])])
	npc.move_planar(Vector2.ZERO)


func _check(check: Dictionary) -> void:
	var npc = _find(str(check["npc"]))
	_expect(npc != null, "no NPC %s in the scene" % check["npc"])
	if npc != null:
		_expect(npc.direction_clips.size() > 0, "%s has no directional clips" % check["npc"])
		await _check_cases(npc, check["cases"])


func _run() -> void:
	var expect: Variant = JSON.parse_string(FileAccess.get_file_as_string(EXPECT))
	_expect(typeof(expect) == TYPE_DICTIONARY, "no expectations in " + EXPECT)
	if typeof(expect) == TYPE_DICTIONARY:
		change_scene_to_file(MAIN)
		await create_timer(SETTLE_SECONDS).timeout
		var checks: Array = expect["checks"] if expect.has("checks") else [expect]
		_expect(not checks.is_empty(), "no checks in " + EXPECT)
		for check: Dictionary in checks:
			await _check(check)
	if failures.is_empty():
		print("NPC direction smoke: OK")
		quit(0)
		return
	for failure in failures:
		printerr("NPC direction smoke: ", failure)
	quit(1)
