extends Node3D

const ROLES := ["hero", "companion", "rival", "merchant"]
const COLORS := [Color("#3d7770"), Color("#b68150"), Color("#7d465c"), Color("#586891")]
var actors: Dictionary = {}
var people: Dictionary
var phrases: Dictionary
var home: Vector3
var coins := 2
var tea := 0
var recruited := false
var duel_won := false
var interaction_requested := false

func _ready() -> void:
	var recipe: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://wuxia.json"))
	people = recipe["actors"]
	phrases = recipe["playText"]
	home = $World/Sites/Site1.global_position
	var offsets := [Vector3(0, 1, 4), Vector3(2.5, 1, 5), Vector3(-4, 1, 2), Vector3(4.5, 1, 0)]
	for i in range(ROLES.size()):
		var role: String = ROLES[i]
		var actor := CharacterBody3D.new()
		actor.name = role.capitalize()
		add_child(actor)
		actor.global_position = home + offsets[i]
		var collider := CollisionShape3D.new()
		var capsule := CapsuleShape3D.new()
		capsule.height = 1.7
		capsule.radius = 0.35
		collider.shape = capsule
		collider.position.y = 0.85
		actor.add_child(collider)
		var art_path := "res://actors/" + role + ".png"
		if ResourceLoader.exists(art_path):
			var sprite := Sprite3D.new()
			sprite.texture = load(art_path)
			sprite.pixel_size = 1.9 / maxf(1, sprite.texture.get_height())
			sprite.billboard = BaseMaterial3D.BILLBOARD_FIXED_Y
			sprite.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
			sprite.position.y = 0.95
			actor.add_child(sprite)
		else:
			var figure := MeshInstance3D.new()
			var shape := CapsuleMesh.new()
			shape.radius = 0.35
			shape.height = 1.7
			var material := StandardMaterial3D.new()
			material.albedo_color = COLORS[i]
			shape.material = material
			figure.mesh = shape
			figure.position.y = 0.85
			actor.add_child(figure)
		var label := Label3D.new()
		label.text = people[role]["name"]
		label.position.y = 2.1
		label.font_size = 27
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		actor.add_child(label)
		actors[role] = actor
	$HUD/Message.text = people["hero"]["line"]
	update_hud()
	follow_camera()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_E:
		interaction_requested = true

func _physics_process(delta: float) -> void:
	var hero: CharacterBody3D = actors["hero"]
	var direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	direction.x += int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A))
	direction.y += int(Input.is_physical_key_pressed(KEY_S)) - int(Input.is_physical_key_pressed(KEY_W))
	direction = direction.limit_length()
	var speed := 7.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 4.0
	move_actor(hero, Vector3(direction.x, 0, direction.y) * speed, delta)
	for role in ["companion", "rival", "merchant"]:
		var actor: CharacterBody3D = actors[role]
		var toward := hero.global_position - actor.global_position
		toward.y = 0
		var motion := Vector3.ZERO
		if role == "companion" and recruited and toward.length() > 1.8:
			motion = toward.normalized() * speed
		move_actor(actor, motion, delta)
	if hero.global_position.y < -12:
		hero.global_position = home + Vector3(0, 1, 4)
		hero.velocity = Vector3.ZERO
	if interaction_requested:
		interaction_requested = false
		var closest := ""
		var radius := 3.4
		for role in ["merchant", "rival", "companion"]:
			var person: CharacterBody3D = actors[role]
			var distance := hero.global_position.distance_to(person.global_position)
			if distance < radius:
				radius = distance
				closest = role
		if closest != "":
			interact(closest)
	follow_camera()

func move_actor(actor: CharacterBody3D, motion: Vector3, delta: float) -> void:
	actor.velocity.x = motion.x
	actor.velocity.z = motion.z
	if not actor.is_on_floor():
		actor.velocity.y -= 18.0 * delta
	actor.move_and_slide()

func interact(role: String) -> void:
	var text: String = people[role]["line"]
	if role == "companion" and not recruited:
		recruited = true
		text += "  " + str(phrases["join"])
	if role == "merchant":
		if coins > 0:
			coins -= 1
			tea += 1
			text += "  " + str(phrases["trade"])
		else:
			text += "  " + str(phrases["empty"])
	if role == "rival" and not duel_won:
		if recruited:
			duel_won = true
			coins += 2
			text += "  " + str(phrases["won"])
		else:
			text += "  " + str(phrases["partner"])
	$HUD/Message.text = people[role]["name"] + "  " + text
	update_hud()

func update_hud() -> void:
	$HUD/Controls.text = "%s   %s %d   %s %d" % [phrases["controls"], phrases["coins"], coins, phrases["tea"], tea]

func follow_camera() -> void:
	var hero: CharacterBody3D = actors["hero"]
	var target := hero.global_position + Vector3(0, 1, 0)
	$Camera.global_position = target + Vector3(0, 11, 13)
	$Camera.look_at(target, Vector3.UP)
