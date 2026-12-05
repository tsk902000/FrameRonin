@tool
extends RefCounted
## Turns building parts into Godot nodes the way the web Building Generator export writes them: one MeshInstance3D
## per part (BoxMesh, PrismMesh, CylinderMesh, hemisphere SphereMesh or an ArrayMesh for curved eaves), one
## CollisionShape3D per solid part and an OmniLight3D per lamp (or one over the front door).

const GENERATED_META := "_frameronin_generated"
const GLOW_ENERGY := 2.5
const DOOR_LAMP_RISE := 0.35
const DOOR_LAMP_OUT := 0.7
const LANTERN_DROP := 0.3
const LIGHT_COLOR := Color(1.0, 0.72, 0.45)
const SQRT2 := 1.4142135623730951

static var _door := RegEx.create_from_string("Door(Frame)?(_\\d+)?$")
static var _lamp := RegEx.create_from_string("Lantern|Lamp")


static func _f(part: Dictionary, key: String, fallback: float) -> float:
	return float(part.get(key, fallback))


## Godot's YXZ Euler rotation of a part.
static func rotation(part: Dictionary) -> Basis:
	return Basis.from_euler(Vector3(_f(part, "rx", 0.0), _f(part, "ry", 0.0), _f(part, "rz", 0.0)), EULER_ORDER_YXZ)


## Transform from the mesh resource's space into building space (cylinders and domes are unit meshes scaled to size).
static func part_transform(part: Dictionary) -> Transform3D:
	var rot := rotation(part)
	var centre := Vector3(part["x"], part["y"], part["z"])
	match str(part.get("shape", "box")):
		"cylinder":
			var square := int(part.get("segments", 8)) == 4
			var scale := Vector3(part["w"] / SQRT2, 1.0, part["d"] / SQRT2) if square else Vector3(part["w"] / 2.0, 1.0, part["d"] / 2.0)
			return Transform3D(rot * Basis.from_scale(scale) * Basis(Vector3.UP, PI / 4.0 if square else 0.0), centre)
		"dome":
			var down := rot * Vector3(0.0, -_f(part, "h", 0.0) / 2.0, 0.0)
			return Transform3D(rot * Basis.from_scale(Vector3(part["w"] / 2.0, part["h"], part["d"] / 2.0)), centre + down)
	return Transform3D(rot, centre)


static func _mesh(part: Dictionary, material: Material) -> Mesh:
	match str(part.get("shape", "box")):
		"prism":
			var prism := PrismMesh.new()
			prism.size = Vector3(part["w"], part["h"], part["d"])
			prism.left_to_right = _f(part, "apex", 0.5)
			prism.material = material
			return prism
		"cylinder":
			var cylinder := CylinderMesh.new()
			cylinder.top_radius = _f(part, "top", 1.0)
			cylinder.bottom_radius = 1.0
			cylinder.height = part["h"]
			cylinder.radial_segments = int(part.get("segments", 8))
			cylinder.rings = 0
			cylinder.material = material
			return cylinder
		"dome":
			var dome := SphereMesh.new()
			dome.radius = 1.0
			dome.height = 1.0
			dome.radial_segments = int(part.get("segments", 10))
			dome.rings = 6
			dome.is_hemisphere = true
			dome.material = material
			return dome
		"mesh":
			return _array_mesh(part["mesh"], material)
	var box := BoxMesh.new()
	box.size = Vector3(part["w"], part["h"], part["d"])
	box.material = material
	return box


## Triangle mesh of a curved eave; the part winds counter-clockwise, Godot's front faces are clockwise.
static func _array_mesh(data: Dictionary, material: Material) -> ArrayMesh:
	var positions: Array = data["positions"]
	var normals: Array = data["normals"]
	var triangles: Array = data["triangles"]
	var vertices := PackedVector3Array()
	var vertex_normals := PackedVector3Array()
	for i in range(0, positions.size(), 3):
		vertices.append(Vector3(positions[i], positions[i + 1], positions[i + 2]))
		vertex_normals.append(Vector3(normals[i], normals[i + 1], normals[i + 2]))
	var indices := PackedInt32Array()
	for t in range(0, triangles.size(), 3):
		indices.append_array([triangles[t], triangles[t + 2], triangles[t + 1]])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = vertex_normals
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.surface_set_material(0, material)
	return mesh


static func _material(part: Dictionary, options: Dictionary, cache: Dictionary) -> StandardMaterial3D:
	var glow: bool = options.get("glow", false) and part.get("role", "") == "glow"
	var wall: bool = options.get("wall_texture") != null and part.get("role", "") == "wall"
	var key := "%s|%s|%s" % [part["color"], glow, wall]
	if cache.has(key):
		return cache[key]
	var material := StandardMaterial3D.new()
	material.albedo_color = Color.html(part["color"])
	if wall:
		material.albedo_texture = options["wall_texture"]
		material.uv1_triplanar = true
		material.uv1_scale = Vector3(0.35, 0.35, 0.35)
	if glow:
		material.emission_enabled = true
		material.emission = Color.html(part["color"])
		material.emission_energy_multiplier = GLOW_ENERGY if options.get("night", false) else 0.0
	cache[key] = material
	return material


static func _shape(part: Dictionary) -> Shape3D:
	if str(part.get("shape", "box")) == "cylinder":
		var cylinder := CylinderShape3D.new()
		cylinder.radius = minf(part["w"], part["d"]) / 2.0
		cylinder.height = part["h"]
		return cylinder
	var box := BoxShape3D.new()
	box.size = Vector3(part["w"], part["h"], part["d"])
	return box


## Lamp positions in building space: every glowing lantern or lamp, or else a point over the front-most door.
static func lamp_points(parts: Array) -> Array[Vector3]:
	var points: Array[Vector3] = []
	for part: Dictionary in parts:
		if part.get("role", "") == "glow" and _lamp.search(str(part["name"])) != null:
			points.append(Vector3(part["x"], part["y"] - LANTERN_DROP, part["z"]))
	if not points.is_empty():
		return points
	var door: Dictionary = {}
	for part: Dictionary in parts:
		if _door.search(str(part["name"])) != null and part.get("role", "") != "glow" and (door.is_empty() or part["z"] > door["z"]):
			door = part
	if not door.is_empty():
		var out := 1.0 if door["z"] >= 0.0 else -1.0
		points.append(Vector3(door["x"], door["y"] + door["h"] / 2.0 + DOOR_LAMP_RISE, door["z"] + out * DOOR_LAMP_OUT))
	return points


static func _add(parent: Node3D, child: Node3D) -> void:
	child.set_meta(GENERATED_META, true)
	parent.add_child(child)


## Adds the nodes of `parts` under `parent`. Options: night, glow (emissive glow parts that can switch), wall_texture,
## collision, lamps, max_lamps. Returns the counts and the glow materials.
static func build(parent: Node3D, parts: Array, options: Dictionary) -> Dictionary:
	var cache := {}
	var shapes := 0
	for part: Dictionary in parts:
		var instance := MeshInstance3D.new()
		instance.name = part["name"]
		instance.transform = part_transform(part)
		instance.mesh = _mesh(part, _material(part, options, cache))
		_add(parent, instance)
		var shape_kind := str(part.get("shape", "box"))
		if options.get("collision", true) and part.get("solid", false) and shape_kind != "prism" and shape_kind != "dome":
			var collision := CollisionShape3D.new()
			collision.name = str(part["name"]) + "Collision"
			collision.transform = Transform3D(rotation(part), Vector3(part["x"], part["y"], part["z"]))
			collision.shape = _shape(part)
			_add(parent, collision)
			shapes += 1
	var lights := 0
	if options.get("lamps", true) and options.get("glow", false):
		for point in lamp_points(parts).slice(0, int(options.get("max_lamps", 8))):
			var light := OmniLight3D.new()
			light.name = "Lamp%d" % (lights + 1)
			light.position = point
			light.light_color = LIGHT_COLOR
			light.light_energy = 1.4
			light.omni_range = 6.0
			light.visible = options.get("night", false)
			_add(parent, light)
			lights += 1
	var glow: Array[StandardMaterial3D] = []
	for material: StandardMaterial3D in cache.values():
		if material.emission_enabled:
			glow.append(material)
	return {"meshes": parts.size(), "shapes": shapes, "lights": lights, "glow": glow}


## Removes every node build() added under `parent`.
static func clear(parent: Node) -> void:
	for child in parent.get_children():
		if child.has_meta(GENERATED_META):
			parent.remove_child(child)
			child.free()
