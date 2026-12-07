@tool
extends RefCounted
## Fourth wave of forest, city, desert and mixed classes of the SpriteBook Building add-on: longhouse, herbalist's
## hut, fire lookout, railway station, public library, street café, potter's yard, domed bathhouse, domed cistern,
## covered bridge, castle keep, bandstand, observatory, tower house and schoolhouse. The numbers follow
## lib/styleBuildingsFourth.ts, so rebuilt buildings match their web export.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const Wuxia := preload("building_wuxia.gd")
const C := preload("building_court.gd")
const Props := preload("building_props.gd")

const SIDES := [-1.0, 1.0]
const CORNERS := [[0, -1.0, -1.0], [1, 1.0, -1.0], [2, 1.0, 1.0], [3, -1.0, 1.0]]
const HERB := "#6f8f45"
const SOIL := "#6b4f35"
const CLAY := "#b5764a"
const STEEL := "#4a4f57"
const SLEEPER := "#5b4632"
const SQRT2 := 1.4142135623730951

const CLASSES := [
	{"id": "fo-longhouse", "style": "forest", "category": "dwelling", "names": {"zh": "长屋", "en": "Longhouse", "ja": "ロングハウス"}, "plot": true, "roofs": ["gable"], "w": [10, 16], "d": [5, 7], "floors": [1, 1], "defaults": {"chimney": false, "windows": 1}, "build": "longhouse"},
	{"id": "fo-herbalist", "style": "forest", "category": "shop", "names": {"zh": "草药铺", "en": "Herbalist’s hut", "ja": "薬草屋"}, "plot": true, "roofs": ["gable", "shed"], "w": [6, 9], "d": [5, 7], "floors": [1, 2], "defaults": {"sign": true, "chimney": true}, "build": "herbalist"},
	{"id": "fo-fire-lookout", "style": "forest", "category": "defense", "names": {"zh": "护林瞭望台", "en": "Fire lookout", "ja": "森の火の見櫓"}, "plot": false, "roofs": ["cuanjian", "gable"], "w": [4, 6], "d": [4, 6], "floors": [3, 5], "defaults": {"floorHeight": 3.0}, "build": "lookout"},
	{"id": "ci-station", "style": "city", "category": "civic", "names": {"zh": "火车站", "en": "Railway station", "ja": "駅舎"}, "plot": true, "roofs": ["gable", "flat"], "w": [12, 18], "d": [8, 11], "floors": [1, 2], "defaults": {"door": "double", "sign": true, "lanterns": true}, "build": "station"},
	{"id": "ci-library", "style": "city", "category": "civic", "names": {"zh": "图书馆", "en": "Public library", "ja": "図書館"}, "plot": true, "roofs": ["flat", "dome"], "w": [11, 15], "d": [9, 12], "floors": [2, 2], "defaults": {"door": "double", "windows": 3}, "build": "library"},
	{"id": "ci-cafe", "style": "city", "category": "shop", "names": {"zh": "街边咖啡馆", "en": "Street café", "ja": "街角のカフェ"}, "plot": true, "roofs": ["flat", "gable"], "w": [6, 9], "d": [6, 8], "floors": [1, 3], "defaults": {"sign": true, "lanterns": true}, "build": "cafe"},
	{"id": "de-pottery", "style": "desert", "category": "workshop", "names": {"zh": "陶器作坊", "en": "Potter’s yard", "ja": "陶工房"}, "plot": true, "roofs": ["flat"], "w": [7, 10], "d": [6, 8], "floors": [1, 1], "defaults": {"door": "arched"}, "build": "pottery"},
	{"id": "de-bathhouse", "style": "desert", "category": "civic", "names": {"zh": "圆顶浴场", "en": "Domed bathhouse", "ja": "ドームの浴場"}, "plot": true, "roofs": ["dome", "flat"], "w": [9, 13], "d": [8, 11], "floors": [1, 1], "defaults": {"windows": 0, "door": "arched"}, "build": "bathhouse"},
	{"id": "de-cistern", "style": "desert", "category": "water", "names": {"zh": "圆顶蓄水池", "en": "Domed cistern", "ja": "ドームの貯水槽"}, "plot": true, "roofs": ["dome"], "w": [7, 10], "d": [7, 10], "floors": [1, 1], "defaults": {"windows": 0}, "build": "cistern"},
	{"id": "mx-covered-bridge", "style": "mixed", "category": "bridge", "names": {"zh": "有顶木桥", "en": "Covered bridge", "ja": "屋根付き橋"}, "plot": false, "roofs": ["gable"], "w": [10, 18], "d": [3.5, 5], "floors": [1, 1], "defaults": {}, "build": "coveredbridge"},
	{"id": "mx-keep", "style": "mixed", "category": "defense", "names": {"zh": "城堡主楼", "en": "Castle keep", "ja": "城の主塔"}, "plot": false, "roofs": ["flat", "cuanjian"], "w": [8, 11], "d": [8, 11], "floors": [3, 4], "defaults": {"windows": 2, "door": "arched", "floorHeight": 3.4}, "build": "keep"},
	{"id": "mx-bandstand", "style": "mixed", "category": "civic", "names": {"zh": "音乐亭", "en": "Bandstand", "ja": "野外音楽堂"}, "plot": false, "roofs": ["cuanjian", "dome"], "w": [5, 8], "d": [5, 8], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "bandstand"},
	{"id": "mx-observatory", "style": "mixed", "category": "civic", "names": {"zh": "天文台", "en": "Observatory", "ja": "天文台"}, "plot": true, "roofs": ["flat"], "w": [8, 11], "d": [8, 11], "floors": [1, 2], "defaults": {"door": "double"}, "build": "observatory"},
	{"id": "mx-tower-house", "style": "mixed", "category": "dwelling", "names": {"zh": "塔楼宅", "en": "Tower house", "ja": "塔のある家"}, "plot": true, "roofs": ["gable", "wudian"], "w": [8, 11], "d": [7, 9], "floors": [2, 3], "defaults": {"chimney": true}, "build": "towerhouse"},
	{"id": "mx-schoolhouse", "style": "mixed", "category": "civic", "names": {"zh": "学堂", "en": "Schoolhouse", "ja": "校舎"}, "plot": true, "roofs": ["gable", "wudian"], "w": [9, 13], "d": [7, 9], "floors": [1, 2], "defaults": {"windows": 4}, "build": "schoolhouse"},
]


static func build(key: String, ctx: Dictionary, _options := {}) -> Array:
	match key:
		"longhouse": return _longhouse(ctx)
		"herbalist": return _herbalist(ctx)
		"lookout": return _fire_lookout(ctx["p"])
		"station": return _station(ctx)
		"library": return _library(ctx)
		"cafe": return _cafe(ctx)
		"pottery": return _pottery(ctx)
		"bathhouse": return _bathhouse(ctx)
		"cistern": return _cistern(ctx["p"])
		"coveredbridge": return _covered_bridge(ctx["p"])
		"keep": return _keep(ctx["p"])
		"bandstand": return _bandstand(ctx["p"])
		"observatory": return _observatory(ctx)
		"towerhouse": return _tower_house(ctx)
		"schoolhouse": return _schoolhouse(ctx)
	return []


static func _side(s: float) -> String:
	return "R" if s > 0 else "L"


static func _face(s: float) -> String:
	return "F" if s > 0 else "B"


static func _longhouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var post := C.clampf2(p["floorHeight"] * 1.1, 2.6, 4.5)
	var vents := int(C.clampf2(Kit.js_round(w / 5.0), 1, 4))
	var body: Dictionary = Bodies.western_house(ctx, {"timber": true})
	var parts: Array = body["parts"].duplicate()
	for i in vents:
		parts.append(Kit.box("SmokeHole%d" % i, -w / 2.0 + (i + 0.5) * w / vents, body["top"], 0.0, 0.7, 0.4, 0.7, Kit.shade(p["trim"], -0.3)))
	for s: float in SIDES:
		parts.append(Kit.column("GatePost" + _side(s), s * 1.2, d / 2.0 + 0.6, 0.0, post, 0.35, Kit.shade(p["trim"], -0.2), {"solid": true}))
		parts.append(Kit.shaped("dome", "PostHead" + _side(s), s * 1.2, post + 0.15, d / 2.0 + 0.6, 0.5, 0.4, 0.5, p["accent"], {"segments": 8}))
	parts.append_array(Props.prop("woodpile", "Wood", -w / 2.0 - 1.0, 0.0, p))
	return parts


static func _herbalist(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var x := w / 2.0 + 1.1
	var parts: Array = Bodies.western_house(ctx, {"timber": true, "awning": true})["parts"]
	parts.append(Kit.box("RackPostF", x, 1.0, 0.9, 0.1, 2.0, 0.1, p["trim"]))
	parts.append(Kit.box("RackPostB", x, 1.0, -0.9, 0.1, 2.0, 0.1, p["trim"]))
	for bar: Array in [[0, 1.85], [1, 1.3]]:
		var k: int = bar[0]
		var y: float = bar[1]
		parts.append(Kit.box("RackBar%d" % k, x, y, 0.0, 0.08, 0.08, 1.9, p["trim"]))
		for j in 3:
			parts.append(Kit.box("Bundle%d_%d" % [k, j], x, y - 0.25, -0.6 + j * 0.6, 0.18, 0.4, 0.18, Kit.shade(HERB, j * 0.1 - k * 0.15)))
	for i in 2:
		var z := d / 2.0 + 1.2 + i * 1.1
		var bx := -w / 2.0 + 0.9
		parts.append(Kit.box("Bed%d" % i, bx, 0.15, z, 1.4, 0.3, 0.8, SOIL, {"solid": true}))
		parts.append(Kit.box("Sprouts%d" % i, bx, 0.4, z, 1.2, 0.2, 0.6, Kit.shade(HERB, 0.1 * i)))
	return parts


## Glazed windows on all four sides of a w x d cabin, centred at height y.
static func _cabin_windows(w: float, d: float, y: float, h: float) -> Array:
	var glow := {"role": "glow"}
	return [
		Kit.box("WindowF", 0.0, y, d / 2.0 + 0.05, w * 0.6, h, 0.06, Kit.GLASS, glow), Kit.box("WindowB", 0.0, y, -d / 2.0 - 0.05, w * 0.6, h, 0.06, Kit.GLASS, glow),
		Kit.box("WindowL", -w / 2.0 - 0.05, y, 0.0, 0.06, h, d * 0.6, Kit.GLASS, glow), Kit.box("WindowR", w / 2.0 + 0.05, y, 0.0, 0.06, h, d * 0.6, Kit.GLASS, glow),
	]


## Half the size of the tapering lookout frame at height y.
static func _half(y: float, size: float, top: float) -> float:
	return size / 2.0 * (1.0 - 0.3 * y / top)


static func _fire_lookout(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var top := C.at_least(p["floors"] * p["floorHeight"] - 2.5, 3.0)
	var ch := C.clampf2(p["floorHeight"] * 0.8, 2.2, 3.2)
	var cw := w * 0.7
	var cd := d * 0.7
	var floor_y := top + 0.1
	var parts := []
	for c: Array in CORNERS:
		parts.append(Kit.beam("Leg%d" % c[0], [c[1] * w / 2.0, 0.0, c[2] * d / 2.0], [c[1] * w * 0.35, top, c[2] * d * 0.35], 0.25, 0.25, p["trim"], {"solid": true}))
	var y0 := top * 0.15
	var y1 := top * 0.85
	for s: float in SIDES:
		parts.append(Kit.beam("Brace" + _face(s), [-_half(y0, w, top), y0, s * _half(y0, d, top)], [_half(y1, w, top), y1, s * _half(y1, d, top)], 0.12, 0.12, p["trim"]))
	parts.append(Kit.box("Platform", 0.0, top, 0.0, cw + 0.8, 0.2, cd + 0.8, Kit.shade(p["trim"], 0.1), {"solid": true}))
	parts.append(Kit.box("Cabin", 0.0, floor_y + ch / 2.0, 0.0, cw, ch, cd, p["wall"], {"solid": true, "role": "wall"}))
	parts.append_array(_cabin_windows(cw, cd, floor_y + ch * 0.6, ch * 0.35))
	parts.append_array(C.deck_rails("Rail", cw + 0.8, cd + 0.8, floor_y, p["trim"]))
	parts.append_array(Roofs.build_roof(p, p["roof"], cw, cd, floor_y + ch, "Cabin")["parts"])
	parts.append(Kit.beam("Ladder", [w / 2.0 + 1.5, 0.0, 0.0], [cw / 2.0 + 0.4, top, 0.0], 0.6, 0.08, p["trim"]))
	return parts


static func _station(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var top: float = maxf(0.15, p["plinth"]) + p["floors"] * p["floorHeight"]
	var cy := C.clampf2(p["floorHeight"] * 1.1, 3.0, 4.5)
	var back := -d / 2.0
	var posts := int(C.clampf2(Kit.js_round(w / 4.0), 2, 6))
	var track := w + 4.0
	var sleepers := int(C.clampf2(Kit.js_round(track / 1.2), 4, 24))
	var parts: Array = Bodies.western_house(ctx, {"cornice": true})["parts"]
	parts.append(Kit.box("Platform", 0.0, 0.45, back - 1.2, w + 2.0, 0.9, 2.2, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("Canopy", 0.0, cy, back - 1.2, w + 1.0, 0.15, 2.6, p["tile"]))
	for i in posts + 1:
		parts.append(Kit.column("CanopyPost%d" % i, -w / 2.0 + i * w / posts, back - 2.0, 0.9, cy - 0.9, 0.18, Kit.DARK))
	for s: float in SIDES:
		parts.append(Kit.box("Rail" + _side(s), 0.0, 0.15, back - 3.3 + s * 0.7, track, 0.15, 0.12, STEEL))
	for i in sleepers:
		parts.append(Kit.box("Sleeper%d" % i, -track / 2.0 + (i + 0.5) * track / sleepers, 0.05, back - 3.3, 0.25, 0.1, 2.0, SLEEPER))
	parts.append(Kit.shaped("cylinder", "ClockRim", 0.0, top - 0.7, d / 2.0 + 0.05, 1.3, 0.06, 1.3, Kit.DARK, {"segments": 16, "rx": PI / 2.0}))
	parts.append(Kit.shaped("cylinder", "Clock", 0.0, top - 0.7, d / 2.0 + 0.09, 1.1, 0.06, 1.1, "#f2ead8", {"segments": 16, "rx": PI / 2.0}))
	return parts


static func _library(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var top: float = base + p["floors"] * p["floorHeight"]
	var parts: Array = Bodies.western_house(ctx, {"cornice": true})["parts"]
	for i in 3:
		parts.append(Kit.box("Step%d" % i, 0.0, (i + 0.5) * 0.18, d / 2.0 + 1.6 - i * 0.45, C.at_least(w * 0.5 - i * 0.4, 1.0), 0.18, 0.45, Kit.STONE, {"solid": true}))
	for s: float in SIDES:
		var x := s * (w * 0.25 + 0.6)
		parts.append(Kit.column("LampPost" + _side(s), x, d / 2.0 + 1.8, 0.0, 2.6, 0.12, Kit.DARK))
		parts.append(Kit.box("Lamp" + _side(s), x, 2.75, d / 2.0 + 1.8, 0.35, 0.45, 0.35, Kit.GLASS, {"role": "glow"}))
	parts.append(Kit.box("Frieze", 0.0, top - 0.55, d / 2.0 + 0.08, w * 0.8, 0.5, 0.08, Kit.shade(p["wall"], 0.12)))
	parts.append(Kit.box("Plaque", 0.0, base + p["floorHeight"] * 0.95, d / 2.0 + 0.12, 2.2, 0.4, 0.06, p["accent"]))
	return parts


static func _cafe(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var z := d / 2.0 + 1.9
	var parts: Array = Bodies.western_house(ctx, {"storefront": true, "awning": true})["parts"]
	for k in 2:
		var x := -w / 2.0 + 0.8 + k * 1.6
		var t := "Table%d" % k
		parts.append(Kit.shaped("cylinder", t + "Top", x, 0.75, z, 0.8, 0.06, 0.8, "#e8e2d4", {"segments": 10}))
		parts.append(Kit.column(t + "Leg", x, z, 0.0, 0.72, 0.08, Kit.DARK))
		parts.append(Kit.column(t + "Pole", x, z, 0.78, 1.2, 0.05, Kit.DARK))
		parts.append(Kit.shaped("cylinder", t + "Umbrella", x, 2.15, z, 1.8, 0.4, 1.8, p["accent"] if k % 2 == 1 else "#f0e6d2", {"segments": 8, "top": 0.0}))
		for s: float in SIDES:
			parts.append(Kit.box(t + "Chair" + _side(s), x + s * 0.6, 0.25, z, 0.4, 0.5, 0.4, Kit.shade(p["accent"], -0.15)))
	parts.append(Kit.box("MenuBoard", w * 0.3 + 1.1, 0.5, d / 2.0 + 0.8, 0.6, 1.0, 0.08, Kit.DARK))
	return parts


static func _pottery(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var kr := C.clampf2(d * 0.45, 1.6, 3.2)
	var kx := w / 2.0 + kr / 2.0 + 0.3
	var parts: Array = Bodies.western_house(ctx, {"awning": true})["parts"]
	parts.append(Kit.shaped("dome", "Kiln", kx, kr * 0.45, 0.0, kr, kr * 0.9, kr, Kit.shade(p["wall"], -0.25), {"segments": 12}))
	parts.append(Kit.box("KilnMouth", kx, 0.4, kr / 2.0 - 0.05, 0.6, 0.6, 0.1, Kit.DARK))
	parts.append(Kit.shaped("cylinder", "KilnFlue", kx, kr * 0.9 + 0.3, 0.0, 0.35, 0.8, 0.35, Kit.shade(p["wall"], -0.4), {"segments": 8}))
	for i in 3:
		parts.append_array(C.jar("Jar%d" % i, -w / 2.0 + 0.6 + i * 0.9, d / 2.0 + 1.0, 0.8 + (i % 2) * 0.3, p["accent"] if i % 2 == 1 else CLAY))
	parts.append(Kit.box("WheelBase", w * 0.25, 0.2, d / 2.0 + 1.3, 0.3, 0.4, 0.3, Kit.DARK))
	parts.append(Kit.shaped("cylinder", "Wheel", w * 0.25, 0.45, d / 2.0 + 1.3, 0.7, 0.1, 0.7, SOIL, {"segments": 12}))
	return parts


static func _bathhouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var h: float = p["floors"] * p["floorHeight"]
	var top := base + h
	var sd := C.clampf2(minf(w, d) * 0.22, 0.8, 3.0)
	var iw := C.clampf2(w * 0.35, 1.6, 5.0)
	var ih := h + 0.8
	var portal := Kit.shade(p["wall"], -0.08)
	var parts: Array = Bodies.western_house(ctx)["parts"]
	for s: float in SIDES:
		var tag := _side(s)
		parts.append(Kit.shaped("dome", "SideDome" + tag, s * (w / 2.0 - sd / 2.0 - 0.3), top + 0.24 + sd * 0.3, -(d / 2.0 - sd / 2.0 - 0.3), sd, sd * 0.6, sd, p["tile"], {"segments": 10}))
		parts.append(Kit.shaped("cylinder", "SteamVent" + tag, s * w * 0.15, top + 0.6, d * 0.3, 0.3, 0.6, 0.3, Kit.shade(p["wall"], -0.2), {"segments": 8}))
		parts.append(Kit.box("Iwan" + tag, s * iw / 2.0, base + ih / 2.0, d / 2.0 + 0.25, 0.5, ih, 0.5, portal, {"solid": true}))
	parts.append(Kit.box("IwanTop", 0.0, base + ih - 0.3, d / 2.0 + 0.25, iw + 0.5, 0.6, 0.5, portal))
	return parts


static func _cistern(p: Dictionary) -> Array:
	var r := minf(p["width"], p["depth"])
	var h := C.clampf2(p["floorHeight"] * 0.9, 2.0, 4.0)
	var th := h + r * 0.6 + 1.5
	var parts := [
		Kit.shaped("cylinder", "Drum", 0.0, h / 2.0, 0.0, r, h, r, p["wall"], {"segments": 16, "solid": true, "role": "wall"}),
		Kit.shaped("dome", "Dome", 0.0, h + r * 0.3, 0.0, r * 0.98, r * 0.6, r * 0.98, p["tile"], {"segments": 16}),
		Kit.box("Entrance", 0.0, h * 0.35, r / 2.0 + 0.5, 1.6, h * 0.7, 1.2, Kit.shade(p["wall"], -0.1), {"solid": true}),
		Kit.box("Doorway", 0.0, h * 0.3, r / 2.0 + 1.12, 1.0, h * 0.5, 0.05, Kit.DARK),
	]
	for s: float in SIDES:
		var x := s * (r / 2.0 + 0.6)
		var n := "Tower" + _side(s)
		parts.append(Kit.box(n, x, th / 2.0, 0.0, 1.2, th, 1.2, p["wall"], {"solid": true, "role": "wall"}))
		for f: float in SIDES:
			parts.append(Kit.box(n + "Vent" + _face(f), x, th * 0.85, f * 0.63, 0.7, th * 0.15, 0.05, Kit.DARK))
		parts.append(Kit.box(n + "Cap", x, th + 0.1, 0.0, 1.5, 0.2, 1.5, Kit.shade(p["wall"], -0.1)))
	return parts


static func _covered_bridge(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var dh := C.clampf2(p["floorHeight"] * 0.6, 1.2, 2.5)
	var sh := C.clampf2(p["floorHeight"] * 0.8, 2.0, 3.2)
	var floor_y := dh + 0.125
	var windows := int(C.clampf2(Kit.js_round(w / 3.0), 2, 8))
	var opening := C.at_least(minf(0.9, w / windows - 0.3))
	var parts := [
		Kit.box("Deck", 0.0, dh, 0.0, w, 0.25, d, Kit.shade(p["trim"], 0.1), {"solid": true}),
		Kit.box("Pier", 0.0, dh / 2.0, 0.0, 0.8, dh, d * 0.8, Kit.STONE, {"solid": true}),
	]
	for s: float in SIDES:
		var face := _face(s)
		var z := s * (d / 2.0 - 0.08)
		parts.append(Kit.box("Abutment" + _side(s), s * (w / 2.0 - 0.6), dh / 2.0, 0.0, 1.2, dh, d + 0.6, Kit.STONE, {"solid": true}))
		parts.append(Kit.box("Side" + face, 0.0, floor_y + sh / 2.0, z, w, sh, 0.15, p["wall"], {"role": "wall"}))
		for i in windows:
			parts.append(Kit.box("Window%s%d" % [face, i], -w / 2.0 + (i + 0.5) * w / windows, floor_y + sh * 0.6, z, opening, 0.6, 0.18, Kit.DARK))
		parts.append(Kit.box("Lintel" + _side(s), s * (w / 2.0 - 0.1), floor_y + sh * 0.85, 0.0, 0.25, sh * 0.3, d, Kit.shade(p["wall"], -0.1)))
	parts.append_array(Roofs.build_roof(p, p["roof"], w, d, floor_y + sh)["parts"])
	return parts


static func _keep(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.3, p["plinth"])
	var fh: float = p["floorHeight"]
	var h: float = p["floors"] * fh
	var r := C.clampf2(minf(w, d) * 0.22, 1.2, 3.0)
	var th := h + 1.5
	var cap := r * 1.1
	var slits := int(C.clampf2(p["windows"], 0, 4))
	var stone := Kit.shade(p["wall"], -0.05)
	var parts := [
		Kit.box("Plinth", 0.0, base / 2.0, 0.0, w + 0.8, base, d + 0.8, Kit.STONE, {"solid": true}),
		Kit.box("Keep", 0.0, base + h / 2.0, 0.0, w, h, d, p["wall"], {"solid": true, "role": "wall"}),
	]
	parts.append_array(Wuxia._crenellations("Front", w, base + h, d / 2.0 - 0.2, p["wall"]) + Wuxia._crenellations("Back", w, base + h, -d / 2.0 + 0.2, p["wall"]))
	parts.append_array(Bodies.door("", p["door"], 0.0, d / 2.0 + 0.07, base, minf(1.0, fh / 2.7), Kit.shade(p["trim"], -0.15)))
	for c: Array in CORNERS:
		var x: float = c[1] * w / 2.0
		var z: float = c[2] * d / 2.0
		parts.append(Kit.shaped("cylinder", "Turret%d" % c[0], x, base + th / 2.0, z, r, th, r, stone, {"segments": 10, "solid": true, "role": "wall"}))
		parts.append(Kit.shaped("cylinder", "Turret%dCap" % c[0], x, base + th + cap / 2.0, z, r * 1.15, cap, r * 1.15, p["tile"], {"segments": 10, "top": 0.0}))
	for f in range(1, int(p["floors"])):
		for k in slits:
			parts.append(Kit.box("Slit%d_%d" % [f, k], -w / 2.0 + (k + 0.5) * w / slits, base + (f + 0.6) * fh, d / 2.0 + 0.03, 0.22, 0.9, 0.05, Kit.DARK))
	var roof := Roofs.build_roof(p, p["roof"], C.at_least(w - 0.6, 0.5), C.at_least(d - 0.6, 0.5), base + h)
	parts.append_array(roof["parts"])
	parts.append(Kit.column("FlagPole", 0.0, 0.0, roof["top"], 2.5, 0.1, Kit.DARK))
	parts.append(Kit.box("Flag", 0.55, roof["top"] + 2.1, 0.0, 1.0, 0.6, 0.04, p["accent"]))
	return parts


static func _bandstand(p: Dictionary) -> Array:
	var size: float = p["width"]
	var base := maxf(0.5, p["plinth"])
	var height: float = p["floorHeight"]
	var spin := PI / 8.0
	var radius := size / 2.0 - 0.2
	var corners := Wuxia._polygon_corners(8, radius, radius, spin)
	var parts := [
		Kit.shaped("cylinder", "Plinth", 0.0, base / 2.0, 0.0, size + 1.0, base, size + 1.0, Kit.STONE, {"segments": 8, "ry": spin, "solid": true}),
		Kit.box("Step", 0.0, base / 4.0, (size + 1.0) / 2.0 + 0.3, 1.6, base / 2.0, 0.6, Kit.STONE),
	]
	for k in corners.size():
		var a: Array = corners[k]
		var b: Array = corners[(k + 1) % corners.size()]
		parts.append(Kit.column("Column%d" % k, a[0], a[1], base, height, 0.2, p["trim"], {"solid": true}))
		# Every side but the front one (towards +z) gets a railing.
		if (a[1] + b[1]) / 2.0 < radius * 0.8:
			parts.append_array(Kit.railing("Rail%d" % k, a, b, base, 0.9, p["trim"], 0.8))
	parts.append_array(Kit.rotate_y(Roofs.build_roof(p, p["roof"], size, size, base + height, "", 8)["parts"], spin))
	parts.append_array(Kit.lantern("Lamp", 0.0, base + height - 0.6, 0.0, Kit.GLASS))
	return parts


static func _observatory(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var y0: float = maxf(0.15, p["plinth"]) + p["floors"] * p["floorHeight"] + 0.24
	var ds := C.clampf2(minf(w, d) * 0.6, 1.5, 7.0)
	var sx := -w / 2.0 + 0.8
	var sz := d / 2.0 + 1.2
	var parts: Array = Bodies.western_house(ctx, {"cornice": true})["parts"]
	parts.append(Kit.shaped("cylinder", "DomeDrum", 0.0, y0 + 0.5, 0.0, ds, 1.0, ds, Kit.shade(p["wall"], 0.1), {"segments": 16, "role": "wall"}))
	parts.append(Kit.shaped("dome", "Dome", 0.0, y0 + 1.0 + ds * 0.25, 0.0, ds, ds * 0.5, ds, "#c8ccd0", {"segments": 16}))
	parts.append(Kit.box("Shutter", 0.0, y0 + 1.0 + ds * 0.36, ds * 0.36, ds * 0.2, ds * 0.32, 0.06, Kit.DARK, {"rx": -PI / 4.0}))
	parts.append(Kit.beam("Telescope", [0.0, y0 + 1.0 + ds * 0.2, 0.0], [0.0, y0 + 1.0 + ds * 0.55, ds * 0.45], ds * 0.12, ds * 0.12, STEEL))
	parts.append(Kit.shaped("cylinder", "Sundial", sx, 0.45, sz, 1.0, 0.9, 1.0, Kit.STONE, {"segments": 12, "solid": true}))
	parts.append(Kit.box("Gnomon", sx, 1.05, sz, 0.05, 0.3, 0.4, Kit.DARK, {"rx": -0.6}))
	return parts


static func _tower_house(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var fh: float = p["floorHeight"]
	var r := C.clampf2(minf(w, d) * 0.32, 1.4, 3.2)
	var x := -w / 2.0
	var z := d / 2.0
	var th: float = p["floors"] * fh + C.clampf2(fh * 0.8, 2.0, 4.0)
	var rh := C.clampf2(r * 1.3, 1.5, 4.0)
	var parts: Array = Bodies.western_house(ctx)["parts"]
	parts.append(Kit.shaped("cylinder", "Turret", x, base + th / 2.0, z, r, th, r, p["wall"], {"segments": 12, "solid": true, "role": "wall"}))
	parts.append(Kit.shaped("cylinder", "TurretRoof", x, base + th + rh / 2.0, z, r * 1.2, rh, r * 1.2, p["tile"], {"segments": 12, "top": 0.0}))
	parts.append(Kit.shaped("cylinder", "TurretFinial", x, base + th + rh + 0.3, z, 0.12, 0.6, 0.12, p["accent"], {"segments": 6, "top": 0.0}))
	for f in int(p["floors"]):
		var a := PI / 4.0 + f * 0.9
		var out := r / 2.0 + 0.02
		parts.append(Kit.box("TurretWindow%d" % f, x + sin(a) * out, base + (f + 0.6) * fh, z + cos(a) * out, 0.3, 0.8, 0.06, Kit.GLASS, {"ry": a, "role": "glow"}))
	return parts


static func _schoolhouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var d: float = p["depth"]
	var body: Dictionary = Bodies.western_house(ctx)
	var top: float = body["top"]
	var fx: float = p["width"] / 2.0 + 1.0
	var parts: Array = body["parts"]
	parts.append(Kit.box("Cupola", 0.0, top + 0.2, 0.0, 1.0, 1.2, 1.0, Kit.shade(p["wall"], 0.1), {"role": "wall"}))
	parts.append(Kit.box("CupolaOpeningF", 0.0, top + 0.3, 0.52, 0.6, 0.6, 0.04, Kit.DARK))
	parts.append(Kit.box("CupolaOpeningB", 0.0, top + 0.3, -0.52, 0.6, 0.6, 0.04, Kit.DARK))
	parts.append(Kit.shaped("cylinder", "CupolaRoof", 0.0, top + 1.2, 0.0, 1.4 * SQRT2, 0.8, 1.4 * SQRT2, p["tile"], {"segments": 4, "top": 0.0, "ry": PI / 4.0}))
	parts.append(Kit.column("FlagPole", fx, d / 2.0 + 0.5, 0.0, 5.0, 0.1, Kit.DARK))
	parts.append(Kit.box("Flag", fx + 0.5, 4.5, d / 2.0 + 0.5, 0.9, 0.55, 0.04, p["accent"]))
	return parts
