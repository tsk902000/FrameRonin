@tool
extends RefCounted
## Mesh and collision of a SpriteBook terrain grid, laid out like the exported terrain.glb: the grid is centred on
## the node, x and z span -span/2..span/2, UV = grid position / (side - 1) so the exported splat material fits, and
## triangles that touch a hole sample are left out.

## Fraction by which a fully wet sample darkens its colour (the web WET_DARKEN).
const WET_DARKEN := 0.45


## Triangle indices in Godot's clockwise front-face order; a triangle touching a hole is skipped.
static func indices(side: int, holes: PackedByteArray) -> PackedInt32Array:
	var out := PackedInt32Array()
	out.resize((side - 1) * (side - 1) * 6)
	var n := 0
	var mask := holes if holes.size() == side * side and holes.has(1) else PackedByteArray()
	for z in side - 1:
		for x in side - 1:
			var i := z * side + x
			n = _triangle(out, n, i, i + 1, i + side, mask)
			n = _triangle(out, n, i + 1, i + side + 1, i + side, mask)
	out.resize(n)
	return out


## Writes one triangle at `n` (the array is shared, not copied) unless a corner is a hole; returns the next offset.
static func _triangle(out: PackedInt32Array, n: int, a: int, b: int, c: int, holes: PackedByteArray) -> int:
	if not holes.is_empty() and (holes[a] or holes[b] or holes[c]):
		return n
	out[n] = a
	out[n + 1] = b
	out[n + 2] = c
	return n + 3


static func positions(side: int, span: float, relief: float, heights: PackedFloat32Array) -> PackedVector3Array:
	var out := PackedVector3Array()
	out.resize(side * side)
	var step := span / (side - 1)
	for z in side:
		for x in side:
			out[z * side + x] = Vector3(x * step - span / 2.0, heights[z * side + x] * relief, z * step - span / 2.0)
	return out


static func normals(side: int, span: float, relief: float, heights: PackedFloat32Array) -> PackedVector3Array:
	var out := PackedVector3Array()
	out.resize(side * side)
	var scale := relief / (span / (side - 1))
	for z in side:
		var z0 := maxi(0, z - 1)
		var z1 := mini(side - 1, z + 1)
		for x in side:
			var x0 := maxi(0, x - 1)
			var x1 := mini(side - 1, x + 1)
			var dx := (heights[z * side + x1] - heights[z * side + x0]) * scale / float(x1 - x0)
			var dz := (heights[z1 * side + x] - heights[z0 * side + x]) * scale / float(z1 - z0)
			out[z * side + x] = Vector3(-dx, 1.0, -dz).normalized()
	return out


static func uvs(side: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	out.resize(side * side)
	for z in side:
		for x in side:
			out[z * side + x] = Vector2(float(x) / (side - 1), float(z) / (side - 1))
	return out


## Colour per sample: the slot colour, then the tint (RGB plus amount) and the wetness darkening of painted terrains
## (the web paintColors), or a plain grass-to-rock ramp by height.
static func colors(side: int, heights: PackedFloat32Array, materials: PackedByteArray, slot_colors: PackedColorArray,
		tint := PackedByteArray(), wetness := PackedByteArray()) -> PackedColorArray:
	var out := PackedColorArray()
	out.resize(side * side)
	var layers := {"heights": heights, "materials": materials, "slot_colors": slot_colors, "tint": tint, "wetness": wetness}
	color_area(out, side, layers, Rect2i(0, 0, side, side))
	return out


## Recomputes the colours of `out` (side x side, changed in place) inside `area` from the layers (heights, materials,
## slot_colors, tint, wetness), so a brush dab only recolours the samples it touched.
static func color_area(out: PackedColorArray, side: int, layers: Dictionary, area: Rect2i) -> void:
	var heights: PackedFloat32Array = layers["heights"]
	var materials: PackedByteArray = layers["materials"]
	var slot_colors: PackedColorArray = layers["slot_colors"]
	var tint: PackedByteArray = layers["tint"]
	var wetness: PackedByteArray = layers["wetness"]
	var painted := materials.size() == side * side and not slot_colors.is_empty()
	var tinted := tint.size() == side * side * 4
	var wet := wetness.size() == side * side
	var rect := area.intersection(Rect2i(0, 0, side, side))
	for z in range(rect.position.y, rect.end.y):
		for x in range(rect.position.x, rect.end.x):
			var i := z * side + x
			if not painted:
				out[i] = Color(0.33, 0.45, 0.3).lerp(Color(0.62, 0.6, 0.55), heights[i])
				continue
			var color := slot_colors[mini(materials[i], slot_colors.size() - 1)]
			if tinted and tint[i * 4 + 3] > 0:
				color = color.lerp(Color8(tint[i * 4], tint[i * 4 + 1], tint[i * 4 + 2]), tint[i * 4 + 3] / 255.0)
			if wet and wetness[i] > 0:
				var dry := 1.0 - WET_DARKEN * wetness[i] / 255.0
				color = Color(color.r * dry, color.g * dry, color.b * dry)
			out[i] = color


## ArrayMesh with one surface; `cached` holds the index, UV and colour arrays, which change only with holes or paint.
static func build(state: Dictionary, cached: Dictionary) -> ArrayMesh:
	var side: int = state["side"]
	var mesh := ArrayMesh.new()
	var index: PackedInt32Array = cached["indices"]
	if index.is_empty():
		return mesh
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = positions(side, state["span"], state["relief"], state["heights"])
	arrays[Mesh.ARRAY_NORMAL] = normals(side, state["span"], state["relief"], state["heights"])
	arrays[Mesh.ARRAY_TEX_UV] = cached["uvs"]
	arrays[Mesh.ARRAY_COLOR] = cached["colors"]
	arrays[Mesh.ARRAY_INDEX] = index
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


## HeightMapShape3D (the CollisionShape3D is scaled by the grid step) for a solid grid, or a trimesh of the mesh when
## the terrain has holes, because a height map cannot leave them open.
static func collision_shape(state: Dictionary, mesh: ArrayMesh, has_holes: bool) -> Shape3D:
	if has_holes:
		var trimesh := ConcavePolygonShape3D.new()
		trimesh.backface_collision = true
		trimesh.set_faces(mesh.get_faces())
		return trimesh
	var side: int = state["side"]
	var step: float = state["span"] / (side - 1)
	var data := PackedFloat32Array()
	data.resize(side * side)
	var heights: PackedFloat32Array = state["heights"]
	for i in side * side:
		data[i] = heights[i] * state["relief"] / step
	var shape := HeightMapShape3D.new()
	shape.map_width = side
	shape.map_depth = side
	shape.map_data = data
	return shape
