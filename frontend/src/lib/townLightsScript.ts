// Runtime light controller written into exported town scenes (original FrameRonin GDScript).

/** Group that a FrameRonin world's environment.gd joins; the town lights read its time_of_day. */
export const ENVIRONMENT_GROUP = 'frameronin_environment'

/** Node name of the controller under the town root. */
export const TOWN_LIGHTS_NODE = 'TownLights'

/**
 * Switches the town's lamp OmniLights and emissive window glow with the time of day.
 * Lamps live under ../Lights; glow materials are the emissive materials of the town's meshes.
 */
export const TOWN_LIGHTS_GD = `extends Node
## FrameRonin town lights: lamps and window glow are on at night and off by day.
## Follows time_of_day (0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset) of the first node in the
## "${ENVIRONMENT_GROUP}" group, such as the environment.gd of a FrameRonin world.
## Without one, set night in the Inspector or call set_night() from your own day cycle.

signal night_changed(is_night: bool)

const ENVIRONMENT_GROUP := "${ENVIRONMENT_GROUP}"

@export var night := false: set = set_night
@export var follow_environment := true
## Sine of the sun's elevation (-1..1) below which the lamps are lit; 0 is the horizon.
@export_range(-1.0, 1.0) var lit_below := 0.12
@export var glow_energy := 2.5
@export var lights_path := NodePath("../Lights")

var _environment: Node = null
var _glow: Array[StandardMaterial3D] = []


func _ready() -> void:
\t_glow = _find_glow_materials()
\t_apply()


func _process(_delta: float) -> void:
\tif not follow_environment:
\t\treturn
\tif not is_instance_valid(_environment):
\t\t_environment = get_tree().get_first_node_in_group(ENVIRONMENT_GROUP)
\tif _environment == null:
\t\treturn
\tvar time: Variant = _environment.get("time_of_day")
\tif time is float:
\t\tset_night(is_night_at(float(time)))


## True when the sun is low enough at this time of day for the lamps to be lit.
func is_night_at(time_of_day: float) -> bool:
\treturn sin((time_of_day - 0.25) * TAU) < lit_below


func set_night(value: bool) -> void:
\tvar changed := value != night
\tnight = value
\tif is_node_ready():
\t\t_apply()
\tif changed:
\t\tnight_changed.emit(night)


## Lamps that are currently switched on.
func lit_lamps() -> int:
\tvar count := 0
\tvar lights := get_node_or_null(lights_path)
\tif lights == null:
\t\treturn 0
\tfor light in lights.get_children():
\t\tif light is Light3D and (light as Light3D).visible:
\t\t\tcount += 1
\treturn count


func _apply() -> void:
\tvar lights := get_node_or_null(lights_path)
\tif lights != null:
\t\tfor light in lights.get_children():
\t\t\tif light is Light3D:
\t\t\t\t(light as Light3D).visible = night
\tfor material in _glow:
\t\tmaterial.emission_energy_multiplier = glow_energy if night else 0.0


func _find_glow_materials() -> Array[StandardMaterial3D]:
\tvar found: Array[StandardMaterial3D] = []
\tvar town := get_parent()
\tif town == null:
\t\treturn found
\tfor child in town.find_children("*", "MeshInstance3D", true, false):
\t\tvar material := (child as MeshInstance3D).get_active_material(0) as StandardMaterial3D
\t\tif material != null and material.emission_enabled and not found.has(material):
\t\t\tfound.append(material)
\treturn found
`

/** A Godot text-resource string literal (quotes and backslashes escaped; newlines and tabs kept). */
export function godotString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}
