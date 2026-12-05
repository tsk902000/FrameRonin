@tool
extends RefCounted
## Reads and writes FrameRonin terrain project files (format frameronin-terrain-1, -2, -3 with painted plants, -4
## with flowers and plant assets, -5 with 17 to 32 material slots), the terrain.project.json that the Terrain Editor
## saves and the Terrain Editor, World Generator and Wuxia Dream export. Everything is validated with the limits of
## the file's own version; writing keeps every other key of the file (plants and plant assets included), so the web
## Terrain Editor can open it again with "Load project".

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


static func _fail(message: String) -> Dictionary:
	return {"error": message}


static func _is_number(value: Variant) -> bool:
	return typeof(value) == TYPE_FLOAT or typeof(value) == TYPE_INT


static func _whole(value: Variant, low: int, high: int) -> int:
	if not _is_number(value) or float(value) != floorf(float(value)) or float(value) < low or float(value) > high:
		return -1
	return int(value)


## Parsed terrain or {"error": message}. Keys: doc, side, span, relief, heights, materials, holes, slot_names, slot_colors.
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
		"materials": PackedByteArray(), "holes": PackedByteArray(), "slot_names": PackedStringArray(), "slot_colors": PackedColorArray()}
	if doc.get("paint") == null or FORMAT_SLOTS[version] == 0:
		return result
	var paint := _paint(doc["paint"], side, FORMAT_SLOTS[version])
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


static func _paint(value: Variant, side: int, slot_limit: int) -> Dictionary:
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
		names.append(str((slot as Dictionary).get("name", "")).left(48))
		colors.append(color)
	var materials := _layer(paint, "material", side * side, slots.size() - 1)
	var holes := _layer(paint, "holes", side * side, 1)
	if materials.is_empty() or holes.is_empty():
		return _fail("Terrain paint layers do not match the %d x %d grid" % [side, side])
	return {"materials": materials, "holes": holes, "slot_names": names, "slot_colors": colors}


## The project dictionary with new heights (rounded to 6 decimals) and, when painted, a new material layer.
static func updated(doc: Dictionary, heights: PackedFloat32Array, materials: PackedByteArray) -> Dictionary:
	var out := doc.duplicate()
	var list := []
	list.resize(heights.size())
	for i in heights.size():
		list[i] = snappedf(heights[i], HEIGHT_DECIMALS)
	out["heights"] = list
	if typeof(doc.get("paint")) == TYPE_DICTIONARY and not materials.is_empty():
		var paint: Dictionary = (doc["paint"] as Dictionary).duplicate()
		paint["material"] = Marshalls.raw_to_base64(materials)
		out["paint"] = paint
	return out


## Writes the project to `path` through a temporary file, so a failed write never truncates the original.
static func write(path: String, doc: Dictionary) -> Error:
	var temp := path + ".tmp"
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(JSON.stringify(doc, "", false))
	file.close()
	var target := ProjectSettings.globalize_path(path)
	var error := DirAccess.rename_absolute(ProjectSettings.globalize_path(temp), target)
	if error != OK:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(temp))
	return error
