@tool
extends RefCounted
## Finds FrameRonin NPC library entries (npc.json files with schema "frameronin-npc/1" or "/2") under a folder and checks
## what the dock needs: the id, display name, role, the preview frame of sprite.png and the exported scenes
## <id>.2d.tscn and <id>.3d.tscn in the same folder. Problems are collected per entry instead of failing the scan.

## Version 2 adds optional directional clips and emotes; the fields the dock reads are the same in both.
const SCHEMAS: PackedStringArray = ["frameronin-npc/1", "frameronin-npc/2"]
const ROLES: PackedStringArray = ["player", "enemy", "party", "merchant", "talker"]
const PREVIEW_CLIPS: PackedStringArray = ["idle", "walk"]
const MAX_JSON_BYTES := 2000000
const MAX_SPRITE_BYTES := 64000000
const MAX_DEPTH := 6
const MAX_ENTRIES := 1000
const MAX_TEXT := 80

static var _id_pattern := RegEx.create_from_string("^[a-z0-9][a-z0-9_-]{0,63}$")
static var _texture_pattern := RegEx.create_from_string("^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\\.png$")


## Every entry under `root` (depth-limited), sorted by display name.
static func scan(root: String) -> Array[Dictionary]:
	var found: Array[Dictionary] = []
	if root.is_empty() or not DirAccess.dir_exists_absolute(root):
		return found
	_walk(root if root == "res://" else root.trim_suffix("/"), 0, found)
	found.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return str(a["name"]).naturalnocasecmp_to(str(b["name"])) < 0)
	return found


static func _walk(dir: String, depth: int, found: Array[Dictionary]) -> void:
	if depth > MAX_DEPTH or found.size() >= MAX_ENTRIES:
		return
	if FileAccess.file_exists(dir.path_join("npc.json")):
		found.append(read_entry(dir))
	var access := DirAccess.open(dir)
	if access == null:
		return
	for sub in access.get_directories():
		if not sub.begins_with(".") and not (dir == "res://" and sub == "addons"):
			_walk(dir.path_join(sub), depth + 1, found)


static func _issue(entry: Dictionary, message: String) -> Dictionary:
	(entry["issues"] as PackedStringArray).append(message)
	return entry


## One entry from a folder holding npc.json; "issues" lists what is wrong (an entry without scenes cannot be placed).
static func read_entry(folder: String) -> Dictionary:
	var entry := {"folder": folder, "id": folder.get_file(), "name": folder.get_file(), "role": "", "tags": PackedStringArray(),
		"sprite": "", "frame": Rect2i(), "scene_2d": "", "scene_3d": "", "issues": PackedStringArray()}
	var file := FileAccess.open(folder.path_join("npc.json"), FileAccess.READ)
	if file == null or file.get_length() > MAX_JSON_BYTES:
		return _issue(entry, "npc.json cannot be read")
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY or not SCHEMAS.has(str((parsed as Dictionary).get("schema", ""))):
		return _issue(entry, "Not a frameronin-npc entry")
	var npc: Dictionary = parsed
	var id := str(npc.get("id", ""))
	if _id_pattern.search(id) == null:
		return _issue(entry, "Invalid NPC id")
	entry["id"] = id
	_read_meta(entry, npc)
	_read_sprite(entry, npc, folder)
	for dimension in ["2d", "3d"]:
		var scene := folder.path_join("%s.%s.tscn" % [id, dimension])
		if FileAccess.file_exists(scene):
			entry["scene_" + dimension] = scene
	if str(entry["scene_2d"]).is_empty() and str(entry["scene_3d"]).is_empty():
		_issue(entry, "No exported scene: export this NPC to Godot from FrameRonin")
	return entry


static func _read_meta(entry: Dictionary, npc: Dictionary) -> void:
	var meta: Variant = npc.get("meta")
	if typeof(meta) == TYPE_DICTIONARY:
		var display := str((meta as Dictionary).get("displayName", "")).strip_edges()
		if not display.is_empty():
			entry["name"] = display.left(MAX_TEXT)
		var tags: Variant = (meta as Dictionary).get("tags")
		if typeof(tags) == TYPE_ARRAY:
			for tag in (tags as Array).slice(0, 16):
				(entry["tags"] as PackedStringArray).append(str(tag).left(MAX_TEXT))
	var gameplay: Variant = npc.get("gameplay")
	var role := str((gameplay as Dictionary).get("role", "")) if typeof(gameplay) == TYPE_DICTIONARY else ""
	entry["role"] = role if ROLES.has(role) else ""


static func _read_sprite(entry: Dictionary, npc: Dictionary, folder: String) -> void:
	var textures: Variant = npc.get("textures")
	var file_name := str((textures as Dictionary).get("sprite", "")) if typeof(textures) == TYPE_DICTIONARY else ""
	if _texture_pattern.search(file_name) == null or not FileAccess.file_exists(folder.path_join(file_name)):
		_issue(entry, "Sprite sheet missing")
		return
	entry["sprite"] = folder.path_join(file_name)
	entry["frame"] = preview_frame(npc)


## First frame of the idle clip (through clipMap), else walk, else the first clip; empty when none is valid.
static func preview_frame(npc: Dictionary) -> Rect2i:
	var clips: Variant = npc.get("clips")
	if typeof(clips) != TYPE_DICTIONARY or (clips as Dictionary).is_empty():
		return Rect2i()
	var clip_map: Variant = npc.get("clipMap")
	var names: Array = []
	for wanted in PREVIEW_CLIPS:
		var mapped: Variant = (clip_map as Dictionary).get(wanted) if typeof(clip_map) == TYPE_DICTIONARY else null
		names.append(mapped if mapped != null else wanted)
	names.append((clips as Dictionary).keys()[0])
	for clip_name: Variant in names:
		var clip: Variant = (clips as Dictionary).get(clip_name)
		if typeof(clip) != TYPE_DICTIONARY or typeof((clip as Dictionary).get("frames")) != TYPE_ARRAY:
			continue
		var frames: Array = clip["frames"]
		if not frames.is_empty() and typeof(frames[0]) == TYPE_DICTIONARY:
			var frame: Dictionary = frames[0]
			return Rect2i(int(frame.get("x", 0)), int(frame.get("y", 0)), int(frame.get("w", 0)), int(frame.get("h", 0)))
	return Rect2i()


## Thumbnail of the preview frame, scaled with nearest filtering to fit `size` pixels; null when unreadable.
static func thumbnail(entry: Dictionary, size := 56) -> Texture2D:
	var path: String = entry["sprite"]
	var file := FileAccess.open(path, FileAccess.READ) if not path.is_empty() else null
	if file == null or file.get_length() > MAX_SPRITE_BYTES:
		return null
	var image := Image.new()
	if image.load_png_from_buffer(file.get_buffer(file.get_length())) != OK or image.is_empty():
		return null
	var frame: Rect2i = entry["frame"]
	if frame.has_area() and Rect2i(Vector2i.ZERO, image.get_size()).encloses(frame):
		image = image.get_region(frame)
	var scale := minf(float(size) / image.get_width(), float(size) / image.get_height())
	image.resize(maxi(1, roundi(image.get_width() * scale)), maxi(1, roundi(image.get_height() * scale)), Image.INTERPOLATE_NEAREST)
	return ImageTexture.create_from_image(image)


## Scene to place: dimension "2d" or "3d", or "auto" to follow the edited scene (Node3D root takes 3D, Node2D or
## Control takes 2D, no scene takes whichever exists). Empty when the NPC has no such scene.
static func scene_for(entry: Dictionary, dimension: String, edited_root: Node) -> String:
	var wanted := dimension
	if wanted == "auto":
		wanted = "3d" if edited_root is Node3D else "2d" if (edited_root is Node2D or edited_root is Control) else ""
	if wanted.is_empty():
		return entry["scene_3d"] if not str(entry["scene_3d"]).is_empty() else entry["scene_2d"]
	return entry.get("scene_" + wanted, "")


## True when the entry matches the search text (name, id or tag) and the role filter ("" = any).
static func matches(entry: Dictionary, query: String, role: String) -> bool:
	if not role.is_empty() and entry["role"] != role:
		return false
	var q := query.strip_edges().to_lower()
	if q.is_empty():
		return true
	if str(entry["name"]).to_lower().contains(q) or str(entry["id"]).contains(q):
		return true
	for tag: String in entry["tags"]:
		if tag.to_lower().contains(q):
			return true
	return false
