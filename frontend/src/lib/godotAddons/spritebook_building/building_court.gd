@tool
extends RefCounted
## Shared pieces for the second wave of wuxia classes of the SpriteBook Building add-on: walled compounds (ancestral
## hall, academy, mansion), stone lions, flagpoles, drums, jars, weapon racks, training dummies, carts, open timber
## frames and deck railings. The numbers follow the web Building Generator so rebuilt buildings match their export.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const Wuxia := preload("building_wuxia.gd")

const PAVING := "#b9b1a1"
const WATER := "#4f7f8f"
const BRONZE := "#6f6247"
## Smallest size any generated part may have, so extreme parameters never produce empty meshes.
const MIN_PART := 0.1
const WALL_T := 0.4
const GATE_W := 2.6


static func clampf2(v: float, low: float, high: float) -> float:
	return maxf(low, minf(high, v))


static func at_least(v: float, low := MIN_PART) -> float:
	return maxf(low, v)


## A build context with some parameters replaced (the same random sequence and style).
static func with_params(ctx: Dictionary, patch: Dictionary) -> Dictionary:
	var p: Dictionary = (ctx["p"] as Dictionary).duplicate()
	p.merge(patch, true)
	return {"p": p, "rand": ctx["rand"], "style": ctx["style"]}


static func masonry(p: Dictionary) -> String:
	return Kit.shade(p["wall"], -0.38)


static func timber(p: Dictionary) -> String:
	return Kit.shade(p["trim"], -0.3)


static func side_name(side: float) -> String:
	return "R" if side > 0 else "L"


## Parts of a Chinese timber hall (Bodies.wuxia_hall) with hall options `o`.
static func hall(ctx: Dictionary, o := {}) -> Array:
	return Bodies.wuxia_hall(ctx, o)["parts"]


## A crouching stone guardian: plinth, body and head.
static func stone_lion(name: String, x: float, z: float, s := 1.0) -> Array:
	return [
		Kit.box(name + "Base", x, 0.25 * s, z, 0.9 * s, 0.5 * s, 1.1 * s, Kit.STONE, {"solid": true}),
		Kit.shaped("dome", name + "Body", x, 0.5 * s, z, 0.75 * s, 0.8 * s, 0.95 * s, Kit.shade(Kit.STONE, 0.1), {"segments": 8}),
		Kit.shaped("dome", name + "Head", x, 1.1 * s, z + 0.15 * s, 0.6 * s, 0.55 * s, 0.55 * s, Kit.shade(Kit.STONE, 0.15), {"segments": 8}),
	]


## A pair of lions either side of x = 0.
static func lion_pair(prefix: String, gap: float, z: float, scale := 1.0) -> Array:
	var parts := []
	for side: float in [-1.0, 1.0]:
		parts.append_array(stone_lion("%sLion%s" % [prefix, side_name(side)], side * gap / 2.0, z, scale))
	return parts


## A flagpole with a hanging banner.
static func flagpole(name: String, x: float, z: float, height: float, cloth: String) -> Array:
	return [
		Kit.box(name + "Foot", x, 0.2, z, 0.6, 0.4, 0.6, Kit.STONE, {"solid": true}),
		Kit.column(name + "Pole", x, z, 0.4, height, 0.16, Kit.DARK),
		Kit.box(name + "Flag", x + 0.55, 0.4 + height * 0.82, z, 1.0, minf(1.6, height * 0.25), 0.04, cloth),
	]


## A drum lying on its side on a small timber stand, facing +z.
static func drum_stand(name: String, x: float, z: float, size: float, p: Dictionary) -> Array:
	return [
		Kit.box(name + "StandL", x - size * 0.45, size * 0.45, z, 0.12, size * 0.9, 0.12, timber(p)),
		Kit.box(name + "StandR", x + size * 0.45, size * 0.45, z, 0.12, size * 0.9, 0.12, timber(p)),
		Kit.shaped("cylinder", name + "Drum", x, size * 0.75, z, size * 0.8, size * 0.55, size * 0.8, "#9c3b2c", {"segments": 12, "rx": PI / 2.0}),
		Kit.shaped("cylinder", name + "Skin", x, size * 0.75, z + size * 0.28, size * 0.7, 0.03, size * 0.7, "#e3d2a8", {"segments": 12, "rx": PI / 2.0}),
	]


## A big glazed jar with a lid.
static func jar(name: String, x: float, z: float, height: float, color: String) -> Array:
	return [
		Kit.shaped("cylinder", name, x, height / 2.0, z, height * 0.75, height, height * 0.75, color, {"segments": 10, "top": 0.7, "solid": true}),
		Kit.shaped("cylinder", name + "Lid", x, height + 0.05, z, height * 0.5, 0.1, height * 0.5, Kit.shade(color, -0.3), {"segments": 10}),
	]


## A wooden weapon rack with a few staves.
static func weapon_rack(name: String, x: float, z: float, p: Dictionary) -> Array:
	var wood := timber(p)
	var parts := [
		Kit.box(name + "PostL", x - 0.8, 0.8, z, 0.1, 1.6, 0.1, wood), Kit.box(name + "PostR", x + 0.8, 0.8, z, 0.1, 1.6, 0.1, wood),
		Kit.box(name + "Bar", x, 1.45, z, 1.8, 0.1, 0.1, wood), Kit.box(name + "Shelf", x, 0.35, z, 1.8, 0.08, 0.3, wood),
	]
	var offsets := [-0.5, 0.0, 0.5]
	for i in offsets.size():
		parts.append(Kit.box("%sStaff%d" % [name, i], x + offsets[i], 0.95, z + 0.05, 0.05, 1.7, 0.05, "#8a8f96"))
	return parts


## A wooden training dummy: post with two arm pegs.
static func training_dummy(name: String, x: float, z: float, p: Dictionary) -> Array:
	return [
		Kit.column(name + "Post", x, z, 0.0, 1.8, 0.32, timber(p)),
		Kit.box(name + "ArmL", x - 0.2, 1.25, z + 0.18, 0.08, 0.08, 0.45, Kit.shade(p["trim"], -0.1), {"ry": -0.4}),
		Kit.box(name + "ArmR", x + 0.2, 1.25, z + 0.18, 0.08, 0.08, 0.45, Kit.shade(p["trim"], -0.1), {"ry": 0.4}),
	]


## A hand cart: bed and two wheels.
static func cart(name: String, x: float, z: float, p: Dictionary) -> Array:
	var parts := [
		Kit.box(name + "Bed", x, 0.7, z, 1.2, 0.25, 2.0, Kit.shade(p["trim"], -0.15), {"solid": true}),
		Kit.box(name + "Shaft", x, 0.6, z + 1.5, 0.8, 0.08, 1.2, timber(p)),
	]
	for side: float in [-1.0, 1.0]:
		parts.append(Kit.shaped("cylinder", "%sWheel%s" % [name, side_name(side)], x + side * 0.68, 0.45, z, 0.9, 0.1, 0.9, Kit.DARK, {"segments": 10, "rz": PI / 2.0}))
	return parts


static func _compound_walls(p: Dictionary, w: float, d: float) -> Array:
	var t := WALL_T
	var side := at_least(d - 2.0 * t)
	var piece := at_least((w - GATE_W) / 2.0, 0.3)
	var parts: Array = Wuxia._enclosure_wall("BackWall", 0.0, -d / 2.0 + t / 2.0, w, t, p) + Wuxia._enclosure_wall("LeftWall", -w / 2.0 + t / 2.0, 0.0, t, side, p) \
		+ Wuxia._enclosure_wall("RightWall", w / 2.0 - t / 2.0, 0.0, t, side, p)
	for s: float in [-1.0, 1.0]:
		parts.append_array(Wuxia._enclosure_wall("FrontWall" + side_name(s), s * (GATE_W / 2.0 + piece / 2.0), d / 2.0 - t / 2.0, piece, t, p))
	return parts


## Gate of a compound. Options: gate ("roofed" or "arch"), lions.
static func _compound_gate(ctx: Dictionary, o: Dictionary, d: float) -> Array:
	var p: Dictionary = ctx["p"]
	var z := d / 2.0 - WALL_T / 2.0
	var parts: Array = Bodies.door("Gate", "double", 0.0, z, 0.0, 1.0, Kit.shade(p["trim"], -0.2))
	if o.get("gate") == "arch":
		var arch: Array = Wuxia._pailou(with_params(ctx, {"width": GATE_W + 3.4, "floorHeight": 2.6, "sign": true, "columns": true}))
		parts.append_array(Kit.translate(arch, 0.0, 0.0, d / 2.0 + 1.6, "Arch"))
	else:
		var gate_params := p.duplicate()
		gate_params["overhang"] = 0.35
		parts.append_array(Kit.translate(Roofs.build_roof(gate_params, "yingshan", GATE_W + 0.6, WALL_T + 0.8, 3.1, "Gate")["parts"], 0.0, 0.0, z))
		for side: float in [-1.0, 1.0]:
			parts.append(Kit.column("GatePost" + side_name(side), side * (GATE_W / 2.0 + 0.05), z, 0.0, 3.1, 0.3, p["trim"]))
	if o.get("lions", false):
		parts.append_array(lion_pair("Gate", GATE_W + 1.6, d / 2.0 + 0.9))
	if p["lanterns"]:
		for side: float in [-1.0, 1.0]:
			parts.append_array(Kit.lantern("GateLantern" + side_name(side), side * 1.1, 2.6, d / 2.0 + 0.3))
	return parts


static func _compound_wings(ctx: Dictionary, w: float, d: float) -> Array:
	var wing_d := clampf2(w * 0.2, 2.0, 4.6)
	var wing_w := clampf2(d * 0.32, 2.0, 7.0)
	var wing := with_params(ctx, {"width": wing_w, "depth": wing_d, "floors": 1, "plinth": 0.3, "roof": "yingshan", "balcony": false,
		"sign": false, "lanterns": false, "doubleEave": false})
	var parts := []
	for side: float in [-1.0, 1.0]:
		var body := hall(wing, {"prefix": "WingL" if side < 0 else "WingR", "porch": false})
		parts.append_array(Kit.translate(Kit.rotate_y(body, -side * PI / 2.0), side * (w / 2.0 - WALL_T - wing_d / 2.0 - 0.6), 0.0, d * 0.08))
	return parts


## Walled compound: court paving, enclosure walls, main hall at the back and the chosen gate, wings and extras.
## Options: gate ("roofed" or "arch"), wings, lions, middleHall, signboard.
static func compound(ctx: Dictionary, o: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var parts := [Kit.box("Court", 0.0, 0.05, 0.0, at_least(w - 0.8), 0.1, at_least(d - 0.8), PAVING)]
	parts.append_array(_compound_walls(p, w, d))
	var middle_hall: bool = o.get("middleHall", false)
	var hall_d := clampf2(d * (0.24 if middle_hall else 0.32), 2.0, 6.5)
	var hall_w := clampf2(w * 0.68, 2.0, maxf(2.0, w - 2.0))
	var main := hall(with_params(ctx, {"width": hall_w, "depth": hall_d, "plinth": maxf(0.45, p["plinth"]), "balcony": false,
		"sign": o.get("signboard", p["sign"]), "lanterns": false}), {"prefix": "Main"})
	parts.append_array(Kit.translate(main, 0.0, 0.0, -d / 2.0 + WALL_T + hall_d / 2.0 + 0.8))
	if middle_hall:
		var middle := hall(with_params(ctx, {"width": hall_w * 0.85, "depth": hall_d * 0.8, "floors": 1, "plinth": 0.3, "balcony": false,
			"sign": false, "lanterns": p["lanterns"]}), {"prefix": "Middle", "porch": false})
		parts.append_array(Kit.translate(middle, 0.0, 0.0, -d * 0.02))
	if o.get("wings", false):
		parts.append_array(_compound_wings(ctx, w, d))
	parts.append_array(_compound_gate(ctx, o, d))
	return parts


## Open timber frame with a roof: columns at the corners of w x d from height `base`, used by kiosks, stages and sheds.
static func open_frame(ctx: Dictionary, w: float, d: float, base: float, height: float, prefix := "") -> Array:
	var p: Dictionary = ctx["p"]
	var hw := at_least(w / 2.0 - 0.2)
	var hd := at_least(d / 2.0 - 0.2)
	var corners := [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
	var parts := []
	for k in 4:
		parts.append(Kit.column("%sColumn%d" % [prefix, k], corners[k][0], corners[k][1], base, height, 0.28, p["trim"], {"solid": true}))
	for k in 4:
		var a: Array = corners[k]
		var b: Array = corners[(k + 1) % 4]
		parts.append(Kit.beam("%sLintel%d" % [prefix, k], [a[0], base + height - 0.2, a[1]], [b[0], base + height - 0.2, b[1]], 0.2, 0.28, p["accent"]))
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.2, d + 0.2, base + height, prefix)["parts"])
	return parts


## Railings along the back and both sides of a raised deck (the front stays open).
static func deck_rails(prefix: String, w: float, d: float, y: float, color: String) -> Array:
	var hw := at_least(w / 2.0)
	var hd := at_least(d / 2.0)
	return Kit.railing(prefix + "Back", [-hw, -hd], [hw, -hd], y, 0.8, color) + Kit.railing(prefix + "Left", [-hw, -hd], [-hw, hd], y, 0.8, color) \
		+ Kit.railing(prefix + "Right", [hw, -hd], [hw, hd], y, 0.8, color)
