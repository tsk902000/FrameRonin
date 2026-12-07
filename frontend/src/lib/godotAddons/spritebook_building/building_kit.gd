@tool
extends RefCounted
## Part kit of the SpriteBook Building add-on. A part is a Dictionary describing one primitive in building space:
## name, shape ("box", "prism", "cylinder", "dome" or "mesh"), centre x/y/z, size w/h/d, Euler rotation rx/ry/rz
## (Godot's YXZ order, radians), color ("#rrggbb"), and optional solid, role ("wall" or "glow"), segments, top
## (cylinder top/bottom radius ratio), apex (prism ridge position 0-1), mesh and eaves ("straight" or "curved").
## The numbers follow the SpriteBook Building Generator, so a building rebuilt here matches its web export.

const STONE := "#9b968b"
const DARK := "#2b2420"
const GLASS := "#e9c97f"
const PAPER := "#f0deb0"
const LANTERN := "#d6452f"
const GOLD := "#c9a13b"
const STEP := "#b3ada1"


## Seeded random numbers in [0, 1), the same sequence as the web generator (mulberry32).
class Mulberry:
	const MASK := 0xFFFFFFFF
	var _state := 0

	func _init(seed_value: int) -> void:
		_state = seed_value & MASK

	static func _imul(a: int, b: int) -> int:
		var low := (a & 0xFFFF) * b
		var high := (((a >> 16) & 0xFFFF) * b) & 0xFFFF
		return (low + (high << 16)) & MASK

	func next() -> float:
		_state = (_state + 0x6D2B79F5) & MASK
		var t := _imul(_state ^ (_state >> 15), _state | 1)
		t = t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & MASK)
		return float((t ^ (t >> 14)) & MASK) / 4294967296.0


## JavaScript's Math.round (halves round up), used wherever the web generator rounds.
static func js_round(value: float) -> float:
	return floorf(value + 0.5)


static func hypot2(a: float, b: float) -> float:
	return sqrt(a * a + b * b)


## A hex colour lightened (amount > 0) or darkened (amount < 0).
static func shade(hex: String, amount: float) -> String:
	var n := hex.substr(1).hex_to_int()
	var out := "#"
	for c: int in [n >> 16, (n >> 8) & 255, n & 255]:
		var v := float(c) * (1.0 + amount) if amount < 0.0 else float(c) + (255.0 - c) * amount
		out += "%02x" % int(js_round(maxf(0.0, minf(255.0, v))))
	return out


static func box(name: String, x: float, y: float, z: float, w: float, h: float, d: float, color: String, extra := {}) -> Dictionary:
	var part := {"name": name, "x": x, "y": y, "z": z, "w": w, "h": h, "d": d, "color": color}
	part.merge(extra, true)
	return part


## A part of another shape; `extra` adds rotation, segments, top, apex, role or solid.
static func shaped(shape: String, name: String, x: float, y: float, z: float, w: float, h: float, d: float, color: String, extra := {}) -> Dictionary:
	var part := {"name": name, "shape": shape, "x": x, "y": y, "z": z, "w": w, "h": h, "d": d, "color": color}
	part.merge(extra, true)
	return part


## Box whose local z runs from a to b ([x, y, z] arrays); `width` is horizontal across, `thickness` the remaining axis.
static func beam(name: String, a: Array, b: Array, width: float, thickness: float, color: String, extra := {}) -> Dictionary:
	var vx: float = b[0] - a[0]
	var vy: float = b[1] - a[1]
	var vz: float = b[2] - a[2]
	var part := {"name": name, "x": (a[0] + b[0]) / 2.0, "y": (a[1] + b[1]) / 2.0, "z": (a[2] + b[2]) / 2.0,
		"w": width, "h": thickness, "d": sqrt(vx * vx + vy * vy + vz * vz), "color": color,
		"ry": atan2(vx, vz), "rx": -atan2(vy, hypot2(vx, vz))}
	part.merge(extra, true)
	return part


static func column(name: String, x: float, z: float, y0: float, height: float, diameter: float, color: String, extra := {}) -> Dictionary:
	var part := {"name": name, "shape": "cylinder", "x": x, "y": y0 + height / 2.0, "z": z, "w": diameter, "h": height,
		"d": diameter, "color": color, "segments": 8}
	part.merge(extra, true)
	return part


## Parts turned about the vertical axis (valid because the YXZ order applies yaw last).
static func rotate_y(parts: Array, radians: float) -> Array:
	var c := cos(radians)
	var s := sin(radians)
	var out := []
	for p: Dictionary in parts:
		var q := p.duplicate()
		q["x"] = c * p["x"] + s * p["z"]
		q["z"] = -s * p["x"] + c * p["z"]
		q["ry"] = float(p.get("ry", 0.0)) + radians
		out.append(q)
	return out


static func translate(parts: Array, dx: float, dy: float, dz: float, prefix := "") -> Array:
	var out := []
	for p: Dictionary in parts:
		var q := p.duplicate()
		q["name"] = prefix + str(p["name"])
		q["x"] = p["x"] + dx
		q["y"] = p["y"] + dy
		q["z"] = p["z"] + dz
		out.append(q)
	return out


## Posts and two rails from a to b ([x, z] arrays) at ground height y.
static func railing(name: String, a: Array, b: Array, y: float, height: float, color: String, spacing := 1.2) -> Array:
	var length := hypot2(b[0] - a[0], b[1] - a[1])
	var posts := maxi(1, int(js_round(length / spacing)))
	var parts := []
	for i in posts + 1:
		var t := float(i) / posts
		parts.append(box("%sPost%d" % [name, i], a[0] + (b[0] - a[0]) * t, y + height / 2.0, a[1] + (b[1] - a[1]) * t, 0.12, height, 0.12, color))
	for k in 2:
		var level := height - 0.05 if k == 0 else height * 0.45
		parts.append(beam("%sRail%d" % [name, k], [a[0], y + level, a[1]], [b[0], y + level, b[1]], 0.08, 0.08, color))
	return parts


static func lantern(name: String, x: float, y: float, z: float, color := LANTERN) -> Array:
	return [
		box(name + "Cord", x, y + 0.45, z, 0.04, 0.3, 0.04, DARK),
		shaped("cylinder", name, x, y, z, 0.42, 0.55, 0.42, color, {"segments": 8, "role": "glow"}),
	]


## Ornament scale for a roof of the given span: small roofs get smaller eave tips and ridge ends.
static func ornament_scale(span: float) -> float:
	return maxf(0.35, minf(1.0, span / 6.0))


## Upturned corner pieces at the given outer eave corners ([x, z] arrays).
static func flying_corners(prefix: String, corners: Array, y: float, curve: float, color: String, scale := 1.0) -> Array:
	if curve <= 0.0:
		return []
	var length := (0.35 + curve * 0.45) * scale
	var inner := 0.55 * scale
	var thick := sqrt(scale)
	var parts := []
	for i in corners.size():
		var x: float = corners[i][0]
		var z: float = corners[i][1]
		var r := hypot2(x, z)
		r = r if r != 0.0 else 1.0
		var ux := x / r
		var uz := z / r
		parts.append(beam("%sFlyingEave%d" % [prefix, i], [x - ux * inner, y - 0.05, z - uz * inner],
			[x + ux * length, y + (length + inner) * (0.22 + curve * 0.38), z + uz * length], 0.3 * thick, 0.14 * thick, color))
	return parts


## Shallow eave skirt around a w x d rectangle at height y; sides "all" or "frontBack".
static func eave_skirt(prefix: String, w: float, d: float, y: float, flare: float, color: String, sides := "all") -> Array:
	var drop := flare * 0.32
	var across := 2.0 * flare if sides == "all" else 0.0
	var parts := [
		beam(prefix + "EaveFront", [0.0, y, d / 2.0 - 0.05], [0.0, y - drop, d / 2.0 + flare], w + across, 0.12, color),
		beam(prefix + "EaveBack", [0.0, y, -d / 2.0 + 0.05], [0.0, y - drop, -d / 2.0 - flare], w + across, 0.12, color),
	]
	if sides == "all":
		parts.append(beam(prefix + "EaveRight", [w / 2.0 - 0.05, y, 0.0], [w / 2.0 + flare, y - drop, 0.0], d + across, 0.12, color))
		parts.append(beam(prefix + "EaveLeft", [-w / 2.0 + 0.05, y, 0.0], [-w / 2.0 - flare, y - drop, 0.0], d + across, 0.12, color))
	return parts


static func rectangle(w: float, d: float) -> Array:
	return [[w / 2.0, d / 2.0], [-w / 2.0, d / 2.0], [-w / 2.0, -d / 2.0], [w / 2.0, -d / 2.0]]


## Marks primitive eave pieces as the straight eave set.
static func straight(parts: Array) -> Array:
	var out := []
	for p: Dictionary in parts:
		var q := p.duplicate()
		q["eaves"] = "straight"
		out.append(q)
	return out


## Every ordinary part plus one eave set (curved or straight).
static func parts_for(parts: Array, curved: bool) -> Array:
	var keep := "curved" if curved else "straight"
	return parts.filter(func(p: Dictionary) -> bool: return not p.has("eaves") or p["eaves"] == keep)


static var _unsafe := RegEx.create_from_string("[^A-Za-z0-9_]")


## Unique part names within one building (Godot needs unique sibling names): Name, Name_2, Name_3...
static func unique_names(parts: Array) -> Array:
	var seen := {}
	var out := []
	for p: Dictionary in parts:
		var base := _unsafe.sub(str(p["name"]), "_", true)
		base = base if not base.is_empty() else "Part"
		var count: int = seen.get(base, 0) + 1
		seen[base] = count
		var q := p.duplicate()
		q["name"] = base if count == 1 else "%s_%d" % [base, count]
		out.append(q)
	return out
