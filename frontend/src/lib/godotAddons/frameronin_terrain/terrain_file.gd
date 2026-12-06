@tool
extends RefCounted
## Reads and writes FrameRonin terrain project files (format frameronin-terrain-1, -2, -3 with painted plants, -4
## with flowers and plant assets, -5 with 17 to 32 material slots), the terrain.project.json that the Terrain Editor
## saves and the Terrain Editor, World Generator and Wuxia Dream export. Everything is validated with the limits of
## the file's own version. Writing replaces the heights and the paint layers (material, tint, wetness, holes, regions
## and plants), keeps every other key (slot textures and plant assets included) and names the lowest format that holds
## the result (format_for), so the web Terrain Editor and older add-on copies keep opening what they can.

## One version ladder, each version holding everything the one before it does (same rules as the web Terrain Editor's
## FORMAT_RULES): 1 heights only; 2 paint layers with up to 16 slots; 3 painted plants; 4 flowers and plant assets;
## 5 up to 32 slots.
const FORMATS: PackedStringArray = ["frameronin-terrain-1", "frameronin-terrain-2", "frameronin-terrain-3", "frameronin-terrain-4", "frameronin-terrain-5"]
## Most material slots of each format in FORMATS (0: no paint layers).
const FORMAT_SLOTS: PackedInt32Array = [0, 16, 16, 16, 32]
## Largest file of each format in FORMATS, in bytes (the web Terrain Editor's MAX_PROJECT_BYTES and
## MAX_WIDE_PROJECT_BYTES): 16 slot textures and the plant assets fit below version 5, 32 slot textures and them in 5.
const FORMAT_BYTES: PackedInt64Array = [100000000, 100000000, 100000000, 100000000, 140000000]
## No file of any format is larger.
const MAX_BYTES := 140000000
const MAX_SIDE := 1025
## World exports scale the map up to 16 times (16384 m wide); the web Terrain Editor opens files up to 4096 m.
const MAX_SPAN := 16384.0
const MAX_RELIEF := 16384.0
const HEIGHT_DECIMALS := 0.000001
## Plant kinds by saved kind index (the web PLANT_KINDS order). Formats before -4 know the first four (no flowers).
const PLANT_KINDS: PackedStringArray = ["conifer", "broadleaf", "shrub", "rock", "flower"]
const VERSION_3_PLANT_KINDS := 4
const MAX_PLANTS := 12000
const MIN_PLANT_SCALE := 0.05
const MAX_PLANT_SCALE := 20.0
const MAX_REGIONS := 64
const MAX_NAME_LENGTH := 48
## Floats per plant in the packed plant list: kind index, u, v (0-1 across the terrain), scale, rotation (radians).
const PLANT_STRIDE := 5


static func _fail(message: String) -> Dictionary:
	return {"error": message}


static func _is_number(value: Variant) -> bool:
	return typeof(value) == TYPE_FLOAT or typeof(value) == TYPE_INT


static func _whole(value: Variant, low: int, high: int) -> int:
	if not _is_number(value) or float(value) != floorf(float(value)) or float(value) < low or float(value) > high:
		return -1
	return int(value)


static func _within(value: Variant, low: float, high: float) -> bool:
	return _is_number(value) and not is_nan(float(value)) and float(value) >= low and float(value) <= high


## Parsed terrain or {"error": message}. Keys: doc, side, span, relief, heights, materials, holes, tint, wetness,
## regions, plants, slot_names, slot_colors.
static func read(path: String) -> Dictionary:
	if path.is_empty():
		return _fail("No terrain data file is set")
	if not FileAccess.file_exists(path):
		return _fail("Terrain data not found: " + path)
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return _fail("Cannot open %s (%s)" % [path, error_string(FileAccess.get_open_error())])
	var size := file.get_length()
	if size > MAX_BYTES:
		return _fail("Terrain data is larger than %d MB: %s" % [MAX_BYTES / 1000000, path])
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		return _fail("Terrain data is not a JSON object: " + path)
	return parse(parsed, size)


## Validates a parsed project dictionary with the limits of its format (same rules as the web Terrain Editor, larger
## grids and spans allowed). `size` is the file size in bytes when known (0 skips the size check).
static func parse(doc: Dictionary, size: int = 0) -> Dictionary:
	var version := FORMATS.find(str(doc.get("format", "")))
	if version < 0:
		return _fail("Not a FrameRonin terrain project (format %s)" % str(doc.get("format", "")))
	if size > FORMAT_BYTES[version]:
		return _fail("Terrain data of format %s is larger than %d MB" % [FORMATS[version], FORMAT_BYTES[version] / 1000000])
	var side := _whole(doc.get("side"), 2, MAX_SIDE)
	var span: Variant = doc.get("span")
	var relief: Variant = doc.get("relief")
	if side < 2 or not _is_number(span) or float(span) < 1.0 or float(span) > MAX_SPAN:
		return _fail("Terrain grid size or span is out of range")
	if not _is_number(relief) or float(relief) < 0.0 or float(relief) > MAX_RELIEF:
		return _fail("Terrain relief is out of range")
	var heights := _heights(doc.get("heights"), side * side)
	if heights.is_empty():
		return _fail("Terrain heights must be %d numbers between 0 and 1" % (side * side))
	var result := {"doc": doc, "side": side, "span": float(span), "relief": float(relief), "heights": heights,
		"materials": PackedByteArray(), "holes": PackedByteArray(), "tint": PackedByteArray(), "wetness": PackedByteArray(),
		"regions": [] as Array[Dictionary], "plants": PackedFloat64Array(), "slot_names": PackedStringArray(),
		"slot_colors": PackedColorArray()}
	if doc.get("paint") == null or FORMAT_SLOTS[version] == 0:
		return result
	var kinds := PLANT_KINDS.size() if version >= 3 else VERSION_3_PLANT_KINDS
	var paint := _paint(doc["paint"], side, FORMAT_SLOTS[version], kinds)
	if paint.has("error"):
		return paint
	result.merge(paint, true)
	return result


static func _heights(value: Variant, count: int) -> PackedFloat32Array:
	if typeof(value) != TYPE_ARRAY or (value as Array).size() != count:
		return PackedFloat32Array()
	var out := PackedFloat32Array()
	out.resize(count)
	var i := 0
	for h in value:
		if not _is_number(h) or is_nan(float(h)) or float(h) < 0.0 or float(h) > 1.0:
			return PackedFloat32Array()
		out[i] = float(h)
		i += 1
	return out


static func _layer(paint: Dictionary, key: String, size: int, max_value: int) -> PackedByteArray:
	var text: Variant = paint.get(key)
	if typeof(text) != TYPE_STRING or (text as String).length() % 4 != 0:
		return PackedByteArray()
	var bytes := Marshalls.base64_to_raw(text)
	if bytes.size() != size:
		return PackedByteArray()
	for b in bytes:
		if b > max_value:
			return PackedByteArray()
	return bytes


static func _slot_color(slot: Variant) -> Variant:
	var color: Variant = (slot as Dictionary).get("color") if typeof(slot) == TYPE_DICTIONARY else null
	if typeof(color) != TYPE_ARRAY or (color as Array).size() != 3:
		return null
	for c in color:
		if _whole(c, 0, 255) < 0:
			return null
	return Color8(int(color[0]), int(color[1]), int(color[2]))


static func _paint(value: Variant, side: int, slot_limit: int, kinds: int) -> Dictionary:
	if typeof(value) != TYPE_DICTIONARY or typeof((value as Dictionary).get("slots")) != TYPE_ARRAY:
		return _fail("Terrain paint layers are invalid")
	var paint: Dictionary = value
	var slots: Array = paint["slots"]
	if slots.is_empty() or slots.size() > slot_limit:
		return _fail("Terrain paint needs 1 to %d material slots" % slot_limit)
	var names := PackedStringArray()
	var colors := PackedColorArray()
	for slot in slots:
		var color: Variant = _slot_color(slot)
		if color == null:
			return _fail("A terrain material slot is invalid")
		names.append(str((slot as Dictionary).get("name", "")).left(MAX_NAME_LENGTH))
		colors.append(color)
	var materials := _layer(paint, "material", side * side, slots.size() - 1)
	var holes := _layer(paint, "holes", side * side, 1)
	var tint := _layer(paint, "tint", side * side * 4, 255)
	var wetness := _layer(paint, "wetness", side * side, 255)
	if materials.is_empty() or holes.is_empty() or tint.is_empty() or wetness.is_empty():
		return _fail("Terrain paint layers do not match the %d x %d grid" % [side, side])
	var regions: Variant = _regions(paint.get("regions", []), side)
	if regions == null:
		return _fail("Terrain regions are invalid")
	var plants: Variant = _plants(paint.get("plants", []), kinds)
	if plants == null:
		return _fail("Terrain plants are invalid")
	return {"materials": materials, "holes": holes, "tint": tint, "wetness": wetness, "regions": regions, "plants": plants,
		"slot_names": names, "slot_colors": colors}


## Named regions (inclusive sample rectangles), or null when one is malformed or two share an id.
static func _regions(value: Variant, side: int) -> Variant:
	if typeof(value) != TYPE_ARRAY or (value as Array).size() > MAX_REGIONS:
		return null
	var out: Array[Dictionary] = []
	var ids := {}
	for region: Variant in value:
		var read_region: Variant = _region(region, side)
		if read_region == null or ids.has((read_region as Dictionary)["id"]):
			return null
		ids[(read_region as Dictionary)["id"]] = true
		out.append(read_region)
	return out


static func _region(value: Variant, side: int) -> Variant:
	if typeof(value) != TYPE_DICTIONARY:
		return null
	var r: Dictionary = value
	var id := str(r.get("id", ""))
	var label: Variant = r.get("name")
	if not is_region_id(id) or typeof(label) != TYPE_STRING or not valid_name(label):
		return null
	var x0 := _whole(r.get("x0"), 0, side - 1)
	var z0 := _whole(r.get("z0"), 0, side - 1)
	var x1 := _whole(r.get("x1"), maxi(0, x0), side - 1)
	var z1 := _whole(r.get("z1"), maxi(0, z0), side - 1)
	if x0 < 0 or z0 < 0 or x1 < 0 or z1 < 0:
		return null
	return {"id": id, "name": label, "x0": x0, "z0": z0, "x1": x1, "z1": z1}


## "r" followed by 1 to 6 digits, like the web editor's region ids.
static func is_region_id(id: String) -> bool:
	if id.length() < 2 or id.length() > 7 or not id.begins_with("r"):
		return false
	for c in id.substr(1):
		if c < "0" or c > "9":
			return false
	return true


## True for a region or slot name the web editor accepts: not blank and at most 48 characters.
static func valid_name(text: String) -> bool:
	return not text.strip_edges().is_empty() and text.length() <= MAX_NAME_LENGTH


## Plants as a flat list (PLANT_STRIDE floats each), or null when one is out of range for the file's format.
static func _plants(value: Variant, kinds: int) -> Variant:
	if typeof(value) != TYPE_ARRAY or (value as Array).size() > MAX_PLANTS:
		return null
	var out := PackedFloat64Array()
	for entry: Variant in value:
		if typeof(entry) != TYPE_ARRAY or (entry as Array).size() != PLANT_STRIDE:
			return null
		var e: Array = entry
		if _whole(e[0], 0, kinds - 1) < 0 or not _within(e[1], 0.0, 1.0) or not _within(e[2], 0.0, 1.0) \
				or not _within(e[3], MIN_PLANT_SCALE, MAX_PLANT_SCALE) or not _within(e[4], -10.0, 10.0):
			return null
		out.append_array(PackedFloat64Array([float(e[0]), float(e[1]), float(e[2]), float(e[3]), float(e[4])]))
	return out


# ---------- writing ----------

## The project dictionary with the state's heights (rounded to 6 decimals) and, when the file has paint layers, its
## material, tint, wetness and hole layers, regions and plants. `state` holds the FrameRoninTerrain fields of the same
## names (heights, materials, tint, wetness, holes, regions, plants); missing ones keep the file's own. The format
## becomes the lowest that holds the result (format_for). The add-on 1.1 form updated(doc, heights, materials) still
## works.
static func updated(doc: Dictionary, fields: Variant, materials_1_1 := PackedByteArray()) -> Dictionary:
	var state: Dictionary = fields if fields is Dictionary else {"heights": fields, "materials": materials_1_1}
	var out := doc.duplicate()
	var heights: PackedFloat32Array = state["heights"]
	var list := []
	list.resize(heights.size())
	for i in heights.size():
		list[i] = snappedf(heights[i], HEIGHT_DECIMALS)
	out["heights"] = list
	var materials: PackedByteArray = state.get("materials", PackedByteArray())
	if typeof(doc.get("paint")) == TYPE_DICTIONARY and not materials.is_empty():
		out["paint"] = _updated_paint(doc["paint"], state)
	out["format"] = format_for(out)
	return out


static func _updated_paint(source: Dictionary, state: Dictionary) -> Dictionary:
	var paint := source.duplicate()
	for key: String in ["materials", "tint", "wetness", "holes"]:
		var bytes: PackedByteArray = state.get(key, PackedByteArray())
		if not bytes.is_empty():
			paint["material" if key == "materials" else key] = Marshalls.raw_to_base64(bytes)
	if state.has("regions"):
		paint["regions"] = regions_json(state["regions"])
	if state.has("plants"):
		paint["plants"] = plants_json(state["plants"])
	return paint


## Regions in the project file form (id, name and the inclusive sample rectangle).
static func regions_json(regions: Array) -> Array:
	var out := []
	for region: Dictionary in regions:
		out.append({"id": region["id"], "name": region["name"], "x0": int(region["x0"]), "z0": int(region["z0"]),
			"x1": int(region["x1"]), "z1": int(region["z1"])})
	return out


## Plants in the project file form: [kind index, u, v, scale, rotation], rounded like the web editor writes them.
static func plants_json(plants: PackedFloat64Array) -> Array:
	var out := []
	for k in range(0, plants.size() - PLANT_STRIDE + 1, PLANT_STRIDE):
		out.append([int(plants[k]), snappedf(clampf(plants[k + 1], 0.0, 1.0), 0.00001), snappedf(clampf(plants[k + 2], 0.0, 1.0), 0.00001),
			snappedf(clampf(plants[k + 3], MIN_PLANT_SCALE, MAX_PLANT_SCALE), 0.001), snappedf(clampf(plants[k + 4], -10.0, 10.0), 0.001)])
	return out


## The lowest format that holds a project dictionary: -5 above 16 slots, -4 with flowers or plant assets, -3 with
## plants, -2 with paint layers, -1 with heights only (the same ladder as the web editor's FORMAT_RULES).
static func format_for(doc: Dictionary) -> String:
	var assets: Variant = doc.get("plantAssets")
	var has_assets := typeof(assets) == TYPE_ARRAY and not (assets as Array).is_empty()
	var paint: Variant = doc.get("paint")
	if typeof(paint) != TYPE_DICTIONARY:
		return FORMATS[3] if has_assets else FORMATS[0]
	var slots: Variant = (paint as Dictionary).get("slots", [])
	if typeof(slots) == TYPE_ARRAY and (slots as Array).size() > FORMAT_SLOTS[3]:
		return FORMATS[4]
	var plants: Variant = (paint as Dictionary).get("plants", [])
	var listed := typeof(plants) == TYPE_ARRAY and not (plants as Array).is_empty()
	if has_assets or (listed and _has_newer_kind(plants)):
		return FORMATS[3]
	return FORMATS[2] if listed else FORMATS[1]


static func _has_newer_kind(plants: Array) -> bool:
	for entry: Variant in plants:
		if typeof(entry) == TYPE_ARRAY and not (entry as Array).is_empty() and float((entry as Array)[0]) >= VERSION_3_PLANT_KINDS:
			return true
	return false


## Writes the project to `path` through a temporary file, so a failed write never truncates the original. Refuses a
## file larger than its format allows (ERR_FILE_CANT_WRITE), like the web editor's "Project too large".
static func write(path: String, doc: Dictionary) -> Error:
	var text := JSON.stringify(doc, "", false)
	var version := FORMATS.find(str(doc.get("format", "")))
	if version < 0 or text.to_utf8_buffer().size() > FORMAT_BYTES[version]:
		return ERR_FILE_CANT_WRITE
	var temp := path + ".tmp"
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(text)
	file.close()
	var target := ProjectSettings.globalize_path(path)
	var error := DirAccess.rename_absolute(ProjectSettings.globalize_path(temp), target)
	if error != OK:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(temp))
	return error
