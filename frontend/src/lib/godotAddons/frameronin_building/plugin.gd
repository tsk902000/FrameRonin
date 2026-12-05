@tool
extends EditorPlugin
## FrameRonin Building: Inspector tools for FrameRoninBuilding nodes (rebuild, class defaults, copy and paste recipes).
## The node itself works without the plugin; the plugin only adds the Inspector buttons.

const Inspector := preload("building_inspector.gd")

var inspector: Inspector


func _enter_tree() -> void:
	inspector = Inspector.new()
	inspector.undo_redo = get_undo_redo()
	add_inspector_plugin(inspector)


func _exit_tree() -> void:
	remove_inspector_plugin(inspector)
	inspector = null
