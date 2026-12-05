@tool
extends RefCounted
## Roofs of the FrameRonin Building add-on: hip (wudian), hip-and-gable (xieshan), pyramidal (cuanjian), flush and
## overhanging gable (yingshan, gable), flat, shed, dome and barrel vault. A spec Dictionary holds kind, w, d, y,
## pitch, overhang, curve, tile, ridge, gable, accent and optional sides and prefix. Every builder returns
## {"parts": Array, "top": float}. Roofs with upturned eaves carry both eave sets (see Kit.parts_for).

const Kit := preload("building_kit.gd")
const Eaves := preload("building_eaves.gd")
const ROTATABLE: PackedStringArray = ["wudian", "xieshan", "yingshan", "gable", "vault"]


static func _rise(s: Dictionary, span: float) -> float:
	return maxf(0.4, s["pitch"] * span / 2.0)


static func _prefix(s: Dictionary) -> String:
	return str(s.get("prefix", ""))


## Curved eave matching a primitive skirt (flare) and flying corners (curve, scale); `upturn` lifts the corners.
static func upturned_eave(name: String, corners: Array, closed: bool, e: Dictionary) -> Dictionary:
	var length: float = (0.35 + e["curve"] * 0.45) * e["scale"]
	var inner: float = 0.55 * e["scale"]
	var lift: float = (length + inner) * (0.22 + e["curve"] * 0.38) - 0.05 if e["upturn"] else e["flare"] * e["curve"] * 0.3
	return Eaves.curved_eave({"name": name, "color": e["color"], "corners": corners, "closed": closed, "y": e["y"],
		"flare": e["flare"], "drop": e["flare"] * 0.32, "lift": lift, "reach": length if e["upturn"] else 0.0, "thickness": 0.12})


static func _roof_eave(s: Dictionary, flare: float, scale: float, upturn: bool) -> Dictionary:
	return {"y": s["y"] + 0.02, "flare": flare, "curve": s["curve"], "scale": scale, "color": s["tile"], "upturn": upturn}


## Hip roof volume: a ridge prism plus pyramid ends. Assumes w >= d.
static func _hip_volume(prefix: String, w: float, d: float, y: float, height: float, color: String) -> Array:
	var ridge := w - d
	var parts := []
	if ridge > 0.05:
		parts.append(Kit.shaped("prism", prefix + "Roof", 0.0, y + height / 2.0, 0.0, d, height, ridge, color, {"ry": PI / 2.0}))
	var ends := [-ridge / 2.0, ridge / 2.0] if ridge > 0.05 else [0.0]
	for i in ends.size():
		parts.append(Kit.shaped("cylinder", "%sRoofHip%d" % [prefix, i], ends[i], y + height / 2.0, 0.0, d, height, d, color, {"segments": 4, "top": 0.0}))
	return parts


static func _ridge_cap(prefix: String, length: float, y: float, s: Dictionary) -> Array:
	var k := Kit.ornament_scale(minf(s["w"], s["d"]))
	var size := 0.22 + 0.08 * k
	var parts := [Kit.box(prefix + "Ridge", 0.0, y + 0.08, 0.0, length + 0.3 * k, size, size + 0.08, s["ridge"])]
	if s["curve"] > 0.0:
		for side: float in [-1.0, 1.0]:
			var tall: float = (0.6 + s["curve"] * 0.3) * k
			parts.append(Kit.box("%sRidgeEnd%s" % [prefix, "R" if side > 0 else "L"], side * (length / 2.0 + 0.15 * k), y + 0.05 + tall / 2.0, 0.0,
				0.26 * k, tall, 0.3 * k, s["ridge"], {"rz": -side * 0.35}))
	return parts


static func _hip(s: Dictionary, gable_top: bool) -> Dictionary:
	var p := _prefix(s)
	var w: float = s["w"] + 2.0 * s["overhang"]
	var d: float = s["d"] + 2.0 * s["overhang"]
	var h := _rise(s, d)
	var parts := _hip_volume(p, w, d, s["y"], h, s["tile"])
	var ridge_length := maxf(0.2, w - d)
	if gable_top:
		var gw := minf(w - 0.6, maxf(ridge_length + d * 0.3, w * 0.55))
		var gd := d * 0.5
		var gh := h * 0.5
		ridge_length = gw
		parts.append(Kit.shaped("prism", p + "RoofGable", 0.0, s["y"] + h - gh / 2.0, 0.0, gd, gh, gw, s["tile"], {"ry": PI / 2.0}))
		for side: float in [-1.0, 1.0]:
			parts.append(Kit.shaped("prism", "%sGablePanel%s" % [p, "R" if side > 0 else "L"], side * (gw / 2.0 + 0.03),
				s["y"] + h - gh + gh * 0.42, 0.0, gd * 0.84, gh * 0.84, 0.06, s["accent"], {"ry": PI / 2.0}))
	parts.append_array(_ridge_cap(p, ridge_length, s["y"] + h, s))
	if s["curve"] > 0.0:
		var k := Kit.ornament_scale(minf(s["w"], s["d"]))
		var flare: float = (0.3 + s["curve"] * 0.6) * maxf(0.5, k)
		var cx := w / 2.0 + flare
		var cz := d / 2.0 + flare
		parts.append_array(Kit.straight(Kit.eave_skirt(p, w, d, s["y"] + 0.02, flare, s["tile"])
			+ Kit.flying_corners(p, [[cx, cz], [-cx, cz], [cx, -cz], [-cx, -cz]], s["y"] - flare * 0.32, s["curve"], s["tile"], k)))
		parts.append(upturned_eave(p + "EaveCurve", Kit.rectangle(w, d), true, _roof_eave(s, flare, k, true)))
	return {"parts": parts, "top": s["y"] + h + 0.3}


static func _polygon(sides: int, rx: float, rz: float) -> Array:
	var out := []
	for i in sides:
		out.append([sin(float(i) / sides * PI * 2.0) * rx, cos(float(i) / sides * PI * 2.0) * rz])
	return out


static func _pyramid(s: Dictionary) -> Dictionary:
	var p := _prefix(s)
	var sides: int = s.get("sides", 4)
	var w: float = s["w"] + 2.0 * s["overhang"]
	var d: float = s["d"] + 2.0 * s["overhang"]
	var h := _rise(s, minf(w, d)) * 1.15
	var parts := [Kit.shaped("cylinder", p + "Roof", 0.0, s["y"] + h / 2.0, 0.0, w, h, d, s["tile"], {"segments": sides, "top": 0.0})]
	var k := Kit.ornament_scale(minf(s["w"], s["d"]))
	var flare: float = (0.3 + s["curve"] * 0.55) * maxf(0.5, k) if s["curve"] > 0.0 else 0.0
	if flare != 0.0:
		var ring := Kit.shaped("cylinder", p + "EaveRing", 0.0, s["y"] - flare * 0.16, 0.0, w + 2.0 * flare, flare * 0.32, d + 2.0 * flare, s["tile"],
			{"segments": sides, "top": w / (w + 2.0 * flare)})
		var corners := [[w / 2.0 + flare, d / 2.0 + flare], [-w / 2.0 - flare, d / 2.0 + flare], [w / 2.0 + flare, -d / 2.0 - flare],
			[-w / 2.0 - flare, -d / 2.0 - flare]] if sides == 4 else _polygon(sides, w / 2.0 + flare, d / 2.0 + flare)
		var base := Kit.rectangle(w, d) if sides == 4 else _polygon(sides, w / 2.0, d / 2.0)
		parts.append_array(Kit.straight([ring] + Kit.flying_corners(p, corners, s["y"] - flare * 0.32, s["curve"], s["tile"], k)))
		parts.append(upturned_eave(p + "EaveCurve", base, true, _roof_eave(s, flare, k, true)))
	parts.append(Kit.shaped("cylinder", p + "Finial", 0.0, s["y"] + h + 0.3, 0.0, 0.16, 0.8, 0.16, s["accent"], {"segments": 8}))
	parts.append(Kit.shaped("dome", p + "FinialPearl", 0.0, s["y"] + h + 0.55, 0.0, 0.42, 0.3, 0.42, s["accent"], {"segments": 8}))
	return {"parts": parts, "top": s["y"] + h + 0.8}


static func _gable(s: Dictionary, flush: bool) -> Dictionary:
	var p := _prefix(s)
	var d: float = s["d"] + 2.0 * s["overhang"]
	var w: float = s["w"] + 0.1 if flush else s["w"] + 2.0 * s["overhang"]
	var h := _rise(s, d)
	var y: float = s["y"]
	var parts := [
		Kit.beam(p + "RoofFront", [0.0, y, d / 2.0], [0.0, y + h, 0.0], w, 0.2, s["tile"]),
		Kit.beam(p + "RoofBack", [0.0, y, -d / 2.0], [0.0, y + h, 0.0], w, 0.2, s["tile"]),
	]
	if flush:
		for side: float in [-1.0, 1.0]:
			parts.append(Kit.shaped("prism", "%sGableWall%s" % [p, "R" if side > 0 else "L"], side * (w / 2.0 - 0.15), y + (h + 0.2) / 2.0, 0.0,
				d + 0.1, h + 0.2, 0.3, s["gable"], {"ry": PI / 2.0}))
	else:
		parts.append(Kit.shaped("prism", p + "GableFill", 0.0, y + h * s["d"] / d / 2.0, 0.0, s["d"], h * s["d"] / d, s["w"], s["gable"], {"ry": PI / 2.0}))
	parts.append_array(_ridge_cap(p, w - 0.3, y + h, s))
	if s["curve"] > 0.0:
		var flare: float = 0.3 + s["curve"] * 0.5
		parts.append_array(Kit.straight(Kit.eave_skirt(p, w, d, y + 0.02, flare, s["tile"], "frontBack")))
		parts.append(upturned_eave(p + "EaveCurveFront", [[w / 2.0, d / 2.0], [-w / 2.0, d / 2.0]], false, _roof_eave(s, flare, 1.0, false)))
		parts.append(upturned_eave(p + "EaveCurveBack", [[-w / 2.0, -d / 2.0], [w / 2.0, -d / 2.0]], false, _roof_eave(s, flare, 1.0, false)))
	return {"parts": parts, "top": y + h + 0.3}


static func _flat(s: Dictionary) -> Dictionary:
	var p := _prefix(s)
	var w: float = s["w"] + 0.3
	var d: float = s["d"] + 0.3
	var y: float = s["y"]
	return {"parts": [
		Kit.box(p + "RoofSlab", 0.0, y + 0.12, 0.0, w, 0.24, d, s["tile"]),
		Kit.box(p + "ParapetFront", 0.0, y + 0.5, d / 2.0 - 0.1, w, 0.55, 0.2, s["gable"]),
		Kit.box(p + "ParapetBack", 0.0, y + 0.5, -d / 2.0 + 0.1, w, 0.55, 0.2, s["gable"]),
		Kit.box(p + "ParapetLeft", -w / 2.0 + 0.1, y + 0.5, 0.0, 0.2, 0.55, d - 0.4, s["gable"]),
		Kit.box(p + "ParapetRight", w / 2.0 - 0.1, y + 0.5, 0.0, 0.2, 0.55, d - 0.4, s["gable"]),
	], "top": y + 0.8}


static func _shed(s: Dictionary) -> Dictionary:
	var p := _prefix(s)
	var d: float = s["d"] + 2.0 * s["overhang"]
	var w: float = s["w"] + 2.0 * s["overhang"]
	var h := _rise(s, d) * 0.6
	var y: float = s["y"]
	var parts := [
		Kit.beam(p + "RoofShed", [0.0, y, d / 2.0], [0.0, y + h, -d / 2.0], w, 0.14, s["tile"]),
		Kit.shaped("prism", p + "ShedFill", 0.0, y + h * s["d"] / d / 2.0, 0.0, s["d"], h * s["d"] / d, s["w"], s["gable"], {"ry": PI / 2.0, "apex": 1.0}),
	]
	var ribs := maxi(2, int(Kit.js_round(w / 0.9)))
	for i in ribs + 1:
		var x := -w / 2.0 + 0.1 + i * (w - 0.2) / ribs
		parts.append(Kit.beam("%sRib%d" % [p, i], [x, y + 0.09, d / 2.0], [x, y + h + 0.09, -d / 2.0], 0.07, 0.05, s["ridge"]))
	return {"parts": parts, "top": y + h + 0.2}


static func _dome(s: Dictionary) -> Dictionary:
	var p := _prefix(s)
	var flat := _flat(s)
	var size: float = minf(s["w"], s["d"]) * 0.72
	var dome_height: float = size / 2.0 * (0.75 + s["pitch"] * 0.45)
	var y: float = s["y"]
	var parts: Array = flat["parts"] + [
		Kit.shaped("cylinder", p + "Drum", 0.0, y + 0.55, 0.0, size * 0.92, 0.7, size * 0.92, s["gable"], {"segments": 12}),
		Kit.shaped("dome", p + "Dome", 0.0, y + 0.9 + dome_height / 2.0, 0.0, size, dome_height, size, s["tile"], {"segments": 12}),
		Kit.shaped("cylinder", p + "DomeFinial", 0.0, y + 0.9 + dome_height + 0.35, 0.0, 0.2, 0.7, 0.2, s["accent"], {"segments": 6, "top": 0.0}),
	]
	return {"parts": parts, "top": y + 0.9 + dome_height + 0.7}


static func _vault(s: Dictionary) -> Dictionary:
	var d: float = s["d"] + 2.0 * s["overhang"]
	var h := minf(_rise(s, d), d / 2.0)
	var part := Kit.shaped("cylinder", _prefix(s) + "Vault", 0.0, s["y"], 0.0, 2.0 * h, s["w"] + 2.0 * s["overhang"], d, s["tile"],
		{"segments": 14, "rz": PI / 2.0})
	return {"parts": [part], "top": s["y"] + h}


## Any roof kind; when the footprint is deeper than wide, ridge roofs are built rotated by 90 degrees.
static func roof(spec: Dictionary) -> Dictionary:
	var rotated: bool = spec["d"] > spec["w"] and ROTATABLE.has(spec["kind"])
	var s := spec.duplicate()
	if rotated:
		s["w"] = spec["d"]
		s["d"] = spec["w"]
	var result: Dictionary
	match str(s["kind"]):
		"wudian": result = _hip(s, false)
		"xieshan": result = _hip(s, true)
		"cuanjian": result = _pyramid(s)
		"yingshan": result = _gable(s, true)
		"flat": result = _flat(s)
		"shed": result = _shed(s)
		"dome": result = _dome(s)
		"vault": result = _vault(s)
		_: result = _gable(s, false)
	if rotated:
		return {"parts": Kit.rotate_y(result["parts"], PI / 2.0), "top": result["top"]}
	return result


## A roof in the building's colours (params p): ridge in a darker tile, gable in the wall colour.
static func build_roof(p: Dictionary, kind: String, w: float, d: float, y: float, prefix := "", sides := 4) -> Dictionary:
	return roof({"kind": kind, "w": w, "d": d, "y": y, "pitch": p["roofPitch"], "overhang": p["overhang"], "curve": p["eaveCurve"],
		"tile": p["tile"], "ridge": Kit.shade(p["tile"], -0.3), "gable": p["wall"], "accent": p["accent"], "prefix": prefix, "sides": sides})
