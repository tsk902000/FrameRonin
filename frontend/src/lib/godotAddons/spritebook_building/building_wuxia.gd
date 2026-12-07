@tool
extends RefCounted
## Chinese / wuxia building classes of the SpriteBook Building add-on: halls, courtyard compound, shops, inns,
## temples, pagodas, pavilions, pailou, gate tower, city wall, watchtower, bridges, water mill, smithy and granary.
## Each class maps to a builder key; build(key, ctx) returns its parts.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const WATER := "#4f7f8f"
const PAVING := "#b9b1a1"

const STYLE_DEFAULTS := {
	"plinth": 0.45, "roofPitch": 0.75, "overhang": 0.7, "eaveCurve": 0.6, "columns": true, "windows": 3, "windowSize": 1.0, "door": "double",
	"chimney": false, "floorHeight": 3.2, "wall": "#e8dcc3", "tile": "#4b5560", "trim": "#8f2e24", "accent": "#3d6c6a",
}

const CLASSES := [
	{"id": "wx-residence", "category": "dwelling", "names": {"zh": "民居", "en": "Village house", "ja": "民家"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [5, 7], "floors": [1, 2], "defaults": {"columns": false, "windows": 2, "plinth": 0.3}, "build": "hall"},
	{"id": "wx-courtyard", "category": "dwelling", "names": {"zh": "四合院", "en": "Courtyard compound", "ja": "四合院"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [14, 20], "d": [14, 20], "floors": [1, 2], "defaults": {"windows": 3}, "build": "courtyard"},
	{"id": "wx-shop", "category": "shop", "names": {"zh": "商铺", "en": "Shop with signboard", "ja": "商店"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "shop"},
	{"id": "wx-inn", "category": "inn", "names": {"zh": "客栈", "en": "Inn with balcony", "ja": "旅籠"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [9, 13], "d": [8, 10], "floors": [2, 3], "defaults": {"balcony": true, "sign": true, "lanterns": true}, "build": "inn"},
	{"id": "wx-teahouse", "category": "inn", "names": {"zh": "茶楼", "en": "Teahouse", "ja": "茶楼"}, "plot": true, "roofs": ["xieshan", "cuanjian"], "w": [8, 11], "d": [7, 9], "floors": [2, 3], "defaults": {"balcony": true, "lanterns": true, "sign": true, "eaveCurve": 0.8}, "build": "inn"},
	{"id": "wx-temple", "category": "sacred", "names": {"zh": "殿堂", "en": "Temple hall", "ja": "殿堂"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [12, 18], "d": [9, 12], "floors": [1, 1], "defaults": {"plinth": 1.0, "doubleEave": true, "floorHeight": 4.2, "sign": true}, "build": "temple"},
	{"id": "wx-pagoda", "category": "sacred", "names": {"zh": "八角塔", "en": "Octagonal pagoda", "ja": "八角塔"}, "plot": false, "roofs": ["cuanjian"], "w": [5, 8], "d": [5, 8], "floors": [5, 9], "defaults": {"floorHeight": 3.0}, "build": "pagoda8"},
	{"id": "wx-pagoda-square", "category": "sacred", "names": {"zh": "方塔", "en": "Square pagoda", "ja": "方塔"}, "plot": false, "roofs": ["cuanjian"], "w": [5, 7], "d": [5, 7], "floors": [3, 7], "defaults": {"floorHeight": 3.0}, "build": "pagoda4"},
	{"id": "wx-pavilion", "category": "civic", "names": {"zh": "四角亭", "en": "Square pavilion", "ja": "四角亭"}, "plot": false, "roofs": ["cuanjian"], "w": [3.5, 5], "d": [3.5, 5], "floors": [1, 1], "defaults": {"floorHeight": 3.0, "eaveCurve": 0.8}, "build": "pavilion4"},
	{"id": "wx-pavilion-hex", "category": "civic", "names": {"zh": "六角亭", "en": "Hexagonal pavilion", "ja": "六角亭"}, "plot": false, "roofs": ["cuanjian"], "w": [4, 5.5], "d": [4, 5.5], "floors": [1, 1], "defaults": {"floorHeight": 3.0, "eaveCurve": 0.9}, "build": "pavilion6"},
	{"id": "wx-pavilion-oct", "category": "civic", "names": {"zh": "八角重檐亭", "en": "Octagonal double-eave pavilion", "ja": "八角重檐亭"}, "plot": false, "roofs": ["cuanjian"], "w": [5, 7], "d": [5, 7], "floors": [1, 1], "defaults": {"floorHeight": 3.2, "doubleEave": true, "eaveCurve": 0.9}, "build": "pavilion8"},
	{"id": "wx-pailou", "category": "civic", "names": {"zh": "牌坊", "en": "Pailou archway", "ja": "牌楼"}, "plot": false, "roofs": ["wudian", "xieshan", "yingshan"], "w": [6, 12], "d": [1.5, 2], "floors": [1, 1], "defaults": {"sign": true, "floorHeight": 3.4}, "build": "pailou"},
	{"id": "wx-gatetower", "category": "defense", "names": {"zh": "城门楼", "en": "City gate tower", "ja": "城門楼"}, "plot": false, "roofs": ["xieshan", "wudian"], "w": [14, 20], "d": [8, 10], "floors": [1, 2], "defaults": {"doubleEave": true, "sign": true, "floorHeight": 3.2}, "build": "gatetower"},
	{"id": "wx-wall", "category": "defense", "names": {"zh": "城墙段", "en": "City wall segment", "ja": "城壁"}, "plot": false, "roofs": ["flat"], "w": [8, 20], "d": [2.4, 4], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "wall"},
	{"id": "wx-watchtower", "category": "defense", "names": {"zh": "望楼", "en": "Watchtower", "ja": "望楼"}, "plot": false, "roofs": ["xieshan", "cuanjian"], "w": [3.5, 5], "d": [3.5, 5], "floors": [1, 1], "defaults": {"floorHeight": 3.0, "lanterns": true}, "build": "watchtower"},
	{"id": "wx-stonebridge", "category": "bridge", "names": {"zh": "石拱桥", "en": "Stone arch bridge", "ja": "石の太鼓橋"}, "plot": false, "roofs": ["flat"], "w": [10, 18], "d": [3, 5], "floors": [1, 1], "defaults": {}, "build": "stonebridge"},
	{"id": "wx-woodbridge", "category": "bridge", "names": {"zh": "木廊桥", "en": "Wooden gallery bridge", "ja": "木の廊橋"}, "plot": false, "roofs": ["yingshan", "xieshan"], "w": [8, 16], "d": [2.6, 4], "floors": [1, 1], "defaults": {"columns": true}, "build": "woodbridge"},
	{"id": "wx-watermill", "category": "water", "names": {"zh": "水磨坊", "en": "Water mill", "ja": "水車小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 11], "d": [5, 7], "floors": [1, 2], "defaults": {"columns": false, "windows": 2}, "build": "watermill"},
	{"id": "wx-smithy", "category": "workshop", "names": {"zh": "铁匠铺", "en": "Smithy", "ja": "鍛冶屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [5, 7], "floors": [1, 1], "defaults": {"sign": true, "columns": false}, "build": "smithy"},
	{"id": "wx-granary", "category": "workshop", "names": {"zh": "圆粮仓", "en": "Round granary", "ja": "円形穀物倉"}, "plot": true, "roofs": ["cuanjian"], "w": [4, 6], "d": [4, 6], "floors": [1, 1], "defaults": {"floorHeight": 2.6}, "build": "granary"},
]


static func _clamp(v: float, low: float, high: float) -> float:
	return maxf(low, minf(high, v))


static func _with(ctx: Dictionary, patch: Dictionary) -> Dictionary:
	var p: Dictionary = (ctx["p"] as Dictionary).duplicate()
	p.merge(patch, true)
	return {"p": p, "rand": ctx["rand"], "style": ctx["style"]}


static func _side_name(side: float) -> String:
	return "R" if side > 0 else "L"


## Parts of the wuxia builder `key` for a build context.
static func build(key: String, ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	match key:
		"hall": return Bodies.wuxia_hall(ctx)["parts"]
		"shop": return Bodies.wuxia_hall(ctx, {"openFront": true, "banner": true})["parts"]
		"inn": return Bodies.wuxia_hall(ctx, {"banner": true})["parts"]
		"temple": return _temple(ctx)
		"courtyard": return _courtyard(ctx)
		"pagoda8": return _pagoda(p, 8)
		"pagoda4": return _pagoda(p, 4)
		"pavilion4": return _pavilion(ctx, 4)
		"pavilion6": return _pavilion(ctx, 6)
		"pavilion8": return _pavilion(ctx, 8)
		"pailou": return _pailou(ctx)
		"gatetower": return _gate_tower(ctx)
		"wall": return _wall_segment(p)
		"watchtower": return _watchtower(p)
		"stonebridge": return _stone_bridge(p)
		"woodbridge": return _wood_bridge(p)
		"watermill": return _water_mill(ctx)
		"smithy": return _smithy(ctx)
		"granary": return _granary(p)
	return []


static func _masonry(p: Dictionary) -> String:
	return Kit.shade(p["wall"], -0.38)


static func _temple(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var z: float = p["depth"] / 2.0 + 2.6 + p["plinth"]
	return Bodies.wuxia_hall(ctx)["parts"] + [
		Kit.shaped("cylinder", "Censer", 0.0, 0.55, z, 1.0, 1.1, 1.0, "#5d5a4f", {"segments": 8, "solid": true}),
		Kit.shaped("cylinder", "CenserLid", 0.0, 1.35, z, 1.1, 0.5, 1.1, "#5d5a4f", {"segments": 8, "top": 0.0}),
	]


static func _enclosure_wall(name: String, x: float, z: float, w: float, d: float, p: Dictionary, height := 2.6) -> Array:
	return [
		Kit.box(name, x, height / 2.0, z, w, height, d, p["wall"], {"solid": true, "role": "wall"}),
		Kit.box(name + "Coping", x, height + 0.12, z, w + 0.2, 0.24, d + 0.3, p["tile"]),
	]


static func _courtyard(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var t := 0.4
	var gate := 2.6
	var parts := [Kit.box("Court", 0.0, 0.05, 0.0, w - 0.8, 0.1, d - 0.8, PAVING)]
	parts.append_array(_enclosure_wall("BackWall", 0.0, -d / 2.0 + t / 2.0, w, t, p) + _enclosure_wall("LeftWall", -w / 2.0 + t / 2.0, 0.0, t, d - 2.0 * t, p)
		+ _enclosure_wall("RightWall", w / 2.0 - t / 2.0, 0.0, t, d - 2.0 * t, p))
	var piece := maxf(0.4, (w - gate) / 2.0)
	for side: float in [-1.0, 1.0]:
		parts.append_array(_enclosure_wall("FrontWall" + _side_name(side), side * (gate / 2.0 + piece / 2.0), d / 2.0 - t / 2.0, piece, t, p))
	var hall_d := _clamp(d * 0.32, 4.0, 6.5)
	var hall_w := _clamp(w * 0.68, 6.0, w - 2.0)
	var main := Bodies.wuxia_hall(_with(ctx, {"width": hall_w, "depth": hall_d, "plinth": 0.45, "balcony": false, "sign": false, "lanterns": false}), {"prefix": "Main"})
	parts.append_array(Kit.translate(main["parts"], 0.0, 0.0, -d / 2.0 + t + hall_d / 2.0 + 0.8))
	var wing_d := _clamp(w * 0.2, 3.2, 4.6)
	var wing_w := _clamp(d * 0.36, 4.0, 7.0)
	var wing_ctx := _with(ctx, {"width": wing_w, "depth": wing_d, "floors": 1, "plinth": 0.3, "roof": "yingshan", "balcony": false, "sign": false,
		"lanterns": false, "doubleEave": false})
	for side: float in [-1.0, 1.0]:
		var wing := Bodies.wuxia_hall(wing_ctx, {"prefix": "WingL" if side < 0 else "WingR", "porch": false})
		parts.append_array(Kit.translate(Kit.rotate_y(wing["parts"], -side * PI / 2.0), side * (w / 2.0 - t - wing_d / 2.0 - 0.7), 0.0, d * 0.06))
	var gate_params := p.duplicate()
	gate_params["overhang"] = 0.35
	var gate_roof := Roofs.build_roof(gate_params, "yingshan", gate + 0.6, t + 0.8, 3.1, "Gate")
	parts.append_array(Kit.translate(gate_roof["parts"], 0.0, 0.0, d / 2.0 - t / 2.0))
	parts.append_array(Bodies.door("Gate", "double", 0.0, d / 2.0 - t / 2.0, 0.0, 1.0, Kit.shade(p["trim"], -0.2)))
	for side: float in [-1.0, 1.0]:
		parts.append(Kit.column("GatePost" + _side_name(side), side * (gate / 2.0 + 0.05), d / 2.0 - t / 2.0, 0.0, 3.1, 0.3, p["trim"]))
	if p["lanterns"]:
		for side: float in [-1.0, 1.0]:
			parts.append_array(Kit.lantern("GateLantern" + _side_name(side), side * 1.1, 2.6, d / 2.0 + 0.3))
	return parts


static func _polygon_corners(sides: int, rx: float, rz: float, offset: float) -> Array:
	var out := []
	for k in sides:
		var a := float(k) / sides * PI * 2.0 + offset
		out.append([sin(a) * rx, cos(a) * rz])
	return out


## Curved stand-in for a pagoda tier's primitive eave ring and flying corners (tierEave in wuxiaBuildings.ts): the
## corners outline the tier top at height y; the corners turn up when `upturn` is set and the eaves curve.
static func tier_eave(name: String, corners: Array, y: float, flare: float, p: Dictionary, scale: float, upturn := true) -> Dictionary:
	return Roofs.upturned_eave(name, corners, true, {"y": y, "flare": flare, "curve": p["eaveCurve"], "scale": scale, "color": p["tile"],
		"upturn": upturn and p["eaveCurve"] > 0.0})


## Top outline of a pagoda tier of this width: a 4-segment cylinder is an axis-aligned square, others a polygon.
static func tier_outline(sides: int, size: float, spin: float) -> Array:
	return Kit.rectangle(size, size) if sides == 4 else _polygon_corners(sides, size / 2.0, size / 2.0, spin)


static func _pagoda(p: Dictionary, sides: int) -> Array:
	var tiers := int(_clamp(p["floors"], 3, 9))
	var base := maxf(0.6, p["plinth"])
	var spin := 0.0 if sides == 4 else PI / sides
	var parts := [Kit.shaped("cylinder", "Plinth", 0.0, base / 2.0, 0.0, p["width"] + 1.6, base, p["width"] + 1.6, Kit.STONE, {"segments": sides, "ry": spin, "solid": true})]
	var size: float = p["width"]
	var y := base
	for i in tiers:
		var th: float = p["floorHeight"] * (1.15 if i == 0 else 0.78)
		parts.append(Kit.shaped("cylinder", "Tier%d" % i, 0.0, y + th / 2.0, 0.0, size, th, size, p["wall"], {"segments": sides, "top": 0.96, "ry": spin, "role": "wall", "solid": i == 0}))
		var apothem := size / 2.0 * cos(PI / sides)
		parts.append(Kit.box("Opening%d" % i, 0.0, y + th * (0.35 if i == 0 else 0.5), apothem + 0.02, size * 0.22, th * (0.7 if i == 0 else 0.45), 0.08,
			Kit.DARK if i == 0 else "#f0deb0", {} if i == 0 else {"role": "glow"}))
		var flare: float = 0.9 + p["eaveCurve"] * 0.5
		var ring := size + 2.0 * flare
		var scale := Kit.ornament_scale(size) * 0.8
		var eave := [Kit.shaped("cylinder", "Eave%d" % i, 0.0, y + th + 0.18, 0.0, ring, 0.36, ring, p["tile"], {"segments": sides, "top": size / ring, "ry": spin})]
		eave.append_array(Kit.flying_corners("Eave%d" % i, _polygon_corners(sides, ring / 2.0, ring / 2.0, spin), y + th, p["eaveCurve"], p["tile"], scale))
		parts.append_array(Kit.straight(eave))
		parts.append(tier_eave("Eave%dCurve" % i, tier_outline(sides, size, spin), y + th + 0.36, flare, p, scale))
		size *= 0.86
		y += th + 0.36
	var top := Roofs.build_roof(p, "cuanjian", size, size, y, "Top", sides)
	parts.append_array(Kit.rotate_y(top["parts"], spin))
	for i in 5:
		parts.append(Kit.shaped("cylinder", "SpireRing%d" % i, 0.0, top["top"] + 0.2 + i * 0.32, 0.0, 0.5 - i * 0.06, 0.1, 0.5 - i * 0.06, Kit.GOLD, {"segments": 8}))
	return parts


static func _pavilion(ctx: Dictionary, sides: int) -> Array:
	var p: Dictionary = ctx["p"]
	var size: float = p["width"]
	var base := maxf(0.3, p["plinth"])
	var height: float = p["floorHeight"]
	var spin := 0.0 if sides == 4 else PI / sides
	var parts := [Kit.shaped("cylinder", "Plinth", 0.0, base / 2.0, 0.0, size + 1.0, base, size + 1.0, Kit.STONE, {"segments": sides, "ry": spin, "solid": true})]
	parts.append(Kit.box("Step", 0.0, base / 4.0, (size + 1.0) / 2.0 + 0.25, 1.6, base / 2.0, 0.5, Kit.STONE))
	var r := size / 2.0 - 0.2
	var corners := [[r, r], [-r, r], [-r, -r], [r, -r]] if sides == 4 else _polygon_corners(sides, r, r, spin)
	for k in corners.size():
		parts.append(Kit.column("Column%d" % k, corners[k][0], corners[k][1], base, height, 0.3, p["trim"], {"solid": true}))
	for k in corners.size():
		var a: Array = corners[k]
		var b: Array = corners[(k + 1) % corners.size()]
		parts.append(Kit.beam("Lintel%d" % k, [a[0], base + height - 0.2, a[1]], [b[0], base + height - 0.2, b[1]], 0.22, 0.3, p["accent"]))
		if not ((a[1] + b[1]) / 2.0 > size * 0.3):
			parts.append_array(Kit.railing("Bench%d" % k, a, b, base, 0.55, Kit.shade(p["trim"], -0.2), 0.7))
	var y := base + height
	if p["doubleEave"]:
		var lower := Roofs.build_roof(_with(ctx, {"roofPitch": p["roofPitch"] * 0.5})["p"], "cuanjian", size, size, y, "Lower", sides)
		var kept: Array = (lower["parts"] as Array).filter(func(part: Dictionary) -> bool: return not str(part["name"]).contains("Finial"))
		parts.append_array(Kit.rotate_y(kept, spin))
		y += 1.1
		parts.append(Kit.shaped("cylinder", "Drum", 0.0, y - 0.3, 0.0, size * 0.62, 1.1, size * 0.62, p["wall"], {"segments": sides, "ry": spin}))
	var top_size := size * 0.7 if p["doubleEave"] else size
	var top := Roofs.build_roof(p, "cuanjian", top_size, top_size, y, "", sides)
	return parts + Kit.rotate_y(top["parts"], spin)


static func _pailou(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var height: float = p["floorHeight"] * 1.6
	var bays := 3 if w >= 8.0 else 1
	var bay := w / bays
	var post: String = p["trim"] if p["columns"] else Kit.STONE
	var parts := []
	for i in bays + 1:
		var x := -w / 2.0 + i * bay
		parts.append(Kit.box("Post%d" % i, x, height / 2.0, 0.0, 0.5, height, 0.5, post, {"solid": true}))
		parts.append(Kit.box("PostBase%d" % i, x, 0.45, 0.0, 0.7, 0.9, 1.5, Kit.STONE, {"solid": true}))
	parts.append(Kit.box("BeamLower", 0.0, height * 0.66, 0.0, w + 0.4, 0.35, 0.4, p["accent"]))
	parts.append(Kit.box("BeamUpper", 0.0, height * 0.86, 0.0, w + 0.4, 0.4, 0.42, p["accent"]))
	if p["sign"]:
		parts.append(Kit.box("PlaqueFrame", 0.0, height * 0.76, 0.22, minf(2.4, bay * 0.7), 0.7, 0.06, Kit.GOLD))
		parts.append(Kit.box("Plaque", 0.0, height * 0.76, 0.26, minf(2.1, bay * 0.6), 0.5, 0.06, Kit.DARK))
	var bay_params: Dictionary = _with(ctx, {"overhang": 0.35})["p"]
	for i in bays:
		var centre := i == floori(bays / 2.0)
		var kind: String = "wudian" if p["roof"] == "cuanjian" else p["roof"]
		var r := Roofs.build_roof(bay_params, kind, bay - 0.2 + (0.6 if centre else 0.0), 0.9, height + (0.5 if centre else 0.0), "Bay%d" % i)
		parts.append_array(Kit.translate(r["parts"], -w / 2.0 + (i + 0.5) * bay, 0.0, 0.0))
		if centre and bays > 1:
			parts.append(Kit.box("BayRaise%d" % i, -w / 2.0 + (i + 0.5) * bay, height + 0.25, 0.0, bay - 0.4, 0.5, 0.4, p["accent"]))
	return parts


static func _crenellations(prefix: String, length: float, y: float, z: float, color: String) -> Array:
	var count := maxi(2, floori(length / 1.4))
	var parts := []
	for i in count:
		parts.append(Kit.box("%sMerlon%d" % [prefix, i], -length / 2.0 + (i + 0.5) * length / count, y + 0.4, z, 0.75, 0.8, 0.4, color))
	return parts


static func _gate_tower(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var wall_h: float = p["floorHeight"] * 1.9
	var gate_w := 3.6
	var gate_h := minf(4.2, wall_h - 1.2)
	var stone := _masonry(p)
	var side := maxf(0.8, (w - gate_w) / 2.0)
	var parts := []
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Bastion" + _side_name(s), s * (gate_w / 2.0 + side / 2.0), wall_h / 2.0, 0.0, side, wall_h, d, stone, {"solid": true, "role": "wall"}))
	parts.append(Kit.box("Lintel", 0.0, gate_h + (wall_h - gate_h) / 2.0, 0.0, gate_w, wall_h - gate_h, d, stone, {"solid": true}))
	parts.append(Kit.shaped("cylinder", "GateArch", 0.0, gate_h, 0.0, gate_w, d + 0.04, gate_w * 0.55, Kit.shade(stone, -0.25), {"segments": 12, "rx": PI / 2.0}))
	parts.append_array(_crenellations("Front", w, wall_h, d / 2.0 - 0.2, stone) + _crenellations("Back", w, wall_h, -d / 2.0 + 0.2, stone))
	var hall := Bodies.wuxia_hall(_with(ctx, {"width": w * 0.62, "depth": d * 0.55, "floors": int(_clamp(p["floors"], 1, 2)), "plinth": 0.2,
		"balcony": false, "sign": p["sign"], "lanterns": p["lanterns"]}), {"prefix": "Tower"})
	parts.append_array(Kit.translate(hall["parts"], 0.0, wall_h, 0.0))
	return parts


static func _wall_segment(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var height: float = p["floorHeight"] * 1.7
	var stone := _masonry(p)
	return [
		Kit.box("Wall", 0.0, height / 2.0, 0.0, w, height, d, stone, {"solid": true, "role": "wall"}),
		Kit.box("WalkCoping", 0.0, height + 0.06, 0.0, w + 0.1, 0.12, d + 0.2, p["tile"]),
	] + _crenellations("Front", w, height, d / 2.0 - 0.2, stone) + [Kit.box("BackParapet", 0.0, height + 0.3, -d / 2.0 + 0.15, w, 0.6, 0.3, stone)]


static func _watchtower(p: Dictionary) -> Array:
	var w: float = p["width"]
	var d: float = p["depth"]
	var deck: float = p["floorHeight"] * 2.0
	var timber := Kit.shade(p["trim"], -0.3)
	var corners := [[-1.0, -1.0], [1.0, -1.0], [1.0, 1.0], [-1.0, 1.0]]
	var parts := []
	for i in 4:
		parts.append(Kit.box("Leg%d" % i, corners[i][0] * (w / 2.0 - 0.2), deck / 2.0, corners[i][1] * (d / 2.0 - 0.2), 0.35, deck, 0.35, timber, {"solid": true}))
	for i in 4:
		var a: Array = corners[i]
		var b: Array = corners[(i + 1) % 4]
		parts.append(Kit.beam("Brace%d" % i, [a[0] * (w / 2.0 - 0.2), 0.3, a[1] * (d / 2.0 - 0.2)], [b[0] * (w / 2.0 - 0.2), deck - 0.4, b[1] * (d / 2.0 - 0.2)], 0.12, 0.12, timber))
	parts.append(Kit.beam("Ladder", [0.6, 0.0, d / 2.0 + 1.6], [0.6, deck, d / 2.0 - 0.1], 0.6, 0.1, timber))
	parts.append(Kit.box("Deck", 0.0, deck + 0.1, 0.0, w + 0.6, 0.2, d + 0.6, Kit.shade(p["trim"], -0.15), {"solid": true}))
	var hw := w / 2.0 + 0.25
	var hd := d / 2.0 + 0.25
	parts.append_array(Kit.railing("RailBack", [-hw, -hd], [hw, -hd], deck + 0.2, 1.0, p["trim"]) + Kit.railing("RailLeft", [-hw, -hd], [-hw, hd], deck + 0.2, 1.0, p["trim"])
		+ Kit.railing("RailRight", [hw, -hd], [hw, hd], deck + 0.2, 1.0, p["trim"]))
	for i in 4:
		parts.append(Kit.column("CabinPost%d" % i, corners[i][0] * (w / 2.0 - 0.1), corners[i][1] * (d / 2.0 - 0.1), deck + 0.2, 2.3, 0.2, p["trim"]))
	parts.append_array(Roofs.build_roof(p, "xieshan" if p["roof"] == "yingshan" else p["roof"], w, d, deck + 2.5)["parts"])
	if p["lanterns"]:
		parts.append_array(Kit.lantern("Lantern", 0.0, deck + 1.9, d / 2.0 + 0.2))
	return parts


static func _stone_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width: float = p["depth"]
	var rise := _clamp(span * 0.18, 1.2, 3.5)
	var stone := Kit.shade(Kit.STONE, 0.1)
	var segments := 10
	var at := func(t: float) -> Array: return [-span / 2.0 + t * span, 0.35 + rise * (1.0 - (2.0 * t - 1.0) * (2.0 * t - 1.0))]
	var parts := []
	for i in segments:
		var a: Array = at.call(float(i) / segments)
		var b: Array = at.call(float(i + 1) / segments)
		parts.append(Kit.beam("Deck%d" % i, [a[0], a[1], 0.0], [b[0], b[1], 0.0], width, 0.6, stone, {"solid": true}))
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.beam("Parapet%s%d" % [_side_name(s), i], [a[0], a[1] + 0.6, s * (width / 2.0 - 0.15)], [b[0], b[1] + 0.6, s * (width / 2.0 - 0.15)], 0.22, 0.6, Kit.STONE))
	for i in range(0, segments + 1, 2):
		var c: Array = at.call(float(i) / segments)
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.box("Baluster%s%d" % [_side_name(s), i], c[0], c[1] + 0.75, s * (width / 2.0 - 0.15), 0.3, 0.9, 0.3, Kit.STONE))
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("Abutment" + _side_name(s), s * (span / 2.0 + 0.6), 0.3, 0.0, 1.6, 0.6, width + 0.4, Kit.STONE, {"solid": true}))
	return parts


static func _wood_bridge(p: Dictionary) -> Array:
	var span: float = p["width"]
	var width: float = p["depth"]
	var deck := 1.2
	var timber := Kit.shade(p["trim"], -0.35)
	var parts := [Kit.box("Deck", 0.0, deck, 0.0, span, 0.25, width, Kit.shade(p["trim"], -0.15), {"solid": true})]
	var piers := maxi(2, int(Kit.js_round(span / 2.5)))
	for i in piers + 1:
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.box("Pile%d%s" % [i, _side_name(s)], -span / 2.0 + 0.3 + i * (span - 0.6) / piers, deck / 2.0, s * (width / 2.0 - 0.2), 0.3, deck, 0.3, timber))
	for s: float in [-1.0, 1.0]:
		parts.append_array(Kit.railing("Rail" + _side_name(s), [-span / 2.0, s * (width / 2.0 - 0.1)], [span / 2.0, s * (width / 2.0 - 0.1)], deck + 0.12, 0.95, p["trim"]))
		parts.append(Kit.beam("Ramp" + _side_name(s), [s * (span / 2.0 + 2.0), 0.05, 0.0], [s * span / 2.0, deck, 0.0], width * 0.8, 0.2, timber, {"solid": true}))
	if p["columns"]:
		for i in piers + 1:
			for s: float in [-1.0, 1.0]:
				parts.append(Kit.column("GalleryPost%d%s" % [i, _side_name(s)], -span / 2.0 + 0.3 + i * (span - 0.6) / piers, s * (width / 2.0 - 0.1), deck + 0.12, 2.5, 0.22, p["trim"]))
		parts.append_array(Roofs.build_roof(p, "yingshan" if p["roof"] == "cuanjian" else p["roof"], span, width, deck + 2.62)["parts"])
	return parts


static func _water_mill(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var hall_w := maxf(4.0, p["width"] - 2.4)
	var radius := _clamp(p["floorHeight"] * 0.9, 1.8, 2.8)
	var wheel_x: float = p["width"] / 2.0 - 0.9
	var hall := Bodies.wuxia_hall(_with(ctx, {"width": hall_w, "balcony": false, "floors": int(_clamp(p["floors"], 1, 2))}), {"porch": false})
	var parts := Kit.translate(hall["parts"], -1.2, 0.0, 0.0)
	var cy := radius + 0.1
	var timber := Kit.shade(p["trim"], -0.35)
	parts.append(Kit.shaped("cylinder", "WheelRim", wheel_x, cy, 0.0, 2.0 * radius, 0.18, 2.0 * radius, timber, {"segments": 16, "top": 1.0, "rz": PI / 2.0}))
	for k in 8:
		var a := float(k) / 8.0 * PI * 2.0
		parts.append(Kit.beam("Paddle%d" % k, [wheel_x, cy + sin(a) * radius * 0.35, cos(a) * radius * 0.35],
			[wheel_x, cy + sin(a) * (radius + 0.25), cos(a) * (radius + 0.25)], 0.9, 0.1, Kit.shade(timber, 0.15)))
	parts.append(Kit.shaped("cylinder", "Axle", wheel_x - 0.6, cy, 0.0, 0.3, 1.4, 0.3, Kit.DARK, {"segments": 8, "rz": PI / 2.0}))
	parts.append(Kit.beam("Flume", [wheel_x, cy + radius + 0.45, -p["depth"] / 2.0 - 2.0], [wheel_x, cy + radius + 0.3, -0.2], 0.8, 0.3, timber))
	parts.append(Kit.box("Channel", wheel_x, 0.04, 0.0, 1.8, 0.08, p["depth"] + 4.0, WATER))
	return parts


static func _smithy(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var hall := Bodies.wuxia_hall(_with(ctx, {"floors": 1, "balcony": false}), {"openFront": true, "porch": false})
	var front: float = p["depth"] / 2.0 + 1.2
	var brick := _masonry(p)
	return hall["parts"] + [
		Kit.box("Forge", -p["width"] / 2.0 + 1.4, p["plinth"] + 0.6, front, 1.6, 1.2, 1.4, brick, {"solid": true}),
		Kit.box("ForgeFire", -p["width"] / 2.0 + 1.4, p["plinth"] + 1.24, front, 0.9, 0.08, 0.7, "#e2672c", {"role": "glow"}),
		Kit.box("Anvil", 0.6, p["plinth"] + 0.45, front, 0.8, 0.5, 0.4, "#3b3f44", {"solid": true}),
		Kit.box("Trough", p["width"] / 2.0 - 1.2, p["plinth"] + 0.35, front, 1.4, 0.7, 0.7, Kit.shade(p["trim"], -0.35)),
	]


static func _granary(p: Dictionary) -> Array:
	var size: float = p["width"]
	var base := maxf(0.5, p["plinth"])
	var height: float = p["floorHeight"] * 1.3
	var parts := []
	for k in 6:
		var a := float(k) / 6.0 * PI * 2.0
		parts.append(Kit.column("Stilt%d" % k, sin(a) * size * 0.35, cos(a) * size * 0.35, 0.0, base, 0.3, Kit.STONE))
	parts.append(Kit.shaped("cylinder", "Bin", 0.0, base + height / 2.0, 0.0, size, height, size, p["wall"], {"segments": 12, "solid": true, "role": "wall"}))
	parts.append(Kit.box("Hatch", 0.0, base + height * 0.55, size / 2.0 + 0.02, 0.9, 1.1, 0.1, Kit.shade(p["trim"], -0.25)))
	parts.append_array(Roofs.build_roof(p, "cuanjian", size, size, base + height, "", 12)["parts"])
	return parts
