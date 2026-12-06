@tool
extends RefCounted
## Painted plants of a FrameRonin terrain: the plant brush (the web Terrain Editor's paintPlants) and the tints the
## exports give new plants. Plants are a flat list, PLANT_STRIDE floats each: kind index (conifer, broadleaf, shrub,
## rock, flower), u and v (0-1 across the terrain), size factor and yaw in radians. Every function returns a new list
## and leaves its input as it is. terrain_vegetation.gd shows the list on the exported Vegetation node.

const TerrainFile := preload("terrain_file.gd")
const PLANT_STRIDE := 5
const KIND_BRUSHES: PackedStringArray = ["mixed", "conifer", "broadleaf", "shrub", "rock", "flower"]
const MIN_DENSITY := 0.2
const MAX_DENSITY := 20.0
## Woodland mix of the "mixed" brush: share of broadleaf, conifer, shrub and rock (kind indices 1, 0, 2, 3).
const MIX_KINDS: PackedInt32Array = [1, 0, 2, 3]
const MIX_SHARES: PackedFloat32Array = [0.38, 0.3, 0.22, 0.1]
## Size factor range of each kind (the web VEGETATION_SCALE).
const SCALE_RANGE: Array[Vector2] = [Vector2(0.8, 1.4), Vector2(0.8, 1.3), Vector2(0.6, 1.1), Vector2(0.5, 1.4), Vector2(0.6, 1.2)]
const KIND_COLORS: Array[Color] = [Color(0.17, 0.33, 0.2), Color(0.3, 0.48, 0.22), Color(0.42, 0.5, 0.25), Color(0.5, 0.48, 0.45), Color(0.86, 0.42, 0.58)]
const FLOWER_COLORS: Array[Color] = [Color(0.86, 0.42, 0.58), Color(0.95, 0.82, 0.3), Color(0.92, 0.92, 0.88), Color(0.6, 0.45, 0.85)]
const TRUNK_TINT := Color(0.33, 0.24, 0.17)


static func kind_index(kind: String) -> int:
	return TerrainFile.PLANT_KINDS.find(kind)


## Plants in a list (PLANT_STRIDE floats each).
static func plant_count(plants: PackedFloat64Array) -> int:
	return floori(plants.size() / float(PLANT_STRIDE))


static func _pick_kind(kind: String, roll: float) -> int:
	if kind != "mixed":
		return kind_index(kind)
	var total := 0.0
	for k in MIX_KINDS.size():
		total += MIX_SHARES[k]
		if roll < total:
			return MIX_KINDS[k]
	return 1


## One painting dab at grid point (cx, cz), radius in cells: new plants are appended until the brush area holds about
## `density` plants per 100 m2 (repeated dabs settle instead of piling up), keeping out of holes.
static func paint(plants: PackedFloat64Array, grid: Dictionary, cx: float, cz: float, radius: float, kind: String,
		density: float, rng: RandomNumberGenerator) -> PackedFloat64Array:
	var side: int = grid["side"]
	var step: float = grid["span"] / (side - 1)
	var settle := clampf(density, MIN_DENSITY, MAX_DENSITY)
	var spacing := sqrt(100.0 / settle) / step
	var near := _near(plants, side, cx, cz, radius + spacing)
	var out := plants.duplicate()
	var attempts := mini(400, ceili(PI * radius * radius * step * step * settle / 100.0) * 3)
	var holes: PackedByteArray = grid.get("holes", PackedByteArray())
	for k in attempts:
		if plant_count(out) >= TerrainFile.MAX_PLANTS:
			break
		var angle := rng.randf() * TAU
		var distance := sqrt(rng.randf()) * radius
		var at := Vector2(cx + cos(angle) * distance, cz + sin(angle) * distance)
		if at.x < 0.0 or at.y < 0.0 or at.x > side - 1 or at.y > side - 1:
			continue
		if holes.size() == side * side and holes[roundi(at.y) * side + roundi(at.x)] != 0:
			continue
		if _crowded(near, at, spacing * 0.8):
			continue
		var index := _pick_kind(kind, rng.randf())
		var size: Vector2 = SCALE_RANGE[index]
		out.append_array(PackedFloat64Array([index, at.x / (side - 1), at.y / (side - 1), size.x + (size.y - size.x) * rng.randf(), rng.randf() * TAU]))
		near.append(at)
	return out


## Splits the list at an erasing dab: [kept, removed]. The brush kind goes ("mixed" erases every kind).
static func erase(plants: PackedFloat64Array, side: int, cx: float, cz: float, radius: float, kind: String) -> Array[PackedFloat64Array]:
	var only := kind_index(kind)
	var centre := Vector2(cx, cz)
	return _split(plants, func(k: int) -> bool:
		var at := Vector2(plants[k + 1], plants[k + 2]) * (side - 1)
		return at.distance_to(centre) <= radius and (kind == "mixed" or int(plants[k]) == only))


## Splits the list into the plants standing outside holes and those on a cut sample: [kept, removed].
static func out_of_holes(plants: PackedFloat64Array, side: int, holes: PackedByteArray, area: Rect2i) -> Array[PackedFloat64Array]:
	return _split(plants, func(k: int) -> bool:
		var at := Vector2i(roundi(plants[k + 1] * (side - 1)), roundi(plants[k + 2] * (side - 1)))
		return area.has_point(at) and holes[at.y * side + at.x] != 0)


## [kept, removed] by a test on each plant's offset in the list.
static func _split(plants: PackedFloat64Array, removes: Callable) -> Array[PackedFloat64Array]:
	var kept := PackedFloat64Array()
	var removed := PackedFloat64Array()
	kept.resize(plants.size())
	var n := 0
	for k in range(0, plants.size(), PLANT_STRIDE):
		if removes.call(k):
			removed.append_array(plants.slice(k, k + PLANT_STRIDE))
			continue
		for v in PLANT_STRIDE:
			kept[n + v] = plants[k + v]
		n += PLANT_STRIDE
	kept.resize(n)
	return [kept, removed]


static func _near(plants: PackedFloat64Array, side: int, cx: float, cz: float, reach: float) -> PackedVector2Array:
	var out := PackedVector2Array()
	for k in range(0, plants.size(), PLANT_STRIDE):
		var at := Vector2(plants[k + 1], plants[k + 2]) * (side - 1)
		if at.distance_to(Vector2(cx, cz)) <= reach:
			out.append(at)
	return out


static func _crowded(near: PackedVector2Array, at: Vector2, gap: float) -> bool:
	for other in near:
		if other.distance_to(at) < gap:
			return true
	return false


## Plants per kind index (5 counts).
static func count(plants: PackedFloat64Array) -> PackedInt32Array:
	var out := PackedInt32Array([0, 0, 0, 0, 0])
	for k in range(0, plants.size(), PLANT_STRIDE):
		out[int(plants[k])] += 1
	return out


# ---------- export tints ----------

## 32-bit multiply keeping the low 32 bits (JavaScript Math.imul on unsigned values).
static func _imul(a: int, b: int) -> int:
	return ((a & 0xFFFF) * b + ((((a >> 16) & 0xFFFF) * b) & 0xFFFF) * 65536) & 0xFFFFFFFF


## Deterministic 0-1 value per plant index (the web terrainPlants variation), so tints match a web export.
static func variation(index: int) -> float:
	var n := _imul(index + 1, 2654435761)
	n = _imul(n ^ (n >> 15), 2246822519)
	return float(n ^ (n >> 13)) / 4294967295.0


static func plant_tint(kind: int, index: int) -> Color:
	var v := variation(index)
	if kind == 4:
		var base: Color = FLOWER_COLORS[mini(FLOWER_COLORS.size() - 1, floori(v * FLOWER_COLORS.size()))]
		var shade := 0.9 + fmod(v * FLOWER_COLORS.size(), 1.0) * 0.2
		return Color(minf(1.0, base.r * shade), minf(1.0, base.g * shade), minf(1.0, base.b * shade))
	var tone := 0.85 + v * 0.3
	var c: Color = KIND_COLORS[kind]
	return Color(minf(1.0, c.r * tone), minf(1.0, c.g * tone), minf(1.0, c.b * tone))


# ---------- the vegetation node ----------

## The vegetation node of a terrain: `path` when set, else a "Vegetation" child of the terrain or of its parent.
static func find_vegetation(terrain: Node, path: NodePath) -> Node3D:
	if not path.is_empty():
		return terrain.get_node_or_null(path) as Node3D
	var own := terrain.get_node_or_null("Vegetation") as Node3D
	if own != null or terrain.get_parent() == null:
		return own
	return terrain.get_parent().get_node_or_null("Vegetation") as Node3D


## True when a part node draws an imported asset (GLB mesh or sprite), which stands on its origin and has no trunk.
static func is_asset_node(node: MultiMeshInstance3D) -> bool:
	return node.has_meta("asset") or node.multimesh.mesh is QuadMesh
