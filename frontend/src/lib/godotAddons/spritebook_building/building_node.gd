@tool
class_name SpriteBookBuilding
extends StaticBody3D
## Parametric SpriteBook building. Its Inspector parameters are the recipe of the SpriteBook Building Generator
## (class, size, floors, roof, eaves, openings, decor, colours); changing one rebuilds the meshes, collision and
## lamps in the editor and in the game. Generated children are not saved with the scene, so the parameters stay
## the single source of truth. With the SpriteBook Building plugin enabled, the Inspector also offers "Use class
## defaults", "Copy recipe" and "Paste recipe" (this add-on's recipe JSON or a web Building Generator recipe/layout).

signal regenerated

const Catalog := preload("building_catalog.gd")
const BuildingScene := preload("building_scene.gd")
const Kit := preload("building_kit.gd")
const MAX_LAMPS := 8
const TOWN_LIGHTS := "TownLights"
const LIGHT_SEARCH_DEPTH := 4
## Inspector property -> recipe parameter (the web Building Generator's names).
const PARAMS := {
	"width": "width", "depth": "depth", "floors": "floors", "floor_height": "floorHeight", "plinth": "plinth", "roof": "roof",
	"roof_pitch": "roofPitch", "overhang": "overhang", "eave_curve": "eaveCurve", "double_eave": "doubleEave", "windows": "windows",
	"window_size": "windowSize", "door": "door", "balcony": "balcony", "columns": "columns", "signboard": "sign", "chimney": "chimney",
	"lanterns": "lanterns", "wall_color": "wall", "tile_color": "tile", "trim_color": "trim", "accent_color": "accent",
}

## Building class; "Use class defaults" in the Inspector loads its standard parameters.
@export var class_id := "wx-residence":
	set(value):
		class_id = value
		_changed()
## Seed for random details (chimney side, wasteland patches).
@export var detail_seed := 0:
	set(value):
		detail_seed = value
		_changed()

@export_group("Body")
@export_range(2.0, 24.0, 0.5) var width := 7.5:
	set(value):
		width = value
		_changed()
@export_range(1.5, 24.0, 0.5) var depth := 6.0:
	set(value):
		depth = value
		_changed()
@export_range(1, 9) var floors := 1:
	set(value):
		floors = value
		_changed()
@export_range(2.4, 5.0, 0.1) var floor_height := 3.2:
	set(value):
		floor_height = value
		_changed()
@export_range(0.0, 1.6, 0.05) var plinth := 0.3:
	set(value):
		plinth = value
		_changed()

@export_group("Roof")
@export_enum("auto", "xieshan", "wudian", "cuanjian", "yingshan", "gable", "flat", "shed", "dome", "vault") var roof: String = "auto":
	set(value):
		roof = value
		_changed()
@export_range(0.2, 1.4, 0.05) var roof_pitch := 0.75:
	set(value):
		roof_pitch = value
		_changed()
@export_range(0.0, 2.0, 0.05) var overhang := 0.7:
	set(value):
		overhang = value
		_changed()
@export_range(0.0, 1.0, 0.05) var eave_curve := 0.6:
	set(value):
		eave_curve = value
		_changed()
@export var double_eave := false:
	set(value):
		double_eave = value
		_changed()
## Upturned eaves as curved meshes instead of primitive skirts and corner pieces.
@export var curved_eaves := true:
	set(value):
		curved_eaves = value
		_changed()

@export_group("Openings")
@export_range(0, 6) var windows := 2:
	set(value):
		windows = value
		_changed()
@export_range(0.5, 1.6, 0.05) var window_size := 1.0:
	set(value):
		window_size = value
		_changed()
@export_enum("plain", "double", "arched", "open", "garage") var door: String = "double":
	set(value):
		door = value
		_changed()
@export var balcony := false:
	set(value):
		balcony = value
		_changed()

@export_group("Decor")
@export var columns := false:
	set(value):
		columns = value
		_changed()
@export var signboard := false:
	set(value):
		signboard = value
		_changed()
@export var chimney := false:
	set(value):
		chimney = value
		_changed()
@export var lanterns := false:
	set(value):
		lanterns = value
		_changed()

@export_group("Colours")
@export var wall_color := Color("e8dcc3"):
	set(value):
		wall_color = value
		_changed()
@export var tile_color := Color("4b5560"):
	set(value):
		tile_color = value
		_changed()
@export var trim_color := Color("8f2e24"):
	set(value):
		trim_color = value
		_changed()
@export var accent_color := Color("3d6c6a"):
	set(value):
		accent_color = value
		_changed()
## Optional wall texture (triplanar) for the wall parts.
@export var wall_texture: Texture2D:
	set(value):
		wall_texture = value
		_changed()

@export_group("Lighting")
## Lamps on and windows glowing. Follows the town's TownLights node (and through it a SpriteBook world's time of day).
@export var night := false:
	set(value):
		var changed := value != night
		night = value
		if changed:
			_night_changed()
## Window and lamp glow that can switch with the time of day.
@export var glow := true:
	set(value):
		glow = value
		_changed()
## An OmniLight3D per lantern (or one over the front door), at most 8.
@export var lamps := true:
	set(value):
		lamps = value
		_changed()
@export var follow_town_lights := true

@export_group("Placement")
## Height of a stone footing under the building, for buildings standing on sloped ground.
@export_range(0.0, 50.0, 0.05) var footing_depth := 0.0:
	set(value):
		footing_depth = value
		_changed()
@export var collision := true:
	set(value):
		collision = value
		_changed()

var last_error := ""
var part_count := 0
var _pending := false
var _glow: Array[StandardMaterial3D] = []
var _town_lights: Node


func _ready() -> void:
	regenerate()
	_follow_town_lights()


func _exit_tree() -> void:
	if _town_lights != null and is_instance_valid(_town_lights) and _town_lights.is_connected("night_changed", set_night):
		_town_lights.disconnect("night_changed", set_night)
	_town_lights = null


func _validate_property(property: Dictionary) -> void:
	if property["name"] == "class_id":
		property["hint"] = PROPERTY_HINT_ENUM
		property["hint_string"] = ",".join(Catalog.class_ids())


func _get_configuration_warnings() -> PackedStringArray:
	return PackedStringArray([last_error]) if not last_error.is_empty() else PackedStringArray()


func _changed() -> void:
	if is_node_ready() and not _pending:
		_pending = true
		regenerate.call_deferred()


## The recipe parameters (web Building Generator names; colours as #rrggbb).
func params() -> Dictionary:
	var out := {}
	for property: String in PARAMS:
		var value: Variant = get(property)
		out[PARAMS[property]] = "#" + (value as Color).to_html(false) if value is Color else value
	return out


## Rebuilds the meshes, collision and lamps from the parameters now. False (see last_error) when they are invalid.
func regenerate() -> bool:
	_pending = false
	BuildingScene.clear(self)
	_glow = []
	part_count = 0
	var p := params()
	last_error = Catalog.check(p) if not Catalog.find(class_id).is_empty() else "Unknown building class: " + class_id
	update_configuration_warnings()
	if not last_error.is_empty():
		push_warning("SpriteBook building %s: %s" % [name, last_error])
		return false
	var parts := Catalog.parts(class_id, p, detail_seed, curved_eaves)
	if footing_depth > 0.05:
		parts.push_front(Kit.box("Footing", 0.0, -(footing_depth + 0.3) / 2.0, 0.0, width + 0.6, footing_depth + 0.3, depth + 0.6, Kit.STONE, {"solid": true}))
	var result := BuildingScene.build(self, parts, {"night": night, "glow": glow or night, "wall_texture": wall_texture,
		"collision": collision, "lamps": lamps, "max_lamps": MAX_LAMPS})
	_glow = result["glow"]
	part_count = result["meshes"]
	regenerated.emit()
	return true


## Switches lamps and window glow without rebuilding (rebuilds when glow is off, so the windows can light up).
## Connected to the town's TownLights.night_changed signal.
func set_night(value: bool) -> void:
	night = value


func _night_changed() -> void:
	if not is_node_ready():
		return
	if not glow:
		_changed()
		return
	for material in _glow:
		material.emission_energy_multiplier = BuildingScene.GLOW_ENERGY if night else 0.0
	for child in get_children():
		if child is OmniLight3D and child.has_meta(BuildingScene.GENERATED_META):
			(child as OmniLight3D).visible = night


func _follow_town_lights() -> void:
	if not follow_town_lights:
		return
	var node: Node = get_parent()
	for i in LIGHT_SEARCH_DEPTH:
		if node == null:
			return
		var lights := node.get_node_or_null(TOWN_LIGHTS)
		if lights != null and lights.has_signal("night_changed"):
			_town_lights = lights
			lights.connect("night_changed", set_night)
			set_night(bool(lights.get("night")))
			return
		node = node.get_parent()


# ---------- recipes ----------

## This building's recipe JSON (class, seed and parameters).
func recipe_json() -> String:
	var cls := Catalog.find(class_id)
	var p := params()
	if not cls.is_empty():
		p["roof"] = Catalog.effective_roof(cls, roof)
	return Catalog.recipe_json(class_id, p, detail_seed)


## Inspector property values for a read recipe ({"classId", "seed", "params"}).
func properties_for(recipe: Dictionary) -> Dictionary:
	var out := {"class_id": recipe["classId"], "detail_seed": recipe["seed"]}
	var p: Dictionary = recipe["params"]
	for property: String in PARAMS:
		var value: Variant = p[PARAMS[property]]
		out[property] = Color(value) if property.ends_with("_color") else value
	return out


## Current values of every recipe property (for undo).
func current_properties() -> Dictionary:
	var out := {"class_id": class_id, "detail_seed": detail_seed}
	for property: String in PARAMS:
		out[property] = get(property)
	return out


## Properties of the standard parameters of the current class (empty for an unknown class).
func class_default_properties() -> Dictionary:
	var cls := Catalog.find(class_id)
	if cls.is_empty():
		return {}
	return properties_for({"classId": class_id, "seed": detail_seed, "params": Catalog.base_params(cls)})


## Applies recipe JSON directly (no undo); returns "" or the reason it was rejected.
func apply_recipe_json(text: String) -> String:
	var recipe := Catalog.read_recipe(text)
	if recipe.has("error"):
		return recipe["error"]
	var values := properties_for(recipe)
	for property: String in values:
		set(property, values[property])
	return ""
