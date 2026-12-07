@tool
extends RefCounted
## Yard props of the SpriteBook Building add-on (jars, sacks, shelves, drying racks, vats, millstones, stoves, stone
## lanterns, trees, censers, wells, looms and more) and the hall-with-props builder used by the third wave of wuxia
## classes. The numbers follow lib/wuxiaBuildingProps.ts, so rebuilt buildings match their web export.

const Kit := preload("building_kit.gd")
const C := preload("building_court.gd")


static func _cylinder(name: String, x: float, y: float, z: float, w: float, h: float, d: float, color: String, extra := {}) -> Dictionary:
	var options := {"segments": 10}
	options.merge(extra, true)
	return Kit.shaped("cylinder", name, x, y, z, w, h, d, color, options)


static func _dome(name: String, x: float, y: float, z: float, w: float, h: float, d: float, color: String) -> Dictionary:
	return Kit.shaped("dome", name, x, y, z, w, h, d, color, {"segments": 10})


static func _jars(n: String, x: float, z: float, c: String) -> Array:
	var parts := []
	var offsets := [-0.9, 0.0, 0.9]
	for i in 3:
		parts.append_array(C.jar("%sJar%d" % [n, i], x + offsets[i], z, 1.1 if i == 1 else 0.85, c if c != "" else "#6c4a35"))
	return parts


static func _sacks(n: String, x: float, z: float) -> Array:
	var spots := [[-0.45, 0.35], [0.45, 0.35], [0.0, 0.95]]
	var parts := []
	for i in 3:
		parts.append(_cylinder("%sSack%d" % [n, i], x + spots[i][0], spots[i][1], z, 0.8, 0.7, 0.8, "#cdb38a", {"top": 0.75}))
	return parts


static func _shelf(n: String, x: float, z: float, p: Dictionary, c: String) -> Array:
	var wood := C.timber(p)
	var goods: String = c if c != "" else p["accent"]
	var parts := [Kit.box(n + "SideL", x - 0.75, 0.9, z, 0.08, 1.8, 0.4, wood), Kit.box(n + "SideR", x + 0.75, 0.9, z, 0.08, 1.8, 0.4, wood)]
	for i in 3:
		parts.append(Kit.box("%sBoard%d" % [n, i], x, 0.3 + i * 0.6, z, 1.5, 0.06, 0.4, wood))
		parts.append(Kit.box("%sGoods%d" % [n, i], x, 0.5 + i * 0.6, z, 1.3, 0.3, 0.3, Kit.shade(goods, i * 0.15)))
	return parts


static func _cloth(n: String, x: float, z: float, p: Dictionary, c: String) -> Array:
	var wood := C.timber(p)
	var parts := [
		Kit.box(n + "PostL", x - 1.2, 1.4, z, 0.12, 2.8, 0.12, wood), Kit.box(n + "PostR", x + 1.2, 1.4, z, 0.12, 2.8, 0.12, wood),
		Kit.box(n + "Pole", x, 2.75, z, 2.6, 0.1, 0.1, wood),
	]
	var offsets := [-0.75, 0.0, 0.75]
	for i in 3:
		parts.append(Kit.box("%sStrip%d" % [n, i], x + offsets[i], 1.85, z, 0.6, 1.7, 0.03, Kit.shade(c if c != "" else "#3f5f8f", i * 0.18)))
	return parts


static func _tripod(n: String, x: float, z: float) -> Array:
	var parts := []
	for k in 3:
		var a := k * PI * 2.0 / 3.0
		parts.append(Kit.column("%sLeg%d" % [n, k], x + sin(a) * 0.45, z + cos(a) * 0.45, 0.0, 0.7, 0.12, C.BRONZE))
	parts.append(_cylinder(n + "Bowl", x, 0.95, z, 1.1, 0.6, 1.1, C.BRONZE, {"top": 1.3}))
	parts.append(_cylinder(n + "Fire", x, 1.3, z, 0.7, 0.2, 0.7, "#e2672c", {"role": "glow"}))
	return parts


static func _well(n: String, x: float, z: float, p: Dictionary) -> Array:
	var wood := C.timber(p)
	return [
		_cylinder(n + "Ring", x, 0.4, z, 1.3, 0.8, 1.3, Kit.STONE, {"solid": true, "segments": 12}),
		_cylinder(n + "Water", x, 0.79, z, 0.95, 0.04, 0.95, C.WATER, {"segments": 12}),
		Kit.box(n + "PostL", x - 0.6, 1.0, z, 0.1, 2.0, 0.1, wood), Kit.box(n + "PostR", x + 0.6, 1.0, z, 0.1, 2.0, 0.1, wood),
		Kit.box(n + "Beam", x, 1.95, z, 1.4, 0.1, 0.1, wood),
	]


static func _loom(n: String, x: float, z: float, p: Dictionary, c: String) -> Array:
	var wood := C.timber(p)
	return [
		Kit.box(n + "Base", x, 0.25, z, 1.4, 0.1, 1.2, wood), Kit.box(n + "FrameL", x - 0.65, 0.8, z - 0.4, 0.1, 1.6, 0.1, wood),
		Kit.box(n + "FrameR", x + 0.65, 0.8, z - 0.4, 0.1, 1.6, 0.1, wood), Kit.box(n + "Top", x, 1.6, z - 0.4, 1.4, 0.1, 0.1, wood),
		Kit.box(n + "Warp", x, 1.0, z - 0.1, 1.1, 0.02, 0.7, c if c != "" else "#d9c9a6", {"rx": -0.5}),
		Kit.box(n + "Bench", x, 0.45, z + 0.6, 1.0, 0.1, 0.35, wood),
	]


static func _press(n: String, x: float, z: float, p: Dictionary) -> Array:
	var wood := C.timber(p)
	return [
		Kit.box(n + "Base", x, 0.2, z, 2.6, 0.4, 0.9, Kit.STONE, {"solid": true}), Kit.box(n + "PostL", x - 1.0, 0.9, z, 0.25, 1.4, 0.25, wood),
		Kit.box(n + "PostR", x + 1.0, 0.9, z, 0.25, 1.4, 0.25, wood),
		_cylinder(n + "Beam", x, 1.35, z, 0.35, 2.8, 0.35, "#5b4632", {"rz": PI / 2.0, "segments": 8}),
		_cylinder(n + "Wedge", x + 0.5, 0.8, z, 0.3, 0.6, 0.3, Kit.DARK, {"segments": 6}),
	]


static func _pool(n: String, x: float, z: float) -> Array:
	return [
		Kit.box(n + "Water", x, 0.03, z, 3.0, 0.06, 2.0, C.WATER), Kit.box(n + "RimF", x, 0.15, z + 1.05, 3.2, 0.3, 0.1, Kit.STONE),
		Kit.box(n + "RimB", x, 0.15, z - 1.05, 3.2, 0.3, 0.1, Kit.STONE), Kit.box(n + "RimL", x - 1.55, 0.15, z, 0.1, 0.3, 2.0, Kit.STONE),
		Kit.box(n + "RimR", x + 1.55, 0.15, z, 0.1, 0.3, 2.0, Kit.STONE),
	]


static func _small_props(kind: String, n: String, x: float, z: float, p: Dictionary, c: String) -> Array:
	match kind:
		"crates": return [Kit.box(n + "CrateA", x, 0.4, z, 0.8, 0.8, 0.8, Kit.shade(p["trim"], -0.1), {"solid": true}),
			Kit.box(n + "CrateB", x + 0.15, 1.1, z, 0.6, 0.6, 0.6, Kit.shade(p["trim"], 0.05))]
		"vat": return [_cylinder(n + "Tub", x, 0.45, z, 1.3, 0.9, 1.3, "#6d5740", {"solid": true}),
			_cylinder(n + "Liquid", x, 0.86, z, 1.15, 0.04, 1.15, c if c != "" else "#2f4f7f")]
		"millstone": return [_cylinder(n + "Bed", x, 0.3, z, 1.6, 0.6, 1.6, Kit.STONE, {"solid": true, "segments": 12}),
			_cylinder(n + "Stone", x, 0.75, z, 1.1, 0.3, 1.1, Kit.shade(Kit.STONE, -0.15), {"segments": 12}),
			Kit.beam(n + "Handle", [x, 0.8, z], [x + 1.3, 0.95, z], 0.08, 0.08, Kit.DARK)]
		"table": return [Kit.box(n + "Top", x, 0.78, z, 1.2, 0.08, 0.8, Kit.shade(p["trim"], -0.1)), Kit.box(n + "Leg", x, 0.38, z, 0.12, 0.76, 0.12, C.timber(p)),
			_cylinder(n + "StoolL", x - 0.9, 0.22, z, 0.4, 0.44, 0.4, C.timber(p)), _cylinder(n + "StoolR", x + 0.9, 0.22, z, 0.4, 0.44, 0.4, C.timber(p))]
		"stove": return [Kit.box(n + "Body", x, 0.45, z, 1.4, 0.9, 0.9, Kit.shade(p["wall"], -0.3), {"solid": true}),
			_cylinder(n + "Pot", x, 1.05, z, 0.8, 0.3, 0.8, Kit.DARK, {"top": 1.25}),
			Kit.box(n + "Fire", x, 0.3, z + 0.46, 0.5, 0.3, 0.02, "#e2672c", {"role": "glow"})]
		"lantern": return [Kit.box(n + "Base", x, 0.15, z, 0.6, 0.3, 0.6, Kit.STONE, {"solid": true}), Kit.column(n + "Post", x, z, 0.3, 0.9, 0.22, Kit.STONE),
			Kit.box(n + "Lamp", x, 1.4, z, 0.45, 0.4, 0.45, "#f0deb0", {"role": "glow"}),
			_cylinder(n + "Cap", x, 1.75, z, 0.8, 0.3, 0.8, Kit.shade(Kit.STONE, -0.1), {"top": 0.0, "segments": 4, "ry": PI / 4.0})]
		"tree": return [Kit.column(n + "Trunk", x, z, 0.0, 2.6, 0.4, "#5b4632"), _dome(n + "Crown", x, 2.2, z, 2.6, 1.8, 2.6, c if c != "" else "#4f7a3f")]
		"censer": return [Kit.box(n + "Stand", x, 0.35, z, 0.9, 0.7, 0.9, Kit.STONE, {"solid": true}),
			_cylinder(n + "Bowl", x, 0.95, z, 1.0, 0.5, 1.0, C.BRONZE, {"top": 1.3}), _cylinder(n + "Lid", x, 1.4, z, 0.7, 0.4, 0.7, C.BRONZE, {"top": 0.0})]
		"stele": return [_dome(n + "Tortoise", x, 0.0, z, 1.2, 0.6, 1.6, Kit.shade(Kit.STONE, -0.1)),
			Kit.box(n + "Tablet", x, 1.3, z, 0.9, 1.7, 0.25, Kit.shade(Kit.STONE, -0.2), {"solid": true})]
		"trough": return [Kit.box(n + "Body", x, 0.3, z, 1.8, 0.6, 0.6, C.timber(p), {"solid": true}), Kit.box(n + "Water", x, 0.58, z, 1.6, 0.04, 0.45, C.WATER)]
		"hay": return [_cylinder(n + "Stack", x, 0.7, z, 1.6, 1.4, 1.6, "#c9a45c", {"top": 0.6}), _cylinder(n + "Cap", x, 1.7, z, 1.0, 0.6, 1.0, "#b18d48", {"top": 0.0})]
	return []


static func _rocks(n: String, x: float, z: float) -> Array:
	var spots := [[0.0, 0.0, 1.2], [0.8, 0.3, 0.8], [-0.7, -0.2, 0.7]]
	var parts := []
	for i in 3:
		var s: float = spots[i][2]
		parts.append(_dome("%sRock%d" % [n, i], x + spots[i][0], 0.0, z + spots[i][1], s * 1.2, s, s, Kit.shade(Kit.STONE, -0.05 * i)))
	return parts


static func _woodpile(n: String, x: float, z: float, p: Dictionary) -> Array:
	var spots := [[-0.25, 0.2], [0.25, 0.2], [0.0, 0.55]]
	var parts := []
	for i in 3:
		parts.append(_cylinder("%sLog%d" % [n, i], x + spots[i][0], spots[i][1], z, 0.4, 1.6, 0.4, C.timber(p), {"rx": PI / 2.0, "segments": 8}))
	return parts


## Parts of one prop; `n` prefixes every part. The same kinds as PropKind in lib/wuxiaBuildingProps.ts.
static func prop(kind: String, n: String, x: float, z: float, p: Dictionary, c := "") -> Array:
	match kind:
		"jars": return _jars(n, x, z, c)
		"sacks": return _sacks(n, x, z)
		"shelf": return _shelf(n, x, z, p, c)
		"cloth": return _cloth(n, x, z, p, c)
		"woodpile": return _woodpile(n, x, z, p)
		"tripod": return _tripod(n, x, z)
		"rocks": return _rocks(n, x, z)
		"flag": return C.flagpole(n, x, z, 5.0, c if c != "" else "#c8402f")
		"lions": return C.lion_pair(n, maxf(2.0, absf(x) * 2.0), z, 0.8)
		"drum": return C.drum_stand(n, x, z, 1.2, p)
		"rack": return C.weapon_rack(n, x, z, p)
		"dummy": return C.training_dummy(n, x, z, p)
		"cart": return C.cart(n, x, z, p)
		"well": return _well(n, x, z, p)
		"loom": return _loom(n, x, z, p, c)
		"press": return _press(n, x, z, p)
		"fence": return Kit.railing(n, [x - 1.5, z], [x + 1.5, z], 0.0, 1.0, C.timber(p))
		"pool": return _pool(n, x, z)
	return _small_props(kind, n, x, z, p, c)


## A wuxia hall with props in front of it. Options: hall (hall options), props ([kind, u, dz, colour?] arrays).
static func hall_props(ctx: Dictionary, o: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var front: float = p["depth"] / 2.0 + p["plinth"]
	var parts := C.hall(ctx, o.get("hall", {}))
	var props: Array = o.get("props", [])
	for i in props.size():
		var spec: Array = props[i]
		var color: String = spec[3] if spec.size() > 3 else ""
		parts.append_array(prop(spec[0], "P%d%s" % [i, spec[0]], float(spec[1]) * p["width"] / 2.0, front + float(spec[2]), p, color))
	return parts
