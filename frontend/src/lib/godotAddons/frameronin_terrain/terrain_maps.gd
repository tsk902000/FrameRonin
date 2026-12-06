@tool
extends RefCounted
## Splat material maps of an edited FrameRonin terrain: the control maps (control.png, control2.png, ... or the one
## control_array.png Texture2DArray strip above 16 slots), and the tint.png and wetness.png maps when the exported
## splat shader reads them. Edits show through a copy of the material (live) and save() rewrites the PNG files the
## material imports, so the editor reimports them.

const TerrainBrush := preload("terrain_brush.gd")
const TerrainPaint := preload("terrain_paint.gd")

var live: ShaderMaterial
var _control_maps: Array[PackedByteArray] = []
var _control_textures: Array[ImageTexture] = []
var _control_array: Texture2DArray
var _layer_textures := {}
## The tint and wetness map images shown, updated in place by later dabs.
var _layer_images := {}
## Maps with unsaved changes: "controls", "tint", "wetness".
var _dirty := {}


func reset() -> void:
	live = null
	_control_maps = []
	_control_textures = []
	_control_array = null
	_layer_textures = {}
	_layer_images = {}
	_dirty = {}


func is_dirty() -> bool:
	return not _dirty.is_empty()


## True when the splat material reads its control maps from one Texture2DArray (exports with more than 16 slots).
static func uses_control_array(material: Material) -> bool:
	return material is ShaderMaterial and (material as ShaderMaterial).get_shader_parameter("control_maps") is TextureLayered


## True when the material's shader declares `uniform` (tint_map, wetness_map, ...).
static func has_uniform(material: Material, uniform: String) -> bool:
	if not material is ShaderMaterial or (material as ShaderMaterial).shader == null:
		return false
	for entry: Dictionary in (material as ShaderMaterial).shader.get_shader_uniform_list():
		if entry.get("name") == uniform:
			return true
	return false


## Paths of the control maps the splat material reads (control.png, control2.png, ... or the one control_array.png).
static func control_map_paths(material: Material, data_path: String, slot_count: int) -> PackedStringArray:
	var paths := PackedStringArray()
	if uses_control_array(material):
		var array := (material as ShaderMaterial).get_shader_parameter("control_maps") as Resource
		paths.append(array.resource_path if array.resource_path.begins_with("res://") else data_path.get_base_dir().path_join("control_array.png"))
		return paths
	for k in ceili(slot_count / 4.0):
		paths.append(_texture_path(material, "control_map_%d" % k, data_path, "control.png" if k == 0 else "control%d.png" % (k + 1)))
	return paths


## The file a shader texture parameter imports, or `fallback` beside the terrain data.
static func _texture_path(material: Material, parameter: String, data_path: String, fallback: String) -> String:
	var texture: Variant = (material as ShaderMaterial).get_shader_parameter(parameter) if material is ShaderMaterial else null
	if texture is Resource and (texture as Resource).resource_path.begins_with("res://"):
		return (texture as Resource).resource_path
	return data_path.get_base_dir().path_join(fallback)


func _live(material: Material) -> ShaderMaterial:
	if live == null and material is ShaderMaterial:
		live = (material as ShaderMaterial).duplicate() as ShaderMaterial
	return live


## Recomputes the control maps around `area` and shows them through the live material.
func update_controls(material: Material, materials: PackedByteArray, side: int, slot_count: int, area: Rect2i) -> void:
	_control_maps = TerrainBrush.control_maps(_control_maps, materials, side, slot_count, area)
	_dirty["controls"] = true
	var target := _live(material)
	var images: Array[Image] = []
	for k in _control_maps.size():
		images.append(Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k]))
	if uses_control_array(material):
		if _control_array == null or _control_array.get_layers() != images.size():
			_control_array = Texture2DArray.new()
			_control_array.create_from_images(images)
		else:
			for k in images.size():
				_control_array.update_layer(images[k], k)
		if target != null:
			target.set_shader_parameter("control_maps", _control_array)
		return
	for k in images.size():
		if k < _control_textures.size():
			_control_textures[k].update(images[k])
		else:
			_control_textures.append(ImageTexture.create_from_image(images[k]))
		if target != null:
			target.set_shader_parameter("control_map_%d" % k, _control_textures[k])


static func _layer_image(key: String, bytes: PackedByteArray, side: int) -> Image:
	return _area_image(key, bytes, side, Rect2i(0, 0, side, side))


## The map pixels of `rect` (tint bled like the export writes it, wetness as grey).
static func _area_image(key: String, bytes: PackedByteArray, side: int, rect: Rect2i) -> Image:
	if key == "tint":
		return Image.create_from_data(rect.size.x, rect.size.y, false, Image.FORMAT_RGBA8, TerrainPaint.bleed_area(bytes, side, rect))
	var grey := PackedByteArray()
	grey.resize(rect.size.x * rect.size.y)
	for z in rect.size.y:
		for x in rect.size.x:
			grey[z * rect.size.x + x] = bytes[(rect.position.y + z) * side + rect.position.x + x]
	return Image.create_from_data(rect.size.x, rect.size.y, false, Image.FORMAT_L8, grey)


## Shows a changed tint or wetness layer ("tint" or "wetness") when the splat shader reads that map. Only `area`
## (grid samples; empty for all) is recomputed; the tint's bleed reaches one sample further.
func update_layer(material: Material, key: String, bytes: PackedByteArray, side: int, area := Rect2i()) -> void:
	if not has_uniform(material, key + "_map") or bytes.is_empty():
		return
	_dirty[key] = true
	var whole := Rect2i(0, 0, side, side)
	var rect := area.grow(1).intersection(whole) if area.has_area() else whole
	var image: Image = _layer_images.get(key)
	if image == null or rect == whole:
		image = _layer_image(key, bytes, side)
		_layer_images[key] = image
	else:
		image.blit_rect(_area_image(key, bytes, side, rect), Rect2i(Vector2i.ZERO, rect.size), rect.position)
	if _layer_textures.has(key):
		(_layer_textures[key] as ImageTexture).update(image)
	else:
		_layer_textures[key] = ImageTexture.create_from_image(image)
	var target := _live(material)
	if target != null:
		target.set_shader_parameter(key + "_map", _layer_textures[key])


## Writes the changed maps: control maps, and tint.png / wetness.png when the material reads them.
func save(material: Material, data_path: String, side: int, slot_count: int, layers: Dictionary) -> Error:
	if _dirty.has("controls"):
		var error := _save_controls(material, data_path, side, slot_count)
		if error != OK:
			return error
	for key: String in ["tint", "wetness"]:
		if not _dirty.has(key) or not has_uniform(material, key + "_map"):
			continue
		var image: Image = _layer_images[key] if _layer_images.has(key) else _layer_image(key, layers[key], side)
		var error := image.save_png(_texture_path(material, key + "_map", data_path, key + ".png"))
		if error != OK:
			return error
		_dirty.erase(key)
	return OK


func _save_controls(material: Material, data_path: String, side: int, slot_count: int) -> Error:
	var paths := control_map_paths(material, data_path, slot_count)
	if uses_control_array(material):
		var strip := Image.create_empty(side, side * _control_maps.size(), false, Image.FORMAT_RGBA8)
		for k in _control_maps.size():
			var layer := Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k])
			strip.blit_rect(layer, Rect2i(0, 0, side, side), Vector2i(0, k * side))
		var saved := strip.save_png(paths[0])
		if saved == OK:
			_dirty.erase("controls")
		return saved
	for k in _control_maps.size():
		var error := Image.create_from_data(side, side, false, Image.FORMAT_RGBA8, _control_maps[k]).save_png(paths[k])
		if error != OK:
			return error
	_dirty.erase("controls")
	return OK
