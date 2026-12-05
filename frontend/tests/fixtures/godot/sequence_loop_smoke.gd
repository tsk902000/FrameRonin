extends SceneTree
## Headless smoke test for a FrameRonin Free Sequence Godot example.
## Run: godot --headless --path <project> --script res://sequence_loop_smoke.gd
## Checks that the scene loads, the player builds the same playlist as sequence.json
## (intro, loop range repeated, remaining frames) and that playback advances frames.

const MAIN := "res://main.tscn"

var failures := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _expected_playlist() -> Array:
	var text := FileAccess.get_file_as_string("res://sequence.json")
	var data = JSON.parse_string(text)
	_expect(data is Dictionary, "sequence.json is not a dictionary")
	if not data is Dictionary:
		return []
	var playlist: Array = []
	for value in data.get("playlist", []):
		playlist.append(int(value))
	return playlist


func _run() -> void:
	var scene: PackedScene = load(MAIN)
	_expect(scene != null, "main.tscn did not load")
	if scene == null:
		_finish()
		return
	change_scene_to_packed(scene)
	await process_frame
	await process_frame
	var player := current_scene.get_node_or_null("Player") as AnimatedSprite2D
	_expect(player != null, "Player node missing")
	if player != null:
		var expected := _expected_playlist()
		var actual: Array = Array(player.playlist)
		_expect(actual == expected, "playlist %s != %s" % [str(actual), str(expected)])
		_expect(player.sprite_frames.get_frame_count("sequence") == player.DELAYS_MS.size(), "SpriteFrames frame count differs from DELAYS_MS")
		var seen := {player.frame: true}
		for _step in 40:
			await create_timer(0.05).timeout
			seen[player.frame] = true
		_expect(seen.size() > 1, "playback did not advance (frames seen: %s)" % str(seen.keys()))
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("Sequence loop smoke: OK")
		quit(0)
	else:
		for failure in failures:
			printerr("FAIL: " + failure)
		quit(1)
