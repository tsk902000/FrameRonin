@tool
extends ItemList
## Thumbnail list of the NPC dock. Dragging an item hands the editor the NPC's scene file, so the 2D and 3D
## viewports place it where it is dropped, the same way as dragging a .tscn from the FileSystem dock.

## Called with an item index; returns the drag data ({"type": "files", ...}) or null when the item cannot be placed.
var drag_source: Callable


func _get_drag_data(at_position: Vector2) -> Variant:
	var index := get_item_at_position(at_position, true)
	if index < 0 or not drag_source.is_valid():
		return null
	var data: Variant = drag_source.call(index)
	if data == null:
		return null
	var preview := TextureRect.new()
	preview.texture = get_item_icon(index)
	preview.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	preview.custom_minimum_size = Vector2(48, 48)
	set_drag_preview(preview)
	return data
