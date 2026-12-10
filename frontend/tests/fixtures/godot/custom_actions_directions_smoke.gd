extends SceneTree

## Drives the keyboard demos that custom-actions-directions.spec.ts exports. One sheet holds idle and walk drawn in
## five views (down, left, up, down-left, up-left), a run drawn only to the left and a left-facing skill; the other is
## a plain sheet with no three-quarter rows. Checks which row plays for each heading, that the right-hand ones are
## mirrored, what a missing row falls back to, and which way a skill faces.

const KEYS := ["move_up", "move_left", "move_down", "move_right", "sprint"]

var failures := 0
var controls: Node2D


func check(ok: bool, what: String) -> void:
	if not ok:
		failures += 1
		print("FAIL ", what)


## Holds exactly these keys for a number of physics frames.
func hold(keys: Array, frames: int = 4) -> void:
	for key in KEYS:
		if key in keys:
			Input.action_press(key)
		else:
			Input.action_release(key)
	for i in frames:
		await physics_frame


## The row on screen, with "mirrored" after it when it is drawn turned over.
func showing() -> String:
	var character = controls.characters["Skills"]
	return "%s%s" % [character.current_action(), " mirrored" if character.scale.x < 0.0 else ""]


func expect_showing(keys: Array, want: String) -> void:
	await hold(keys)
	check(showing() == want, "%s shows %s, expected %s" % [keys, showing(), want])


## Plays the first skill from where the character stands and says how it is shown; the skill is then cut short.
func skill() -> String:
	controls._play_skill(0)
	var shown := showing()
	controls.busy = 0.0
	return shown


func _initialize() -> void:
	controls = load("res://controls.tscn").instantiate()
	root.add_child(controls)
	await hold([])
	check(showing() == "idle_down", "starts on %s, expected idle_down" % showing())
	if controls.Data.LOCOMOTION.has("walk_down_left"):
		await eight_ways()
	else:
		await four_ways()
	await hold([])
	print("Directions smoke: %s" % ("OK" if failures == 0 else "%d failure(s)" % failures))
	quit(0 if failures == 0 else 1)


## A sheet with no three-quarter rows, no run and nothing facing up.
func four_ways() -> void:
	await expect_showing(["move_down"], "walk_down")
	await expect_showing(["move_left"], "walk_left")
	await expect_showing(["move_right"], "walk_left mirrored")
	# No row faces up: the walk facing down stands in, never turned over.
	await expect_showing(["move_up"], "walk_down")
	# Diagonal keys borrow the sideways row.
	await expect_showing(["move_left", "move_down"], "walk_left")
	await expect_showing(["move_right", "move_down"], "walk_left mirrored")
	await expect_showing([], "idle_down")
	# A run the sheet lacks is walked.
	await expect_showing(["move_left", "sprint"], "walk_left")

	# A skill drawn facing left is turned over when the character was last shown heading right.
	await hold(["move_left"])
	await hold([])
	check(skill() == "sword_ready", "a skill after heading left shows %s, expected sword_ready" % skill())
	await hold(["move_right"])
	await hold([])
	check(skill() == "sword_ready mirrored", "a skill after heading right shows %s, expected sword_ready mirrored" % skill())
	# Letting go of right before down ends heading straight down: with no three-quarter row to show, the diagonal
	# that was pressed says nothing about which way the skill faces.
	await hold(["move_right", "move_down"])
	await hold(["move_down"], 2)
	await hold([])
	check(showing() == "idle_down", "right and down let go one after the other rests on %s, expected idle_down" % showing())
	check(skill() == "sword_ready", "a skill after ending straight down shows %s, expected sword_ready" % skill())


## A sheet with idle and walk in all five views, a run drawn only to the left, and a left-facing skill.
func eight_ways() -> void:
	# The four straight headings, as before.
	await expect_showing(["move_down"], "walk_down")
	await expect_showing(["move_left"], "walk_left")
	await expect_showing(["move_right"], "walk_left mirrored")
	await expect_showing(["move_up"], "walk_up")
	# The four diagonal headings play the three-quarter rows.
	await expect_showing(["move_left", "move_down"], "walk_down_left")
	await expect_showing(["move_right", "move_down"], "walk_down_left mirrored")
	await expect_showing(["move_left", "move_up"], "max_2_walk_up_left")
	await expect_showing(["move_right", "move_up"], "max_2_walk_up_left mirrored")

	# Standing still keeps the heading, diagonal ones included.
	await expect_showing([], "idle_up_left mirrored")
	await expect_showing(["move_left", "move_down"], "walk_down_left")
	await expect_showing([], "idle_down_left")
	# Two keys are never let go in the same frame: a moment on one key does not turn the character before it stops.
	await hold(["move_right", "move_down"])
	await hold(["move_right"], 2)
	await expect_showing([], "idle_down_left mirrored")
	# Staying on that one key does turn it.
	await hold(["move_right", "move_down"])
	await hold(["move_right"], 12)
	check(showing() == "walk_left mirrored", "a diagonal followed by one key shows %s, expected walk_left mirrored" % showing())
	await expect_showing([], "idle_left mirrored")
	# While it is still held, the diagonal row keeps playing over one of its own two keys.
	await hold(["move_left", "move_up"])
	await hold(["move_left"], 2)
	check(showing() == "max_2_walk_up_left", "a moment on one of a diagonal's keys shows %s, expected max_2_walk_up_left" % showing())
	# A key that turns the character away from the diagonal does so at once.
	await hold(["move_left", "move_up"])
	await hold(["move_down"], 2)
	check(showing() == "walk_down", "a key away from the diagonal shows %s, expected walk_down" % showing())
	# After a rest, one key turns the character at once.
	await hold(["move_left", "move_up"])
	await hold([])
	await hold(["move_down"], 2)
	check(showing() == "walk_down", "one key after a diagonal rest shows %s, expected walk_down" % showing())

	# A run drawn only to the left: a diagonal run uses it, turned over for the right-hand side.
	await expect_showing(["move_left", "move_down", "sprint"], "run_left")
	await expect_showing(["move_right", "move_up", "sprint"], "run_left mirrored")
	# Running a way no run row serves is walked, not shown standing still.
	await expect_showing(["move_down", "sprint"], "walk_down")
	await expect_showing(["move_up", "sprint"], "walk_up")

	# A skill drawn facing left faces the way the character is shown facing, a diagonal rest included: here right is
	# let go before down, so the last key alone says "down" while the character rests facing down-right.
	await hold(["move_right", "move_down"])
	await hold(["move_down"], 2)
	await expect_showing([], "idle_down_left mirrored")
	check(skill() == "sword_ready mirrored", "a skill from a down-right rest shows %s, expected sword_ready mirrored" % skill())
	await hold(["move_left", "move_up"])
	await hold([])
	check(skill() == "sword_ready", "a skill from an up-left rest shows %s, expected sword_ready" % skill())
	await hold(["move_down"])
	await hold([])
	check(skill() == "sword_ready", "a skill from a rest facing down shows %s, expected sword_ready" % skill())
