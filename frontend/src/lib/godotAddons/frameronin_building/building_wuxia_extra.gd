@tool
extends RefCounted
## Second wave of wuxia building classes of the FrameRonin Building add-on: courtyard compounds, temples and Taoist
## halls, towers and defences, shops and water works. Each class maps to a builder key; build(key, ctx, options)
## returns its parts, the same parts the web Building Generator writes.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const Wuxia := preload("building_wuxia.gd")
const C := preload("building_court.gd")

const CLASSES := [
	{"id": "wx-ancestral-hall", "category": "sacred", "names": {"zh": "祠堂", "en": "Ancestral hall", "ja": "祠堂"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [12, 16], "d": [12, 16], "floors": [1, 1], "defaults": {"plinth": 0.8, "sign": true}, "build": "compound", "options": {"gate": "roofed", "lions": true, "signboard": true}},
	{"id": "wx-academy", "category": "civic", "names": {"zh": "书院", "en": "Academy", "ja": "書院"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [14, 20], "d": [14, 20], "floors": [1, 2], "defaults": {"sign": true}, "build": "compound", "options": {"gate": "arch", "wings": true, "signboard": true}},
	{"id": "wx-mansion", "category": "dwelling", "names": {"zh": "府邸", "en": "Two-court mansion", "ja": "屋敷"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [16, 22], "d": [18, 24], "floors": [1, 2], "defaults": {"lanterns": true}, "build": "compound", "options": {"gate": "roofed", "wings": true, "middleHall": true, "lions": true}},
	{"id": "wx-stilt-house", "category": "dwelling", "names": {"zh": "吊脚楼", "en": "Stilt house", "ja": "高床の家"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [6, 9], "d": [5, 7], "floors": [1, 2], "defaults": {"balcony": true, "columns": false}, "build": "stilthouse"},
	{"id": "wx-farmhouse", "category": "dwelling", "names": {"zh": "农家小院", "en": "Farmhouse with yard", "ja": "農家"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [7, 10], "d": [8, 11], "floors": [1, 1], "defaults": {"windows": 2, "sign": false}, "build": "farmhouse"},
	{"id": "wx-taoist-temple", "category": "sacred", "names": {"zh": "道观", "en": "Taoist temple", "ja": "道観"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [12, 16], "d": [10, 13], "floors": [1, 2], "defaults": {"plinth": 0.9, "doubleEave": true, "sign": true, "floorHeight": 4.0}, "build": "taoist"},
	{"id": "wx-mountain-gate", "category": "sacred", "names": {"zh": "山门", "en": "Temple mountain gate", "ja": "山門"}, "plot": false, "roofs": ["xieshan", "wudian"], "w": [10, 14], "d": [5, 7], "floors": [1, 1], "defaults": {"plinth": 0.6, "sign": true}, "build": "mountaingate"},
	{"id": "wx-drum-tower", "category": "civic", "names": {"zh": "鼓楼", "en": "Drum tower", "ja": "鼓楼"}, "plot": false, "roofs": ["xieshan", "cuanjian"], "w": [8, 12], "d": [8, 12], "floors": [1, 2], "defaults": {"doubleEave": true}, "build": "instrument", "options": {"instrument": "drum"}},
	{"id": "wx-bell-tower", "category": "civic", "names": {"zh": "钟楼", "en": "Bell tower", "ja": "鐘楼"}, "plot": false, "roofs": ["cuanjian", "xieshan"], "w": [8, 11], "d": [8, 11], "floors": [1, 2], "defaults": {}, "build": "instrument", "options": {"instrument": "bell"}},
	{"id": "wx-earth-shrine", "category": "sacred", "names": {"zh": "土地庙", "en": "Earth-god shrine", "ja": "土地神の祠"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [3, 4.5], "d": [3, 4], "floors": [1, 1], "defaults": {"plinth": 0.3, "columns": false}, "build": "earthshrine"},
	{"id": "wx-white-stupa", "category": "sacred", "names": {"zh": "白塔", "en": "White stupa", "ja": "白塔"}, "plot": false, "roofs": ["cuanjian"], "w": [6, 9], "d": [6, 9], "floors": [1, 1], "defaults": {"wall": "#f1ede3"}, "build": "stupa"},
	{"id": "wx-stele-pavilion", "category": "civic", "names": {"zh": "碑亭", "en": "Stele pavilion", "ja": "碑亭"}, "plot": false, "roofs": ["xieshan", "cuanjian"], "w": [4, 6], "d": [4, 6], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "stele"},
	{"id": "wx-opera-stage", "category": "civic", "names": {"zh": "古戏台", "en": "Opera stage", "ja": "芝居舞台"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [8, 11], "d": [7, 9], "floors": [1, 1], "defaults": {"lanterns": true, "floorHeight": 3.4}, "build": "stage"},
	{"id": "wx-yamen", "category": "civic", "names": {"zh": "衙门", "en": "Magistrate’s yamen", "ja": "役所"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [12, 16], "d": [9, 12], "floors": [1, 1], "defaults": {"sign": true, "plinth": 0.6}, "build": "yamen"},
	{"id": "wx-escort-agency", "category": "shop", "names": {"zh": "镖局", "en": "Escort agency", "ja": "鏢局"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [10, 14], "d": [8, 11], "floors": [1, 2], "defaults": {"sign": true}, "build": "escort"},
	{"id": "wx-martial-hall", "category": "civic", "names": {"zh": "武馆", "en": "Martial arts hall", "ja": "武館"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [10, 14], "d": [10, 13], "floors": [1, 1], "defaults": {"sign": true}, "build": "martial"},
	{"id": "wx-pharmacy", "category": "shop", "names": {"zh": "药铺", "en": "Herbal pharmacy", "ja": "薬屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "pharmacy"},
	{"id": "wx-pawnshop", "category": "shop", "names": {"zh": "当铺", "en": "Pawnshop", "ja": "質屋"}, "plot": true, "roofs": ["yingshan", "wudian"], "w": [6, 9], "d": [7, 9], "floors": [2, 3], "defaults": {"sign": true}, "build": "pawnshop"},
	{"id": "wx-winery", "category": "workshop", "names": {"zh": "酒坊", "en": "Winery", "ja": "酒蔵"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 11], "d": [6, 8], "floors": [1, 1], "defaults": {"sign": true, "columns": false}, "build": "winery"},
	{"id": "wx-corner-tower", "category": "defense", "names": {"zh": "角楼", "en": "Corner tower", "ja": "角楼"}, "plot": false, "roofs": ["xieshan", "wudian"], "w": [8, 12], "d": [8, 12], "floors": [1, 2], "defaults": {"doubleEave": true}, "build": "cornertower"},
	{"id": "wx-arrow-tower", "category": "defense", "names": {"zh": "箭楼", "en": "Arrow tower", "ja": "箭楼"}, "plot": false, "roofs": ["xieshan", "wudian"], "w": [10, 16], "d": [6, 8], "floors": [2, 3], "defaults": {"floorHeight": 3.0}, "build": "arrowtower"},
	{"id": "wx-beacon-tower", "category": "defense", "names": {"zh": "烽火台", "en": "Beacon tower", "ja": "烽火台"}, "plot": false, "roofs": ["flat"], "w": [6, 9], "d": [6, 9], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "beacon"},
	{"id": "wx-barracks", "category": "defense", "names": {"zh": "营房", "en": "Barracks", "ja": "兵舎"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [12, 18], "d": [6, 8], "floors": [1, 1], "defaults": {"columns": false, "windows": 4}, "build": "barracks"},
	{"id": "wx-dock", "category": "water", "names": {"zh": "码头", "en": "River dock", "ja": "船着き場"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 12], "d": [8, 12], "floors": [1, 1], "defaults": {"sign": false}, "build": "dock"},
	{"id": "wx-well-pavilion", "category": "water", "names": {"zh": "井亭", "en": "Well pavilion", "ja": "井戸の亭"}, "plot": true, "roofs": ["xieshan", "cuanjian"], "w": [3.5, 5], "d": [3.5, 5], "floors": [1, 1], "defaults": {"floorHeight": 2.8}, "build": "well"},
	{"id": "wx-waterside-pavilion", "category": "water", "names": {"zh": "水榭", "en": "Waterside pavilion", "ja": "水亭"}, "plot": true, "roofs": ["xieshan", "cuanjian"], "w": [6, 9], "d": [6, 9], "floors": [1, 1], "defaults": {"floorHeight": 3.0, "eaveCurve": 0.8}, "build": "waterside"},
	{"id": "wx-sluice-gate", "category": "water", "names": {"zh": "水闸", "en": "Sluice gate", "ja": "水門"}, "plot": false, "roofs": ["yingshan"], "w": [8, 14], "d": [3, 5], "floors": [1, 1], "defaults": {}, "build": "sluice"},
	{"id": "wx-covered-corridor", "category": "civic", "names": {"zh": "游廊", "en": "Covered corridor", "ja": "回廊"}, "plot": false, "roofs": ["yingshan", "xieshan"], "w": [10, 20], "d": [2.4, 3.5], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "corridor"},
	{"id": "wx-noria", "category": "water", "names": {"zh": "筒车", "en": "Noria water wheel", "ja": "揚水車"}, "plot": false, "roofs": ["flat"], "w": [5, 8], "d": [3, 5], "floors": [1, 1], "defaults": {}, "build": "noria"},
	{"id": "wx-boathouse", "category": "water", "names": {"zh": "船坞", "en": "Boathouse", "ja": "舟小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 12], "d": [10, 14], "floors": [1, 1], "defaults": {"columns": true}, "build": "boathouse"},
]


## Parts of the builder `key` (with the class's options) for a build context.
static func build(key: String, ctx: Dictionary, options := {}) -> Array:
	match key:
		"compound": return C.compound(ctx, options)
		"stilthouse": return _stilt_house(ctx)
		"farmhouse": return _farmhouse(ctx)
		"taoist": return _taoist_temple(ctx)
		"mountaingate": return _mountain_gate(ctx)
		"instrument": return _instrument_tower(ctx, options.get("instrument", "drum"))
		"earthshrine": return _earth_shrine(ctx)
		"stupa": return _white_stupa(ctx["p"])
		"stele": return _stele_pavilion(ctx)
		"stage": return _opera_stage(ctx)
		"yamen": return _yamen(ctx)
		"escort": return _escort_agency(ctx)
		"martial": return _martial_hall(ctx)
		"pharmacy": return _pharmacy(ctx)
		"pawnshop": return _pawnshop(ctx)
		"winery": return _winery(ctx)
		"cornertower": return _corner_tower(ctx)
		"arrowtower": return _arrow_tower(ctx["p"])
		"beacon": return _beacon_tower(ctx["p"])
		"barracks": return _barracks(ctx)
		"dock": return _dock(ctx)
		"well": return _well_pavilion(ctx)
		"waterside": return _waterside_pavilion(ctx)
		"sluice": return _sluice_gate(ctx)
		"corridor": return _covered_corridor(ctx["p"])
		"noria": return _noria(ctx["p"])
		"boathouse": return _boathouse(ctx)
	return []


static func _stilt_house(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var lift := C.clampf2(p["floorHeight"] * 0.6, 1.2, 2.6)
	var wood := C.timber(p)
	var parts := Kit.translate(C.hall(C.with_params(ctx, {"plinth": 0.15}), {"porch": false}), 0.0, lift, 0.0)
	var xs := [-C.at_least(w / 2.0 - 0.3), 0.0, C.at_least(w / 2.0 - 0.3)]
	var zs := [-C.at_least(d / 2.0 - 0.3), C.at_least(d / 2.0 - 0.3)]
	for i in 3:
		for j in 2:
			parts.append(Kit.column("Stilt%d%d" % [i, j], xs[i], zs[j], 0.0, lift, 0.26, wood, {"solid": true}))
	parts.append(Kit.box("Deck", 0.0, lift - 0.06, 0.0, w + 0.6, 0.12, d + 0.6, Kit.shade(p["trim"], -0.15), {"solid": true}))
	parts.append(Kit.beam("Stair", [w / 2.0 + 1.8, 0.05, d / 2.0 - 0.6], [w / 2.0 + 0.2, lift, d / 2.0 - 0.6], 0.9, 0.12, wood))
	return parts


static func _farmhouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var house_d := C.clampf2(d * 0.45, 1.2, 6.0)
	var house := C.hall(C.with_params(ctx, {"depth": house_d, "columns": false, "balcony": false, "doubleEave": false}), {"porch": false})
	var parts := Kit.translate(house, 0.0, 0.0, -d / 2.0 + house_d / 2.0 + 0.3)
	var yard := d / 2.0 - 0.1
	var back := -d / 2.0 + house_d + 0.3
	var gate := minf(1.0, w / 4.0)
	var wood := C.timber(p)
	parts.append_array(Kit.railing("FenceL", [-w / 2.0, back], [-w / 2.0, yard + 0.5], 0.0, 1.0, wood) + Kit.railing("FenceR", [w / 2.0, back], [w / 2.0, yard + 0.5], 0.0, 1.0, wood))
	parts.append_array(Kit.railing("FenceFrontL", [-w / 2.0, yard], [-gate, yard], 0.0, 1.0, wood) + Kit.railing("FenceFrontR", [gate, yard], [w / 2.0, yard], 0.0, 1.0, wood))
	parts.append(Kit.shaped("cylinder", "Haystack", w / 2.0 - 1.2, 0.8, d / 4.0, 1.6, 1.6, 1.6, "#c9a45c", {"segments": 10, "top": 0.5}))
	parts.append(Kit.shaped("cylinder", "HaystackCap", w / 2.0 - 1.2, 1.9, d / 4.0, 1.0, 0.6, 1.0, "#b18d48", {"segments": 10, "top": 0.0}))
	return parts


static func _taoist_temple(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var front: float = p["depth"] / 2.0 + p["plinth"] + 2.4
	var pole := C.clampf2(p["floorHeight"] * 2.2, 4.0, 10.0)
	var parts := C.hall(ctx)
	parts.append(Kit.shaped("cylinder", "Altar", 0.0, 0.3, front, 2.6, 0.6, 2.6, Kit.STONE, {"segments": 8, "solid": true}))
	parts.append(Kit.shaped("cylinder", "Censer", 0.0, 1.0, front, 0.9, 0.8, 0.9, C.BRONZE, {"segments": 8, "top": 0.8}))
	parts.append(Kit.shaped("cylinder", "BaguaDisc", 0.0, p["plinth"] + p["floorHeight"] * 0.62, p["depth"] / 2.0 + 0.14, 1.1, 0.06, 1.1, "#2f2b2a",
		{"segments": 8, "rx": PI / 2.0}))
	parts.append_array(C.flagpole("FlagL", -w / 2.0 - 1.0, front, pole, "#e8d7a8") + C.flagpole("FlagR", w / 2.0 + 1.0, front, pole, "#e8d7a8"))
	return parts


static func _mountain_gate(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var wing_w := C.clampf2(w * 0.35, 1.0, 5.0)
	var parts := C.hall(C.with_params(ctx, {"floors": 1, "balcony": false, "sign": true}), {"porch": false})
	for side: float in [-1.0, 1.0]:
		parts.append_array(Wuxia._enclosure_wall("Flank" + C.side_name(side), side * (w / 2.0 + wing_w / 2.0), 0.0, wing_w, 0.5, p, 2.4))
		parts.append_array(Bodies.door("Side" + C.side_name(side), "arched", side * w * 0.32, p["depth"] / 2.0 + 0.05, p["plinth"], 0.8, Kit.shade(p["trim"], -0.25)))
	parts.append_array(C.lion_pair("Gate", maxf(3.0, w * 0.45), p["depth"] / 2.0 + p["plinth"] + 1.6))
	return parts


## Masonry base with a vaulted passage and a timber hall on top that holds a drum or a bell.
static func _instrument_tower(ctx: Dictionary, instrument: String) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base_h := C.clampf2(p["floorHeight"] * 1.6, 3.0, 7.0)
	var stone := C.masonry(p)
	var passage := C.clampf2(w * 0.3, 0.6, 3.2)
	var side := C.at_least(w / 2.0 - passage / 2.0)
	var parts := []
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Base" + C.side_name(s), s * (passage / 2.0 + side / 2.0), base_h / 2.0, 0.0, side, base_h, d, stone, {"solid": true, "role": "wall"}))
	parts.append(Kit.box("Vault", 0.0, base_h * 0.82, 0.0, passage, base_h * 0.36, d, stone, {"solid": true}))
	parts.append(Kit.box("Passage", 0.0, base_h * 0.32, 0.0, passage, base_h * 0.64, C.at_least(d - 0.1), Kit.DARK))
	parts.append_array(Wuxia._crenellations("Front", w, base_h, d / 2.0 - 0.2, stone) + Wuxia._crenellations("Back", w, base_h, -d / 2.0 + 0.2, stone))
	var top := C.with_params(ctx, {"width": C.at_least(w * 0.7, 2.0), "depth": C.at_least(d * 0.7, 2.0), "floors": int(C.clampf2(p["floors"], 1, 2)),
		"plinth": 0.2, "balcony": false})
	parts.append_array(Kit.translate(C.hall(top, {"prefix": "Top", "porch": false}), 0.0, base_h, 0.0))
	var y := base_h + 0.3
	if instrument == "drum":
		parts.append_array(Kit.translate(C.drum_stand("Great", 0.0, 0.0, 1.8, p), 0.0, y, 0.0))
	else:
		parts.append(Kit.shaped("cylinder", "Bell", 0.0, y + 1.6, 0.0, 1.4, 1.6, 1.4, C.BRONZE, {"segments": 12, "top": 0.6}))
	return parts


static func _earth_shrine(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var body := C.hall(C.with_params(ctx, {"floors": 1, "floorHeight": minf(p["floorHeight"], 2.6), "plinth": 0.3, "windows": 0, "balcony": false,
		"columns": false, "doubleEave": false}), {"porch": false})
	body.append(Kit.shaped("cylinder", "Censer", 0.0, 0.35, p["depth"] / 2.0 + 1.0, 0.6, 0.7, 0.6, C.BRONZE, {"segments": 8}))
	return body


static func _white_stupa(p: Dictionary) -> Array:
	var size: float = p["width"]
	var base := maxf(0.6, p["plinth"] * 1.5)
	var bulb := C.clampf2(size * 0.7, 1.2, 10.0)
	var parts := [
		Kit.box("Terrace", 0.0, base / 2.0, 0.0, size + 1.6, base, size + 1.6, Kit.STONE, {"solid": true}),
		Kit.box("Pedestal", 0.0, base + 0.5, 0.0, size, 1.0, size, p["wall"], {"solid": true, "role": "wall"}),
		Kit.shaped("dome", "Bulb", 0.0, base + 1.0, 0.0, bulb, bulb * 0.75, bulb, p["wall"], {"segments": 16}),
		Kit.shaped("cylinder", "Neck", 0.0, base + 1.0 + bulb * 0.75 + 0.3, 0.0, bulb * 0.42, 0.6, bulb * 0.42, p["wall"], {"segments": 12}),
	]
	var y := base + 1.6 + bulb * 0.75
	for i in 9:
		var r := bulb * 0.34 * (1.0 - i * 0.07)
		parts.append(Kit.shaped("cylinder", "Ring%d" % i, 0.0, y + 0.14, 0.0, r, 0.24, r, Kit.GOLD, {"segments": 12}))
		y += 0.28
	parts.append(Kit.shaped("cylinder", "Canopy", 0.0, y + 0.2, 0.0, bulb * 0.4, 0.4, bulb * 0.4, Kit.GOLD, {"segments": 12, "top": 0.4}))
	parts.append(Kit.shaped("cylinder", "Finial", 0.0, y + 0.9, 0.0, 0.25, 1.0, 0.25, Kit.GOLD, {"segments": 8, "top": 0.0}))
	return parts


static func _stele_pavilion(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var base := maxf(0.3, p["plinth"])
	var parts := [Kit.box("Plinth", 0.0, base / 2.0, 0.0, p["width"] + 0.8, base, p["depth"] + 0.8, Kit.STONE, {"solid": true})]
	parts.append_array(C.open_frame(ctx, p["width"], p["depth"], base, p["floorHeight"]))
	parts.append(Kit.shaped("dome", "Tortoise", 0.0, base, 0.0, 1.4, 0.7, 1.9, Kit.shade(Kit.STONE, -0.1), {"segments": 10}))
	parts.append(Kit.box("Stele", 0.0, base + 1.5, 0.0, 1.0, 1.9, 0.28, Kit.shade(Kit.STONE, -0.2), {"solid": true}))
	return parts


static func _opera_stage(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var deck := C.clampf2(p["plinth"] + 0.8, 0.8, 2.0)
	var parts := [
		Kit.box("Stage", 0.0, deck / 2.0, 0.0, w, deck, d, Kit.shade(p["trim"], -0.2), {"solid": true}),
		Kit.box("Backdrop", 0.0, deck + fh / 2.0, -d / 2.0 + 0.15, w, fh, 0.3, p["wall"], {"role": "wall"}),
	]
	for s: float in [-1.0, 1.0]:
		parts.append_array(Bodies.door("Wing" + C.side_name(s), "plain", s * w * 0.3, -d / 2.0 + 0.32, deck, 0.8, Kit.DARK))
	parts.append_array(C.open_frame(ctx, w, d, deck, fh))
	parts.append(Kit.box("Steps", w / 2.0 + 0.5, deck / 4.0, d / 4.0, 1.0, deck / 2.0, 1.6, Kit.STONE, {"solid": true}))
	if p["lanterns"]:
		for s: float in [-1.0, 1.0]:
			parts.append_array(Kit.lantern("StageLantern" + C.side_name(s), s * (w / 2.0 - 0.4), deck + fh - 0.7, d / 2.0 - 0.2))
	return parts


static func _yamen(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var front: float = p["depth"] / 2.0 + p["plinth"] + 1.8
	var parts := C.hall(C.with_params(ctx, {"sign": true}), {"bays": 5})
	parts.append_array(C.drum_stand("Grievance", w / 2.0 - 0.6, front, 1.4, p))
	parts.append_array(C.flagpole("FlagL", -w / 2.0 - 0.6, front, C.clampf2(p["floorHeight"] * 2.0, 4.0, 9.0), p["accent"]))
	parts.append_array(C.lion_pair("Hall", maxf(3.0, w * 0.4), front))
	parts.append(Kit.box("Screen", 0.0, 1.2, front + 3.0, maxf(2.0, w * 0.5), 2.4, 0.4, p["wall"], {"solid": true, "role": "wall"}))
	return parts


static func _escort_agency(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var front: float = p["depth"] / 2.0 + p["plinth"] + 1.6
	var parts := C.hall(ctx, {"banner": true})
	parts.append_array(C.cart("Cart", -w / 2.0 + 1.2, front, p))
	parts.append(Kit.box("Crate0", w / 2.0 - 1.2, 0.4, front, 0.8, 0.8, 0.8, Kit.shade(p["trim"], -0.1), {"solid": true}))
	parts.append(Kit.box("Crate1", w / 2.0 - 1.2, 1.1, front, 0.6, 0.6, 0.6, Kit.shade(p["trim"], 0.05)))
	parts.append_array(C.flagpole("Pennant", w / 2.0 + 0.6, front + 1.2, C.clampf2(p["floorHeight"] * 2.0, 4.0, 9.0), "#c8402f"))
	return parts


static func _martial_hall(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var hall_d := C.clampf2(d * 0.45, 1.5, 7.0)
	var parts := Kit.translate(C.hall(C.with_params(ctx, {"depth": hall_d, "sign": true})), 0.0, 0.0, -d / 2.0 + hall_d / 2.0)
	var yard := -d / 2.0 + hall_d + 1.0
	var yard_d := C.at_least(d / 2.0 - yard, 1.0)
	parts.append(Kit.box("Yard", 0.0, 0.04, yard + yard_d / 2.0, C.at_least(w - 0.4), 0.08, yard_d, C.PAVING))
	parts.append_array(C.weapon_rack("Rack", -w / 2.0 + 1.4, yard + 0.6, p) + C.training_dummy("DummyA", w / 4.0, yard + yard_d * 0.4, p)
		+ C.training_dummy("DummyB", w / 4.0 + 1.4, yard + yard_d * 0.7, p))
	return parts


static func _pharmacy(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var x: float = p["width"] / 2.0 + 0.9
	var z: float = p["depth"] / 4.0
	var parts := C.hall(ctx, {"openFront": true, "banner": true})
	for i in 3:
		parts.append(Kit.shaped("cylinder", "Tray%d" % i, x, 0.6 + i * 0.55, z, 1.1, 0.06, 1.1, "#b49562", {"segments": 10}))
	parts.append(Kit.box("RackPostA", x, 0.9, z - 0.6, 0.08, 1.8, 0.08, C.timber(p)))
	parts.append(Kit.box("RackPostB", x, 0.9, z + 0.6, 0.08, 1.8, 0.08, C.timber(p)))
	return parts


static func _pawnshop(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var wall_h := C.clampf2(p["floorHeight"] * 1.2, 2.4, 6.0)
	var y: float = p["plinth"] + wall_h / 2.0
	var parts := C.hall(C.with_params(ctx, {"columns": false, "balcony": false}), {"porch": false})
	parts.append(Kit.box("SignWall", 0.0, y, p["depth"] / 2.0 + 0.25, C.clampf2(p["width"] * 0.4, 0.8, 3.0), wall_h, 0.12, p["accent"]))
	parts.append(Kit.box("SignMark", 0.0, y, p["depth"] / 2.0 + 0.33, C.clampf2(p["width"] * 0.28, 0.5, 2.1), wall_h * 0.5, 0.06, "#f1e6c8"))
	return parts


static func _winery(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var front: float = p["depth"] / 2.0 + p["plinth"] + 1.2
	var parts := C.hall(ctx, {"banner": true})
	for i in 4:
		parts.append_array(C.jar("Jar%d" % i, -p["width"] / 2.0 + 0.8 + i * 1.1, front, 1.1, "#6c4a35"))
	return parts


static func _corner_tower(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var base_h := C.clampf2(p["floorHeight"] * 1.8, 3.0, 8.0)
	var stone := C.masonry(p)
	var parts := [Kit.box("Bastion", 0.0, base_h / 2.0, 0.0, w, base_h, d, stone, {"solid": true, "role": "wall"})]
	parts.append_array(Wuxia._crenellations("Front", w, base_h, d / 2.0 - 0.2, stone) + Wuxia._crenellations("Back", w, base_h, -d / 2.0 + 0.2, stone))
	var arm := C.with_params(ctx, {"width": C.at_least(w * 0.72, 2.0), "depth": C.at_least(d * 0.36, 1.5), "floors": int(C.clampf2(p["floors"], 1, 2)),
		"plinth": 0.2, "balcony": false, "sign": false})
	parts.append_array(Kit.translate(C.hall(arm, {"prefix": "ArmA", "porch": false}), 0.0, base_h, 0.0))
	parts.append_array(Kit.translate(Kit.rotate_y(C.hall(arm, {"prefix": "ArmB", "porch": false}), PI / 2.0), 0.0, base_h, 0.0))
	return parts


static func _arrow_tower(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var fh: float = p["floorHeight"]
	var height: float = p["floors"] * fh
	var stone := C.masonry(p)
	var parts := [Kit.box("Body", 0.0, height / 2.0, 0.0, w, height, d, stone, {"solid": true, "role": "wall"})]
	var cols := int(C.clampf2(Kit.js_round(w / 1.6), 1, 12))
	for f in int(p["floors"]):
		for k in cols:
			parts.append(Kit.box("Slit%d_%d" % [f, k], -w / 2.0 + (k + 0.5) * w / cols, f * fh + fh * 0.55, d / 2.0 + 0.03, 0.22, 0.6, 0.06, Kit.DARK))
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.4, d + 0.4, height)["parts"])
	return parts


static func _beacon_tower(p: Dictionary) -> Array:
	var size: float = p["width"]
	var height := C.clampf2(p["floorHeight"] * 2.2, 4.0, 11.0)
	var top := size * 0.72
	var stone := C.masonry(p)
	var parts := [Kit.shaped("cylinder", "Mound", 0.0, height / 2.0, 0.0, size * sqrt(2.0), height, size * sqrt(2.0), stone,
		{"segments": 4, "top": 0.72, "ry": PI / 4.0, "solid": true, "role": "wall"})]
	parts.append_array(Wuxia._crenellations("Front", top, height, top / 2.0 - 0.2, stone) + Wuxia._crenellations("Back", top, height, -top / 2.0 + 0.2, stone))
	parts.append(Kit.shaped("cylinder", "Brazier", 0.0, height + 0.4, 0.0, 1.0, 0.8, 1.0, C.BRONZE, {"segments": 10, "top": 1.3}))
	parts.append(Kit.shaped("cylinder", "Fire", 0.0, height + 1.1, 0.0, 0.9, 0.9, 0.9, "#e2672c", {"segments": 8, "top": 0.0, "role": "glow"}))
	parts.append(Kit.beam("Ramp", [size / 2.0 + 2.5, 0.0, 0.0], [top / 2.0, height, 0.0], 1.2, 0.3, Kit.shade(stone, 0.1), {"solid": true}))
	return parts


static func _barracks(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var front: float = p["depth"] / 2.0 + p["plinth"] + 1.2
	var parts := C.hall(C.with_params(ctx, {"floors": 1, "balcony": false}), {"bays": 7, "porch": false})
	parts.append_array(C.weapon_rack("RackL", -w / 4.0, front, p) + C.weapon_rack("RackR", w / 4.0, front, p))
	parts.append_array(C.flagpole("Standard", w / 2.0 + 0.8, front, C.clampf2(p["floorHeight"] * 2.4, 4.0, 10.0), p["accent"]))
	return parts


static func _dock(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var shed_d := C.clampf2(d * 0.35, 1.5, 5.0)
	var wood := C.timber(p)
	var water_d := C.at_least(d - shed_d - 0.5, 1.0)
	var shed := C.hall(C.with_params(ctx, {"depth": shed_d, "floors": 1, "balcony": false, "columns": false}), {"porch": false, "openFront": true})
	var parts := Kit.translate(shed, 0.0, 0.0, -d / 2.0 + shed_d / 2.0)
	var wz := d / 2.0 - water_d / 2.0
	parts.append(Kit.box("Water", 0.0, 0.03, wz, w, 0.06, water_d, C.WATER))
	parts.append(Kit.box("Pier", 0.0, 0.55, wz, C.clampf2(w * 0.25, 0.8, 3.0), 0.15, water_d, Kit.shade(p["trim"], -0.15), {"solid": true}))
	for i in 4:
		var x := (1.0 if i % 2 else -1.0) * C.clampf2(w * 0.125, 0.4, 1.5)
		parts.append(Kit.column("Pile%d" % i, x, wz - water_d / 2.0 + (floorf(i / 2.0) + 0.5) * water_d / 2.0, 0.0, 0.9, 0.2, wood))
	parts.append(Kit.box("Boat", w / 4.0 + 0.6, 0.25, wz, 1.2, 0.4, C.clampf2(water_d * 0.6, 0.6, 4.0), Kit.shade(p["trim"], -0.4)))
	return parts


static func _well_pavilion(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var parts := C.open_frame(ctx, p["width"], p["depth"], 0.0, p["floorHeight"])
	parts.append(Kit.shaped("cylinder", "WellRing", 0.0, 0.4, 0.0, 1.4, 0.8, 1.4, Kit.STONE, {"segments": 12, "solid": true}))
	parts.append(Kit.shaped("cylinder", "WellWater", 0.0, 0.79, 0.0, 1.0, 0.04, 1.0, C.WATER, {"segments": 12}))
	parts.append(Kit.box("Windlass", 0.0, 1.5, 0.0, 1.6, 0.12, 0.12, Kit.DARK))
	return parts


static func _waterside_pavilion(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var deck := 0.9
	var parts := [Kit.box("Pond", 0.0, 0.03, 0.0, w + 4.0, 0.06, d + 4.0, C.WATER)]
	for c: Array in [[-1, -1], [1, -1], [1, 1], [-1, 1]]:
		parts.append(Kit.column("Pier%d%d" % [c[0], c[1]], c[0] * C.at_least(w / 2.0 - 0.4), c[1] * C.at_least(d / 2.0 - 0.4), 0.0, deck, 0.4, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("Deck", 0.0, deck, 0.0, w, 0.16, d, Kit.shade(p["trim"], -0.15), {"solid": true}))
	parts.append_array(C.deck_rails("Rail", w, d, deck + 0.08, p["trim"]) + C.open_frame(ctx, w, d, deck + 0.08, p["floorHeight"]))
	parts.append(Kit.beam("Walkway", [0.0, 0.05, d / 2.0 + 2.2], [0.0, deck, d / 2.0], 1.4, 0.15, Kit.shade(p["trim"], -0.15), {"solid": true}))
	return parts


static func _sluice_gate(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var bays := int(C.clampf2(Kit.js_round(w / 3.0), 1, 6))
	var height := C.clampf2(p["floorHeight"], 2.4, 5.0)
	var parts := [Kit.box("Channel", 0.0, 0.03, 0.0, w, 0.06, d + 4.0, C.WATER)]
	for i in bays + 1:
		parts.append(Kit.box("Pier%d" % i, -w / 2.0 + i * w / bays, height / 2.0, 0.0, 0.7, height, d, Kit.STONE, {"solid": true}))
	for i in bays:
		parts.append(Kit.box("Gate%d" % i, -w / 2.0 + (i + 0.5) * w / bays, height * 0.35, 0.0, C.at_least(w / bays - 0.75), height * 0.6, 0.18, C.timber(p)))
	parts.append(Kit.box("Walkway", 0.0, height + 0.1, 0.0, w + 0.7, 0.2, d, Kit.shade(Kit.STONE, 0.05), {"solid": true}))
	parts.append_array(C.open_frame(C.with_params(ctx, {"roof": "yingshan"}), C.clampf2(w * 0.3, 1.5, 4.0), C.at_least(d * 0.8, 1.0), height + 0.2, 2.2, "Winch"))
	return parts


static func _covered_corridor(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var bays := int(C.clampf2(Kit.js_round(w / 2.6), 1, 12))
	var height := C.clampf2(p["floorHeight"] * 0.85, 2.2, 4.0)
	var edge := C.at_least(d / 2.0 - 0.15)
	var span := C.at_least(w - 0.3)
	var parts := [Kit.box("Floor", 0.0, 0.1, 0.0, w, 0.2, d, Kit.STONE, {"solid": true})]
	for i in bays + 1:
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.column("Post%d%s" % [i, C.side_name(s)], -span / 2.0 + i * span / bays, s * edge, 0.2, height, 0.22, p["trim"]))
	for s: float in [-1.0, 1.0]:
		parts.append_array(Kit.railing("Bench" + C.side_name(s), [-w / 2.0, s * edge], [w / 2.0, s * edge], 0.2, 0.5, Kit.shade(p["trim"], -0.2), 1.3))
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.3, d + 0.3, height + 0.2)["parts"])
	return parts


static func _noria(p: Dictionary) -> Array:
	var radius := C.clampf2(p["width"] * 0.42, 1.0, 4.0)
	var cy := radius + 0.3
	var wood := C.timber(p)
	var parts := [
		Kit.box("Stream", 0.0, 0.03, 0.0, radius * 2.0 + 2.0, 0.06, p["depth"] + 3.0, C.WATER),
		Kit.shaped("cylinder", "Rim", 0.0, cy, 0.0, radius * 2.0, 0.16, radius * 2.0, wood, {"segments": 18, "rz": PI / 2.0}),
		Kit.shaped("cylinder", "Hub", 0.0, cy, 0.0, 0.4, C.at_least(p["depth"] * 0.6, 0.5), 0.4, Kit.DARK, {"segments": 8, "rz": PI / 2.0}),
	]
	for k in 10:
		var a := float(k) / 10.0 * PI * 2.0
		var cz := cos(a)
		var sy := sin(a)
		parts.append(Kit.beam("Spoke%d" % k, [0.0, cy, 0.0], [0.0, cy + sy * radius, cz * radius], 0.08, 0.08, Kit.shade(wood, 0.1)))
		parts.append(Kit.shaped("cylinder", "Bucket%d" % k, 0.15, cy + sy * radius, cz * radius, 0.22, 0.4, 0.22, "#7d9a5a", {"segments": 6, "rz": PI / 2.0}))
	for s: float in [-1.0, 1.0]:
		var tag := C.side_name(s)
		parts.append(Kit.beam("Frame" + tag, [s * 0.5, 0.0, -radius * 0.6], [s * 0.5, cy, 0.0], 0.18, 0.18, wood))
		parts.append(Kit.beam("FrameBack" + tag, [s * 0.5, 0.0, radius * 0.6], [s * 0.5, cy, 0.0], 0.18, 0.18, wood))
	parts.append(Kit.beam("Trough", [0.4, cy + radius + 0.1, -0.3], [radius + 1.5, cy + radius - 0.2, -0.3], 0.4, 0.2, wood))
	return parts


static func _boathouse(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var height := C.clampf2(p["floorHeight"] * 1.1, 2.6, 5.5)
	var parts := [Kit.box("Slip", 0.0, 0.03, 0.0, C.at_least(w - 1.6), 0.06, d, C.WATER)]
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Quay" + C.side_name(s), s * (w / 2.0 - 0.4), 0.3, 0.0, 0.8, 0.6, d, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("BackWall", 0.0, height / 2.0, -d / 2.0 + 0.15, w, height, 0.3, p["wall"], {"solid": true, "role": "wall"}))
	parts.append_array(C.open_frame(ctx, w, d, 0.6, height))
	parts.append(Kit.box("Boat", 0.0, 0.3, 0.0, C.clampf2(w * 0.3, 0.6, 3.0), 0.45, C.at_least(d * 0.6, 0.8), Kit.shade(p["trim"], -0.4)))
	parts.append(Kit.box("Mast", 0.0, 1.6, 0.0, 0.12, 2.4, 0.12, Kit.DARK))
	return parts
