@tool
extends RefCounted
## Paint-layer brushes and named regions of the FrameRonin Terrain add-on, following the web Terrain Editor
## (terrainPaint.ts): holes are hard-edged, tint and wetness fade towards the rim and build up with strength. Tint is
## a straight RGB colour plus an amount (4 bytes per sample), wetness 0 (dry) to 255 (soaked), holes 0 or 1.
## Packed arrays are shared by reference in GDScript, so every function works on a copy and returns it.

const LAYER_BRUSHES: PackedStringArray = ["tint", "wetness", "hole"]
## Fraction by which a fully wet sample darkens its colour (the web WET_DARKEN, also in the splat shader).
const WET_DARKEN := 0.45
const MAX_REGIONS := 64
const MAX_NAME_LENGTH := 48


## Sample indices inside a brush circle and their falloff (1 at the centre, 0 at the rim), like the web forEachInBrush.
static func _visit(side: int, cx: float, cz: float, radius: float) -> Array:
	var cells := PackedInt32Array()
	var falloffs := PackedFloat32Array()
	if radius <= 0.0:
		return [cells, falloffs]
	for z in range(maxi(0, ceili(cz - radius)), mini(side - 1, floori(cz + radius)) + 1):
		for x in range(maxi(0, ceili(cx - radius)), mini(side - 1, floori(cx + radius)) + 1):
			var falloff := 1.0 - Vector2(x - cx, z - cz).length() / radius
			if falloff > 0.0:
				cells.append(z * side + x)
				falloffs.append(falloff)
	return [cells, falloffs]


static func _mix_byte(from: int, to: int, weight: float) -> int:
	return roundi(from + (to - from) * minf(1.0, weight))


## One tint dab: `color` laid over each sample's tint with coverage strength x falloff ("over" compositing, so the
## stored RGB stays a straight colour); erase fades the amount instead.
static func tint(layer: PackedByteArray, side: int, cx: float, cz: float, radius: float, strength: float, color: Color,
		erase: bool) -> PackedByteArray:
	var out := layer.duplicate()
	var visit := _visit(side, cx, cz, radius)
	var rgb := PackedInt32Array([color.r8, color.g8, color.b8])
	for k in (visit[0] as PackedInt32Array).size():
		var o: int = visit[0][k] * 4
		var weight: float = strength * visit[1][k]
		if erase:
			out[o + 3] = _mix_byte(out[o + 3], 0, weight)
			continue
		var w := minf(1.0, weight)
		var a := out[o + 3] / 255.0
		var covered := a + (1.0 - a) * w
		for c in 3:
			out[o + c] = rgb[c] if a == 0.0 else roundi((out[o + c] * a * (1.0 - w) + rgb[c] * w) / covered)
		out[o + 3] = roundi(covered * 255.0)
	return out


## One wetness dab: towards 255 (or 0 when erasing) by strength x falloff.
static func wetness(layer: PackedByteArray, side: int, cx: float, cz: float, radius: float, strength: float,
		erase: bool) -> PackedByteArray:
	var out := layer.duplicate()
	var visit := _visit(side, cx, cz, radius)
	for k in (visit[0] as PackedInt32Array).size():
		var i: int = visit[0][k]
		out[i] = _mix_byte(out[i], 0 if erase else 255, strength * visit[1][k])
	return out


## One hole dab: every sample inside the radius is cut (1) or filled (0 when erasing).
static func holes(layer: PackedByteArray, side: int, cx: float, cz: float, radius: float, erase: bool) -> PackedByteArray:
	var out := layer.duplicate()
	for i: int in _visit(side, cx, cz, radius)[0]:
		out[i] = 0 if erase else 1
	return out


## Grid rectangle (x, z in samples) a dab from `from` to `to` can change, for partial control-map and texture updates.
static func dab_area(from: Vector2, to: Vector2, radius: float) -> Rect2i:
	var reach := radius + 2.0
	var area := Rect2i(Vector2i(floori(minf(from.x, to.x) - reach), floori(minf(from.y, to.y) - reach)), Vector2i.ZERO)
	return area.expand(Vector2i(ceili(maxf(from.x, to.x) + reach), ceili(maxf(from.y, to.y) + reach)))


## The tint layer with every untinted sample taking the RGB of its tinted neighbours (weighted by their amount), as
## the web export writes tint.png, so linear filtering does not pull painted edges towards black.
static func bleed_tint(layer: PackedByteArray, side: int) -> PackedByteArray:
	return bleed_area(layer, side, Rect2i(0, 0, side, side))


## The bled RGBA bytes of the samples inside `rect` only (rect.size.x x rect.size.y pixels), for updating part of
## the tint map after a dab.
static func bleed_area(layer: PackedByteArray, side: int, rect: Rect2i) -> PackedByteArray:
	var out := PackedByteArray()
	out.resize(rect.size.x * rect.size.y * 4)
	for z in range(rect.position.y, rect.end.y):
		for x in range(rect.position.x, rect.end.x):
			var o := (z * side + x) * 4
			var p := ((z - rect.position.y) * rect.size.x + x - rect.position.x) * 4
			for c in 4:
				out[p + c] = layer[o + c]
			if layer[o + 3] != 0:
				continue
			var sum := Vector3.ZERO
			var total := 0
			for nz in range(maxi(0, z - 1), mini(side - 1, z + 1) + 1):
				for nx in range(maxi(0, x - 1), mini(side - 1, x + 1) + 1):
					var j := (nz * side + nx) * 4
					sum += Vector3(layer[j], layer[j + 1], layer[j + 2]) * layer[j + 3]
					total += layer[j + 3]
			if total > 0:
				for c in 3:
					out[p + c] = roundi(sum[c] / total)
	return out


# ---------- regions ----------

## Inclusive sample rectangle spanned by two grid points, clamped to the grid (the web regionRect).
static func region_rect(a: Vector2, b: Vector2, side: int) -> Dictionary:
	var lo := Vector2i(clampi(roundi(minf(a.x, b.x)), 0, side - 1), clampi(roundi(minf(a.y, b.y)), 0, side - 1))
	var hi := Vector2i(clampi(roundi(maxf(a.x, b.x)), 0, side - 1), clampi(roundi(maxf(a.y, b.y)), 0, side - 1))
	return {"x0": lo.x, "z0": lo.y, "x1": hi.x, "z1": hi.y}


static func _copy(regions: Array) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for region: Dictionary in regions:
		out.append(region.duplicate())
	return out


## The regions with one more, named `label` (cut to 48 characters) and numbered after the highest id; unchanged at
## 64 regions or with a blank name.
static func add_region(regions: Array, rect: Dictionary, label: String) -> Array[Dictionary]:
	var out := _copy(regions)
	var clean := label.left(MAX_NAME_LENGTH)
	if out.size() >= MAX_REGIONS or clean.strip_edges().is_empty():
		return out
	var next := 0
	for region in out:
		next = maxi(next, str(region["id"]).substr(1).to_int())
	out.append({"id": "r%d" % (next + 1), "name": clean, "x0": rect["x0"], "z0": rect["z0"], "x1": rect["x1"], "z1": rect["z1"]})
	return out


static func rename_region(regions: Array, id: String, label: String) -> Array[Dictionary]:
	var out := _copy(regions)
	var clean := label.left(MAX_NAME_LENGTH)
	if clean.strip_edges().is_empty():
		return out
	for region in out:
		if region["id"] == id:
			region["name"] = clean
	return out


static func remove_region(regions: Array, id: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for region: Dictionary in regions:
		if region["id"] != id:
			out.append(region.duplicate())
	return out


## Name of the last region containing grid point (gx, gz), or "" (the web regionAt).
static func region_at(regions: Array, gx: float, gz: float) -> String:
	var found := ""
	for region: Dictionary in regions:
		if gx >= region["x0"] and gx <= region["x1"] and gz >= region["z0"] and gz <= region["z1"]:
			found = region["name"]
	return found
