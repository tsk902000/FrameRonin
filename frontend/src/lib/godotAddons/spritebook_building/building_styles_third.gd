@tool
extends RefCounted
## Third wave of forest, city and desert classes of the SpriteBook Building add-on: treehouse, sawmill, hunting
## lodge, bank, fire station, hotel, kasbah, nomad tent and windcatcher house. The numbers follow
## lib/styleBuildingsThird.ts, so rebuilt buildings match their web export.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const Wuxia := preload("building_wuxia.gd")
const C := preload("building_court.gd")
const Props := preload("building_props.gd")

const BARK := "#5b4632"
const ROPE := "#8a7550"
const SQRT2 := 1.4142135623730951
const LOGS := [[0.3, 0.0], [0.3, 0.6], [0.3, 1.2], [0.82, 0.3], [0.82, 0.9]]
const CORNERS := [[0, -1.0, -1.0], [1, 1.0, -1.0], [2, 1.0, 1.0], [3, -1.0, 1.0]]
const VENTS := [[0, 0.0], [1, PI / 2.0], [2, PI], [3, -PI / 2.0]]

const CLASSES := [
	{"id": "fo-treehouse", "style": "forest", "category": "dwelling", "names": {"zh": "树屋", "en": "Treehouse", "ja": "ツリーハウス"}, "plot": true, "roofs": ["gable", "shed"], "w": [5, 8], "d": [5, 8], "floors": [1, 1], "defaults": {"chimney": false}, "build": "treehouse"},
	{"id": "fo-sawmill", "style": "forest", "category": "workshop", "names": {"zh": "锯木厂", "en": "Sawmill", "ja": "製材所"}, "plot": true, "roofs": ["gable", "shed"], "w": [8, 11], "d": [6, 8], "floors": [1, 1], "defaults": {"door": "double", "chimney": false}, "build": "sawmill"},
	{"id": "fo-hunting-lodge", "style": "forest", "category": "inn", "names": {"zh": "猎人小屋", "en": "Hunting lodge", "ja": "狩猟小屋"}, "plot": true, "roofs": ["gable"], "w": [8, 11], "d": [7, 9], "floors": [1, 2], "defaults": {"chimney": true, "sign": true, "lanterns": true}, "build": "lodge"},
	{"id": "ci-bank", "style": "city", "category": "civic", "names": {"zh": "银行", "en": "Bank", "ja": "銀行"}, "plot": true, "roofs": ["flat", "gable"], "w": [10, 14], "d": [9, 12], "floors": [2, 3], "defaults": {"door": "double", "sign": true}, "build": "bank"},
	{"id": "ci-fire-station", "style": "city", "category": "civic", "names": {"zh": "消防站", "en": "Fire station", "ja": "消防署"}, "plot": true, "roofs": ["flat"], "w": [9, 12], "d": [9, 12], "floors": [2, 3], "defaults": {"door": "garage", "accent": "#b8322a"}, "build": "firestation"},
	{"id": "ci-hotel", "style": "city", "category": "inn", "names": {"zh": "旅馆大楼", "en": "Hotel", "ja": "ホテル"}, "plot": true, "roofs": ["flat"], "w": [10, 14], "d": [10, 13], "floors": [4, 6], "defaults": {"balcony": true, "sign": true, "lanterns": true, "windows": 4}, "build": "hotel"},
	{"id": "de-kasbah", "style": "desert", "category": "dwelling", "names": {"zh": "堡垒宅", "en": "Kasbah", "ja": "カスバ"}, "plot": true, "roofs": ["flat"], "w": [9, 13], "d": [9, 13], "floors": [2, 3], "defaults": {"windows": 2, "door": "arched"}, "build": "kasbah"},
	{"id": "de-tent", "style": "desert", "category": "dwelling", "names": {"zh": "游牧帐篷", "en": "Nomad tent", "ja": "遊牧民のテント"}, "plot": true, "roofs": ["gable"], "w": [5, 8], "d": [4, 6], "floors": [1, 1], "defaults": {"wall": "#5b4636", "accent": "#a8452f"}, "build": "tent"},
	{"id": "de-windcatcher", "style": "desert", "category": "dwelling", "names": {"zh": "风塔民居", "en": "Windcatcher house", "ja": "風の塔の家"}, "plot": true, "roofs": ["flat"], "w": [8, 11], "d": [8, 11], "floors": [1, 2], "defaults": {}, "build": "windcatcher"},
]


static func build(key: String, ctx: Dictionary, _options := {}) -> Array:
	match key:
		"treehouse": return _treehouse(ctx)
		"sawmill": return _sawmill(ctx)
		"lodge": return _hunting_lodge(ctx)
		"bank": return _bank(ctx)
		"firestation": return _fire_station(ctx)
		"hotel": return _hotel(ctx)
		"kasbah": return _kasbah(ctx["p"])
		"tent": return _tent(ctx["p"])
		"windcatcher": return _windcatcher_house(ctx)
	return []


static func _house(ctx: Dictionary, options := {}) -> Array:
	return Bodies.western_house(ctx, options)["parts"]


static func _treehouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var deck := C.clampf2(p["floorHeight"] * 1.6, 3.5, 7.0)
	var trunk := C.clampf2(minf(w, d) * 0.3, 0.8, 2.4)
	var crown: float = deck + p["floorHeight"] + 1.5
	var hut := C.with_params(ctx, {"width": C.at_least(w * 0.6, 1.5), "depth": C.at_least(d * 0.6, 1.5), "floors": 1, "plinth": 0.15, "balcony": false})
	var parts := [
		Kit.shaped("cylinder", "Trunk", 0.0, (crown + 0.1) / 2.0, -d * 0.2, trunk, crown + 0.1, trunk, BARK, {"segments": 10, "top": 0.8, "solid": true}),
		Kit.box("Deck", 0.0, deck, 0.0, w + 1.0, 0.2, d + 1.0, Kit.shade(p["trim"], 0.15), {"solid": true}),
	]
	parts.append_array(C.deck_rails("Rail", w + 1.0, d + 1.0, deck + 0.1, p["trim"]))
	parts.append_array(Kit.translate(_house(hut, {"timber": true}), 0.0, deck + 0.1, 0.0))
	parts.append(Kit.beam("Ladder", [w / 2.0 + 2.0, 0.0, d / 2.0], [w / 2.0 + 0.4, deck, d / 2.0], 0.6, 0.1, p["trim"]))
	for crown_spec: Array in [[0, 0.0, -0.2, 1.0], [1, -0.3, 0.0, 0.7], [2, 0.3, 0.2, 0.75]]:
		var s: float = crown_spec[3]
		parts.append(Kit.shaped("dome", "Crown%d" % crown_spec[0], crown_spec[1] * w, crown, crown_spec[2] * d, w * 1.3 * s, 2.6 * s, d * 1.3 * s,
			Kit.shade("#4f7a3f", crown_spec[0] * 0.08), {"segments": 10}))
	return parts


static func _sawmill(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var bench := w / 2.0 - 1.6
	var parts := _house(ctx, {"timber": true, "awning": true})
	for i in LOGS.size():
		parts.append(Kit.shaped("cylinder", "Log%d" % i, -w / 2.0 + 1.5, LOGS[i][0], d / 2.0 + 1.2 + LOGS[i][1], 0.6, 3.0, 0.6, Kit.shade(BARK, (i % 2) * 0.12),
			{"segments": 8, "rz": PI / 2.0}))
	parts.append(Kit.box("SawBench", bench, 0.45, d / 2.0 + 1.6, 2.4, 0.9, 0.8, Kit.shade(p["trim"], -0.1), {"solid": true}))
	parts.append(Kit.shaped("cylinder", "Blade", bench, 1.0, d / 2.0 + 1.6, 0.9, 0.04, 0.9, "#a9adb2", {"segments": 16, "rx": PI / 2.0}))
	return parts


static func _hunting_lodge(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var porch := C.clampf2(p["floorHeight"], 2.4, 3.2)
	var parts := _house(ctx, {"timber": true})
	parts.append(Kit.box("Porch", 0.0, base, d / 2.0 + 1.1, C.at_least(w - 0.4), 0.15, 2.0, Kit.shade(p["trim"], 0.1), {"solid": true}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.column("PorchPost" + C.side_name(s), s * C.at_least(w / 2.0 - 0.4), d / 2.0 + 2.0, base, porch, 0.22, p["trim"]))
	parts.append(Kit.beam("PorchRoof", [0.0, base + porch + 0.35, d / 2.0], [0.0, base + porch, d / 2.0 + 2.3], C.at_least(w - 0.2), 0.12, p["tile"]))
	var x := -w / 2.0 - 1.2
	parts.append(Kit.box("RackPostB", x, 0.9, -0.8, 0.1, 1.8, 0.1, p["trim"]))
	parts.append(Kit.box("RackPostF", x, 0.9, 0.8, 0.1, 1.8, 0.1, p["trim"]))
	parts.append(Kit.box("RackBar", x, 1.75, 0.0, 0.1, 0.1, 1.8, p["trim"]))
	parts.append(Kit.box("PeltA", x, 1.2, -0.4, 0.04, 1.0, 0.6, "#8a6440"))
	parts.append(Kit.box("PeltB", x, 1.25, 0.4, 0.04, 0.9, 0.55, "#6e5034"))
	parts.append_array(Props.prop("woodpile", "Wood", w / 2.0 + 1.2, 0.0, p))
	return parts


static func _bank(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var n := int(C.clampf2(Kit.js_round(w / 2.5), 2, 8))
	var col_h: float = mini(int(p["floors"]), 2) * p["floorHeight"]
	var span := C.at_least(w - 1.0)
	var z := d / 2.0 + 1.1
	var marble := Kit.shade(p["wall"], 0.15)
	var parts := _house(ctx, {"cornice": true})
	parts.append(Kit.box("Stylobate", 0.0, base / 2.0, z, span + 0.6, base, 2.2, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("Steps", 0.0, base / 4.0, z + 1.4, span, base / 2.0, 0.8, Kit.STONE))
	for i in n + 1:
		parts.append(Kit.column("Column%d" % i, -span / 2.0 + i * span / n, z, base, col_h, 0.5, marble, {"solid": true}))
	parts.append(Kit.box("Entablature", 0.0, base + col_h + 0.25, z, span + 0.6, 0.5, 1.6, Kit.shade(p["wall"], 0.1)))
	parts.append(Kit.shaped("prism", "Pediment", 0.0, base + col_h + 1.1, z, span + 0.6, 1.2, 1.6, marble))
	return parts


static func _fire_station(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var t := C.clampf2(minf(w, d) * 0.3, 1.6, 3.0)
	var tower_h: float = p["floors"] * p["floorHeight"] + C.clampf2(p["floorHeight"] * 1.5, 3.0, 6.0)
	var x := w / 2.0 + t / 2.0
	var z := -d / 4.0
	var parts := _house(ctx, {"cornice": true})
	parts.append(Kit.box("HoseTower", x, base + tower_h / 2.0, z, t, tower_h, t, p["wall"], {"solid": true, "role": "wall"}))
	for k in 3:
		parts.append(Kit.box("TowerSlit%d" % k, x, base + tower_h * (0.35 + k * 0.2), z + t / 2.0 + 0.03, 0.3, tower_h * 0.12, 0.05, Kit.DARK))
	parts.append_array(Kit.translate(Roofs.build_roof(p, "cuanjian", t + 0.4, t + 0.4, base + tower_h, "Tower")["parts"], x, 0.0, z))
	parts.append(Kit.shaped("cylinder", "AlarmBell", x, base + tower_h - 0.6, z + t / 2.0 + 0.3, 0.5, 0.5, 0.5, "#c9a13b", {"segments": 10, "top": 0.6}))
	parts.append(Kit.box("Stripe", 0.0, base + p["floorHeight"] - 0.2, d / 2.0 + 0.05, w, 0.25, 0.05, p["accent"]))
	return parts


static func _hotel(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var top: float = base + p["floors"] * p["floorHeight"]
	var sign := C.clampf2(w * 0.6, 1.5, 8.0)
	var parts := _house(ctx, {"cornice": true})
	parts.append(Kit.box("RoofSign", 0.0, top + 1.1, 0.0, sign, 1.4, 0.15, p["accent"], {"role": "glow"}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("SignLeg" + C.side_name(s), s * sign * 0.4, top + 0.25, 0.0, 0.12, 0.5, 0.12, Kit.DARK))
	parts.append(Kit.box("Canopy", 0.0, base + 2.8, d / 2.0 + 1.6, 3.0, 0.15, 3.2, p["accent"]))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.column("CanopyPost" + C.side_name(s), s * 1.4, d / 2.0 + 3.1, base, 2.8, 0.12, Kit.DARK))
	return parts


static func _kasbah(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var h: float = p["floors"] * p["floorHeight"]
	var tower := C.clampf2(minf(w, d) * 0.25, 1.4, 3.5)
	var th := h + C.clampf2(p["floorHeight"], 2.4, 4.0)
	var slits := int(C.clampf2(p["windows"], 0, 6))
	var top := tower * 0.85 / 2.0 - 0.2
	var tower_color := Kit.shade(p["wall"], -0.05)
	var parts := [
		Kit.box("Base", 0.0, base / 2.0, 0.0, w + 0.4, base, d + 0.4, Kit.shade(p["wall"], -0.1), {"solid": true}),
		Kit.box("Keep", 0.0, base + h / 2.0, 0.0, w, h, d, p["wall"], {"solid": true, "role": "wall"}),
	]
	parts.append_array(Wuxia._crenellations("Front", w, base + h, d / 2.0 - 0.2, p["wall"]) + Wuxia._crenellations("Back", w, base + h, -d / 2.0 + 0.2, p["wall"]))
	parts.append_array(Bodies.door("", p["door"], 0.0, d / 2.0 + 0.07, base, minf(1.0, p["floorHeight"] / 2.7), Kit.shade(p["trim"], -0.15)))
	for corner: Array in CORNERS:
		var tx: float = corner[1] * w / 2.0
		var tz: float = corner[2] * d / 2.0
		parts.append(Kit.shaped("cylinder", "Tower%d" % corner[0], tx, base + th / 2.0, tz, tower * SQRT2, th, tower * SQRT2, tower_color,
			{"segments": 4, "top": 0.85, "ry": PI / 4.0, "solid": true, "role": "wall"}))
		for merlon: Array in CORNERS:
			parts.append(Kit.box("Tower%dMerlon%d" % [corner[0], merlon[0]], tx + merlon[1] * top, base + th + 0.3, tz + merlon[2] * top, 0.35, 0.6, 0.35, tower_color))
	for k in slits:
		parts.append(Kit.box("Slit%d" % k, -w / 2.0 + (k + 0.5) * w / slits, base + h * 0.65, d / 2.0 + 0.03, 0.3, 0.8, 0.05, Kit.DARK))
	return parts


static func _tent(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"] * 0.8, 1.8, 3.2)
	var parts := [
		Kit.box("Rug", 0.0, 0.02, 0.0, w + 1.0, 0.04, d + 1.0, p["accent"], {"solid": true}),
		Kit.shaped("prism", "Canopy", 0.0, h / 2.0 + 0.04, 0.0, w, h, d, Kit.shade(p["wall"], -0.1)),
		Kit.column("PoleFront", 0.0, d / 2.0, 0.0, h + 0.3, 0.1, Kit.DARK),
		Kit.column("PoleBack", 0.0, -d / 2.0, 0.0, h + 0.3, 0.1, Kit.DARK),
		Kit.beam("Flap", [0.0, h * 0.85, d / 2.0], [0.0, h * 0.6, d / 2.0 + 1.4], w * 0.5, 0.04, p["wall"]),
	]
	for end: Array in [["F", d / 2.0], ["B", -d / 2.0]]:
		var z: float = end[1]
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.beam("Guy%s%s" % [end[0], C.side_name(s)], [0.0, h, z], [s * w * 0.6, 0.0, z + (1.2 if z > 0 else -1.2)], 0.03, 0.03, ROPE))
	parts.append(Kit.box("CushionL", -w * 0.25, 0.15, d / 2.0 + 0.8, 0.8, 0.25, 0.5, Kit.shade(p["accent"], 0.25)))
	parts.append(Kit.box("CushionR", w * 0.25, 0.15, d / 2.0 + 0.8, 0.8, 0.25, 0.5, Kit.shade(p["accent"], -0.2)))
	return parts


static func _windcatcher_house(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base := maxf(0.15, p["plinth"])
	var top: float = base + p["floors"] * p["floorHeight"]
	var s := C.clampf2(minf(w, d) * 0.25, 1.0, 2.4)
	var th := C.clampf2(p["floorHeight"] * 1.2, 2.5, 5.0)
	var x := w / 4.0
	var z := -d / 4.0
	var offset := s / 2.0 + 0.03
	var parts := _house(ctx)
	parts.append(Kit.box("Windcatcher", x, top + th / 2.0, z, s, th, s, p["wall"], {"solid": true, "role": "wall"}))
	for vent: Array in VENTS:
		var ry: float = vent[1]
		parts.append(Kit.box("Vent%d" % vent[0], x + sin(ry) * offset, top + th * 0.75, z + cos(ry) * offset, s * 0.6, th * 0.35, 0.05, Kit.DARK, {"ry": ry}))
	parts.append(Kit.box("WindcatcherCap", x, top + th + 0.1, z, s + 0.3, 0.2, s + 0.3, Kit.shade(p["wall"], -0.1)))
	parts.append_array(Props.prop("tree", "Palm", -w / 2.0 - 1.0, d / 2.0, p, "#5f7f3a"))
	return parts
