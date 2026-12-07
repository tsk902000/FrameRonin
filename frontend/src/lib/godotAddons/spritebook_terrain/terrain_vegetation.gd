@tool
extends RefCounted
## Keeps the exported Vegetation node of a SpriteBook terrain in step with its plant list. The node holds chunked
## MultiMeshInstance3D children per part ("Conifer_0_1", "Trunk_0_1", ...; metadata/kind names the part).
## - rebuild(): the whole vegetation from the list (an instance shown at a plant's place keeps its look; new plants get
##   the export's tint and size). Only for vegetation the export made from the list (metadata/spritebook_plant_list).
## - add() / remove() / apply_diff(): strokes, undo and redo change only the instances of the plants that changed, so
##   instances the list does not know about are left alone.
## - reground(): instances in a changed area move with the ground under them.
## Trunk and rock collision data (metadata/colliders) and vegetation.gd's detail levels follow every change.

const TerrainFile := preload("terrain_file.gd")
const TerrainPlants := preload("terrain_plants.gd")
const TerrainGround := preload("terrain_ground.gd")
const Parts := preload("terrain_plant_parts.gd")
## Metadata of a Vegetation node whose instances the export made from terrain.project.json's plant list.
const FROM_LIST_META := "spritebook_plant_list"
const LEVEL_META := "spritebook_level"
const STRIDE := 5
const MIN_LIFT := 0.0001

## Floats of instances removed by strokes, by exact plant key, so undoing an erase gives the plants their look back.
var _removed := {}
## Asset size of each part with an imported GLB, learned from shown instances (else metadata/asset_size).
var _asset_sizes := {}
## Grid bounds of each part node's instances, by node instance id: [instance count, Rect2].
var _bounds := {}


## True when the export made `vegetation`'s instances from the plant list (so rebuilding it from the list is safe).
static func from_list(vegetation: Node) -> bool:
	return vegetation != null and vegetation.get_meta(FROM_LIST_META, false) == true


static func has_instances(vegetation: Node) -> bool:
	for node in part_nodes(vegetation):
		if node.multimesh.instance_count > 0:
			return true
	return false


static func part_nodes(vegetation: Node) -> Array[MultiMeshInstance3D]:
	var out: Array[MultiMeshInstance3D] = []
	if vegetation == null:
		return out
	for child in vegetation.get_children():
		if child is MultiMeshInstance3D and child.has_meta("kind") and (child as MultiMeshInstance3D).multimesh != null:
			out.append(child)
	return out


static func _nodes(vegetation: Node) -> Dictionary:
	var out := {}
	for node in part_nodes(vegetation):
		out[str(node.name)] = node
	return out


static func _stride(multimesh: MultiMesh) -> int:
	return 12 + (4 if multimesh.use_colors else 0) + (4 if multimesh.use_custom_data else 0)


static func _key(plants: PackedFloat64Array, k: int, part: String) -> String:
	return "%d|%d|%d|%s" % [int(plants[k]), roundi(plants[k + 1] * 100000.0), roundi(plants[k + 2] * 100000.0), part]


## How close an instance must sit to a plant's place to be that plant's (saved rounding of both, in metres).
static func _tolerance(span: float) -> float:
	return 0.002 + span * 0.00002


# ---------- what a plant shows ----------

## The parts a plant of `kind` shows: its own, plus a trunk for a procedural tree.
static func _parts(kind: int, templates: Dictionary) -> PackedStringArray:
	var part := TerrainFile.PLANT_KINDS[kind]
	var template: MultiMeshInstance3D = templates.get(part)
	var asset := template != null and TerrainPlants.is_asset_node(template)
	return PackedStringArray([part, "trunk"]) if kind <= 1 and not asset else PackedStringArray([part])


static func _templates(nodes: Dictionary) -> Dictionary:
	var out := {}
	for part: String in Parts.OFFSETS:
		out[part] = Parts.template(nodes, part)
	return out


## Instance values of a new plant: rotation about Y, size (times the trunk height factor or the asset size) and tint.
func _new_floats(part: String, plants: PackedFloat64Array, k: int, template: MultiMeshInstance3D) -> PackedFloat32Array:
	var kind := int(plants[k])
	var asset := template != null and TerrainPlants.is_asset_node(template)
	var size := plants[k + 3]
	if asset and template.has_meta("asset"):
		size *= float(_asset_sizes.get(part, template.get_meta("asset_size", 1.0)))
	var tall := size * (0.5 if part == "trunk" and kind == 0 else 1.0)
	var c := cos(plants[k + 4])
	var n := sin(plants[k + 4])
	var tint := Color.WHITE if asset else TerrainPlants.TRUNK_TINT if part == "trunk" else TerrainPlants.plant_tint(kind, floori(k / float(STRIDE)))
	return PackedFloat32Array([c * size, 0.0, n * size, 0.0, 0.0, tall, 0.0, 0.0, -n * size, 0.0, c * size, 0.0, tint.r, tint.g, tint.b, 1.0])


## One instance (the node's stride) of `floats` standing on the terrain-local ground point, and its collision data.
static func _row(node: MultiMeshInstance3D, from_terrain: Transform3D, floats: PackedFloat32Array, ground: Vector3) -> Array:
	var part := str(node.get_meta("kind"))
	var asset := TerrainPlants.is_asset_node(node)
	var at := from_terrain * ground
	var row := PackedFloat32Array()
	row.resize(_stride(node.multimesh))
	for v in 12:
		row[v] = floats[v]
	row[3] = at.x
	row[7] = at.y + (0.0 if asset else Parts.offset(part) * floats[5])
	row[11] = at.z
	if node.multimesh.use_colors:
		for v in 4:
			row[12 + v] = floats[12 + v]
	return [row, Parts.collider(part, asset, floats, at)]


static func _ground(terrain: Node3D, plants: PackedFloat64Array, k: int) -> Vector3:
	var span: float = terrain.span
	var x := (plants[k + 1] - 0.5) * span
	var z := (plants[k + 2] - 0.5) * span
	return Vector3(x, terrain.local_height(x, z), z)


static func _from_terrain(node: Node3D, terrain: Node3D) -> Transform3D:
	return node.global_transform.affine_inverse() * terrain.global_transform


# ---------- full rebuild ----------

## Replaces every part node's instances by the plant list (see the script description); returns the instances written.
func rebuild(terrain: Node3D, vegetation: Node3D, plants: PackedFloat64Array) -> int:
	if vegetation == null or not terrain.is_inside_tree():
		return 0
	var nodes := _nodes(vegetation)
	var templates := _templates(nodes)
	var shown := _index(terrain, nodes)
	var groups := {}
	for k in range(0, plants.size(), STRIDE):
		for part in _parts(int(plants[k]), templates):
			var ground := _ground(terrain, plants, k)
			var floats: Variant = _recall(shown, part, ground, terrain.span)
			if floats == null:
				floats = _new_floats(part, plants, k, templates.get(part))
			var node_name: String = part.capitalize() + Parts.chunk_name(ground.x, ground.z, terrain.span)
			if not groups.has(node_name):
				groups[node_name] = {"part": part, "items": []}
			(groups[node_name]["items"] as Array).append([floats, ground])
	var created := false
	for node_name: String in groups:
		if not nodes.has(node_name):
			nodes[node_name] = Parts.create(vegetation, node_name, groups[node_name]["part"], nodes, terrain.span)
			created = true
	var written := 0
	for node_name: String in nodes:
		written += _write(terrain, nodes[node_name], groups.get(node_name, {}).get("items", []))
	_refresh(vegetation, nodes.values(), true)
	return written


## Instances shown now, per part and coarse cell of their terrain-local place: [x, z, floats (transform and RGBA)].
func _index(terrain: Node3D, nodes: Dictionary) -> Dictionary:
	var out := {}
	var cell := maxf(0.05, _tolerance(terrain.span) * 2.0)
	for node: MultiMeshInstance3D in nodes.values():
		var part := str(node.get_meta("kind"))
		var stride := _stride(node.multimesh)
		var buffer := node.multimesh.buffer
		var to_terrain := _from_terrain(node, terrain).affine_inverse()
		for i in node.multimesh.instance_count:
			var at := i * stride
			var floats := buffer.slice(at, at + 12)
			floats.append_array(buffer.slice(at + 12, at + 16) if node.multimesh.use_colors else PackedFloat32Array([1, 1, 1, 1]))
			var local := to_terrain * Vector3(buffer[at + 3], buffer[at + 7], buffer[at + 11])
			var key := Vector2i(roundi(local.x / cell), roundi(local.z / cell))
			if not out.has(part):
				out[part] = {"cell": cell}
			var bucket: Array = out[part].get(key, [])
			bucket.append([local.x, local.z, floats])
			out[part][key] = bucket
	return out


## The shown instance of `part` at a plant's place (within the saved rounding), or null.
func _recall(shown: Dictionary, part: String, ground: Vector3, span: float) -> Variant:
	var cells: Dictionary = shown.get(part, {})
	if cells.is_empty():
		return null
	var cell: float = cells["cell"]
	var key := Vector2i(roundi(ground.x / cell), roundi(ground.z / cell))
	var limit := _tolerance(span)
	for dz in range(-1, 2):
		for dx in range(-1, 2):
			for entry: Array in cells.get(key + Vector2i(dx, dz), []):
				if absf(entry[0] - ground.x) <= limit and absf(entry[1] - ground.z) <= limit:
					return entry[2]
	return null


## Writes a part node's instances (each set on the ground, in the node's own space) and its collision data.
func _write(terrain: Node3D, node: MultiMeshInstance3D, items: Array) -> int:
	var from_terrain := _from_terrain(node, terrain)
	var stride := _stride(node.multimesh)
	var buffer := PackedFloat32Array()
	buffer.resize(items.size() * stride)
	var colliders := PackedFloat32Array()
	for i in items.size():
		var row: Array = _row(node, from_terrain, items[i][0], items[i][1])
		for v in stride:
			buffer[i * stride + v] = (row[0] as PackedFloat32Array)[v]
		colliders.append_array(row[1])
	_set_instances(node, buffer, items.size(), colliders)
	return items.size()


func _set_instances(node: MultiMeshInstance3D, buffer: PackedFloat32Array, count: int, colliders: PackedFloat32Array) -> void:
	node.multimesh.instance_count = 0
	node.multimesh.instance_count = count
	if count > 0:
		node.multimesh.buffer = buffer
	_bounds.erase(node.get_instance_id())
	if colliders.is_empty():
		node.remove_meta("colliders")
	else:
		node.set_meta("colliders", colliders)


# ---------- strokes, undo and redo ----------

## Shows the plants at `indices` (plant numbers in `plants`) on the vegetation node.
func add(terrain: Node3D, vegetation: Node3D, plants: PackedFloat64Array, indices: PackedInt32Array) -> void:
	if vegetation == null or indices.is_empty() or not terrain.is_inside_tree():
		return
	var nodes := _nodes(vegetation)
	var templates := _templates(nodes)
	var groups := {}
	for index in indices:
		var k := index * STRIDE
		for part in _parts(int(plants[k]), templates):
			var key := _key(plants, k, part)
			var floats: PackedFloat32Array = _removed.get(key, _new_floats(part, plants, k, templates.get(part)))
			_removed.erase(key)
			var ground := _ground(terrain, plants, k)
			var node_name: String = part.capitalize() + Parts.chunk_name(ground.x, ground.z, terrain.span)
			if not groups.has(node_name):
				groups[node_name] = {"part": part, "items": []}
			(groups[node_name]["items"] as Array).append([floats, ground])
	var created := false
	var changed: Array = []
	for node_name: String in groups:
		if not nodes.has(node_name):
			nodes[node_name] = Parts.create(vegetation, node_name, groups[node_name]["part"], nodes, terrain.span)
			created = true
		_append(terrain, nodes[node_name], groups[node_name]["items"])
		changed.append(nodes[node_name])
	_refresh(vegetation, changed, created)


func _append(terrain: Node3D, node: MultiMeshInstance3D, items: Array) -> void:
	var from_terrain := _from_terrain(node, terrain)
	var buffer := node.multimesh.buffer
	var count := node.multimesh.instance_count
	var colliders: PackedFloat32Array = (node.get_meta("colliders", PackedFloat32Array()) as PackedFloat32Array).duplicate()
	var aligned := colliders.size() == count * 5
	for item: Array in items:
		var row: Array = _row(node, from_terrain, item[0], item[1])
		buffer.append_array(row[0])
		if aligned:
			colliders.append_array(row[1])
	_set_instances(node, buffer, count + items.size(), colliders)


## Takes the instances of the plants in `removed` (plant records) off the vegetation node, one per part each.
func remove(terrain: Node3D, vegetation: Node3D, removed: PackedFloat64Array) -> void:
	if vegetation == null or removed.is_empty():
		return
	var nodes := _nodes(vegetation)
	var templates := _templates(nodes)
	var wanted := {}
	for k in range(0, removed.size(), STRIDE):
		for part in _parts(int(removed[k]), templates):
			if not wanted.has(part):
				wanted[part] = []
			(wanted[part] as Array).append([_ground(terrain, removed, k), _key(removed, k, part)])
	var changed: Array = []
	for node: MultiMeshInstance3D in nodes.values():
		var part := str(node.get_meta("kind"))
		if wanted.has(part) and _drop(terrain, node, wanted[part]):
			changed.append(node)
	_refresh(vegetation, changed, false)


## Drops the instances of `node` standing at the wanted places (each place once); true when any was dropped.
func _drop(terrain: Node3D, node: MultiMeshInstance3D, wanted: Array) -> bool:
	var stride := _stride(node.multimesh)
	var buffer := node.multimesh.buffer
	var count := node.multimesh.instance_count
	var colliders: PackedFloat32Array = node.get_meta("colliders", PackedFloat32Array())
	var aligned := colliders.size() == count * 5
	var to_terrain := _from_terrain(node, terrain).affine_inverse()
	var limit := _tolerance(terrain.span)
	var kept := PackedFloat32Array()
	var kept_colliders := PackedFloat32Array()
	for i in count:
		var at := i * stride
		var local := to_terrain * Vector3(buffer[at + 3], buffer[at + 7], buffer[at + 11])
		var match_index := _match(wanted, local, limit)
		if match_index >= 0:
			var floats := buffer.slice(at, at + 12)
			floats.append_array(buffer.slice(at + 12, at + 16) if node.multimesh.use_colors else PackedFloat32Array([1, 1, 1, 1]))
			_removed[wanted[match_index][1]] = floats
			wanted.remove_at(match_index)
			continue
		kept.append_array(buffer.slice(at, at + stride))
		if aligned:
			kept_colliders.append_array(colliders.slice(i * 5, i * 5 + 5))
	var left := floori(kept.size() / float(stride))
	if left == count:
		return false
	_set_instances(node, kept, left, kept_colliders if aligned else colliders)
	return true


static func _match(wanted: Array, local: Vector3, limit: float) -> int:
	for w in wanted.size():
		var ground: Vector3 = wanted[w][0]
		if absf(ground.x - local.x) <= limit and absf(ground.z - local.z) <= limit:
			return w
	return -1


## Applies the change from one plant list to another (undo and redo) to the vegetation node.
func apply_diff(terrain: Node3D, vegetation: Node3D, before: PackedFloat64Array, after: PackedFloat64Array) -> void:
	if before == after:
		return
	var waiting := {}
	for k in range(0, before.size(), STRIDE):
		var key := _key(before, k, "")
		waiting[key] = int(waiting.get(key, 0)) + 1
	var added := PackedInt32Array()
	for k in range(0, after.size(), STRIDE):
		var key := _key(after, k, "")
		if int(waiting.get(key, 0)) > 0:
			waiting[key] -= 1
		else:
			added.append(floori(k / float(STRIDE)))
	var removed := PackedFloat64Array()
	for k in range(0, before.size(), STRIDE):
		var key := _key(before, k, "")
		if int(waiting.get(key, 0)) > 0:
			waiting[key] -= 1
			removed.append_array(before.slice(k, k + STRIDE))
	remove(terrain, vegetation, removed)
	add(terrain, vegetation, after, added)


# ---------- ground ----------

## Moves the instances standing in `rect` (grid samples) by the ground change from `before` to `after`.
func reground(terrain: Node3D, vegetation: Node3D, before: PackedFloat32Array, after: PackedFloat32Array, rect: Rect2i) -> void:
	if vegetation == null or not rect.has_area() or before.size() != after.size():
		return
	var area := Rect2(Vector2(rect.position - Vector2i.ONE), Vector2(rect.size + Vector2i(2, 2)))
	var changed: Array = []
	for node in part_nodes(vegetation):
		if _node_bounds(terrain, node).intersects(area) and _lift_node(terrain, node, before, after, area):
			changed.append(node)
	_refresh(vegetation, changed, false)


## Grid bounds of a node's instances (cached until its instance count changes).
func _node_bounds(terrain: Node3D, node: MultiMeshInstance3D) -> Rect2:
	var cached: Array = _bounds.get(node.get_instance_id(), [])
	if not cached.is_empty() and cached[0] == node.multimesh.instance_count:
		return cached[1]
	var stride := _stride(node.multimesh)
	var buffer := node.multimesh.buffer
	var to_terrain := _from_terrain(node, terrain).affine_inverse()
	var bounds := Rect2()
	for i in node.multimesh.instance_count:
		var local := to_terrain * Vector3(buffer[i * stride + 3], 0.0, buffer[i * stride + 11])
		var g := _grid(terrain, local)
		bounds = Rect2(g, Vector2.ZERO) if i == 0 else bounds.expand(g)
	bounds = bounds.grow(1.0)
	_bounds[node.get_instance_id()] = [node.multimesh.instance_count, bounds]
	return bounds


static func _grid(terrain: Node3D, local: Vector3) -> Vector2:
	var span: float = terrain.span
	var side: int = terrain.side
	return Vector2((local.x / span + 0.5) * (side - 1), (local.z / span + 0.5) * (side - 1))


func _lift_node(terrain: Node3D, node: MultiMeshInstance3D, before: PackedFloat32Array, after: PackedFloat32Array, area: Rect2) -> bool:
	var stride := _stride(node.multimesh)
	var buffer := node.multimesh.buffer
	var from_terrain := _from_terrain(node, terrain)
	var to_terrain := from_terrain.affine_inverse()
	var colliders: PackedFloat32Array = node.get_meta("colliders", PackedFloat32Array())
	var lifted := false
	for i in node.multimesh.instance_count:
		var lift := _lift(terrain, to_terrain, from_terrain, Vector3(buffer[i * stride + 3], buffer[i * stride + 7], buffer[i * stride + 11]), before, after, area)
		if lift != Vector3.ZERO:
			for axis in 3:
				buffer[i * stride + 3 + axis * 4] += lift[axis]
			lifted = true
	if not lifted:
		return false
	var moved := colliders.duplicate()
	for k in range(0, moved.size() - 4, 5):
		var lift := _lift(terrain, to_terrain, from_terrain, Vector3(moved[k], moved[k + 1], moved[k + 2]), before, after, area)
		for axis in 3:
			moved[k + axis] += lift[axis]
	node.multimesh.buffer = buffer
	if not moved.is_empty():
		node.set_meta("colliders", moved)
	return true


## How far (in the node's space) a node point standing in `area` moves with the ground under it.
static func _lift(terrain: Node3D, to_terrain: Transform3D, from_terrain: Transform3D, point: Vector3, before: PackedFloat32Array,
		after: PackedFloat32Array, area: Rect2) -> Vector3:
	var local := to_terrain * point
	if not area.has_point(_grid(terrain, local)):
		return Vector3.ZERO
	var side: int = terrain.side
	var span: float = terrain.span
	var relief: float = terrain.relief
	var change := TerrainGround.height_in(after, side, span, relief, local.x, local.z) - TerrainGround.height_in(before, side, span, relief, local.x, local.z)
	if absf(change) < MIN_LIFT:
		return Vector3.ZERO
	return from_terrain.basis * Vector3(0.0, change, 0.0)


# ---------- detail levels and collision ----------

## After changing `changed` nodes: their detail levels (vegetation.gd) take the new instances, all levels are built
## again when nodes were created, and in a running game the trunk and rock collision is rebuilt.
static func _refresh(vegetation: Node3D, changed: Array, created: bool) -> void:
	if changed.is_empty() and not created:
		return
	if created and vegetation.has_method("build_levels") and vegetation.is_node_ready():
		vegetation.call("build_levels")
	else:
		for node: MultiMeshInstance3D in changed:
			_copy_levels(node)
	if Engine.is_editor_hint() or not vegetation.is_node_ready() or not vegetation.has_method("build_collision"):
		return
	var old := vegetation.get_node_or_null("Collision")
	if old != null:
		vegetation.remove_child(old)
		old.queue_free()
	if vegetation.get("collision") != false:
		vegetation.call("build_collision")


static func _copy_levels(node: MultiMeshInstance3D) -> void:
	for level in node.get_children(true):
		if level is MultiMeshInstance3D and level.has_meta(LEVEL_META):
			var multimesh := (level as MultiMeshInstance3D).multimesh
			multimesh.instance_count = 0
			multimesh.instance_count = node.multimesh.instance_count
			if node.multimesh.instance_count > 0:
				multimesh.buffer = node.multimesh.buffer
