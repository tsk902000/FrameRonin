@tool
extends RefCounted
## What stands on a FrameRonin terrain besides its plants, kept on the ground when the terrain is sculpted:
## - site and hotspot markers (children of "Sites" and "Hotspots", with their metadata/entrances points),
## - road and river centre lines (Path3D children of "RoadPaths" and "RiverPaths"),
## - any Node3D in the "frameronin_ground_follow" group (a Path3D moves its curve points).
## The containers are looked up beside the terrain and under it, as world and terrain exports place them. Each
## follower moves by the change of the ground under it, so it keeps its height above the ground; undo and redo move
## it back. The imported road and water meshes (roads.glb, water.glb) are export-time snapshots and stay as they are.
## Also keeps the "Regions" Area3D boxes of a terrain export in step with the terrain's named regions.

const FOLLOW_GROUP := "frameronin_ground_follow"
const CONTAINERS: PackedStringArray = ["Sites", "Hotspots", "RoadPaths", "RiverPaths"]
const MIN_CHANGE := 0.0001
const REGION_MARGIN := 2.0


## Height in local metres at local (x, z) on a height grid (bilinear between samples).
static func height_in(heights: PackedFloat32Array, side: int, span: float, relief: float, x: float, z: float) -> float:
	var gx := clampf((x / span + 0.5) * (side - 1), 0.0, side - 1.0)
	var gz := clampf((z / span + 0.5) * (side - 1), 0.0, side - 1.0)
	var ix := mini(int(gx), side - 2)
	var iz := mini(int(gz), side - 2)
	var i := iz * side + ix
	var top := lerpf(heights[i], heights[i + 1], gx - ix)
	var bottom := lerpf(heights[i + side], heights[i + side + 1], gx - ix)
	return lerpf(top, bottom, gz - iz) * relief


## Nodes that follow the ground of `terrain` (see the script description), each once.
static func followers(terrain: Node3D) -> Array[Node3D]:
	var out: Array[Node3D] = []
	var places: Array[Node] = [terrain]
	if terrain.get_parent() != null:
		places.append(terrain.get_parent())
	for place in places:
		for container_name in CONTAINERS:
			var container := place.get_node_or_null(container_name)
			if container == null:
				continue
			for child in container.get_children():
				if child is Node3D and not out.has(child):
					out.append(child)
	if terrain.is_inside_tree():
		for node in terrain.get_tree().get_nodes_in_group(FOLLOW_GROUP):
			if node is Node3D and node != terrain and not out.has(node):
				out.append(node)
	return out


## Moves every follower by the ground change from `before` to `after` (height grids of `terrain`); returns how many
## nodes moved.
static func reground(terrain: Node3D, before: PackedFloat32Array, after: PackedFloat32Array) -> int:
	if before.size() != after.size() or before == after or not terrain.is_inside_tree():
		return 0
	var moved := 0
	for node in followers(terrain):
		var changed := _path(terrain, node as Path3D, before, after) if node is Path3D else _point(terrain, node, before, after)
		moved += 1 if changed else 0
	return moved


## `point` (global) moved by the ground change under it.
static func _shifted(terrain: Node3D, point: Vector3, before: PackedFloat32Array, after: PackedFloat32Array) -> Vector3:
	var local := terrain.to_local(point)
	var half: float = terrain.span / 2.0 + terrain.grid_step()
	if absf(local.x) > half or absf(local.z) > half:
		return point
	var side: int = terrain.side
	var change := height_in(after, side, terrain.span, terrain.relief, local.x, local.z) - height_in(before, side, terrain.span, terrain.relief, local.x, local.z)
	if absf(change) < MIN_CHANGE:
		return point
	return terrain.to_global(local + Vector3(0.0, change, 0.0))


static func _point(terrain: Node3D, node: Node3D, before: PackedFloat32Array, after: PackedFloat32Array) -> bool:
	var target := _shifted(terrain, node.global_position, before, after)
	var changed := not target.is_equal_approx(node.global_position)
	if changed:
		node.global_position = target
	var parent := node.get_parent() as Node3D
	if node.has_meta("entrances") and parent != null:
		var entrances: PackedVector3Array = node.get_meta("entrances")
		for k in entrances.size():
			entrances[k] = parent.to_local(_shifted(terrain, parent.to_global(entrances[k]), before, after))
		node.set_meta("entrances", entrances)
	return changed


static func _path(terrain: Node3D, path: Path3D, before: PackedFloat32Array, after: PackedFloat32Array) -> bool:
	if path.curve == null:
		return false
	var changed := false
	for k in path.curve.point_count:
		var point := path.to_global(path.curve.get_point_position(k))
		var target := _shifted(terrain, point, before, after)
		if not target.is_equal_approx(point):
			path.curve.set_point_position(k, path.to_local(target))
			changed = true
	return changed


# ---------- region areas ----------

## Godot node name of a region: reserved characters replaced, a duplicate suffixed with the id (the web regionNodeNames).
static func region_node_name(region: Dictionary, used: Dictionary) -> String:
	var cleaned := ""
	for c in str(region["name"]):
		cleaned += "_" if c.unicode_at(0) < 32 or ".:@/\"%\\".contains(c) else c
	cleaned = cleaned.strip_edges()
	if cleaned.is_empty():
		cleaned = region["id"]
	var final_name: String = cleaned + "_" + region["id"] if used.has(cleaned) else cleaned
	used[final_name] = true
	return final_name


## Rebuilds the Area3D boxes under the terrain's "Regions" node (terrain exports have one) from `regions`.
static func sync_regions(terrain: Node3D, regions: Array) -> void:
	var holder := terrain.get_node_or_null("Regions") as Node3D
	if holder == null:
		return
	var existing := {}
	for child in holder.get_children():
		if child is Area3D and child.has_meta("region_id"):
			existing[str(child.get_meta("region_id"))] = child
	var used := {}
	for region: Dictionary in regions:
		var area: Area3D = existing.get(region["id"])
		existing.erase(region["id"])
		if area == null:
			area = _new_area(holder)
		_fit_area(terrain, area, region, region_node_name(region, used))
	for stale: Node in existing.values():
		holder.remove_child(stale)
		stale.queue_free()


static func _new_area(holder: Node3D) -> Area3D:
	var area := Area3D.new()
	var shape := CollisionShape3D.new()
	shape.name = "Shape"
	shape.shape = BoxShape3D.new()
	area.add_child(shape)
	holder.add_child(area)
	if holder.owner != null:
		area.owner = holder.owner
		shape.owner = holder.owner
	return area


static func _fit_area(terrain: Node3D, area: Area3D, region: Dictionary, node_name: String) -> void:
	var step: float = terrain.grid_step()
	var span: float = terrain.span
	var relief: float = terrain.relief
	var x0: int = region["x0"]
	var z0: int = region["z0"]
	var x1: int = region["x1"]
	var z1: int = region["z1"]
	area.name = node_name
	area.position = Vector3((x0 + x1) / 2.0 * step - span / 2.0, relief / 2.0, (z0 + z1) / 2.0 * step - span / 2.0)
	area.set_meta("region_id", region["id"])
	area.set_meta("name", region["name"])
	area.set_meta("grid_rect", Rect2i(x0, z0, x1 - x0, z1 - z0))
	var shape := area.get_node_or_null("Shape") as CollisionShape3D
	if shape != null:
		var box := BoxShape3D.new()
		box.size = Vector3(maxf(step, (x1 - x0) * step), relief + REGION_MARGIN * 2.0, maxf(step, (z1 - z0) * step))
		shape.shape = box
