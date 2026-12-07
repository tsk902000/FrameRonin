@tool
extends RefCounted
## Class catalogue of the SpriteBook Building add-on: the 171 original building classes (108 wuxia, 63 in the other
## styles), their standard parameters, parameter validation (the same ranges as the web Building Generator) and recipe
## JSON in and out.

const Kit := preload("building_kit.gd")
const Wuxia := preload("building_wuxia.gd")
const Styles := preload("building_styles.gd")
const WuxiaExtra := preload("building_wuxia_extra.gd")
const StylesExtra := preload("building_styles_extra.gd")
const WuxiaThird := preload("building_wuxia_third.gd")
const StylesThird := preload("building_styles_third.gd")
const StylesFourth := preload("building_styles_fourth.gd")

const FORMAT := "spritebook-building"
const LAYOUT_FORMAT := "spritebook-building-layout"
const MAX_RECIPE_CHARS := 200000
const ROOFS: PackedStringArray = ["xieshan", "wudian", "cuanjian", "yingshan", "gable", "flat", "shed", "dome", "vault"]
const DOORS: PackedStringArray = ["plain", "double", "arched", "open", "garage"]
const NEUTRAL := {
	"width": 7.0, "depth": 6.0, "floors": 1, "floorHeight": 3.0, "plinth": 0.3, "roof": "gable", "roofPitch": 0.8, "overhang": 0.5, "eaveCurve": 0.0,
	"doubleEave": false, "windows": 2, "windowSize": 1.0, "door": "plain", "balcony": false, "columns": false, "sign": false, "chimney": false,
	"lanterns": false, "wall": "#dbb888", "tile": "#476c62", "trim": "#644c40", "accent": "#9c4f32",
}
## Numeric parameters: [min, max, whole number].
const RANGES := {
	"width": [2.0, 24.0, false], "depth": [1.5, 24.0, false], "floors": [1, 9, true], "floorHeight": [2.4, 5.0, false], "plinth": [0.0, 1.6, false],
	"roofPitch": [0.2, 1.4, false], "overhang": [0.0, 2.0, false], "eaveCurve": [0.0, 1.0, false], "windows": [0, 6, true], "windowSize": [0.5, 1.6, false],
}
const FLAGS: PackedStringArray = ["doubleEave", "balcony", "columns", "sign", "chimney", "lanterns"]
const COLORS: PackedStringArray = ["wall", "tile", "trim", "accent"]

static var _hex := RegEx.create_from_string("^#[0-9a-fA-F]{6}$")
static var _classes: Array = []


## Every class: {"id", "style", "category", "names", "plot", "roofs", "w", "d", "floors", "defaults", "build", "options"?,
## "set"}, in the web catalogue order (first wave of each style before the second). "set" names the builder script.
static func classes() -> Array:
	if _classes.is_empty():
		_add_classes(Wuxia.CLASSES, "wuxia")
		_add_classes(WuxiaExtra.CLASSES, "wuxia_extra")
		_add_classes(WuxiaThird.CLASSES, "wuxia_third")
		_add_classes(Styles.CLASSES, "styles")
		_add_classes(StylesExtra.CLASSES, "styles_extra")
		_add_classes(StylesThird.CLASSES, "styles_third")
		_add_classes(StylesFourth.CLASSES, "styles_fourth")
	return _classes


static func _add_classes(list: Array, set_name: String) -> void:
	for c: Dictionary in list:
		var copy := c.duplicate(true)
		if set_name.begins_with("wuxia"):
			copy["style"] = "wuxia"
		copy["set"] = set_name
		_classes.append(copy)


## Raw parts of a class's builder for a build context.
static func _build(cls: Dictionary, ctx: Dictionary) -> Array:
	var options: Dictionary = cls.get("options", {})
	match str(cls.get("set", "")):
		"wuxia": return Wuxia.build(cls["build"], ctx)
		"wuxia_extra": return WuxiaExtra.build(cls["build"], ctx, options)
		"wuxia_third": return WuxiaThird.build(cls["build"], ctx, options)
		"styles_extra": return StylesExtra.build(cls["build"], ctx, options)
		"styles_third": return StylesThird.build(cls["build"], ctx, options)
		"styles_fourth": return StylesFourth.build(cls["build"], ctx, options)
	return Styles.build(cls["build"], ctx, options)


static func class_ids() -> PackedStringArray:
	var ids := PackedStringArray()
	for c: Dictionary in classes():
		ids.append(c["id"])
	return ids


## The class with this id, or an empty Dictionary.
static func find(id: String) -> Dictionary:
	for c: Dictionary in classes():
		if c["id"] == id:
			return c
	return {}


static func style_defaults(style: String) -> Dictionary:
	return Wuxia.STYLE_DEFAULTS if style == "wuxia" else Styles.STYLE_DEFAULTS.get(style, {})


static func _mid(range_values: Array) -> float:
	return Kit.js_round((float(range_values[0]) + float(range_values[1])) / 2.0 * 2.0) / 2.0


## Standard parameters of a class: neutral base, style defaults, class defaults and a mid-range footprint.
static func base_params(cls: Dictionary) -> Dictionary:
	var p := NEUTRAL.duplicate()
	p.merge(style_defaults(cls["style"]), true)
	p.merge(cls["defaults"], true)
	p["width"] = _mid(cls["w"])
	p["depth"] = _mid(cls["d"])
	p["floors"] = int(cls["floors"][0])
	p["roof"] = cls["roofs"][0]
	return normalized(p)


## The roof a class is built with: its first roof for "auto" or when it has only one, otherwise the chosen one.
static func effective_roof(cls: Dictionary, roof: String) -> String:
	var roofs: Array = cls["roofs"]
	return roofs[0] if roof == "auto" or roofs.size() < 2 or not ROOFS.has(roof) else roof


## Parameters with the right types (whole numbers as int, the rest as float, lower-case colours).
static func normalized(p: Dictionary) -> Dictionary:
	var out := p.duplicate()
	for key: String in RANGES:
		out[key] = int(p[key]) if RANGES[key][2] else float(p[key])
	for key in COLORS:
		out[key] = str(p[key]).to_lower()
	for key in FLAGS:
		out[key] = bool(p[key])
	return out


## Why a parameter set is invalid, or "" when every key is present and in range.
static func check(p: Dictionary) -> String:
	for key: String in RANGES:
		var value: Variant = p.get(key)
		var limits: Array = RANGES[key]
		if typeof(value) != TYPE_INT and typeof(value) != TYPE_FLOAT:
			return "%s must be a number" % key
		if float(value) < float(limits[0]) or float(value) > float(limits[1]) or (limits[2] and float(value) != floorf(float(value))):
			return "%s must be between %s and %s" % [key, limits[0], limits[1]]
	for key in FLAGS:
		if typeof(p.get(key)) != TYPE_BOOL:
			return "%s must be true or false" % key
	for key in COLORS:
		if typeof(p.get(key)) != TYPE_STRING or _hex.search(p[key]) == null:
			return "%s must be a #rrggbb colour" % key
	if not ROOFS.has(str(p.get("roof", ""))) and str(p.get("roof", "")) != "auto":
		return "Unknown roof"
	if not DOORS.has(str(p.get("door", ""))):
		return "Unknown door"
	return ""


## Parts of one building, exactly as the web generator builds it: unique names, one eave set.
static func parts(class_id: String, params: Dictionary, seed_value: int, curved_eaves: bool) -> Array:
	var cls := find(class_id)
	if cls.is_empty() or not check(params).is_empty():
		return []
	var p := normalized(params)
	p["roof"] = effective_roof(cls, p["roof"])
	var ctx := {"p": p, "rand": Kit.Mulberry.new(seed_value), "style": cls["style"]}
	var raw: Array = _build(cls, ctx)
	return Kit.parts_for(Kit.unique_names(raw), curved_eaves)


## Recipe JSON for one building: format, version, classId, seed and params (web parameter names).
static func recipe_json(class_id: String, params: Dictionary, seed_value: int) -> String:
	return JSON.stringify({"format": FORMAT, "version": 1, "classId": class_id, "seed": seed_value, "params": params}, "  ", false)


## {"classId", "seed", "params"} from recipe JSON: this add-on's format, a web Building Generator recipe (version 2)
## or a saved web layout. {"error": message} when the text is not a valid recipe.
static func read_recipe(text: String) -> Dictionary:
	if text.length() > MAX_RECIPE_CHARS:
		return {"error": "Recipe is too large"}
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {"error": "Recipe is not a JSON object"}
	var doc: Dictionary = parsed
	if doc.get("format") == LAYOUT_FORMAT and typeof(doc.get("recipe")) == TYPE_DICTIONARY:
		doc = doc["recipe"]
	var source: Variant = doc.get("params") if doc.get("format") == FORMAT else doc
	if typeof(source) != TYPE_DICTIONARY:
		return {"error": "Recipe has no parameters"}
	var cls := find(str(doc.get("classId", "")))
	if cls.is_empty():
		return {"error": "Unknown building class: %s" % str(doc.get("classId", ""))}
	var params := {}
	for key: String in NEUTRAL:
		params[key] = (source as Dictionary).get(key)
	var problem := check(params)
	if not problem.is_empty():
		return {"error": problem}
	params = normalized(params)
	params["roof"] = effective_roof(cls, params["roof"])
	var seed_value: Variant = doc.get("seed", 0)
	return {"classId": cls["id"], "seed": int(seed_value) if typeof(seed_value) in [TYPE_INT, TYPE_FLOAT] else 0, "params": params}
