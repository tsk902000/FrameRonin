@tool
extends RefCounted
## Third-wave wuxia builders of the SpriteBook Building add-on, part two: city-wall defences, a stockade gate, a
## reviewing stand and a stable, five bridges, garden structures and waterside buildings. The numbers follow
## lib/wuxiaBuildingsWorks.ts, so rebuilt buildings match their web export.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Wuxia := preload("building_wuxia.gd")
const C := preload("building_court.gd")
const Props := preload("building_props.gd")

const BALUSTRADE := "#d9d4c7"
const ROPE := "#8a7550"
const ARC_SEGMENTS := 9
const RIM_SEGMENTS := 16
const SQRT2 := 1.4142135623730951


static func build(key: String, ctx: Dictionary) -> Array:
	match key:
		"barbican": return _barbican(ctx["p"])
		"wallcorner": return _wall_corner(ctx["p"])
		"bastion": return _bastion(ctx["p"])
		"stockade": return _stockade_gate(ctx["p"])
		"reviewing": return _reviewing_stand(ctx)
		"stable": return _stable(ctx["p"])
		"slabbridge": return _slab_bridge(ctx["p"])
		"zigzag": return _zigzag_bridge(ctx["p"])
		"ropebridge": return _rope_bridge(ctx["p"])
		"pavilionbridge": return _pavilion_bridge(ctx)
		"multiarch": return _multi_arch_bridge(ctx["p"])
		"rockery": return _rockery(ctx)
		"moongate": return _moon_gate(ctx["p"])
		"stoneboat": return _stone_boat(ctx)
		"pergola": return _pergola(ctx["p"])
		"ferry": return _ferry(ctx)
		"fishinghut": return _fishing_hut(ctx)
	return []


static func _barbican(p: Dictionary) -> Array:
	var h: float = p["floorHeight"] * 1.7
	var stone := C.masonry(p)
	var r := C.at_least(minf(p["width"] / 2.0, p["depth"]), 2.0)
	var t := C.clampf2(r * 0.15, 1.0, 3.0)
	var mid := r - t / 2.0
	var chord := 2.0 * r * sin(PI / (2.0 * ARC_SEGMENTS))
	var gate := minf(4.2, h - 1.2)
	var cz: float = -p["depth"] / 2.0
	var parts := []
	for k in ARC_SEGMENTS:
		var a := -PI / 2.0 + (k + 0.5) * PI / ARC_SEGMENTS
		var s := sin(a)
		var c := cos(a)
		if k == (ARC_SEGMENTS - 1) / 2:
			parts.append(Kit.box("GateLintel", s * mid, gate + (h - gate) / 2.0, cz + c * mid, chord + 0.1, C.at_least(h - gate), t, stone, {"ry": a, "solid": true}))
			parts.append(Kit.box("GateDoor", s * (r - t), gate / 2.0, cz + c * (r - t), chord * 0.8, gate, 0.15, Kit.shade(p["trim"], -0.3), {"ry": a}))
		else:
			parts.append(Kit.box("Arc%d" % k, s * mid, h / 2.0, cz + c * mid, chord + 0.1, h, t, stone, {"ry": a, "solid": true, "role": "wall"}))
		parts.append(Kit.box("Merlon%d" % k, s * (r - 0.2), h + 0.4, cz + c * (r - 0.2), 0.75, 0.8, 0.4, stone, {"ry": a}))
	var loft := C.clampf2(chord * 1.4, 2.0, 6.0)
	var z := cz + mid
	parts.append(Kit.box("Loft", 0.0, h + 1.3, z, loft, 2.6, t, p["wall"], {"role": "wall"}))
	parts.append_array(Kit.translate(Roofs.build_roof(p, p["roof"], loft + 0.4, t + 0.8, h + 2.6, "Loft")["parts"], 0.0, 0.0, z))
	return parts


static func _wall_corner(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h: float = p["floorHeight"] * 1.7
	var stone := C.masonry(p)
	var t := C.clampf2(minf(w, d) * 0.25, 1.5, 4.0)
	var arm_z := C.at_least(d - t)
	var parts := [
		Kit.box("ArmX", 0.0, h / 2.0, -d / 2.0 + t / 2.0, w, h, t, stone, {"solid": true, "role": "wall"}),
		Kit.box("ArmZ", -w / 2.0 + t / 2.0, h / 2.0, t / 2.0, t, h, arm_z, stone, {"solid": true, "role": "wall"}),
	]
	parts.append_array(Wuxia._crenellations("OuterX", w, h, -d / 2.0 + 0.2, stone))
	parts.append_array(Kit.translate(Kit.rotate_y(Wuxia._crenellations("OuterZ", arm_z, h, 0.0, stone), PI / 2.0), -w / 2.0 + 0.2, 0.0, t / 2.0))
	parts.append(Kit.box("ParapetX", 0.0, h + 0.3, -d / 2.0 + t - 0.15, w, 0.6, 0.3, stone))
	parts.append(Kit.box("ParapetZ", -w / 2.0 + t - 0.15, h + 0.3, t / 2.0, 0.3, 0.6, arm_z, stone))
	parts.append(Kit.box("Turret", -w / 2.0 + t / 2.0, h + 1.2, -d / 2.0 + t / 2.0, t * 0.8, 2.4, t * 0.8, p["wall"], {"role": "wall"}))
	parts.append_array(Kit.translate(Roofs.build_roof(p, p["roof"], t + 0.6, t + 0.6, h + 2.4, "Turret")["parts"], -w / 2.0 + t / 2.0, 0.0, -d / 2.0 + t / 2.0))
	return parts


static func _bastion(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h: float = p["floorHeight"] * 1.7
	var stone := C.masonry(p)
	var t := C.clampf2(d * 0.35, 1.5, 4.0)
	var bw := C.clampf2(w * 0.4, 1.5, 8.0)
	var bd := C.at_least(d - t, 0.5)
	var bz := -d / 2.0 + t + bd / 2.0
	var hut_w := C.clampf2(bw * 0.5, 1.0, 3.0)
	var hut_d := C.clampf2(bd * 0.5, 1.0, 3.0)
	var parts := [
		Kit.box("Wall", 0.0, h / 2.0, -d / 2.0 + t / 2.0, w, h, t, stone, {"solid": true, "role": "wall"}),
		Kit.box("Bastion", 0.0, h / 2.0, bz, bw, h, bd, stone, {"solid": true, "role": "wall"}),
	]
	parts.append_array(Wuxia._crenellations("Wall", w, h, -d / 2.0 + t - 0.2, stone) + Wuxia._crenellations("Bastion", bw, h, d / 2.0 - 0.2, stone))
	for k in 3:
		parts.append(Kit.box("Slit%d" % k, -bw / 2.0 + (k + 0.5) * bw / 3.0, h * 0.6, d / 2.0 + 0.03, 0.2, 0.7, 0.06, Kit.DARK))
	parts.append(Kit.box("Hut", 0.0, h + 1.0, bz, hut_w, 2.0, hut_d, p["wall"], {"role": "wall"}))
	parts.append_array(Kit.translate(Roofs.build_roof(p, p["roof"], hut_w + 0.4, hut_d + 0.4, h + 2.0, "Hut")["parts"], 0.0, 0.0, bz))
	return parts


static func _stockade_gate(p: Dictionary) -> Array:
	var w: float = p["width"]
	var h := C.clampf2(p["floorHeight"] * 1.2, 2.6, 5.0)
	var wood := C.timber(p)
	var count := int(C.clampf2(floorf((w / 2.0 - 1.5) / 0.36), 1, 30))
	var parts := []
	for s: float in [-1.0, 1.0]:
		for i in count:
			var x := s * (1.68 + i * 0.36)
			var name := "Log%s%d" % [C.side_name(s), i]
			parts.append(Kit.column(name, x, 0.0, 0.0, h, 0.35, wood, {"solid": true}))
			parts.append(Kit.shaped("cylinder", name + "Tip", x, h + 0.2, 0.0, 0.35, 0.4, 0.35, wood, {"segments": 6, "top": 0.0}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.column("GatePost" + C.side_name(s), s * 1.4, 0.0, 0.0, h + 2.4, 0.45, Kit.shade(wood, -0.1), {"solid": true}))
		parts.append(Kit.box("Door" + C.side_name(s), s * 0.68, h * 0.4, 0.0, 1.3, h * 0.8, 0.15, Kit.shade(wood, 0.1)))
		parts.append_array(C.flagpole("Banner" + C.side_name(s), s * 2.4, 0.8, h + 1.5, p["accent"]))
	parts.append(Kit.box("Platform", 0.0, h + 0.4, 0.0, 4.0, 0.2, 2.0, Kit.shade(wood, 0.15), {"solid": true}))
	parts.append_array(Kit.railing("PlatformRail", [-2.0, 1.0], [2.0, 1.0], h + 0.5, 0.9, wood, 0.8))
	parts.append_array(Roofs.build_roof(p, p["roof"], 4.4, 2.6, h + 2.4)["parts"])
	return parts


static func _reviewing_stand(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["plinth"] * 2.0 + 1.5, 1.5, 4.0)
	var parts := [
		Kit.box("Platform", 0.0, h / 2.0, 0.0, w, h, d, C.masonry(p), {"solid": true, "role": "wall"}),
		Kit.beam("Steps", [0.0, 0.0, d / 2.0 + h * 1.6], [0.0, h, d / 2.0], 2.4, 0.2, Kit.STONE, {"solid": true}),
	]
	parts.append_array(C.deck_rails("Rail", w, d, h, p["trim"]))
	parts.append_array(C.open_frame(ctx, C.clampf2(w * 0.5, 2.0, 6.0), C.clampf2(d * 0.5, 2.0, 6.0), h, p["floorHeight"], "Pavilion"))
	var flags: Array = C.flagpole("FlagL", -w / 2.0 + 0.6, d / 2.0 - 0.6, 5.0, p["accent"]) + C.flagpole("FlagR", w / 2.0 - 0.6, d / 2.0 - 0.6, 5.0, p["accent"])
	parts.append_array(Kit.translate(flags, 0.0, h, 0.0))
	parts.append_array(Kit.translate(C.drum_stand("War", w / 2.0 - 1.2, -d / 4.0, 1.4, p), 0.0, h, 0.0))
	return parts


static func _stable(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var n := int(C.clampf2(Kit.js_round(w / 2.4), 1, 10))
	var h := C.clampf2(p["floorHeight"], 2.4, 4.0)
	var wood := C.timber(p)
	var bay := w / n
	var parts := [Kit.box("BackWall", 0.0, h / 2.0, -d / 2.0 + 0.15, w, h, 0.3, p["wall"], {"solid": true, "role": "wall"})]
	for i in n + 1:
		parts.append(Kit.column("Post%d" % i, -w / 2.0 + i * bay, d / 2.0 - 0.15, 0.0, h, 0.22, p["trim"], {"solid": true}))
	for i in range(1, n):
		parts.append(Kit.box("Divider%d" % i, -w / 2.0 + i * bay, 0.7, 0.0, 0.1, 1.4, C.at_least(d - 0.6), wood))
	for i in n:
		parts.append(Kit.box("Trough%d" % i, -w / 2.0 + (i + 0.5) * bay, 0.4, -d / 2.0 + 0.6, C.at_least(bay - 0.6), 0.5, 0.5, wood))
	parts.append_array(Props.prop("hay", "Hay", w / 2.0 + 1.2, 0.0, p))
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.4, d + 0.6, h)["parts"])
	return parts


static func _slab_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width: float = p["depth"]
	var n := int(C.clampf2(Kit.js_round(span / 3.0), 1, 8))
	var parts := [
		Kit.box("Water", 0.0, 0.02, 0.0, C.at_least(span - 0.4), 0.04, width + 4.0, C.WATER),
		Kit.box("Deck", 0.0, 0.9, 0.0, span, 0.3, width, Kit.shade(Kit.STONE, 0.05), {"solid": true}),
	]
	for i in range(1, n):
		parts.append(Kit.box("Pier%d" % i, -span / 2.0 + i * span / n, 0.4, 0.0, 0.6, 0.8, width + 0.2, Kit.STONE, {"solid": true}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Abutment" + C.side_name(s), s * (span / 2.0 + 0.5), 0.45, 0.0, 1.0, 0.9, width + 0.4, Kit.STONE, {"solid": true}))
		parts.append(Kit.box("Curb" + C.side_name(s), 0.0, 1.2, s * (width / 2.0 - 0.1), span, 0.3, 0.2, Kit.STONE))
		parts.append(Kit.beam("Ramp" + C.side_name(s), [s * (span / 2.0 + 2.5), 0.05, 0.0], [s * (span / 2.0 + 1.0), 1.05, 0.0], width * 0.8, 0.2, Kit.STONE, {"solid": true}))
	return parts


static func _zigzag_point(k: int, n: int, w: float, amp: float) -> Array:
	var z := 0.0 if k == 0 or k == n else (amp if k % 2 == 1 else -amp)
	return [-w / 2.0 + k * w / n, z]


static func _zigzag_bridge(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var n := int(C.clampf2(Kit.js_round(w / 2.5), 3, 9))
	var amp := C.clampf2(d / 2.0 - 1.0, 0.3, 4.0)
	var deck := Kit.shade(Kit.STONE, 0.1)
	var parts := [Kit.box("Water", 0.0, 0.02, 0.0, w + 2.0, 0.04, C.at_least(d + 2.0), C.WATER)]
	for k in n:
		var a := _zigzag_point(k, n, w, amp)
		var b := _zigzag_point(k + 1, n, w, amp)
		var length := Kit.hypot2(b[0] - a[0], b[1] - a[1])
		var nx: float = -(b[1] - a[1]) / length * 0.65
		var nz: float = (b[0] - a[0]) / length * 0.65
		parts.append(Kit.column("Pier%d" % k, a[0], a[1], 0.0, 0.6, 0.6, Kit.STONE, {"solid": true}))
		parts.append(Kit.beam("Deck%d" % k, [a[0], 0.6, a[1]], [b[0], 0.6, b[1]], 1.4, 0.2, deck, {"solid": true}))
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.beam("Rail%d%s" % [k, C.side_name(s)], [a[0] + s * nx, 1.0, a[1] + s * nz], [b[0] + s * nx, 1.0, b[1] + s * nz], 0.12, 0.12, BALUSTRADE))
	var e := _zigzag_point(n, n, w, amp)
	parts.append(Kit.column("Pier%d" % n, e[0], e[1], 0.0, 0.6, 0.6, Kit.STONE, {"solid": true}))
	return parts


## A point on a parabola across the span: height `top` at the ends, `top - sag` in the middle.
static func _sag_point(t: float, span: float, top: float, sag: float) -> Array:
	var u := 2.0 * t - 1.0
	return [-span / 2.0 + t * span, top - sag * (1.0 - u * u)]


static func _rope_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width := C.clampf2(p["depth"], 1.0, 3.0)
	var sag := C.clampf2(span * 0.08, 0.3, 2.0)
	var y0 := 2.2
	var wood := C.timber(p)
	var n := int(C.clampf2(Kit.js_round(span / 0.8), 4, 30))
	var ropes := 8
	var parts := []
	for i in n:
		var q := _sag_point((i + 0.5) / n, span, y0, sag)
		parts.append(Kit.box("Plank%d" % i, q[0], q[1], 0.0, span / n * 0.85, 0.08, width, Kit.shade(wood, 0.15), {"solid": true}))
	for s: float in [-1.0, 1.0]:
		for j in ropes:
			var a := _sag_point(float(j) / ropes, span, y0, sag)
			var b := _sag_point(float(j + 1) / ropes, span, y0, sag)
			parts.append(Kit.beam("Rope%s%d" % [C.side_name(s), j], [a[0], a[1] + 1.0, s * width / 2.0], [b[0], b[1] + 1.0, s * width / 2.0], 0.05, 0.05, ROPE))
	for s: float in [-1.0, 1.0]:
		var x := s * (span / 2.0 + 0.3)
		var tag := C.side_name(s)
		for z: float in [-1.0, 1.0]:
			parts.append(Kit.column("Tower%s%s" % [tag, "F" if z > 0 else "B"], x, z * (width / 2.0 + 0.2), 0.0, y0 + 1.4, 0.3, wood, {"solid": true}))
		parts.append(Kit.box("TowerBar" + tag, x, y0 + 1.3, 0.0, 0.2, 0.2, width + 0.6, wood))
		parts.append(Kit.beam("Ramp" + tag, [s * (span / 2.0 + 2.6), 0.05, 0.0], [s * span / 2.0, y0, 0.0], width, 0.15, wood, {"solid": true}))
	return parts


static func _pavilion_bridge(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var span: float = p["width"]
	var width: float = p["depth"]
	var rise := C.clampf2(span * 0.12, 0.8, 2.5)
	var segments := 8
	var parts := [Kit.box("Water", 0.0, 0.02, 0.0, span + 2.0, 0.04, width + 4.0, C.WATER)]
	for i in segments:
		var a := _sag_point(float(i) / segments, span, 0.35, -rise)
		var b := _sag_point(float(i + 1) / segments, span, 0.35, -rise)
		parts.append(Kit.beam("Deck%d" % i, [a[0], a[1], 0.0], [b[0], b[1], 0.0], width, 0.5, Kit.shade(Kit.STONE, 0.1), {"solid": true}))
		for s: float in [-1.0, 1.0]:
			var z := s * (width / 2.0 - 0.12)
			parts.append(Kit.beam("Parapet%s%d" % [C.side_name(s), i], [a[0], a[1] + 0.5, z], [b[0], b[1] + 0.5, z], 0.2, 0.5, BALUSTRADE))
	var size := C.clampf2(width + 0.4, 2.4, 6.0)
	parts.append_array(Kit.translate(Wuxia._pavilion(C.with_params(ctx, {"width": size, "plinth": 0.2}), 4), 0.0, 0.35 + rise + 0.25, 0.0, "Kiosk"))
	return parts


static func _multi_arch_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width: float = p["depth"]
	var n := int(C.clampf2(Kit.js_round(span / 4.0), 3, 9))
	var top := C.clampf2(span * 0.04 + 1.6, 1.6, 3.0)
	var bay := span / n
	var parts := [Kit.box("Water", 0.0, 0.02, 0.0, span + 2.0, 0.04, width + 6.0, C.WATER)]
	for i in n:
		var x := -span / 2.0 + (i + 0.5) * bay
		var body := C.at_least(1.0 + (top - 1.0) * (1.0 - absf(x) / (span / 2.0)) - 0.25)
		var arch := C.at_least(bay - 0.9)
		parts.append(Kit.box("Body%d" % i, x, body / 2.0, 0.0, bay, body, width, Kit.STONE, {"solid": true}))
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.shaped("cylinder", "Arch%d%s" % [i, "F" if s > 0 else "B"], x, 0.2, s * (width / 2.0 + 0.02), arch, 0.04, arch, Kit.DARK, {"segments": 12, "rx": PI / 2.0}))
	for s: float in [-1.0, 1.0]:
		var z := s * (width / 2.0 - 0.12)
		var end := "F" if s > 0 else "B"
		parts.append(Kit.beam("Deck" + C.side_name(s), [s * span / 2.0, 1.0, 0.0], [0.0, top, 0.0], width, 0.5, Kit.shade(Kit.STONE, 0.08), {"solid": true}))
		parts.append(Kit.beam("ParapetL" + end, [-span / 2.0, 1.45, z], [0.0, top + 0.45, z], 0.2, 0.6, BALUSTRADE))
		parts.append(Kit.beam("ParapetR" + end, [0.0, top + 0.45, z], [span / 2.0, 1.45, z], 0.2, 0.6, BALUSTRADE))
		parts.append(Kit.beam("Ramp" + C.side_name(s), [s * (span / 2.0 + 2.5), 0.05, 0.0], [s * span / 2.0, 1.0, 0.0], width * 0.9, 0.3, Kit.STONE, {"solid": true}))
	return parts


static func _rockery(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var layers := int(C.clampf2(p["floors"] + 1, 2, 4))
	var lh := C.clampf2(p["floorHeight"] * 0.5, 1.0, 2.2)
	var summit := layers * lh * 0.9
	var parts := [Kit.box("Pond", w * 0.3, 0.03, d * 0.35, w * 0.5, 0.06, d * 0.35, C.WATER)]
	for j in layers:
		var count := maxi(1, 5 - j * 2)
		var scale := 1.0 - j * 0.28
		for k in count:
			var a := k * PI * 2.0 / count + j * 0.7
			var r := w / 2.0 * 0.45 * scale
			parts.append(Kit.shaped("dome", "Rock%d_%d" % [j, k], sin(a) * r, j * lh, cos(a) * r * d / w, w * 0.42 * scale, lh * 1.5, d * 0.42 * scale,
				Kit.shade(Kit.STONE, 0.08 if j % 2 == 1 else -0.08), {"segments": 7}))
	parts.append(Kit.beam("Path", [w / 2.0 + 0.5, 0.0, d / 2.0], [0.0, summit, 0.0], 0.8, 0.15, Kit.shade(Kit.STONE, 0.15)))
	if p["columns"]:
		var kiosk := Wuxia._pavilion(C.with_params(ctx, {"width": C.clampf2(w * 0.25, 1.8, 3.2), "plinth": 0.2}), 6)
		parts.append_array(Kit.translate(kiosk, 0.0, summit, 0.0, "Kiosk"))
	return parts


static func _moon_gate(p: Dictionary) -> Array:
	var w: float = p["width"]
	var t := C.clampf2(p["depth"] * 0.4, 0.4, 0.8)
	var h := C.clampf2(p["floorHeight"], 2.6, 4.5)
	var r := C.clampf2(minf(w * 0.3, (h - 0.5) / 2.0), 0.5, 1.8)
	var cy := r + 0.2
	var bands := 8
	var band := 2.0 * r / bands
	var parts := [
		Kit.box("Foot", 0.0, 0.1, 0.0, w, 0.2, t, p["wall"], {"solid": true, "role": "wall"}),
		Kit.box("Upper", 0.0, (cy + r + h) / 2.0, 0.0, w, C.at_least(h - cy - r), t, p["wall"], {"solid": true, "role": "wall"}),
	]
	for j in bands:
		var ym := cy - r + (j + 0.5) * band
		var half := sqrt(maxf(0.0, r * r - (ym - cy) * (ym - cy)))
		var piece := C.at_least(w / 2.0 - half)
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.box("Band%s%d" % [C.side_name(s), j], s * (w / 2.0 + half) / 2.0, ym, 0.0, piece, band + 0.01, t, p["wall"], {"solid": true, "role": "wall"}))
	for k in RIM_SEGMENTS:
		var a := k * PI * 2.0 / RIM_SEGMENTS
		parts.append(Kit.box("Rim%d" % k, sin(a) * r, cy + cos(a) * r, 0.0, 2.0 * r * sin(PI / RIM_SEGMENTS) + 0.05, 0.12, t + 0.06, Kit.STONE, {"rz": -a}))
	if w / 2.0 - r > 1.0:
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.box("Window" + C.side_name(s), s * (r + (w / 2.0 - r) / 2.0), cy, t / 2.0 + 0.02, C.clampf2((w / 2.0 - r) * 0.4, 0.2, 1.0), 0.8, 0.03, p["accent"]))
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.3, t + 0.6, h)["parts"])
	return parts


static func _stone_boat(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var hull := C.at_least(w - 1.2)
	var bow_side := d / SQRT2
	var kiosk := C.clampf2(d * 0.6, 1.2, 3.0)
	var cabin := C.with_params(ctx, {"width": C.at_least(w * 0.5, 1.5), "depth": C.at_least(d * 0.7, 1.2), "plinth": 0.1, "balcony": false,
		"floors": int(C.clampf2(p["floors"], 1, 2))})
	var parts := [
		Kit.box("Water", 0.0, 0.02, 0.0, w + 4.0, 0.04, d + 4.0, C.WATER),
		Kit.box("Hull", 0.0, 0.5, 0.0, hull, 1.0, d, Kit.STONE, {"solid": true}),
		Kit.box("Bow", hull / 2.0, 0.5, 0.0, bow_side, 1.0, bow_side, Kit.STONE, {"ry": PI / 4.0, "solid": true}),
	]
	parts.append_array(Kit.translate(C.hall(cabin, {"prefix": "Cabin", "porch": false}), -w * 0.12, 1.0, 0.0))
	var bow := C.open_frame(C.with_params(ctx, {"roof": "xieshan"}), kiosk, kiosk, 1.0, C.clampf2(p["floorHeight"] * 0.8, 2.2, 3.0), "Bow")
	parts.append_array(Kit.translate(bow, w * 0.25, 0.0, 0.0))
	parts.append(Kit.beam("Gangplank", [0.0, 0.05, d / 2.0 + 2.0], [0.0, 1.0, d / 2.0], 1.0, 0.1, C.timber(p)))
	return parts


static func _pergola(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"] * 0.85, 2.2, 3.2)
	var n := int(C.clampf2(Kit.js_round(w / 2.5), 1, 10))
	var rafters := int(C.clampf2(Kit.js_round(w / 0.6), 2, 40))
	var edge := C.at_least(d / 2.0 - 0.15)
	var parts := []
	for i in n + 1:
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.column("Post%d%s" % [i, C.side_name(s)], -w / 2.0 + i * w / n, s * edge, 0.0, h, 0.2, p["trim"], {"solid": true}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Beam" + C.side_name(s), 0.0, h + 0.1, s * edge, w + 0.4, 0.18, 0.15, p["trim"]))
		parts.append(Kit.box("Bench" + C.side_name(s), 0.0, 0.45, s * C.at_least(d / 2.0 - 0.5), C.at_least(w - 1.0), 0.1, 0.4, C.timber(p)))
	for k in rafters:
		parts.append(Kit.box("Rafter%d" % k, -w / 2.0 + (k + 0.5) * w / rafters, h + 0.27, 0.0, 0.1, 0.14, d + 0.6, Kit.shade(p["trim"], 0.1)))
	for k in 3:
		parts.append(Kit.box("Vine%d" % k, -w / 3.0 + k * w / 3.0, h + 0.45, 0.0, C.at_least(w / 3.0 - 0.2), 0.25, d + 0.4, "#6d8f4e" if k % 2 == 1 else "#8a6fb0"))
	return parts


static func _ferry(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var sw := C.clampf2(w * 0.4, 2.0, 5.0)
	var sd := C.clampf2(d * 0.35, 2.0, 4.0)
	var wood := C.timber(p)
	var jetty := d / 4.0
	var boat_z := d / 4.0 + 0.5
	var parts := [
		Kit.box("Shore", 0.0, 0.1, -d / 4.0, w, 0.2, d / 2.0, "#9d8f72", {"solid": true}),
		Kit.box("Water", 0.0, 0.02, d / 4.0, w + 2.0, 0.04, d / 2.0 + 2.0, C.WATER),
	]
	parts.append_array(Kit.translate(C.open_frame(ctx, sw, sd, 0.2, C.clampf2(p["floorHeight"] * 0.9, 2.4, 3.4), "Shed"), 0.0, 0.0, -d / 2.0 + sd / 2.0 + 0.3))
	parts.append(Kit.box("Jetty", 0.0, 0.45, jetty, 1.6, 0.12, d / 2.0, Kit.shade(wood, 0.15), {"solid": true}))
	for i in 4:
		parts.append(Kit.column("Pile%d" % i, 0.7 if i % 2 == 1 else -0.7, jetty - d / 4.0 + (floorf(i / 2.0) + 0.5) * d / 4.0, 0.0, 0.5, 0.18, wood))
	parts.append(Kit.box("Boat", 1.6, 0.25, boat_z, 1.2, 0.4, 3.2, Kit.shade(p["trim"], -0.4)))
	parts.append(Kit.shaped("cylinder", "BoatAwning", 1.6, 0.45, boat_z, 1.1, 1.4, 1.1, ROPE, {"segments": 10, "rx": PI / 2.0}))
	parts.append(Kit.column("Signpost", -w / 2.0 + 0.6, 0.2, 0.2, 2.2, 0.1, Kit.DARK))
	parts.append(Kit.box("SignBoard", -w / 2.0 + 0.6, 2.0, 0.26, 0.9, 0.4, 0.05, Kit.shade(wood, 0.25)))
	return parts


static func _fishing_hut(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var lift := 0.9
	var wood := C.timber(p)
	var hut := C.with_params(ctx, {"width": C.at_least(w * 0.55, 1.5), "depth": C.at_least(d * 0.55, 1.2), "plinth": 0.1, "floors": 1, "balcony": false, "columns": false})
	var parts := [
		Kit.box("Water", 0.0, 0.02, 0.0, w + 2.0, 0.04, d + 2.0, C.WATER),
		Kit.box("Deck", 0.0, lift, 0.0, w, 0.12, d, Kit.shade(wood, 0.15), {"solid": true}),
	]
	for pile: Array in [[0, -1.0, -1.0], [1, 1.0, -1.0], [2, 1.0, 1.0], [3, -1.0, 1.0]]:
		parts.append(Kit.column("Pile%d" % pile[0], pile[1] * C.at_least(w / 2.0 - 0.2), pile[2] * C.at_least(d / 2.0 - 0.2), 0.0, lift, 0.2, wood))
	parts.append_array(Kit.translate(C.hall(hut, {"porch": false}), -w * 0.15, lift, -d * 0.15))
	parts.append(Kit.box("NetPostL", w / 2.0 - 1.8, lift + 1.0, d / 2.0 - 0.3, 0.1, 2.0, 0.1, wood))
	parts.append(Kit.box("NetPostR", w / 2.0 - 0.2, lift + 1.0, d / 2.0 - 0.3, 0.1, 2.0, 0.1, wood))
	parts.append(Kit.box("Net", w / 2.0 - 1.0, lift + 1.2, d / 2.0 - 0.3, 1.5, 1.2, 0.03, "#4c5b45"))
	parts.append(Kit.beam("Walkway", [0.0, 0.05, d / 2.0 + 2.5], [0.0, lift, d / 2.0], 0.9, 0.1, wood))
	parts.append(Kit.box("Boat", -w / 2.0 - 0.9, 0.25, 0.0, 1.0, 0.4, 2.8, Kit.shade(p["trim"], -0.4)))
	return parts
