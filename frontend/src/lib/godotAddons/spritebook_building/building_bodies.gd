@tool
extends RefCounted
## Building bodies of the SpriteBook Building add-on: doors, windows, plinths, the Chinese timber hall (storeys,
## columns, lattice windows, waist eaves, balcony, double eaves) and the western house used by the other styles.
## `ctx` is {"p": params, "rand": Kit.Mulberry, "style": String}; params use the web recipe keys (width, floorHeight...).

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const MIN_STOREY := 1.2


static func door(prefix: String, style: String, x: float, z: float, y0: float, scale: float, color: String) -> Array:
	match style:
		"double":
			return [
				Kit.box(prefix + "DoorFrame", x, y0 + 1.15 * scale, z - 0.02, 1.9 * scale, 2.4 * scale, 0.12, Kit.shade(color, -0.35)),
				Kit.box(prefix + "DoorLeft", x - 0.42 * scale, y0 + 1.1 * scale, z + 0.03, 0.8 * scale, 2.2 * scale, 0.12, color),
				Kit.box(prefix + "DoorRight", x + 0.42 * scale, y0 + 1.1 * scale, z + 0.03, 0.8 * scale, 2.2 * scale, 0.12, color),
			]
		"arched":
			return [
				Kit.box(prefix + "Door", x, y0 + 0.85 * scale, z, 1.2 * scale, 1.7 * scale, 0.14, color),
				Kit.shaped("cylinder", prefix + "DoorArch", x, y0 + 1.7 * scale, z, 1.2 * scale, 0.14, 1.2 * scale, color, {"segments": 12, "rx": PI / 2.0}),
			]
		"open":
			return [Kit.box(prefix + "Opening", x, y0 + 1.1 * scale, z, 2.6 * scale, 2.2 * scale, 0.12, Kit.DARK)]
		"garage":
			var parts := [Kit.box(prefix + "GarageDoor", x, y0 + 1.3 * scale, z, 3.0 * scale, 2.6 * scale, 0.12, color)]
			var levels := [0.5, 1.0, 1.5, 2.0]
			for i in levels.size():
				parts.append(Kit.box("%sGarageRib%d" % [prefix, i], x, y0 + levels[i] * scale, z + 0.07, 3.0 * scale, 0.06, 0.05, Kit.shade(color, -0.3)))
			return parts
	return [Kit.box(prefix + "Door", x, y0 + 1.0 * scale, z, 1.1 * scale, 2.0 * scale, 0.14, color)]


## Evenly spaced windows on one facade ("front", "back", "left" or "right"); `avoid` keeps a gap around the door.
static func windows_on(prefix: String, side: String, w: float, d: float, y: float, count: int, size: Array, color: String, avoid := 0.0) -> Array:
	var across := side == "front" or side == "back"
	var along := w if across else d
	var parts := []
	var width := minf(size[0], along / maxi(1, count) - 0.3)
	if width < 0.2:
		return parts
	for i in count:
		var t := -along / 2.0 + (i + 0.5) * along / count
		if avoid != 0.0 and absf(t) < avoid + width / 2.0:
			continue
		var at: Array = [t, d / 2.0 + 0.05] if side == "front" else [t, -d / 2.0 - 0.05] if side == "back" \
			else [w / 2.0 + 0.05, t] if side == "right" else [-w / 2.0 - 0.05, t]
		parts.append(Kit.box("%sWindow%s%d" % [prefix, side, i], at[0], y, at[1], width if across else 0.1, size[1],
			0.1 if across else width, color, {"role": "glow"}))
	return parts


static func _plinth(prefix: String, w: float, d: float, height: float) -> Array:
	if height < 0.05:
		return []
	var parts := [Kit.box(prefix + "Plinth", 0.0, height / 2.0, 0.0, w + 1.2, height, d + 1.2, Kit.STONE, {"solid": true})]
	var steps := ceili(height / 0.2)
	for i in steps:
		var h := height * (steps - i) / steps
		parts.append(Kit.box("%sStep%d" % [prefix, i], 0.0, h / 2.0, d / 2.0 + 0.6 + 0.35 * (i + 0.5), 2.6, h, 0.35, Kit.STEP, {"solid": true}))
	return parts


static func _bay_count(width: float, preferred: Variant) -> int:
	var n: int = preferred if preferred != null else int(Kit.js_round(width / 3.2))
	var odd := n if n % 2 != 0 else n + 1
	return maxi(3, mini(9, odd))


static func _storey(p: Dictionary, s: Dictionary, ground: bool, open_front: bool) -> Array:
	var pre: String = s["prefix"]
	var w: float = s["w"]
	var d: float = s["d"]
	var y: float = s["y"]
	var fh: float = s["fh"]
	var f: int = s["index"]
	var porch: float = s["porch"]
	var bays: int = s["bays"]
	var parts := [Kit.box("%sWalls%d" % [pre, f], 0.0, y + fh / 2.0, -porch / 2.0, w, fh, d - porch, p["wall"], {"solid": true, "role": "wall"})]
	var face := d / 2.0 - porch
	var bw := (w - 0.3) / bays
	var line := d / 2.0 - 0.2
	if p["columns"]:
		for k in bays + 1:
			parts.append(Kit.column("%sColumn%d_%d" % [pre, f, k], -w / 2.0 + 0.15 + k * bw, line, y, fh, 0.34, p["trim"]))
		parts.append(Kit.box("%sBeam%d" % [pre, f], 0.0, y + fh - 0.16, line, w, 0.32, 0.26, p["accent"]))
	var centre := floori(bays / 2.0)
	for k in bays:
		var x := -w / 2.0 + 0.15 + (k + 0.5) * bw
		if ground and k == centre:
			var style: String = "open" if open_front else "double" if p["door"] == "plain" else p["door"]
			parts.append_array(door(pre, style, x, face + 0.06, y, minf(1.0, fh / 2.8), Kit.shade(p["trim"], -0.25)))
		elif p["windows"] > 0 and (not open_front or not ground):
			parts.append(Kit.box("%sLattice%d_%d" % [pre, f, k], x, y + fh * 0.58, face + 0.05, bw * 0.62, fh * 0.42 * p["windowSize"], 0.1, Kit.PAPER, {"role": "glow"}))
		elif open_front and ground:
			parts.append(Kit.box("%sCounter%d" % [pre, k], x, y + 0.5, face + 0.3, bw * 0.9, 1.0, 0.5, Kit.shade(p["trim"], -0.2), {"solid": true}))
	var side := mini(p["windows"], maxi(1, int(Kit.js_round(d / 2.6))))
	var size := [0.8 * p["windowSize"], fh * 0.38 * p["windowSize"]]
	parts.append_array(windows_on("%sF%d" % [pre, f], "left", w, d, y + fh * 0.58, side, size, Kit.PAPER))
	parts.append_array(windows_on("%sF%d" % [pre, f], "right", w, d, y + fh * 0.58, side, size, Kit.PAPER))
	return parts


static func _balcony(p: Dictionary, pre: String, outer_w: float, outer_d: float, inner_d: float, y: float) -> Array:
	var front := outer_d / 2.0 + 0.9
	var back := inner_d / 2.0 - 0.05
	var w := outer_w - 0.4
	var parts := [Kit.box(pre + "Balcony", 0.0, y + 0.08, (front + back) / 2.0, w, 0.16, front - back, Kit.shade(p["trim"], -0.2), {"solid": true})]
	parts.append_array(Kit.railing(pre + "BalconyFront", [-w / 2.0, front - 0.06], [w / 2.0, front - 0.06], y + 0.16, 0.95, p["trim"]))
	for x: float in [-w / 2.0 + 0.6, 0.0, w / 2.0 - 0.6]:
		parts.append(Kit.beam("%sBalconyBrace%.1f" % [pre, x], [x, y - 0.9, outer_d / 2.0], [x, y - 0.02, front - 0.2], 0.14, 0.14, Kit.shade(p["trim"], -0.3)))
	if p["lanterns"]:
		for side: float in [-1.0, 1.0]:
			parts.append_array(Kit.lantern("%sBalconyLantern%s" % [pre, "R" if side > 0 else "L"], side * (w / 2.0 - 0.3), y + 2.1, front - 0.1))
	return parts


## Chinese timber hall. Options: prefix, porch (false drops the columned porch), bays, banner, openFront, sides, roof.
static func wuxia_hall(ctx: Dictionary, o := {}) -> Dictionary:
	var p: Dictionary = ctx["p"]
	var pre: String = o.get("prefix", "")
	var fh: float = p["floorHeight"]
	var parts := _plinth(pre, p["width"], p["depth"], p["plinth"])
	var w: float = p["width"]
	var d: float = p["depth"]
	var y: float = p["plinth"]
	var bays := _bay_count(w, o.get("bays"))
	for f in int(p["floors"]):
		var porch := 0.8 if f == 0 and o.get("porch", true) != false and p["columns"] else 0.0
		parts.append_array(_storey(p, {"prefix": pre, "w": w, "d": d, "y": y, "fh": fh, "index": f, "porch": porch, "bays": bays}, f == 0, o.get("openFront", false)))
		if f == int(p["floors"]) - 1:
			break
		var with_balcony: bool = f == 0 and p["balcony"]
		for part: Dictionary in Kit.eave_skirt("%sWaist%d" % [pre, f], w, d, y + fh + 0.05, 0.85, p["tile"]):
			if not (with_balcony and str(part["name"]).ends_with("EaveFront")):
				parts.append(part)
		parts.append(Kit.box("%sFloorBand%d" % [pre, f], 0.0, y + fh + 0.12, 0.0, w + 0.1, 0.24, d + 0.1, Kit.shade(p["trim"], -0.2)))
		if with_balcony:
			parts.append_array(_balcony(p, pre, w, d, d - 0.6, y + fh))
		y += fh
		w = maxf(MIN_STOREY, w - 0.6)
		d = maxf(MIN_STOREY, d - 0.6)
	y += fh
	if p["columns"]:
		for k in bays + 1:
			parts.append(Kit.box("%sBracket%d" % [pre, k], -w / 2.0 + 0.15 + k * (w - 0.3) / bays, y + 0.13, d / 2.0 - 0.2, 0.34, 0.26, 0.5, Kit.GOLD))
	var roof_size := [w, d]
	var roof_y := y + (0.26 if p["columns"] else 0.0)
	if p["doubleEave"]:
		roof_y = _double_eave(p, pre, w, d, roof_y, parts)
		roof_size = [maxf(MIN_STOREY, w - 1.0), maxf(MIN_STOREY, d - 1.0)]
	var top := Roofs.build_roof(p, o.get("roof", p["roof"]), roof_size[0] + 0.3, roof_size[1] + 0.3, roof_y, pre, o.get("sides", 4))
	parts.append_array(top["parts"])
	parts.append_array(_hall_decor(p, pre, o.get("banner", false)))
	return {"parts": parts, "top": top["top"]}


## Lower eave ring and clerestory of a double-eave hall (appended to `parts`); returns the new roof height.
static func _double_eave(p: Dictionary, pre: String, w: float, d: float, roof_y: float, parts: Array) -> float:
	var lower := {"y": roof_y + 0.05, "flare": 1.0, "curve": p["eaveCurve"] * 0.7, "scale": Kit.ornament_scale(minf(w, d)),
		"color": p["tile"], "upturn": p["eaveCurve"] > 0.0}
	var corners := [[w / 2.0 + 1.0, d / 2.0 + 1.0], [-w / 2.0 - 1.0, d / 2.0 + 1.0], [w / 2.0 + 1.0, -d / 2.0 - 1.0], [-w / 2.0 - 1.0, -d / 2.0 - 1.0]]
	parts.append_array(Kit.straight(Kit.eave_skirt(pre + "Lower", w, d, lower["y"], lower["flare"], p["tile"])
		+ Kit.flying_corners(pre + "Lower", corners, roof_y - 0.27, lower["curve"], p["tile"], lower["scale"])))
	parts.append(Roofs.upturned_eave(pre + "LowerEaveCurve", Kit.rectangle(w, d), true, lower))
	parts.append(Kit.box(pre + "Clerestory", 0.0, roof_y + 0.6, 0.0, maxf(MIN_STOREY, w - 1.0), 1.2, maxf(MIN_STOREY, d - 1.0), p["wall"], {"role": "wall"}))
	return roof_y + 1.2


static func _hall_decor(p: Dictionary, pre: String, banner: bool) -> Array:
	var parts := []
	var front: float = p["depth"] / 2.0
	var beam_y: float = p["plinth"] + p["floorHeight"]
	if p["sign"]:
		parts.append(Kit.box(pre + "SignFrame", 0.0, beam_y - 0.55, front + 0.02, 2.1, 0.75, 0.06, Kit.GOLD))
		parts.append(Kit.box(pre + "Signboard", 0.0, beam_y - 0.55, front + 0.07, 1.8, 0.55, 0.06, Kit.DARK))
	if banner:
		parts.append(Kit.box(pre + "BannerPole", p["width"] / 2.0 + 0.7, p["plinth"] + 2.2, front + 0.4, 0.1, 4.4, 0.1, Kit.DARK))
		parts.append(Kit.box(pre + "Banner", p["width"] / 2.0 + 0.7, p["plinth"] + 3.4, front + 0.85, 0.04, 1.5, 0.8, "#b8402f"))
	if p["lanterns"]:
		for side: float in [-1.0, 1.0]:
			parts.append_array(Kit.lantern("%sLantern%s" % [pre, "R" if side > 0 else "L"], side * (p["width"] / 2.0 - 0.5), beam_y - 0.8, front - 0.1))
	return parts


## Western-style house (forest, city, desert, wasteland). Options: storefront, awning, arcade, cornice, timber, patches.
static func western_house(ctx: Dictionary, o := {}) -> Dictionary:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var base := maxf(0.15, p["plinth"])
	var height: float = p["floors"] * fh
	var parts := [
		Kit.box("Foundation", 0.0, base / 2.0, 0.0, w + 0.4, base, d + 0.4, Kit.STONE, {"solid": true}),
		Kit.box("Walls", 0.0, base + height / 2.0, 0.0, w, height, d, p["wall"], {"solid": true, "role": "wall"}),
	]
	for f in int(p["floors"]):
		parts.append_array(_house_floor(p, o, f, base))
	parts.append_array(door("", p["door"], w * 0.3 if o.get("storefront", false) else 0.0, d / 2.0 + 0.07, base, minf(1.0, fh / 2.7), Kit.shade(p["trim"], -0.15)))
	parts.append_array(_house_extras(ctx, o, base, height))
	var top := Roofs.build_roof(p, p["roof"], w, d, base + height)
	parts.append_array(top["parts"])
	if p["chimney"] and not ["flat", "dome"].has(p["roof"]):
		var y0 := base + height
		var y1: float = top["top"] + 0.5
		var x: float = (-1.0 if (ctx["rand"] as Kit.Mulberry).next() < 0.5 else 1.0) * w * 0.28
		parts.append(Kit.box("Chimney", x, (y0 + y1) / 2.0, -d * 0.18, 0.65, y1 - y0, 0.65, Kit.shade(p["wall"], -0.35)))
	return {"parts": parts, "top": top["top"]}


static func _house_floor(p: Dictionary, o: Dictionary, f: int, base: float) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var size := [0.85 * p["windowSize"], 1.05 * p["windowSize"]]
	var y := base + f * fh
	var parts := []
	if f > 0 or o.get("timber", false):
		parts.append(Kit.box("FloorBand%d" % f, 0.0, y + 0.1, 0.0, w + 0.12, 0.2, d + 0.12, p["trim"]))
	if o.get("timber", false):
		for corner: Array in [[-1, -1], [1, -1], [1, 1], [-1, 1]]:
			parts.append(Kit.box("Post%d_%d_%d" % [f, corner[0], corner[1]], corner[0] * w / 2.0, y + fh / 2.0, corner[1] * d / 2.0, 0.3, fh, 0.3, p["trim"]))
	var wy := y + fh * 0.56
	if f == 0 and o.get("storefront", false):
		parts.append(Kit.box("Storefront", -w * 0.15, y + fh * 0.45, d / 2.0 + 0.05, w * 0.55, fh * 0.6, 0.1, Kit.GLASS, {"role": "glow"}))
	else:
		parts.append_array(windows_on("F%d" % f, "front", w, d, wy, p["windows"], size, Kit.GLASS, 0.9 if f == 0 else 0.0))
	parts.append_array(windows_on("F%d" % f, "back", w, d, wy, p["windows"], size, Kit.GLASS))
	var side := maxi(1, int(Kit.js_round(p["windows"] * d / w))) if p["windows"] != 0 else 0
	parts.append_array(windows_on("F%d" % f, "left", w, d, wy, side, size, Kit.GLASS))
	parts.append_array(windows_on("F%d" % f, "right", w, d, wy, side, size, Kit.GLASS))
	return parts


static func _house_extras(ctx: Dictionary, o: Dictionary, base: float, height: float) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var parts := []
	if p["balcony"] and p["floors"] >= 2:
		var y := base + fh
		var bw := minf(w - 0.6, 4.5)
		parts.append(Kit.box("Balcony", 0.0, y + 0.07, d / 2.0 + 0.6, bw, 0.14, 1.2, Kit.shade(p["trim"], -0.1), {"solid": true}))
		parts.append_array(Kit.railing("BalconyRail", [-bw / 2.0, d / 2.0 + 1.15], [bw / 2.0, d / 2.0 + 1.15], y + 0.14, 0.9, p["trim"]))
	if o.get("awning", false):
		parts.append(Kit.beam("Awning", [0.0, base + fh * 0.93, d / 2.0], [0.0, base + fh * 0.7, d / 2.0 + 1.5], minf(w - 0.3, 5.0), 0.08, p["accent"]))
	if o.get("cornice", false):
		parts.append(Kit.box("Cornice", 0.0, base + height - 0.15, 0.0, w + 0.3, 0.3, d + 0.3, p["trim"]))
	if o.get("arcade", false):
		parts.append_array(_arcade(p, base))
	if p["sign"]:
		parts.append(Kit.box("SignBand", 0.0, base + fh - 0.35, d / 2.0 + 0.1, w * 0.85, 0.55, 0.1, p["accent"]) if o.get("storefront", false)
			else Kit.box("Sign", 0.0, base + minf(fh, 2.9) * 0.93, d / 2.0 + 0.12, 1.6, 0.45, 0.08, p["accent"]))
	if p["lanterns"]:
		for side: float in [-1.0, 1.0]:
			parts.append(Kit.box("WallLamp%s" % ("R" if side > 0 else "L"), side * 0.95, base + 2.1, d / 2.0 + 0.14, 0.22, 0.32, 0.22, Kit.GLASS, {"role": "glow"}))
	if o.get("patches", false):
		var rand: Kit.Mulberry = ctx["rand"]
		for i in 4:
			var x := (rand.next() - 0.5) * (w - 1.2)
			var y := base + 0.6 + rand.next() * (height - 1.2)
			var pw := 0.6 + rand.next()
			var ph := 0.5 + rand.next() * 0.8
			parts.append(Kit.box("Patch%d" % i, x, y, d / 2.0 + 0.04, pw, ph, 0.06, Kit.shade(p["wall"], -0.3 if rand.next() < 0.5 else -0.15)))
	return parts


static func _arcade(p: Dictionary, base: float) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var n := maxi(3, int(Kit.js_round(w / 2.0)))
	var span := w / n
	var parts := []
	for i in n + 1:
		parts.append(Kit.column("ArcadeColumn%d" % i, -w / 2.0 + i * span, d / 2.0 + 1.4, base, fh * 0.75, 0.3, p["wall"]))
	for i in n:
		parts.append(Kit.shaped("cylinder", "Arch%d" % i, -w / 2.0 + (i + 0.5) * span, base + fh * 0.75, d / 2.0 + 1.4, span - 0.3, 0.3, span - 0.3,
			Kit.shade(p["wall"], -0.08), {"segments": 12, "rx": PI / 2.0}))
	parts.append(Kit.box("ArcadeRoof", 0.0, base + fh - 0.15, d / 2.0 + 0.75, w + 0.2, 0.3, 1.6, p["wall"]))
	return parts
