@tool
extends RefCounted
## More wasteland and mixed-style building classes of the SpriteBook Building add-on: bunker, water tower, container
## home, fuel stop, greenhouse, barricade, lighthouse, warehouse, gatehouse, watermill and western houses with options.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const C := preload("building_court.gd")

const RUST := "#8b4a2c"

const CLASSES := [
	{"id": "wl-bunker", "style": "wasteland", "category": "defense", "names": {"zh": "碉堡", "en": "Bunker", "ja": "バンカー"}, "plot": true, "roofs": ["flat"], "w": [6, 9], "d": [5, 7], "floors": [1, 1], "defaults": {"windows": 0}, "build": "bunker"},
	{"id": "wl-watertower", "style": "wasteland", "category": "water", "names": {"zh": "水塔", "en": "Water tower", "ja": "給水塔"}, "plot": true, "roofs": ["flat"], "w": [3, 5], "d": [3, 5], "floors": [1, 1], "defaults": {}, "build": "watertower"},
	{"id": "wl-container", "style": "wasteland", "category": "dwelling", "names": {"zh": "集装箱屋", "en": "Container home", "ja": "コンテナハウス"}, "plot": true, "roofs": ["flat"], "w": [6, 8], "d": [2.5, 3], "floors": [1, 2], "defaults": {"accent": "#b35a2a"}, "build": "container"},
	{"id": "wl-saloon", "style": "wasteland", "category": "inn", "names": {"zh": "废土酒吧", "en": "Scrap saloon", "ja": "廃墟の酒場"}, "plot": true, "roofs": ["shed", "flat"], "w": [8, 11], "d": [7, 9], "floors": [1, 2], "defaults": {"sign": true, "lanterns": true, "balcony": true}, "build": "house", "options": {"patches": true, "awning": true}},
	{"id": "wl-fuel", "style": "wasteland", "category": "shop", "names": {"zh": "加油站", "en": "Fuel stop", "ja": "給油所"}, "plot": true, "roofs": ["flat", "shed"], "w": [9, 12], "d": [8, 10], "floors": [1, 1], "defaults": {"sign": true}, "build": "fuel"},
	{"id": "wl-greenhouse", "style": "wasteland", "category": "workshop", "names": {"zh": "温室农场", "en": "Hydroponic greenhouse", "ja": "温室農場"}, "plot": true, "roofs": ["vault"], "w": [5, 7], "d": [8, 12], "floors": [1, 1], "defaults": {}, "build": "greenhouse"},
	{"id": "wl-barricade", "style": "wasteland", "category": "defense", "names": {"zh": "铁皮路障墙", "en": "Scrap barricade", "ja": "スクラップの防壁"}, "plot": false, "roofs": ["flat"], "w": [8, 16], "d": [2, 3], "floors": [1, 1], "defaults": {}, "build": "barricade"},
	{"id": "wl-clinic", "style": "wasteland", "category": "civic", "names": {"zh": "野战诊所", "en": "Field clinic", "ja": "野戦診療所"}, "plot": true, "roofs": ["flat", "shed"], "w": [7, 10], "d": [6, 8], "floors": [1, 1], "defaults": {"sign": true, "accent": "#c43c35"}, "build": "house", "options": {"patches": true, "awning": true}},
	{"id": "mx-lighthouse", "style": "mixed", "category": "civic", "names": {"zh": "灯塔", "en": "Lighthouse", "ja": "灯台"}, "plot": false, "roofs": ["dome"], "w": [3, 4.5], "d": [3, 4.5], "floors": [4, 7], "defaults": {"accent": "#b8392f"}, "build": "lighthouse"},
	{"id": "mx-guildhall", "style": "mixed", "category": "civic", "names": {"zh": "行会大厅", "en": "Guild hall", "ja": "ギルドホール"}, "plot": true, "roofs": ["wudian", "gable"], "w": [11, 15], "d": [9, 12], "floors": [2, 3], "defaults": {"sign": true, "door": "double"}, "build": "house", "options": {"arcade": true, "cornice": true}},
	{"id": "mx-warehouse", "style": "mixed", "category": "workshop", "names": {"zh": "仓库", "en": "Warehouse", "ja": "倉庫"}, "plot": true, "roofs": ["gable", "vault"], "w": [10, 14], "d": [9, 12], "floors": [1, 2], "defaults": {"door": "garage"}, "build": "warehouse"},
	{"id": "mx-market-hall", "style": "mixed", "category": "shop", "names": {"zh": "市场大厅", "en": "Market hall", "ja": "市場ホール"}, "plot": true, "roofs": ["gable", "wudian"], "w": [10, 14], "d": [8, 11], "floors": [1, 2], "defaults": {"sign": true}, "build": "house", "options": {"arcade": true, "awning": true}},
	{"id": "mx-inn", "style": "mixed", "category": "inn", "names": {"zh": "旅店", "en": "Coaching inn", "ja": "宿屋"}, "plot": true, "roofs": ["gable", "wudian"], "w": [9, 12], "d": [8, 10], "floors": [2, 3], "defaults": {"sign": true, "lanterns": true, "balcony": true, "chimney": true}, "build": "house", "options": {"timber": true}},
	{"id": "mx-gatehouse", "style": "mixed", "category": "defense", "names": {"zh": "城门塔楼", "en": "Gatehouse", "ja": "門塔"}, "plot": false, "roofs": ["cuanjian"], "w": [8, 12], "d": [5, 7], "floors": [2, 3], "defaults": {}, "build": "gatehouse"},
	{"id": "mx-watermill", "style": "mixed", "category": "water", "names": {"zh": "水车磨坊", "en": "Watermill", "ja": "水車小屋"}, "plot": true, "roofs": ["gable"], "w": [7, 10], "d": [6, 8], "floors": [1, 2], "defaults": {"chimney": false}, "build": "mill"},
]


## Parts of the builder `key` (with the class's house options) for a build context.
static func build(key: String, ctx: Dictionary, options := {}) -> Array:
	var p: Dictionary = ctx["p"]
	match key:
		"house": return _house(ctx, options)
		"bunker": return _bunker(p)
		"watertower": return _water_tower(p)
		"container": return _container(p)
		"fuel": return _fuel_station(ctx)
		"greenhouse": return _greenhouse(p)
		"barricade": return _barricade(p)
		"lighthouse": return _lighthouse(p)
		"warehouse": return _warehouse(ctx)
		"gatehouse": return _gatehouse(p)
		"mill": return _mill(ctx)
	return []


static func _house(ctx: Dictionary, options := {}) -> Array:
	return Bodies.western_house(ctx, options)["parts"]


static func _bunker(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"] * 0.9, 2.0, 3.5)
	var concrete := Kit.shade(p["wall"], -0.15)
	var parts := [
		Kit.box("Shell", 0.0, h / 2.0, 0.0, w, h, d, concrete, {"solid": true, "role": "wall"}),
		Kit.box("Berm", 0.0, h * 0.3, 0.0, w + 1.6, h * 0.6, d + 1.6, "#7d6f58", {"solid": true}),
		Kit.box("Slit", 0.0, h * 0.72, d / 2.0 + 0.03, C.at_least(w * 0.6), 0.25, 0.06, Kit.DARK),
		Kit.box("Hatch", 0.0, h * 0.4, d / 2.0 + 0.85, 1.2, h * 0.8, 0.12, p["trim"]),
	]
	for i in 6:
		parts.append(Kit.box("Sandbag%d" % i, -w / 2.0 + (i + 0.5) * w / 6.0, h + 0.15, d / 2.0 - 0.2, C.at_least(w / 6.0 - 0.05), 0.3, 0.5, "#a89470"))
	return parts


static func _water_tower(p: Dictionary) -> Array:
	var size: float = p["width"]
	var legs := C.clampf2(p["floorHeight"] * 2.4, 5.0, 11.0)
	var tank := C.clampf2(size * 0.9, 1.6, 7.0)
	var parts := []
	for c: Array in [[-1, -1], [1, -1], [1, 1], [-1, 1]]:
		parts.append(Kit.beam("Leg%d%d" % [c[0], c[1]], [c[0] * size / 2.0, 0.0, c[1] * size / 2.0], [c[0] * size * 0.32, legs, c[1] * size * 0.32], 0.22, 0.22, p["trim"], {"solid": true}))
	parts.append(Kit.box("Platform", 0.0, legs, 0.0, size * 0.9, 0.15, size * 0.9, Kit.shade(p["trim"], 0.1)))
	parts.append(Kit.shaped("cylinder", "Tank", 0.0, legs + tank * 0.5 + 0.1, 0.0, tank, tank, tank, p["wall"], {"segments": 14, "solid": true, "role": "wall"}))
	parts.append(Kit.shaped("cylinder", "TankCap", 0.0, legs + tank + 0.45, 0.0, tank * 1.05, 0.7, tank * 1.05, p["tile"], {"segments": 14, "top": 0.0}))
	parts.append(Kit.beam("Ladder", [size * 0.45, 0.0, size * 0.5], [size * 0.35, legs, size * 0.35], 0.5, 0.06, Kit.DARK))
	return parts


static func _container(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh := C.clampf2(p["floorHeight"] * 0.85, 2.4, 3.0)
	var parts := []
	for f in int(p["floors"]):
		var shift := minf(1.2, w * 0.1) if f % 2 else 0.0
		var color: String = p["accent"] if f % 2 else p["wall"]
		parts.append(Kit.box("Box%d" % f, shift, fh * (f + 0.5), 0.0, w, fh, d, color, {"solid": true, "role": "wall"}))
		for r in 6:
			parts.append(Kit.box("Rib%d_%d" % [f, r], shift - w / 2.0 + (r + 0.5) * w / 6.0, fh * (f + 0.5), d / 2.0 + 0.03, 0.08, fh * 0.9, 0.06, Kit.shade(color, -0.2)))
		parts.append(Kit.box("Window%d" % f, shift + w * 0.2, fh * (f + 0.55), d / 2.0 + 0.07, minf(1.4, w * 0.3), fh * 0.35, 0.06, Kit.GLASS, {"role": "glow"}))
	parts.append(Kit.box("Door", -w * 0.25, 1.0, d / 2.0 + 0.07, 0.9, 1.9, 0.08, p["trim"]))
	parts.append(Kit.beam("Stair", [w / 2.0 + 1.6, 0.0, -d / 4.0], [w / 2.0 + 0.1, fh, -d / 4.0], 0.7, 0.08, Kit.DARK))
	return parts


static func _fuel_station(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var kiosk_d := C.clampf2(d * 0.4, 1.5, 4.0)
	var kiosk := C.with_params(ctx, {"depth": kiosk_d, "floors": 1, "balcony": false})
	var parts := Kit.translate(_house(kiosk, {"storefront": true, "patches": true}), 0.0, 0.0, -d / 2.0 + kiosk_d / 2.0)
	var front := d / 4.0
	var canopy_y := C.clampf2(p["floorHeight"] * 1.3, 3.4, 5.0)
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.column("CanopyPost" + C.side_name(s), s * w * 0.3, front, 0.0, canopy_y, 0.3, p["trim"]))
	parts.append(Kit.box("Canopy", 0.0, canopy_y + 0.15, front, w, 0.3, C.clampf2(d * 0.5, 1.5, 6.0), p["accent"]))
	for s: float in [-1.0, 1.0]:
		var tag := C.side_name(s)
		parts.append(Kit.box("Pump" + tag, s * w * 0.15, 0.7, front, 0.5, 1.4, 0.4, RUST))
		parts.append(Kit.box("PumpLight" + tag, s * w * 0.15, 1.3, front + 0.21, 0.3, 0.2, 0.02, Kit.GLASS, {"role": "glow"}))
	return parts


static func _greenhouse(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"], 2.4, 4.0)
	var parts := [Kit.box("Base", 0.0, 0.2, 0.0, w, 0.4, d, Kit.STONE, {"solid": true})]
	parts.append(Kit.shaped("cylinder", "Glasshouse", 0.0, 0.4, 0.0, w, d, h * 2.0, "#9fc7c2", {"segments": 12, "rx": PI / 2.0}))
	for i in 5:
		parts.append(Kit.shaped("cylinder", "Hoop%d" % i, 0.0, 0.4, -d / 2.0 + i * d / 4.0, w + 0.06, 0.08, h * 2.0 + 0.06, Kit.DARK, {"segments": 12, "rx": PI / 2.0}))
	for i in 3:
		parts.append(Kit.box("Bed%d" % i, -w / 3.0 + i * w / 3.0, 0.6, 0.0, C.at_least(w / 4.0), 0.4, C.at_least(d - 1.0), "#5b6b38"))
	return parts


static func _barricade(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"] * 0.8, 2.0, 3.4)
	var face := C.at_least(d * 0.2, 0.2)
	var parts := [Kit.box("Wall", 0.0, h / 2.0, 0.0, w, h, face * 2.0, Kit.shade(p["wall"], -0.1), {"solid": true, "role": "wall"})]
	var plates := int(C.clampf2(Kit.js_round(w / 1.4), 1, 16))
	for i in plates:
		parts.append(Kit.box("Plate%d" % i, -w / 2.0 + (i + 0.5) * w / plates, h * (0.4 + (i % 3) * 0.15), face + 0.03, C.at_least(w / plates - 0.1), h * 0.5, 0.05,
			RUST if i % 2 else p["accent"]))
	for i in maxi(2, floori(w / 3.0)):
		var x := -w / 2.0 + 1.0 + i * 3.0
		parts.append(Kit.beam("Spike%dA" % i, [x - 0.6, 0.0, d / 2.0 + 0.8], [x + 0.6, 1.4, d / 2.0 - 0.2], 0.12, 0.12, Kit.DARK))
		parts.append(Kit.beam("Spike%dB" % i, [x + 0.6, 0.0, d / 2.0 + 0.8], [x - 0.6, 1.4, d / 2.0 - 0.2], 0.12, 0.12, Kit.DARK))
	return parts


static func _lighthouse(p: Dictionary) -> Array:
	var size: float = p["width"]
	var height: float = p["floors"] * p["floorHeight"]
	var parts := [
		Kit.box("Base", 0.0, 0.6, 0.0, size + 1.4, 1.2, size + 1.4, Kit.STONE, {"solid": true}),
		Kit.shaped("cylinder", "Shaft", 0.0, 1.2 + height / 2.0, 0.0, size, height, size, p["wall"], {"segments": 12, "top": 0.7, "solid": true, "role": "wall"}),
	]
	var stripes := [0.3, 0.6]
	for i in stripes.size():
		var t: float = stripes[i]
		var r := size * (1.0 - t * 0.3) + 0.04
		parts.append(Kit.shaped("cylinder", "Stripe%d" % i, 0.0, 1.2 + height * t, 0.0, r, height * 0.1, r, p["accent"], {"segments": 12, "top": 0.95}))
	parts.append(Kit.shaped("cylinder", "Gallery", 0.0, 1.3 + height, 0.0, size * 0.95, 0.2, size * 0.95, Kit.DARK, {"segments": 12}))
	parts.append(Kit.shaped("cylinder", "Lamp", 0.0, 1.4 + height + 0.8, 0.0, size * 0.5, 1.6, size * 0.5, Kit.GLASS, {"segments": 12, "role": "glow"}))
	parts.append(Kit.shaped("dome", "Cupola", 0.0, 1.4 + height + 1.6, 0.0, size * 0.6, size * 0.35, size * 0.6, p["tile"], {"segments": 12}))
	return parts


static func _warehouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var parts := _house(C.with_params(ctx, {"windows": mini(p["windows"], 2)}))
	parts.append(Kit.box("LoadingDock", 0.0, 0.5, p["depth"] / 2.0 + 0.9, C.at_least(minf(p["width"] - 0.4, 5.0)), 1.0, 1.6, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("HoistBeam", 0.0, p["floors"] * p["floorHeight"] - 0.3, p["depth"] / 2.0 + 0.8, 0.2, 0.2, 1.6, Kit.DARK))
	return parts


static func _gatehouse(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var h: float = p["floors"] * p["floorHeight"]
	var arch := C.clampf2(w * 0.35, 1.0, 4.0)
	var side := C.at_least((w - arch) / 2.0)
	var parts := []
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Tower" + C.side_name(s), s * (arch / 2.0 + side / 2.0), h / 2.0, 0.0, side, h, d, p["wall"], {"solid": true, "role": "wall"}))
	parts.append(Kit.box("Lintel", 0.0, h * 0.8, 0.0, arch, h * 0.4, d, p["wall"], {"solid": true}))
	parts.append(Kit.box("Portcullis", 0.0, h * 0.3, d / 2.0 - 0.1, arch, h * 0.6, 0.1, Kit.DARK))
	for s: float in [-1.0, 1.0]:
		var turret: Array = Roofs.build_roof(p, "cuanjian", side, d, h, "Turret" + C.side_name(s))["parts"]
		parts.append_array(Kit.translate(turret, s * (arch / 2.0 + side / 2.0), 0.0, 0.0))
	return parts


static func _mill(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var radius := C.clampf2(p["floorHeight"] * 0.8, 1.6, 2.8)
	var x: float = p["width"] / 2.0 + 0.3
	var parts := _house(ctx, {"timber": true})
	parts.append(Kit.shaped("cylinder", "Wheel", x, radius + 0.1, 0.0, radius * 2.0, 0.3, radius * 2.0, Kit.shade(p["trim"], -0.3), {"segments": 16, "rz": PI / 2.0}))
	parts.append(Kit.box("Race", x, 0.03, 0.0, 1.6, 0.06, p["depth"] + 4.0, C.WATER))
	return parts
