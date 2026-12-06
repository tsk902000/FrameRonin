@tool
extends EditorPlugin
## Test-only plugin (tests/e2e/world-large-terrain.spec.ts): opens world/world.tscn of a region-tiled world in the
## headless editor and checks that terrain_regions.gd streams the near regions around the editor camera, styles the far
## meshes, keeps the preview regions out of the saved scene, and frees them when editor_preview is switched off.
## Prints "Region preview self-test: OK" or the failures and quits the editor with exit code 0 or 1.

const SCENE := "res://world/world.tscn"

var failures := PackedStringArray()


func _enter_tree() -> void:
	_run.call_deferred()


func _expect(ok: bool, what: String) -> void:
	if not ok:
		failures.append(what)


func _frames(count: int) -> void:
	for i in count:
		await get_tree().process_frame


func _run() -> void:
	if not FileAccess.file_exists("res://preview_selftest.json"):
		return # the import pass loads plugins too; the test writes the file only for the editor run
	await _frames(2)
	while EditorInterface.get_resource_filesystem().is_scanning():
		await get_tree().process_frame
	EditorInterface.open_scene_from_path(SCENE)
	await _frames(3)
	var root := EditorInterface.get_edited_scene_root()
	var loader: Node3D = root.get_node_or_null("Terrain") if root else null
	_expect(loader != null and loader.has_method("update_regions"), "world.tscn has no region loader")
	if loader != null:
		await _check_preview(loader)
	if failures.is_empty():
		print("Region preview self-test: OK")
		get_tree().quit(0)
		return
	for failure in failures:
		printerr("Region preview self-test failure: " + failure)
	get_tree().quit(1)


func _check_preview(loader: Node3D) -> void:
	for i in 600:
		if loader.loaded.size() > 0 and (loader.get("_pending") as Dictionary).is_empty():
			break
		await get_tree().process_frame
	var camera := EditorInterface.get_editor_viewport_3d(0).get_camera_3d()
	var local := loader.to_local(camera.global_position)
	_expect(loader.focus().distance_to(local) < 0.01, "the preview does not follow the editor camera (%s vs %s)" % [loader.focus(), local])
	var count := int(loader.count)
	var home := Vector2i(clampi(floori((local.x / loader.span + 0.5) * count), 0, count - 1), clampi(floori((local.z / loader.span + 0.5) * count), 0, count - 1))
	_expect(loader.loaded.has(home), "the region under the editor camera (%s) is not shown" % home)
	_expect(loader.loaded.size() < loader.region_count(), "the preview loaded all %d regions instead of the near ones" % loader.region_count())
	for coords in loader.loaded.keys():
		var region := loader.loaded[coords] as Node3D
		_expect(region.owner == null, "preview region %s belongs to the scene" % coords)
		var lod0 := region.find_child("LOD0", true, false) as MeshInstance3D
		_expect(lod0 != null and lod0.material_override is ShaderMaterial, "preview region %s is not styled" % coords)
	for far in loader.get_node("Far").find_children("Far_*", "MeshInstance3D", true, false):
		_expect((far as MeshInstance3D).material_override is ShaderMaterial, "far mesh %s has no splat material in the editor" % far.name)
	# Pack the edited scene the way the editor saves it (the headless dummy renderer cannot draw the save thumbnail).
	var packed := PackedScene.new()
	_expect(packed.pack(EditorInterface.get_edited_scene_root()) == OK and ResourceSaver.save(packed, "res://preview_saved.tscn") == OK, "could not pack the scene")
	var saved := FileAccess.get_file_as_string("res://preview_saved.tscn")
	_expect(saved.contains("terrain_regions.gd") and not saved.contains("Region_") and not saved.contains("r_0_0"), "the saved scene holds preview regions")
	loader.set("editor_preview", false)
	_expect(loader.loaded.is_empty(), "switching editor_preview off kept %d regions" % loader.loaded.size())
