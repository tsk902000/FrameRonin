@tool
extends RefCounted
## Plant parts of the SpriteBook vegetation, as the web export writes them (vegetationGodot.ts): chunk names, the
## height of each procedural mesh above the ground, trunk and rock collision data, and the procedural meshes and
## detail-level distances used for a vegetation chunk the exported scene does not have yet.

## Height of each procedural part's origin above the ground, in units of its vertical size.
const OFFSETS := {"conifer": 2.9, "broadleaf": 3.2, "trunk": 1.0, "shrub": 0.4, "rock": 0.15, "flower": 0.2}
const RANGE_MARGIN := 8.0
## Level 0 and lower detail levels of each procedural part: [type, radius or bottom radius, top radius, height,
## radial segments, rings] per level (type "cone" or "sphere").
const SHAPES := {
	"conifer": [["cone", 1.3, 0.0, 4.2, 7, 1], ["cone", 1.3, 0.0, 4.2, 4, 1], ["cone", 1.3, 0.0, 4.2, 3, 1]],
	"broadleaf": [["sphere", 1.6, 0.0, 2.8, 8, 4], ["sphere", 1.6, 0.0, 2.8, 5, 2], ["sphere", 1.6, 0.0, 2.8, 4, 1]],
	"trunk": [["cone", 0.22, 0.14, 2.0, 5, 1], ["cone", 0.22, 0.14, 2.0, 3, 1]],
	"shrub": [["sphere", 0.8, 0.0, 1.0, 6, 3]],
	"rock": [["sphere", 0.7, 0.0, 0.8, 5, 2]],
	"flower": [["sphere", 0.3, 0.0, 0.42, 6, 3]],
}

static var _material: StandardMaterial3D


static func offset(part: String) -> float:
	return OFFSETS.get(part, 0.0)


static func chunks(span: float) -> int:
	return mini(6, maxi(1, roundi(span / 64.0)))


## "_cx_cz" suffix of the chunk holding local (x, z) on a map `span` metres wide.
static func chunk_name(x: float, z: float, span: float) -> String:
	var count := chunks(span)
	var cx := clampi(floori((x / span + 0.5) * count), 0, count - 1)
	var cz := clampi(floori((z / span + 0.5) * count), 0, count - 1)
	return "_%d_%d" % [cx, cz]


## A node showing `part` (the first by name), whose look a new chunk copies; null when there is none.
static func template(nodes: Dictionary, part: String) -> MultiMeshInstance3D:
	var names := nodes.keys()
	names.sort()
	for node_name: String in names:
		var node: MultiMeshInstance3D = nodes[node_name]
		if str(node.get_meta("kind", "")) == part:
			return node
	return null


## Trunk and rock collision of one instance (x, y, z, radius, height; height 0 is a sphere), as the export writes it.
static func collider(part: String, asset: bool, floats: PackedFloat32Array, ground: Vector3) -> PackedFloat32Array:
	var size := Vector2(floats[0], floats[8]).length()
	if part == "rock":
		return PackedFloat32Array([ground.x, ground.y + 0.15 * size, ground.z, 0.5 * size, 0.0])
	var tall := floats[5] if part == "trunk" else size * (0.5 if part == "conifer" else 1.0)
	if part == "trunk" or (asset and (part == "conifer" or part == "broadleaf")):
		return PackedFloat32Array([ground.x, ground.y + tall, ground.z, 0.25 * size, 2.0 * tall])
	return PackedFloat32Array()


## End distance of each detail level of a part (the web vegetationRanges).
static func ranges(part: String, span: float) -> PackedFloat32Array:
	var tree := PackedFloat32Array([maxf(50.0, span * 0.15), maxf(120.0, span * 0.5), maxf(300.0, span * 2.5)])
	if part == "conifer" or part == "broadleaf":
		return tree
	if part == "trunk":
		return tree.slice(0, 2)
	return PackedFloat32Array([maxf(40.0, span * 0.3) if part == "flower" else maxf(60.0, span * 0.5)])


static func _mesh(spec: Array) -> PrimitiveMesh:
	if _material == null:
		_material = StandardMaterial3D.new()
		_material.vertex_color_use_as_albedo = true
		_material.roughness = 0.9
	var mesh: PrimitiveMesh
	if spec[0] == "cone":
		var cone := CylinderMesh.new()
		cone.bottom_radius = spec[1]
		cone.top_radius = spec[2]
		cone.height = spec[3]
		cone.radial_segments = spec[4]
		cone.rings = spec[5]
		mesh = cone
	else:
		var sphere := SphereMesh.new()
		sphere.radius = spec[1]
		sphere.height = spec[3]
		sphere.radial_segments = spec[4]
		sphere.rings = spec[5]
		mesh = sphere
	mesh.material = _material
	return mesh


## A new chunk node `node_name` for `part` under the vegetation node: a copy of the part's template (asset meshes,
## sprites and detail levels included) or, without one, the procedural part with its detail levels.
static func create(vegetation: Node3D, node_name: String, part: String, nodes: Dictionary, span: float) -> MultiMeshInstance3D:
	var source := template(nodes, part)
	var node: MultiMeshInstance3D = source.duplicate() if source != null else _procedural(part, span)
	for child in node.get_children(true):
		node.remove_child(child)
		child.free()
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = source.multimesh.mesh if source != null else node.multimesh.mesh
	node.multimesh = multimesh
	node.remove_meta(&"colliders")
	node.name = node_name
	node.transform = Transform3D.IDENTITY
	vegetation.add_child(node)
	if vegetation.owner != null:
		node.owner = vegetation.owner
	return node


static func _procedural(part: String, span: float) -> MultiMeshInstance3D:
	var specs: Array = SHAPES[part]
	var levels := ranges(part, span)
	var node := MultiMeshInstance3D.new()
	node.multimesh = MultiMesh.new()
	node.multimesh.mesh = _mesh(specs[0])
	node.visibility_range_end = levels[0]
	node.visibility_range_end_margin = RANGE_MARGIN
	node.set_meta("kind", part)
	if specs.size() > 1:
		var lower: Array = []
		for k in range(1, specs.size()):
			lower.append(_mesh(specs[k]))
		node.set_meta("lod_ranges", levels)
		node.set_meta("lod_meshes", lower)
		node.set_meta("far_shadows", true)
	return node
