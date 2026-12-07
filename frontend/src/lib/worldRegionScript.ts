// terrain_regions.gd for region-tiled world exports (original SpriteBook GDScript): streams the near scenes of the
// regions around the focus, sets the level-of-detail visibility ranges, applies the splat material and cloud shadows,
// swaps in trimesh collision where holes are cut, and rebuilds regions after TerrainData run-time edits.
import { MIN_SKIRT, SKIRT_GAP_SCALE, SKIRT_PAD } from './worldRegionMesh'
import { CLOUD_SHADOW_GROUP } from './worldSky'

/** Format of world/regions/regions.json. */
export const REGION_MANIFEST_FORMAT = 'spritebook-world-regions-1'
/** Files of a tiled world, relative to the world folder. */
export const REGION_LOADER_SCRIPT = 'terrain_regions.gd'
export const REGIONS_DIR = 'regions'
export const REGION_MANIFEST_FILE = 'regions/regions.json'
export const REGION_FAR_FILE = 'regions/far.glb'
/** Mesh-grid heights (little-endian float32) TerrainData reads when the regions use the detail grid. */
export const REGION_HEIGHTS_FILE = 'regions/heights.f32'

export const TERRAIN_REGIONS_GD = `@tool
extends Node3D
## Region-tiled SpriteBook terrain described by regions/regions.json. Every region has a near scene (r_X_Z.tscn:
## LOD0 and LOD1 meshes from r_X_Z.glb and a HeightMapShape3D collision chunk), loaded on a worker thread while the
## focus (target_path, or the current camera) is within loadRadius of its centre and freed beyond unloadRadius. The
## quarter-resolution far meshes of every region (the Far child, far.glb) stay loaded and show beyond the near levels,
## and from the camera out while a region's near scene is not loaded, so a slow load never leaves a hole.
## Visibility ranges switch the levels; skirts under every region edge hide the cracks between them.
## TerrainData run-time edits (its regions_path points here) rebuild the meshes and collision of the regions they touch,
## and their skirts deepen or shorten with the new gaps between the levels.
## In the Godot editor (editor_preview) the near regions around the editor camera stream in the same way, so the scene
## shows its full-detail terrain while you edit; they are children without an owner, so they are never saved.

signal region_loaded(coords: Vector2i)
signal region_unloaded(coords: Vector2i)
## Mesh-grid rectangle whose collision appeared, went away or changed; the SpriteBook navigation bakes again on it.
signal regions_changed(rect: Rect2i)

const MANIFEST_FORMAT := "${REGION_MANIFEST_FORMAT}"
const CLOUD_SHADOW_GROUP := "${CLOUD_SHADOW_GROUP}"
const LEVEL_STEPS: Array[int] = [1, 2, 4]
## Skirt rule of the export: SKIRT_GAP_SCALE times the largest level gap along the region edges plus SKIRT_PAD metres,
## at least MIN_SKIRT metres.
const MIN_SKIRT := ${MIN_SKIRT.toFixed(2)}
const SKIRT_GAP_SCALE := ${SKIRT_GAP_SCALE.toFixed(1)}
const SKIRT_PAD := ${SKIRT_PAD.toFixed(2)}

@export_file("*.json") var manifest_path := "res://world/regions/regions.json"
## Splat material of every region mesh (terrain_splat.tres).
@export var material: Material
## Node whose position decides which regions load; empty follows the current camera.
@export var target_path: NodePath
## TerrainData node whose run-time edits the regions follow.
@export var data_path: NodePath = ^"../TerrainData"
## Loads every region at start and never unloads them (small maps, tests, offline baking).
@export var load_all := false
## Seconds between streaming checks.
@export var update_interval := 0.25
## In the Godot editor, stream the near regions around the editor camera (load_all is ignored there).
@export var editor_preview := true:
\tset(value):
\t\teditor_preview = value
\t\tif Engine.is_editor_hint() and not value:
\t\t\tfor coords in loaded.keys():
\t\t\t\tunload_region(coords)

var count := 0
var cells := 0
var side := 0
var span := 1.0
var relief := 0.0
## Loaded near scenes by region coordinates (Vector2i).
var loaded := {}
var _manifest := {}
var _entries := {}
var _pending := {}
## Far (LOD2) meshes by region coordinates.
var _far := {}
var _edited := Rect2i()
var _timer := 0.0

func _enter_tree() -> void:
\tadd_to_group(CLOUD_SHADOW_GROUP)

func _ready() -> void:
\tif not _read_manifest():
\t\treturn
\t_prepare_far()
\tif Engine.is_editor_hint():
\t\tif editor_preview:
\t\t\tupdate_regions(true)
\telif load_all:
\t\tload_all_regions()
\telse:
\t\tupdate_regions(true)

func _process(delta: float) -> void:
\tif count == 0 or (not editor_preview if Engine.is_editor_hint() else load_all):
\t\treturn
\t_finish_pending()
\t_timer -= delta
\tif _timer <= 0.0:
\t\t_timer = update_interval
\t\tupdate_regions()

func _read_manifest() -> bool:
\tvar parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(manifest_path))
\tif typeof(parsed) != TYPE_DICTIONARY or (parsed as Dictionary).get("format") != MANIFEST_FORMAT:
\t\tpush_error("Terrain regions not found: " + manifest_path)
\t\treturn false
\t_manifest = parsed
\tcount = int(_manifest["count"])
\tcells = int(_manifest["cells"])
\tside = int(_manifest["side"])
\tspan = float(_manifest["span"])
\trelief = float(_manifest["relief"])
\tfor entry in _manifest["regions"]:
\t\t_entries[Vector2i(int(entry["x"]), int(entry["z"]))] = entry
\treturn count > 0 and cells > 0 and side == count * cells + 1

## Number of regions (count x count).
func region_count() -> int:
\treturn _entries.size()

## Mesh-grid samples covered by a region (its edges are shared with the neighbours).
func region_rect(coords: Vector2i) -> Rect2i:
\treturn Rect2i(coords.x * cells, coords.y * cells, cells + 1, cells + 1)

func _centre(coords: Vector2i) -> Vector2:
\tvar size := span / count
\treturn Vector2((coords.x + 0.5) * size - span / 2.0, (coords.y + 0.5) * size - span / 2.0)

## The streaming focus in this node's space: target_path, else the current camera, else the map centre. In the editor:
## the camera of the first 3D editor viewport.
func focus() -> Vector3:
\tvar target: Node3D = null
\tif Engine.is_editor_hint():
\t\ttarget = _editor_camera()
\telif not target_path.is_empty():
\t\ttarget = get_node_or_null(target_path) as Node3D
\tif target == null and is_inside_tree():
\t\ttarget = get_viewport().get_camera_3d()
\treturn to_local(target.global_position) if target else Vector3.ZERO

## The camera of the first 3D editor viewport, looked up by name so exported games never need the editor classes.
func _editor_camera() -> Camera3D:
\tif not Engine.has_singleton("EditorInterface"):
\t\treturn null
\tvar viewport: Variant = Engine.get_singleton("EditorInterface").call("get_editor_viewport_3d", 0)
\treturn (viewport as Viewport).get_camera_3d() if viewport is Viewport else null

## Loads the regions within loadRadius of the focus and frees those beyond unloadRadius (now: on this thread).
func update_regions(now := false) -> void:
\tvar at := focus()
\tvar flat := Vector2(at.x, at.z)
\tvar near := float(_manifest["loadRadius"])
\tvar far := float(_manifest["unloadRadius"])
\tfor coords in _entries.keys():
\t\tvar distance := flat.distance_to(_centre(coords))
\t\tif distance <= near and not loaded.has(coords) and not _pending.has(coords):
\t\t\tif now:
\t\t\t\tload_region(coords)
\t\t\telse:
\t\t\t\t_request(coords)
\t\telif distance > far and loaded.has(coords):
\t\t\tunload_region(coords)

func load_all_regions() -> void:
\tfor coords in _entries.keys():
\t\tload_region(coords)

func _scene_path(coords: Vector2i) -> String:
\treturn manifest_path.get_base_dir().path_join(str(_entries[coords]["scene"]).get_file())

## Loads one region on this thread; true when it is loaded.
func load_region(coords: Vector2i) -> bool:
\tif loaded.has(coords):
\t\treturn true
\tif not _entries.has(coords):
\t\treturn false
\tvar scene := load(_scene_path(coords)) as PackedScene
\tif scene == null:
\t\tpush_warning("Terrain region missing: " + _scene_path(coords))
\t\treturn false
\t_add_region(coords, scene)
\treturn true

func _request(coords: Vector2i) -> void:
\tvar path := _scene_path(coords)
\tif ResourceLoader.load_threaded_request(path) == OK:
\t\t_pending[coords] = path
\telse:
\t\tpush_warning("Could not request terrain region " + path)

func _finish_pending() -> void:
\tfor coords in _pending.keys():
\t\tvar path: String = _pending[coords]
\t\tvar status := ResourceLoader.load_threaded_get_status(path)
\t\tif status == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
\t\t\tcontinue
\t\t_pending.erase(coords)
\t\tif status != ResourceLoader.THREAD_LOAD_LOADED:
\t\t\tpush_warning("Could not load terrain region " + path)
\t\t\tcontinue
\t\tvar scene := ResourceLoader.load_threaded_get(path) as PackedScene
\t\tif scene and not loaded.has(coords):
\t\t\t_add_region(coords, scene)

func unload_region(coords: Vector2i) -> void:
\tvar region: Node = loaded.get(coords)
\tif region == null:
\t\treturn
\tloaded.erase(coords)
\t_cover_far(coords)
\tremove_child(region)
\tregion.queue_free()
\tregion_unloaded.emit(coords)
\tregions_changed.emit(region_rect(coords))

func _add_region(coords: Vector2i, scene: PackedScene) -> void:
\tvar region := scene.instantiate() as Node3D
\tadd_child(region)
\tloaded[coords] = region
\t_cover_far(coords)
\tvar lod0 := region.find_child("LOD0", true, false) as MeshInstance3D
\tvar lod1 := region.find_child("LOD1", true, false) as MeshInstance3D
\tif lod0:
\t\t_style(lod0, 0.0, float(_manifest["lod0End"]))
\tif lod1:
\t\t_style(lod1, float(_manifest["lod0End"]), float(_manifest["lod1End"]))
\tvar shape := region.get_node_or_null("Ground/Shape") as CollisionShape3D
\tif shape:
\t\tshape.set_meta("height_transform", shape.transform)
\tif bool(_entries[coords].get("holes", false)):
\t\t_use_trimesh(region)
\tif _edited.has_area() and _edited.grow(1).intersects(region_rect(coords)):
\t\t_rebuild(coords)
\tregion_loaded.emit(coords)
\tregions_changed.emit(region_rect(coords))

## Far meshes (named Far_X_Z): the material, and no near region is loaded yet, so they show from the camera out.
func _prepare_far() -> void:
\tvar far := get_node_or_null("Far")
\tif far == null:
\t\treturn
\tfor child in far.find_children("Far_*", "MeshInstance3D", true, false):
\t\tvar parts := String(child.name).split("_")
\t\tif parts.size() != 3:
\t\t\tcontinue
\t\tvar coords := Vector2i(int(parts[1]), int(parts[2]))
\t\t_far[coords] = child
\t\t_cover_far(coords)

## A region's far mesh starts where its near levels end while its near scene is loaded, and at the camera otherwise.
func _cover_far(coords: Vector2i) -> void:
\tvar mesh := _far.get(coords) as MeshInstance3D
\tif mesh:
\t\t_style(mesh, float(_manifest["lod1End"]) if loaded.has(coords) else 0.0, 0.0)

func _style(mesh: MeshInstance3D, begin: float, end: float) -> void:
\tvar margin := float(_manifest["margin"])
\tmesh.material_override = material
\tmesh.visibility_range_begin = begin
\tmesh.visibility_range_begin_margin = margin if begin > 0.0 else 0.0
\tmesh.visibility_range_end = end
\tmesh.visibility_range_end_margin = margin if end > 0.0 else 0.0

## Cloud cover (0-1) and how much a full cloud darkens the ground now (called by environment.gd).
func set_cloud_shadow(cover: float, strength: float) -> void:
\tvar shader_material := material as ShaderMaterial
\tif shader_material == null:
\t\treturn
\tshader_material.set_shader_parameter("cloud_cover", cover)
\tshader_material.set_shader_parameter("cloud_shadow", strength)

## HeightMapShape3D cannot leave holes open, so a region with holes collides with its full-resolution mesh instead.
func _use_trimesh(region: Node3D) -> void:
\tvar shape := region.get_node_or_null("Ground/Shape") as CollisionShape3D
\tvar lod0 := region.find_child("LOD0", true, false) as MeshInstance3D
\tif shape == null:
\t\treturn
\tvar faces := PackedVector3Array()
\tif lod0 and lod0.mesh:
\t\tvar all := lod0.mesh.get_faces()
\t\tfor k in range(0, all.size() - 2, 3):
\t\t\t# Skirts are vertical; the ground triangles are never.
\t\t\tif absf((all[k + 1] - all[k]).cross(all[k + 2] - all[k]).normalized().y) > 0.01:
\t\t\t\tfaces.append_array(PackedVector3Array([all[k], all[k + 1], all[k + 2]]))
\tshape.disabled = faces.is_empty()
\tif faces.is_empty():
\t\treturn
\tvar trimesh := ConcavePolygonShape3D.new()
\ttrimesh.backface_collision = true
\ttrimesh.set_faces(faces)
\tshape.transform = Transform3D.IDENTITY
\tshape.shape = trimesh

# ---------- run-time edits ----------

## Called by TerrainData after edits: rebuilds every level and the collision of the regions around rect.
func apply_edits(rect: Rect2i) -> void:
\t_edited = rect if not _edited.has_area() else _edited.merge(rect)
\tvar grown := rect.grow(1)
\tfor coords in _entries.keys():
\t\tif region_rect(coords).intersects(grown):
\t\t\t_rebuild(coords)
\tregions_changed.emit(rect)

func _rebuild(coords: Vector2i) -> void:
\tvar data := get_node_or_null(data_path)
\tif data == null or int(data.get("side")) != side:
\t\treturn
\tvar heights: PackedFloat32Array = data.get("heights")
\tvar holes := PackedByteArray()
\tif "holes" in data and (data.get("holes") as PackedByteArray).size() == side * side:
\t\tholes = data.get("holes")
\t# Edits change the gaps between the levels along the region edges, so every level gets a skirt for the new heights.
\t_entries[coords]["skirt"] = _skirt_depth(coords, heights)
\tvar region: Node3D = loaded.get(coords)
\tif region:
\t\tfor level in 2:
\t\t\tvar mesh := region.find_child("LOD%d" % level, true, false) as MeshInstance3D
\t\t\tif mesh:
\t\t\t\tmesh.mesh = _patch(coords, LEVEL_STEPS[level], heights, holes, mesh.mesh)
\t\t_update_collision(region, coords, heights, holes)
\tvar far_mesh := _far.get(coords) as MeshInstance3D
\tif far_mesh:
\t\tfar_mesh.mesh = _patch(coords, LEVEL_STEPS[2], heights, holes, far_mesh.mesh)

## Index in heights of point i along edge e (0 top, 1 bottom, 2 left, 3 right) of region coords.
func _edge_sample(coords: Vector2i, e: int, i: int) -> int:
\tvar x0 := coords.x * cells
\tvar z0 := coords.y * cells
\tif e == 0:
\t\treturn z0 * side + x0 + i
\tif e == 1:
\t\treturn (z0 + cells) * side + x0 + i
\tif e == 2:
\t\treturn (z0 + i) * side + x0
\treturn (z0 + i) * side + x0 + cells

## Skirt depth (metres) of region coords for these heights: the largest gap between its full-resolution edges and the
## straight edge segments of its coarser levels, by the export's rule.
func _skirt_depth(coords: Vector2i, heights: PackedFloat32Array) -> float:
\tvar worst := 0.0
\tfor step in LEVEL_STEPS:
\t\tif step < 2:
\t\t\tcontinue
\t\tfor e in 4:
\t\t\tfor k in cells + 1:
\t\t\t\tvar a := floori(float(k) / step) * step
\t\t\t\tvar b := mini(cells, a + step)
\t\t\t\tvar t := float(k - a) / float(b - a) if b > a else 0.0
\t\t\t\tvar line := lerpf(heights[_edge_sample(coords, e, a)], heights[_edge_sample(coords, e, b)], t)
\t\t\t\tworst = maxf(worst, absf(heights[_edge_sample(coords, e, k)] - line) * relief)
\treturn maxf(MIN_SKIRT, worst * SKIRT_GAP_SCALE + SKIRT_PAD)

func _update_collision(region: Node3D, coords: Vector2i, heights: PackedFloat32Array, holes: PackedByteArray) -> void:
\tvar shape := region.get_node_or_null("Ground/Shape") as CollisionShape3D
\tif shape == null:
\t\treturn
\tif _has_hole(coords, holes):
\t\t_use_trimesh(region)
\t\treturn
\tvar map := shape.shape as HeightMapShape3D
\tif map == null:
\t\tmap = HeightMapShape3D.new()
\t\tmap.map_width = cells + 1
\t\tmap.map_depth = cells + 1
\t\tshape.shape = map
\t\tshape.transform = shape.get_meta("height_transform", shape.transform)
\t\tshape.disabled = false
\tvar data := PackedFloat32Array()
\tdata.resize((cells + 1) * (cells + 1))
\tvar to_cells := relief / (span / (side - 1))
\tfor j in cells + 1:
\t\tfor i in cells + 1:
\t\t\tdata[j * (cells + 1) + i] = heights[(coords.y * cells + j) * side + coords.x * cells + i] * to_cells
\tmap.map_data = data

func _has_hole(coords: Vector2i, holes: PackedByteArray) -> bool:
\tif holes.is_empty():
\t\treturn false
\tvar rect := region_rect(coords)
\tfor z in range(rect.position.y, rect.end.y):
\t\tfor x in range(rect.position.x, rect.end.x):
\t\t\tif holes[z * side + x] != 0:
\t\t\t\treturn true
\treturn false

## Mesh-grid sample of local vertex \`local\` of a level with \`n\` cells (row n + 1) in region coords.
func _sample(coords: Vector2i, local: int, n: int, step: int) -> Vector2i:
\tvar row := n + 1
\treturn Vector2i(coords.x * cells + (local % row) * step, coords.y * cells + floori(float(local) / row) * step)

func _edge_vertex(e: int, k: int, n: int) -> int:
\tvar row := n + 1
\tif e == 0:
\t\treturn k
\tif e == 1:
\t\treturn n * row + k
\tif e == 2:
\t\treturn k * row
\treturn k * row + n

## A level of region coords from the TerrainData heights (same layout as the exported GLB: grid, then skirts).
func _patch(coords: Vector2i, step: int, heights: PackedFloat32Array, holes: PackedByteArray, previous: Mesh) -> ArrayMesh:
\tvar n := floori(float(cells) / step)
\tvar row := n + 1
\tvar colors := _colours(previous)
\tvar skirt := float(_entries[coords].get("skirt", 1.0))
\tvar positions := PackedVector3Array()
\tvar normals := PackedVector3Array()
\tvar uvs := PackedVector2Array()
\tvar tints := PackedColorArray()
\tfor v in row * row + 4 * row:
\t\tvar local := v if v < row * row else _edge_vertex(floori(float(v - row * row) / row), (v - row * row) % row, n)
\t\tvar g := _sample(coords, local, n, step)
\t\tvar drop := 0.0 if v < row * row else skirt
\t\tpositions.append(Vector3((float(g.x) / (side - 1) - 0.5) * span, heights[g.y * side + g.x] * relief - drop, (float(g.y) / (side - 1) - 0.5) * span))
\t\tnormals.append(_normal(heights, g.x, g.y))
\t\tuvs.append(Vector2(g) / (side - 1.0))
\t\ttints.append(colors.get(g.y * side + g.x, Color.WHITE))
\tvar arrays := []
\tarrays.resize(Mesh.ARRAY_MAX)
\tarrays[Mesh.ARRAY_VERTEX] = positions
\tarrays[Mesh.ARRAY_NORMAL] = normals
\tarrays[Mesh.ARRAY_TEX_UV] = uvs
\tarrays[Mesh.ARRAY_COLOR] = tints
\tarrays[Mesh.ARRAY_INDEX] = _patch_indices(coords, n, step, holes)
\tvar mesh := ArrayMesh.new()
\tif (arrays[Mesh.ARRAY_INDEX] as PackedInt32Array).size() > 0:
\t\tmesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
\treturn mesh

## Ground triangles (Godot's clockwise front faces) without cells at a hole, then skirt quads in both windings.
func _patch_indices(coords: Vector2i, n: int, step: int, holes: PackedByteArray) -> PackedInt32Array:
\tvar row := n + 1
\tvar out := PackedInt32Array()
\tfor j in n:
\t\tfor i in n:
\t\t\tvar a := j * row + i
\t\t\tif not _cell_cut(holes, _sample(coords, a, n, step), step):
\t\t\t\tout.append_array(PackedInt32Array([a, a + 1, a + row, a + 1, a + row + 1, a + row]))
\tfor e in 4:
\t\tfor k in n:
\t\t\tvar t0 := _edge_vertex(e, k, n)
\t\t\tvar t1 := _edge_vertex(e, k + 1, n)
\t\t\tif _cell_cut(holes, _sample(coords, t0, n, step), 0) or _cell_cut(holes, _sample(coords, t1, n, step), 0):
\t\t\t\tcontinue
\t\t\tvar b0 := row * row + e * row + k
\t\t\tout.append_array(PackedInt32Array([t0, b0, t1, t1, b0, b0 + 1, t0, t1, b0, t1, b0 + 1, b0]))
\treturn out

## True when a hole sample lies in the reach x reach footprint starting at sample g.
func _cell_cut(holes: PackedByteArray, g: Vector2i, reach: int) -> bool:
\tif holes.is_empty():
\t\treturn false
\tfor z in range(g.y, mini(side, g.y + reach + 1)):
\t\tfor x in range(g.x, mini(side, g.x + reach + 1)):
\t\t\tif holes[z * side + x] != 0:
\t\t\t\treturn true
\treturn false

func _normal(heights: PackedFloat32Array, gx: int, gz: int) -> Vector3:
\tvar step := span / (side - 1)
\tvar x0 := maxi(0, gx - 1)
\tvar x1 := mini(side - 1, gx + 1)
\tvar z0 := maxi(0, gz - 1)
\tvar z1 := mini(side - 1, gz + 1)
\tvar dx := (heights[gz * side + x1] - heights[gz * side + x0]) * relief / ((x1 - x0) * step)
\tvar dz := (heights[z1 * side + gx] - heights[z0 * side + gx]) * relief / ((z1 - z0) * step)
\treturn Vector3(-dx, 1.0, -dz).normalized()

## Vertex colours of a level's current mesh by mesh-grid sample, so rebuilt levels keep the exported colours.
func _colours(previous: Mesh) -> Dictionary:
\tvar out := {}
\tif previous == null or previous.get_surface_count() == 0:
\t\treturn out
\tvar arrays := previous.surface_get_arrays(0)
\tif arrays[Mesh.ARRAY_COLOR] == null:
\t\treturn out
\tvar vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
\tvar colors: PackedColorArray = arrays[Mesh.ARRAY_COLOR]
\tfor v in mini(vertices.size(), colors.size()):
\t\tvar gx := clampi(roundi((vertices[v].x / span + 0.5) * (side - 1)), 0, side - 1)
\t\tvar gz := clampi(roundi((vertices[v].z / span + 0.5) * (side - 1)), 0, side - 1)
\t\tout[gz * side + gx] = colors[v]
\treturn out
`
