@tool
extends RefCounted
## Forest, city, desert, wasteland and mixed-style building classes of the FrameRonin Building add-on.
## Most are western houses with options; chapel, minaret, lookout, manor, clock tower, windmill and pier bridge
## have their own builders.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")

const STYLE_DEFAULTS := {
	"forest": {"plinth": 0.3, "roofPitch": 0.95, "overhang": 0.5, "eaveCurve": 0.0, "columns": false, "windows": 2, "door": "plain", "chimney": true, "floorHeight": 2.7, "wall": "#dbb888", "tile": "#476c62", "trim": "#644c40", "accent": "#9c4f32"},
	"city": {"plinth": 0.2, "roofPitch": 0.6, "overhang": 0.3, "eaveCurve": 0.0, "columns": false, "windows": 3, "door": "plain", "chimney": false, "floorHeight": 3.0, "wall": "#c9c2b6", "tile": "#59606a", "trim": "#3e4652", "accent": "#b2473a"},
	"desert": {"plinth": 0.25, "roofPitch": 0.7, "overhang": 0.2, "eaveCurve": 0.0, "columns": false, "windows": 2, "door": "arched", "chimney": false, "floorHeight": 3.0, "wall": "#e2c79a", "tile": "#d4b384", "trim": "#8a5a3c", "accent": "#3f7f8c"},
	"wasteland": {"plinth": 0.15, "roofPitch": 0.5, "overhang": 0.4, "eaveCurve": 0.0, "columns": false, "windows": 1, "door": "garage", "chimney": false, "floorHeight": 3.0, "wall": "#857d70", "tile": "#8b4a2c", "trim": "#3f3a35", "accent": "#c7a23b"},
	"mixed": {"plinth": 0.3, "roofPitch": 0.8, "overhang": 0.45, "eaveCurve": 0.0, "columns": false, "windows": 3, "door": "double", "chimney": true, "floorHeight": 3.0, "wall": "#d7cbb5", "tile": "#6b4f45", "trim": "#4c4a57", "accent": "#7c9a5d"},
}

const CLASSES := [
	{"id": "fo-cottage", "style": "forest", "category": "dwelling", "names": {"zh": "林间民居", "en": "Timber cottage", "ja": "森の小屋"}, "plot": true, "roofs": ["gable", "shed"], "w": [6, 8], "d": [5, 7], "floors": [1, 2], "defaults": {"chimney": true}, "build": "house", "options": {"timber": true}},
	{"id": "fo-tavern", "style": "forest", "category": "inn", "names": {"zh": "森林酒馆", "en": "Forest tavern", "ja": "森の酒場"}, "plot": true, "roofs": ["gable"], "w": [9, 12], "d": [7, 9], "floors": [2, 3], "defaults": {"balcony": true, "sign": true, "lanterns": true, "chimney": true}, "build": "house", "options": {"timber": true}},
	{"id": "fo-chapel", "style": "forest", "category": "sacred", "names": {"zh": "林间教堂", "en": "Chapel", "ja": "礼拝堂"}, "plot": true, "roofs": ["gable"], "w": [7, 9], "d": [10, 13], "floors": [1, 1], "defaults": {"roofPitch": 1.2, "door": "arched", "floorHeight": 4.0}, "build": "chapel"},
	{"id": "fo-workshop", "style": "forest", "category": "workshop", "names": {"zh": "木工坊", "en": "Workshop", "ja": "工房"}, "plot": true, "roofs": ["shed", "gable"], "w": [7, 10], "d": [6, 8], "floors": [1, 1], "defaults": {"chimney": true, "door": "double"}, "build": "house", "options": {"timber": true, "awning": true}},
	{"id": "fo-market", "style": "forest", "category": "shop", "names": {"zh": "林地商铺", "en": "Village shop", "ja": "村の店"}, "plot": true, "roofs": ["gable"], "w": [6, 9], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true}, "build": "house", "options": {"timber": true, "storefront": true, "awning": true}},
	{"id": "ci-townhouse", "style": "city", "category": "dwelling", "names": {"zh": "联排住宅", "en": "Townhouse", "ja": "町家"}, "plot": true, "roofs": ["flat", "gable"], "w": [6, 8], "d": [8, 10], "floors": [3, 4], "defaults": {}, "build": "house", "options": {"cornice": true}},
	{"id": "ci-apartment", "style": "city", "category": "dwelling", "names": {"zh": "公寓楼", "en": "Apartment block", "ja": "集合住宅"}, "plot": true, "roofs": ["flat"], "w": [10, 14], "d": [9, 12], "floors": [4, 6], "defaults": {"balcony": true, "windows": 4}, "build": "house", "options": {"cornice": true}},
	{"id": "ci-shop", "style": "city", "category": "shop", "names": {"zh": "街角商店", "en": "Corner shop", "ja": "街角の店"}, "plot": true, "roofs": ["flat"], "w": [7, 10], "d": [7, 9], "floors": [2, 3], "defaults": {"sign": true}, "build": "house", "options": {"storefront": true, "awning": true, "cornice": true}},
	{"id": "ci-office", "style": "city", "category": "civic", "names": {"zh": "办公楼", "en": "Office tower", "ja": "オフィスビル"}, "plot": true, "roofs": ["flat"], "w": [10, 14], "d": [10, 14], "floors": [5, 8], "defaults": {"windows": 6, "windowSize": 1.4}, "build": "house", "options": {"cornice": true}},
	{"id": "ci-hall", "style": "city", "category": "civic", "names": {"zh": "市政厅", "en": "Civic hall", "ja": "市庁舎"}, "plot": true, "roofs": ["dome", "gable"], "w": [12, 16], "d": [10, 13], "floors": [2, 3], "defaults": {"roofPitch": 0.5, "door": "double", "sign": true}, "build": "house", "options": {"arcade": true, "cornice": true}},
	{"id": "de-house", "style": "desert", "category": "dwelling", "names": {"zh": "土坯屋", "en": "Adobe house", "ja": "日干し煉瓦の家"}, "plot": true, "roofs": ["flat"], "w": [6, 8], "d": [6, 8], "floors": [1, 2], "defaults": {"door": "arched", "windows": 2, "windowSize": 0.7}, "build": "house", "options": {}},
	{"id": "de-domehouse", "style": "desert", "category": "dwelling", "names": {"zh": "穹顶屋", "en": "Domed house", "ja": "ドームの家"}, "plot": true, "roofs": ["dome"], "w": [7, 9], "d": [7, 9], "floors": [1, 2], "defaults": {"door": "arched", "windows": 2}, "build": "house", "options": {}},
	{"id": "de-inn", "style": "desert", "category": "inn", "names": {"zh": "沙漠驿站", "en": "Caravan inn", "ja": "隊商宿"}, "plot": true, "roofs": ["flat", "dome"], "w": [10, 13], "d": [8, 10], "floors": [2, 2], "defaults": {"sign": true, "lanterns": true, "door": "arched"}, "build": "house", "options": {"arcade": true}},
	{"id": "de-bazaar", "style": "desert", "category": "shop", "names": {"zh": "拱廊集市", "en": "Arcade bazaar", "ja": "アーケード市場"}, "plot": true, "roofs": ["flat"], "w": [9, 12], "d": [7, 9], "floors": [1, 2], "defaults": {"sign": true}, "build": "house", "options": {"arcade": true, "awning": true}},
	{"id": "de-minaret", "style": "desert", "category": "sacred", "names": {"zh": "尖塔", "en": "Minaret tower", "ja": "尖塔"}, "plot": false, "roofs": ["dome"], "w": [3, 4.5], "d": [3, 4.5], "floors": [4, 7], "defaults": {}, "build": "minaret"},
	{"id": "wl-shack", "style": "wasteland", "category": "dwelling", "names": {"zh": "铁皮棚屋", "en": "Scrap shack", "ja": "トタン小屋"}, "plot": true, "roofs": ["shed"], "w": [5, 7], "d": [5, 6], "floors": [1, 1], "defaults": {"windows": 1}, "build": "house", "options": {"patches": true}},
	{"id": "wl-garage", "style": "wasteland", "category": "workshop", "names": {"zh": "车库", "en": "Garage", "ja": "ガレージ"}, "plot": true, "roofs": ["flat", "shed"], "w": [7, 10], "d": [7, 9], "floors": [1, 1], "defaults": {"door": "garage", "windows": 1}, "build": "house", "options": {"patches": true}},
	{"id": "wl-hangar", "style": "wasteland", "category": "workshop", "names": {"zh": "机库", "en": "Hangar", "ja": "格納庫"}, "plot": true, "roofs": ["vault"], "w": [10, 14], "d": [9, 12], "floors": [1, 2], "defaults": {"door": "garage", "windows": 0, "overhang": 0.2}, "build": "house", "options": {"patches": true}},
	{"id": "wl-shop", "style": "wasteland", "category": "shop", "names": {"zh": "战车商店", "en": "Armour shop", "ja": "戦車ショップ"}, "plot": true, "roofs": ["flat", "shed"], "w": [7, 10], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "garage"}, "build": "house", "options": {"storefront": true, "patches": true}},
	{"id": "wl-lookout", "style": "wasteland", "category": "defense", "names": {"zh": "瞭望塔", "en": "Lookout tower", "ja": "見張り塔"}, "plot": false, "roofs": ["shed", "flat"], "w": [3, 4.5], "d": [3, 4.5], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "lookout"},
	{"id": "mx-manor", "style": "mixed", "category": "dwelling", "names": {"zh": "宅邸", "en": "Manor", "ja": "屋敷"}, "plot": true, "roofs": ["wudian", "gable"], "w": [10, 14], "d": [8, 10], "floors": [2, 3], "defaults": {"chimney": true, "roofPitch": 0.6}, "build": "manor"},
	{"id": "mx-clocktower", "style": "mixed", "category": "civic", "names": {"zh": "钟楼", "en": "Clock tower", "ja": "時計塔"}, "plot": false, "roofs": ["cuanjian"], "w": [4, 6], "d": [4, 6], "floors": [3, 5], "defaults": {"floorHeight": 3.4}, "build": "clocktower"},
	{"id": "mx-bridge", "style": "mixed", "category": "bridge", "names": {"zh": "石墩桥", "en": "Pier bridge", "ja": "石橋"}, "plot": false, "roofs": ["flat"], "w": [10, 20], "d": [3, 5], "floors": [1, 1], "defaults": {}, "build": "flatbridge"},
	{"id": "mx-windmill", "style": "mixed", "category": "workshop", "names": {"zh": "风车磨坊", "en": "Windmill", "ja": "風車小屋"}, "plot": true, "roofs": ["cuanjian"], "w": [5, 6], "d": [5, 6], "floors": [2, 3], "defaults": {}, "build": "windmill"},
]


## Parts of the builder `key` (with the class's house options) for a build context.
static func build(key: String, ctx: Dictionary, options: Dictionary) -> Array:
	match key:
		"house": return Bodies.western_house(ctx, options)["parts"]
		"chapel": return _chapel(ctx)
		"minaret": return _minaret(ctx["p"])
		"lookout": return _lookout(ctx["p"])
		"manor": return _manor(ctx)
		"clocktower": return _clock_tower(ctx["p"])
		"windmill": return _windmill(ctx["p"])
		"flatbridge": return _flat_bridge(ctx["p"])
	return []


static func _chapel(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var tower := minf(3.2, p["width"] * 0.4)
	var tower_h: float = p["floors"] * p["floorHeight"] + 4.0
	var body: Array = Bodies.western_house(ctx, {"timber": false})["parts"]
	var z: float = p["depth"] / 2.0 + tower / 2.0 - 0.2
	return body + [
		Kit.box("BellTower", 0.0, tower_h / 2.0, z, tower, tower_h, tower, p["wall"], {"solid": true, "role": "wall"}),
		Kit.box("Belfry", 0.0, tower_h - 1.0, z + tower / 2.0 + 0.03, tower * 0.45, 1.2, 0.08, Kit.DARK),
		Kit.shaped("cylinder", "Spire", 0.0, tower_h + 1.8, z, tower + 0.4, 3.6, tower + 0.4, p["tile"], {"segments": 4, "top": 0.0}),
		Kit.box("SpireCross", 0.0, tower_h + 3.9, z, 0.12, 0.8, 0.12, p["accent"]),
	]


static func _minaret(p: Dictionary) -> Array:
	var size: float = p["width"]
	var height: float = p["floors"] * p["floorHeight"]
	return [
		Kit.box("Base", 0.0, 0.8, 0.0, size + 1.0, 1.6, size + 1.0, p["wall"], {"solid": true}),
		Kit.shaped("cylinder", "Shaft", 0.0, 1.6 + height / 2.0, 0.0, size, height, size, p["wall"], {"segments": 10, "top": 0.85, "solid": true, "role": "wall"}),
		Kit.shaped("cylinder", "Gallery", 0.0, 1.6 + height + 0.2, 0.0, size * 1.25, 0.4, size * 1.25, p["trim"], {"segments": 10}),
		Kit.shaped("cylinder", "Lantern", 0.0, 1.6 + height + 1.2, 0.0, size * 0.7, 1.6, size * 0.7, Kit.GLASS, {"segments": 10, "role": "glow"}),
		Kit.shaped("dome", "Dome", 0.0, 1.6 + height + 2.4, 0.0, size * 0.85, size * 0.6, size * 0.85, p["tile"], {"segments": 10}),
		Kit.shaped("cylinder", "Finial", 0.0, 1.6 + height + 2.4 + size * 0.3 + 0.5, 0.0, 0.2, 1.0, 0.2, p["accent"], {"segments": 6, "top": 0.0}),
	]


static func _lookout(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var deck: float = p["floorHeight"] * 2.0
	var corners := [[-1, -1], [1, -1], [1, 1], [-1, 1]]
	var parts := []
	for c: Array in corners:
		parts.append(Kit.box("Leg%d%d" % [c[0], c[1]], c[0] * (w / 2.0 - 0.2), deck / 2.0, c[1] * (d / 2.0 - 0.2), 0.3, deck, 0.3, p["trim"], {"solid": true}))
	parts.append(Kit.box("Deck", 0.0, deck, 0.0, w + 0.4, 0.25, d + 0.4, Kit.shade(p["trim"], 0.15), {"solid": true}))
	parts.append_array(Kit.railing("RailFront", [-w / 2.0, d / 2.0], [w / 2.0, d / 2.0], deck + 0.12, 1.0, p["trim"])
		+ Kit.railing("RailBack", [-w / 2.0, -d / 2.0], [w / 2.0, -d / 2.0], deck + 0.12, 1.0, p["trim"]))
	parts.append(Kit.beam("Ladder", [0.0, 0.0, d / 2.0 + 1.8], [0.0, deck, d / 2.0], 0.6, 0.1, p["trim"]))
	for c: Array in corners:
		parts.append(Kit.box("Post%d%d" % [c[0], c[1]], c[0] * (w / 2.0 - 0.1), deck + 1.2, c[1] * (d / 2.0 - 0.1), 0.15, 2.2, 0.15, p["trim"]))
	parts.append_array(Roofs.build_roof(p, p["roof"], w, d, deck + 2.3)["parts"])
	return parts


static func _manor(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var parts: Array = Bodies.western_house(ctx, {"cornice": true})["parts"]
	var wing_w: float = p["width"] * 0.35
	var wing_p := p.duplicate()
	wing_p.merge({"width": wing_w, "depth": p["depth"] * 0.8, "floors": maxi(1, int(p["floors"]) - 1), "balcony": false, "sign": false}, true)
	var wing_ctx := {"p": wing_p, "rand": ctx["rand"], "style": ctx["style"]}
	for side: float in [-1.0, 1.0]:
		parts.append_array(Kit.translate(Bodies.western_house(wing_ctx)["parts"], side * (p["width"] / 2.0 + wing_w / 2.0 - 0.1), 0.0, -p["depth"] * 0.08,
			"WingL" if side < 0 else "WingR"))
	return parts


static func _clock_tower(p: Dictionary) -> Array:
	var size: float = p["width"]
	var height: float = p["floors"] * p["floorHeight"]
	var parts := [
		Kit.box("Plinth", 0.0, 0.4, 0.0, size + 1.0, 0.8, size + 1.0, Kit.STONE, {"solid": true}),
		Kit.box("Tower", 0.0, 0.8 + height / 2.0, 0.0, size, height, size, p["wall"], {"solid": true, "role": "wall"}),
		Kit.box("Door", 0.0, 1.9, size / 2.0 + 0.05, 1.3, 2.2, 0.12, Kit.shade(p["trim"], -0.2)),
	]
	var faces := [[0.0, size / 2.0 + 0.06, 0.0], [0.0, -size / 2.0 - 0.06, PI], [size / 2.0 + 0.06, 0.0, PI / 2.0], [-size / 2.0 - 0.06, 0.0, -PI / 2.0]]
	for i in faces.size():
		parts.append(Kit.shaped("cylinder", "Clock%d" % i, faces[i][0], 0.8 + height - 1.4, faces[i][1], size * 0.6, 0.1, size * 0.6, "#f2ead2",
			{"segments": 16, "rx": PI / 2.0, "ry": faces[i][2], "role": "glow"}))
	parts.append_array(Roofs.build_roof(p, "cuanjian", size, size, 0.8 + height)["parts"])
	return parts


static func _windmill(p: Dictionary) -> Array:
	var size: float = p["width"]
	var height: float = p["floors"] * p["floorHeight"] + 2.0
	var hub := height - 0.4
	var parts := [
		Kit.shaped("cylinder", "Tower", 0.0, height / 2.0, 0.0, size, height, size, p["wall"], {"segments": 10, "top": 0.7, "solid": true, "role": "wall"}),
		Kit.shaped("cylinder", "Cap", 0.0, height + 1.0, 0.0, size * 0.8, 2.0, size * 0.8, p["tile"], {"segments": 10, "top": 0.0}),
		Kit.box("Door", 0.0, 1.1, size / 2.0 - 0.05, 1.1, 2.1, 0.12, Kit.shade(p["trim"], -0.2)),
		Kit.shaped("cylinder", "Hub", 0.0, hub, size * 0.42 + 0.3, 0.5, 0.7, 0.5, Kit.DARK, {"segments": 8, "rx": PI / 2.0}),
	]
	for k in 4:
		var a := k * PI / 2.0 + PI / 4.0
		var length := size * 1.3
		parts.append(Kit.beam("Sail%d" % k, [cos(a) * 0.3, hub + sin(a) * 0.3, size * 0.42 + 0.6], [cos(a) * length, hub + sin(a) * length, size * 0.42 + 0.6], 0.1, 0.9, "#efe6d2"))
	return parts


static func _flat_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width: float = p["depth"]
	var deck := 1.6
	var arches := maxi(2, int(Kit.js_round(span / 5.0)))
	var parts := [Kit.box("Deck", 0.0, deck, 0.0, span, 0.5, width, Kit.shade(Kit.STONE, 0.05), {"solid": true})]
	for i in arches + 1:
		parts.append(Kit.box("Pier%d" % i, -span / 2.0 + i * span / arches, deck / 2.0, 0.0, 0.9, deck, width, Kit.STONE, {"solid": true}))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Parapet%s" % ("R" if s > 0 else "L"), 0.0, deck + 0.55, s * (width / 2.0 - 0.15), span, 0.6, 0.25, Kit.STONE))
	# Approach ramps, so a street can run onto the deck when the bridge carries a gate street over a moat.
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.beam("Ramp%s" % ("R" if s > 0 else "L"), [s * (span / 2.0 + 2.5), 0.05, 0.0], [s * span / 2.0, deck + 0.25, 0.0], width * 0.8, 0.3, Kit.STONE, {"solid": true}))
	return parts
