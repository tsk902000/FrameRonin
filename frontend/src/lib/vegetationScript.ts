// vegetation.gd for world and terrain exports (original FrameRonin GDScript): detail levels, shadow proxies, imported
// plant assets (GLB meshes, artist-made *_LOD0..*_LOD9 levels) and static collision for trunks and rocks.

/** Detail levels, shadow proxies, imported plant meshes and trunk and rock collision for the vegetation MultiMeshes. */
export const VEGETATION_GD = `@tool
extends Node3D
## FrameRonin vegetation: chunked MultiMesh trees, shrubs, flowers and rocks.
## Detail levels: a MultiMeshInstance3D with metadata/lod_ranges (end distance of each level, metres) shows its own
## mesh up to the first distance, and the meshes in metadata/lod_meshes take over up to the next ones. Beyond the last
## distance the plants are culled. metadata/far_shadows = false keeps shadows on the first level only.
## Shadow proxies: with metadata/shadow_proxy = true the visible levels cast no shadows; a shadow-only copy of the
## lowest-detail mesh (node ShadowProxy) casts them instead, up to the last distance (the first one when far_shadows
## is false). A plant with a single mesh keeps its own shadows.
## Plant assets: metadata/asset names an imported GLB scene; its meshes replace the stand-in. Mesh nodes named
## *_LOD0 ... *_LOD9 become the detail levels (artist-made LODs); a GLB without them uses one mesh for every level.
## metadata/fallback_mesh shows when the GLB cannot be loaded.
## The levels are internal child nodes built when the scene starts (in the editor too); they are not saved.
## Collision: when the game runs, trunks and rocks get static collision (shrubs and flowers stay walk-through) from
## metadata/colliders: x, y, z, radius and height per plant, height 0 meaning a sphere. Set collision to false to skip it.

const MAX_LEVELS := 10
const LEVEL_MARGIN := 8.0
## Metadata of the built nodes: the detail level, or PROXY_LEVEL for the shadow proxy.
const LEVEL_META := "frameronin_level"
const PROXY_LEVEL := -1

@export var collision := true

func _ready() -> void:
\tbuild_levels()
\tif collision and not Engine.is_editor_hint():
\t\tbuild_collision()

## Builds (again) the detail levels and asset meshes of every MultiMesh child.
func build_levels() -> void:
\tvar cache := {}
\tfor child in get_children():
\t\tvar source := child as MultiMeshInstance3D
\t\tif source == null or source.multimesh == null or not source.has_meta("lod_ranges"):
\t\t\tcontinue
\t\tfor old in source.get_children(true):
\t\t\tif old.has_meta(LEVEL_META):
\t\t\t\tsource.remove_child(old)
\t\t\t\told.queue_free()
\t\t_build_source(source, cache)

## Detail level nodes of one MultiMeshInstance3D.
func _build_source(source: MultiMeshInstance3D, cache: Dictionary) -> void:
\tvar ranges: PackedFloat32Array = source.get_meta("lod_ranges")
\tvar far_shadows: bool = source.get_meta("far_shadows", true)
\tvar meshes: Array = []
\tvar first := 1
\tif source.has_meta("asset"):
\t\tfirst = 0
\t\tmeshes = _asset_meshes(str(source.get_meta("asset")), cache)
\t\tif meshes.is_empty() and source.get_meta("fallback_mesh", null) is Mesh:
\t\t\tmeshes = [source.get_meta("fallback_mesh")]
\telse:
\t\tmeshes = [source.multimesh.mesh]
\t\tmeshes.append_array(source.get_meta("lod_meshes", []))
\tif meshes.is_empty() or ranges.is_empty():
\t\treturn
\tvar ends := level_ends(ranges, meshes.size())
\tvar proxy: bool = source.get_meta("shadow_proxy", false) and meshes.size() > 1
\tfor level in range(first, ends.size()):
\t\tvar mesh: Mesh = meshes[mini(level, meshes.size() - 1)]
\t\tvar begin := 0.0 if level == 0 else ends[level - 1]
\t\tvar shadows := not proxy and (far_shadows or level == 0)
\t\t_add_level(source, level, mesh, begin, ends[level], GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF)
\tif proxy:
\t\tvar reach := ends[ends.size() - 1] if far_shadows else ends[0]
\t\t_add_level(source, PROXY_LEVEL, meshes[meshes.size() - 1], 0.0, reach, GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY)

## End distance of each level: the exported ranges, or, when an asset brings more artist-made levels than there are
## ranges, that many ends spread geometrically up to the last range. They start at the first range when there are
## several, or at the single range divided by the level count (shrubs, rocks and flowers have one range).
static func level_ends(ranges: PackedFloat32Array, levels: int) -> PackedFloat32Array:
\tif levels <= ranges.size():
\t\treturn ranges
\tvar far := ranges[ranges.size() - 1]
\tvar near := ranges[0] if ranges.size() > 1 and ranges[0] < far else far / float(levels)
\tvar ends := PackedFloat32Array()
\tfor k in levels:
\t\tends.append(near * pow(far / near, float(k) / float(levels - 1)))
\treturn ends

func _add_level(source: MultiMeshInstance3D, level: int, mesh: Mesh, begin: float, end: float, shadows: GeometryInstance3D.ShadowCastingSetting) -> void:
\tvar multimesh := MultiMesh.new()
\tmultimesh.transform_format = MultiMesh.TRANSFORM_3D
\tmultimesh.use_colors = source.multimesh.use_colors
\tmultimesh.instance_count = source.multimesh.instance_count
\tmultimesh.mesh = mesh
\tmultimesh.buffer = source.multimesh.buffer
\tvar node := MultiMeshInstance3D.new()
\tnode.name = "ShadowProxy" if level == PROXY_LEVEL else "LOD%d" % level
\tnode.multimesh = multimesh
\tnode.visibility_range_begin = begin
\tnode.visibility_range_begin_margin = LEVEL_MARGIN if begin > 0.0 else 0.0
\tnode.visibility_range_end = end
\tnode.visibility_range_end_margin = LEVEL_MARGIN
\tnode.cast_shadow = shadows
\tnode.set_meta(LEVEL_META, level)
\tsource.add_child(node, false, Node.INTERNAL_MODE_BACK)

## The detail levels of an imported GLB (one merged mesh per level), cached per path; empty when it cannot be loaded.
func _asset_meshes(path: String, cache: Dictionary) -> Array:
\tif cache.has(path):
\t\treturn cache[path]
\tvar meshes: Array = []
\tvar packed: PackedScene = load(path) as PackedScene if ResourceLoader.exists(path) else null
\tif packed == null:
\t\tpush_warning("Vegetation asset could not be loaded: " + path)
\telse:
\t\tvar root := packed.instantiate()
\t\tmeshes = merge_levels(root)
\t\troot.free()
\t\tif meshes.is_empty():
\t\t\tpush_warning("Vegetation asset has no mesh: " + path)
\tcache[path] = meshes
\treturn meshes

## Every MeshInstance3D under root merged into one ArrayMesh per level (node names ending in _LOD<n>, else level 0),
## with the node transforms relative to root applied. Levels come back in order, at most MAX_LEVELS.
static func merge_levels(root: Node) -> Array:
\tvar levels := {}
\tfor node in root.find_children("*", "MeshInstance3D", true, false):
\t\tvar instance := node as MeshInstance3D
\t\tif instance.mesh == null:
\t\t\tcontinue
\t\tvar level := lod_level(String(instance.name))
\t\tif not levels.has(level):
\t\t\tlevels[level] = ArrayMesh.new()
\t\t_append_surfaces(levels[level], instance, _to_root(root, instance))
\tvar keys := levels.keys()
\tkeys.sort()
\tvar out: Array = []
\tfor key in keys:
\t\tif out.size() < MAX_LEVELS and (levels[key] as ArrayMesh).get_surface_count() > 0:
\t\t\tout.append(levels[key])
\treturn out

## Level of a mesh node: the number after a trailing "_LOD" (case-insensitive), or 0.
static func lod_level(node_name: String) -> int:
\tvar at := node_name.to_upper().rfind("_LOD")
\tif at < 0:
\t\treturn 0
\tvar digits := node_name.substr(at + 4)
\treturn clampi(digits.to_int(), 0, MAX_LEVELS - 1) if digits.is_valid_int() else 0

static func _to_root(root: Node, node: Node) -> Transform3D:
\tvar to_root := Transform3D.IDENTITY
\tvar current := node
\twhile current != null and current != root:
\t\tif current is Node3D:
\t\t\tto_root = (current as Node3D).transform * to_root
\t\tcurrent = current.get_parent()
\treturn to_root

static func _append_surfaces(target: ArrayMesh, instance: MeshInstance3D, to_root: Transform3D) -> void:
\tvar normal_basis := to_root.basis.inverse().transposed()
\tfor s in instance.mesh.get_surface_count():
\t\tif target.get_surface_count() >= RenderingServer.MAX_MESH_SURFACES:
\t\t\treturn
\t\tvar arrays := instance.mesh.surface_get_arrays(s)
\t\tvar vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
\t\tfor i in vertices.size():
\t\t\tvertices[i] = to_root * vertices[i]
\t\tarrays[Mesh.ARRAY_VERTEX] = vertices
\t\tif arrays[Mesh.ARRAY_NORMAL] != null:
\t\t\tvar normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
\t\t\tfor i in normals.size():
\t\t\t\tnormals[i] = (normal_basis * normals[i]).normalized()
\t\t\tarrays[Mesh.ARRAY_NORMAL] = normals
\t\tif arrays[Mesh.ARRAY_TANGENT] != null:
\t\t\tvar tangents: PackedFloat32Array = arrays[Mesh.ARRAY_TANGENT]
\t\t\tfor i in range(0, tangents.size() - 3, 4):
\t\t\t\tvar t := (to_root.basis * Vector3(tangents[i], tangents[i + 1], tangents[i + 2])).normalized()
\t\t\t\ttangents[i] = t.x
\t\t\t\ttangents[i + 1] = t.y
\t\t\t\ttangents[i + 2] = t.z
\t\t\tarrays[Mesh.ARRAY_TANGENT] = tangents
\t\tarrays[Mesh.ARRAY_BONES] = null
\t\tarrays[Mesh.ARRAY_WEIGHTS] = null
\t\ttarget.add_surface_from_arrays(instance.mesh.surface_get_primitive_type(s), arrays)
\t\ttarget.surface_set_material(target.get_surface_count() - 1, instance.get_active_material(s))

## Adds a StaticBody3D named Collision with one shape per trunk or rock.
func build_collision() -> void:
\tvar body := StaticBody3D.new()
\tbody.name = "Collision"
\tfor child in get_children():
\t\tvar instance := child as MultiMeshInstance3D
\t\tif instance == null or not instance.has_meta("colliders"):
\t\t\tcontinue
\t\tvar data: PackedFloat32Array = instance.get_meta("colliders")
\t\tfor k in range(0, data.size() - 4, 5):
\t\t\tvar shape: Shape3D = null
\t\t\tif data[k + 4] > 0.0:
\t\t\t\tvar cylinder := CylinderShape3D.new()
\t\t\t\tcylinder.radius = data[k + 3]
\t\t\t\tcylinder.height = data[k + 4]
\t\t\t\tshape = cylinder
\t\t\telse:
\t\t\t\tvar sphere := SphereShape3D.new()
\t\t\t\tsphere.radius = data[k + 3]
\t\t\t\tshape = sphere
\t\t\tvar shape_id := body.create_shape_owner(body)
\t\t\tbody.shape_owner_add_shape(shape_id, shape)
\t\t\tbody.shape_owner_set_transform(shape_id, instance.transform * Transform3D(Basis.IDENTITY, Vector3(data[k], data[k + 1], data[k + 2])))
\tif body.get_shape_owners().is_empty():
\t\tbody.free()
\t\treturn
\tadd_child(body)
`
