@tool
extends RefCounted
## Brush maths of the FrameRonin Terrain add-on. It works on a side x side grid (row-major, index = z * side + x)
## and follows the Terrain Editor web tool: the same falloff, the same 0-1 height range, and dabs spaced half a
## radius apart along a stroke. Packed arrays are shared by reference in GDScript, so every function works on a
## duplicate and returns it, leaving its input untouched.

const SCULPT_BRUSHES: PackedStringArray = ["raise", "lower", "smooth", "flatten"]


static func _rows(side: int, centre: float, radius: float) -> Vector2i:
	return Vector2i(maxi(0, ceili(centre - radius)), mini(side - 1, floori(centre + radius)))


static func _falloff(x: int, z: int, cx: float, cz: float, radius: float) -> float:
	var dx := float(x) - cx
	var dz := float(z) - cz
	return 1.0 - sqrt(dx * dx + dz * dz) / radius


## One sculpt dab. strength and target are 0-1; flatten moves heights towards target.
static func sculpt(heights: PackedFloat32Array, side: int, cx: float, cz: float, brush: String, radius: float,
		strength: float, target: float) -> PackedFloat32Array:
	var out := heights.duplicate()
	var smoothed := {}
	var rows := _rows(side, cz, radius)
	var columns := _rows(side, cx, radius)
	for z in range(rows.x, rows.y + 1):
		for x in range(columns.x, columns.y + 1):
			var weight := strength * maxf(0.0, _falloff(x, z, cx, cz, radius))
			if weight == 0.0:
				continue
			var i := z * side + x
			var h := heights[i]
			if brush == "smooth":
				smoothed[i] = h + (_neighbour_mean(heights, side, x, z) - h) * weight
			elif brush == "flatten":
				out[i] = clampf(h + weight * (target - h), 0.0, 1.0)
			elif brush == "raise":
				out[i] = clampf(h + weight, 0.0, 1.0)
			elif brush == "lower":
				out[i] = clampf(h - weight, 0.0, 1.0)
	for i in smoothed:
		out[i] = smoothed[i]
	return out


static func _neighbour_mean(heights: PackedFloat32Array, side: int, x: int, z: int) -> float:
	var total := 0.0
	var count := 0
	for nz in range(maxi(0, z - 1), mini(side - 1, z + 1) + 1):
		for nx in range(maxi(0, x - 1), mini(side - 1, x + 1) + 1):
			total += heights[nz * side + nx]
			count += 1
	return total / count


## One material dab: every sample inside the radius takes `slot` (hard edge, like the web material brush).
static func paint(materials: PackedByteArray, side: int, cx: float, cz: float, radius: float, slot: int) -> PackedByteArray:
	var out := materials.duplicate()
	var rows := _rows(side, cz, radius)
	var columns := _rows(side, cx, radius)
	for z in range(rows.x, rows.y + 1):
		for x in range(columns.x, columns.y + 1):
			if _falloff(x, z, cx, cz, radius) > 0.0:
				out[z * side + x] = slot
	return out


## Grid points of the dabs from `from` to `to` (the first point is not repeated), half a radius apart.
static func stroke_points(from: Vector2, to: Vector2, radius: float) -> Array[Vector2]:
	var dx := float(to.x) - float(from.x)
	var dz := float(to.y) - float(from.y)
	var steps := maxi(1, ceili(sqrt(dx * dx + dz * dz) / maxf(1.0, radius / 2.0)))
	var points: Array[Vector2] = []
	for i in range(1, steps + 1):
		points.append(Vector2(float(from.x) + dx * i / steps, float(from.y) + dz * i / steps))
	return points


## RGBA control maps (one per 4 slots, weights summing to 255) from the slot index of every sample, blended over
## a 3 x 3 neighbourhood like the exported control.png. Only the samples inside `area` are recomputed.
static func control_maps(maps: Array[PackedByteArray], materials: PackedByteArray, side: int, slot_count: int,
		area := Rect2i()) -> Array[PackedByteArray]:
	var out: Array[PackedByteArray] = []
	var rect := area.intersection(Rect2i(0, 0, side, side)) if area.has_area() else Rect2i(0, 0, side, side)
	for k in ceili(slot_count / 4.0):
		var map := maps[k].duplicate() if k < maps.size() else PackedByteArray()
		if map.size() != side * side * 4:
			map = PackedByteArray()
			map.resize(side * side * 4)
			rect = Rect2i(0, 0, side, side)
		out.append(map)
	for z in range(rect.position.y, rect.end.y):
		for x in range(rect.position.x, rect.end.x):
			_control_texel(out, materials, side, slot_count, x, z)
	return out


static func _control_texel(maps: Array[PackedByteArray], materials: PackedByteArray, side: int, slot_count: int,
		x: int, z: int) -> void:
	var weights := PackedFloat64Array()
	weights.resize(slot_count)
	var total := 0.0
	for dz in range(-1, 2):
		for dx in range(-1, 2):
			var nx := x + dx
			var nz := z + dz
			if nx < 0 or nz < 0 or nx >= side or nz >= side:
				continue
			var w := float(4 >> (absi(dx) + absi(dz)))
			weights[mini(slot_count - 1, materials[nz * side + nx])] += w
			total += w
	var bytes := PackedInt32Array()
	var largest := 0
	var sum := 0
	for s in slot_count:
		var b := roundi(weights[s] / total * 255.0)
		bytes.append(b)
		sum += b
		if b > bytes[largest]:
			largest = s
	bytes[largest] += 255 - sum
	var i := (z * side + x) * 4
	for s in slot_count:
		maps[s >> 2][i + (s & 3)] = bytes[s]
