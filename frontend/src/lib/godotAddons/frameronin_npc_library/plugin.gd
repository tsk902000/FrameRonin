@tool
extends EditorPlugin
## FrameRonin NPC Library: a dock that lists FrameRonin NPCs (frameronin-npc/1 or /2) and places their exported 2D or 3D
## scenes by drag and drop into the viewports or with "Add to scene".

const Dock := preload("npc_dock.gd")

var dock: Dock


func _enter_tree() -> void:
	dock = Dock.new()
	dock.undo_redo = get_undo_redo()
	add_control_to_dock(DOCK_SLOT_LEFT_BR, dock)
	get_tree().node_added.connect(dock.note_node_added)
	EditorInterface.get_resource_filesystem().filesystem_changed.connect(dock.refresh_soon)
	dock.refresh_soon()


func _exit_tree() -> void:
	if get_tree().node_added.is_connected(dock.note_node_added):
		get_tree().node_added.disconnect(dock.note_node_added)
	var filesystem := EditorInterface.get_resource_filesystem()
	if filesystem.filesystem_changed.is_connected(dock.refresh_soon):
		filesystem.filesystem_changed.disconnect(dock.refresh_soon)
	remove_control_from_docks(dock)
	dock.queue_free()
	dock = null
