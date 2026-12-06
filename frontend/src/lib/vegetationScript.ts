// vegetation.gd for world and terrain exports (original FrameRonin GDScript): detail levels, shadow proxies and
// shadow-only impostors, imported plant assets (GLB meshes that keep Godot's automatic mesh LODs, artist-made
// *_LOD0..*_LOD9 levels) and static collision for trunks and rocks.

/** Detail levels, shadow proxies and impostors, imported plant meshes and trunk and rock collision for the vegetation MultiMeshes. */
export const VEGETATION_GD = `@tool
extends Node3D
## FrameRonin vegetation: chunked MultiMesh trees, shrubs, flowers and rocks.
## Detail levels: a MultiMeshInstance3D with metadata/lod_ranges (end distance of each level, metres) shows its own
## mesh up to the first distance, and the meshes in metadata/lod_meshes take over up to the next ones. Beyond the last
## distance the plants are culled. metadata/far_shadows = false keeps shadows on the first level only.
## Shadow proxies: with metadata/shadow_proxy = true the visible levels cast no shadows; a shadow-only copy of the
## lowest-detail mesh (node ShadowProxy) casts them instead, up to the last distance (the first one when far_shadows
## is false). A plant with a single mesh keeps its own shadows.
## Shadow impostors: with metadata/shadow_impostor = true (and far shadows on) level 0 keeps its own shadow, and beyond
## it the visible levels cast none; a shadow-only low-poly spindle fitted to the lowest level (node ShadowImpostor)
## casts them from the first distance to the last. It takes the place of a shadow proxy.
## Plant assets: metadata/asset names an imported GLB scene; its meshes replace the stand-in. Mesh nodes named
## *_LOD0 ... *_LOD9 become the detail levels (artist-made LODs); a GLB without them uses its meshes for every level.
## Every mesh node of a level gets its own MultiMesh with the imported mesh unchanged, so Godot's automatic mesh LODs
## (meshes/generate_lods in the .import file) and shadow meshes stay in use. A level of more than MAX_LEVEL_PARTS mesh
## nodes is merged into one mesh instead (without automatic LODs), so a GLB of many small nodes does not multiply the
## MultiMeshes of every chunk. metadata/fallback_mesh shows when the GLB cannot be loaded.
## The levels are internal child nodes built when the scene starts (in the editor too); they are not saved.
## Collision: when the game runs, trunks and rocks get static collision (shrubs and flowers stay walk-through) from
## metadata/colliders: x, y, z, radius and height per plant, height 0 meaning a sphere. Set collision to false to skip it.

const MAX_LEVELS := 10
## Most mesh nodes of an asset level kept as separate MultiMeshes; a level with more is merged into one mesh.
const MAX_LEVEL_PARTS := 16
const LEVEL_MARGIN := 8.0
## Metadata of the built nodes: the detail level, PROXY_LEVEL for the shadow proxy, IMPOSTOR_LEVEL for the impostor.
const LEVEL_META := "frameronin_level"
## Metadata of the second and later mesh nodes of a multi-node asset level: their index in the level.
const PART_META := "frameronin_part"
const PROXY_LEVEL := -1
const IMPOSTOR_LEVEL := -2
## Sides of the impostor spindle (two rings of triangles: 2 x IMPOSTOR_SIDES triangles).
const IMPOSTOR_SIDES := 6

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

## Detail level nodes of one MultiMeshInstance3D. A level is a list of parts [mesh, transform, material or null].
func _build_source(source: MultiMeshInstance3D, cache: Dictionary) -> void:
\tvar ranges: PackedFloat32Array = source.get_meta("lod_ranges")
\tvar far_shadows: bool = source.get_meta("far_shadows", true)
\tvar levels: Array = []
\tvar first := 1
\tif source.has_meta("asset"):
\t\tfirst = 0
\t\tlevels = _asset_levels(str(source.get_meta("asset")), cache)
\t\tif levels.is_empty() and source.get_meta("fallback_mesh", null) is Mesh:
\t\t\tlevels = [[_part(source.get_meta("fallback_mesh"))]]
\telse:
\t\tlevels = [[_part(source.multimesh.mesh)]]
\t\tfor mesh in source.get_meta("lod_meshes", []):
\t\t\tlevels.append([_part(mesh)])
\tif levels.is_empty() or ranges.is_empty():
\t\treturn
\tvar ends := level_ends(ranges, levels.size())
\tvar impostor: bool = source.get_meta("shadow_impostor", false) and far_shadows and ends.size() > 1
\tvar proxy: bool = not impostor and source.get_meta("shadow_proxy", false) and levels.size() > 1
\tfor level in range(first, ends.size()):
\t\tvar begin := 0.0 if level == 0 else ends[level - 1]
\t\tvar shadows := not proxy and (level == 0 or (far_shadows and not impostor))
\t\t_add_parts(source, level, levels[mini(level, levels.size() - 1)], begin, ends[level], GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF)
\tif proxy:
\t\tvar reach := ends[ends.size() - 1] if far_shadows else ends[0]
\t\t_add_parts(source, PROXY_LEVEL, levels[levels.size() - 1], 0.0, reach, GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY)
\tif impostor:
\t\tvar lowest: Array = levels[levels.size() - 1]
\t\tvar key := "impostor:%d" % (lowest[0][0] as Mesh).get_instance_id()
\t\tif not cache.has(key):
\t\t\tcache[key] = impostor_mesh(lowest)
\t\t_add_parts(source, IMPOSTOR_LEVEL, [_part(cache[key])], ends[0], ends[ends.size() - 1], GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY)

static func _part(mesh: Mesh, to_root := Transform3D.IDENTITY, material: Material = null) -> Array:
\treturn [mesh, to_root, material]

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

## One internal MultiMeshInstance3D per part of a level (named LOD<n>, ShadowProxy or ShadowImpostor, then _1, _2 ...).
func _add_parts(source: MultiMeshInstance3D, level: int, parts: Array, begin: float, end: float, shadows: GeometryInstance3D.ShadowCastingSetting) -> void:
\tvar base := "ShadowProxy" if level == PROXY_LEVEL else "ShadowImpostor" if level == IMPOSTOR_LEVEL else "LOD%d" % level
\tfor k in parts.size():
\t\tvar part: Array = parts[k]
\t\tvar node := MultiMeshInstance3D.new()
\t\tnode.name = base if k == 0 else "%s_%d" % [base, k]
\t\tnode.multimesh = _part_multimesh(source.multimesh, part[0], part[1])
\t\tif part[2] != null:
\t\t\tnode.material_override = part[2]
\t\tnode.visibility_range_begin = begin
\t\tnode.visibility_range_begin_margin = LEVEL_MARGIN if begin > 0.0 else 0.0
\t\tnode.visibility_range_end = end
\t\tnode.visibility_range_end_margin = LEVEL_MARGIN
\t\tnode.cast_shadow = shadows
\t\tnode.set_meta(LEVEL_META, level)
\t\tif k > 0:
\t\t\tnode.set_meta(PART_META, k)
\t\tsource.add_child(node, false, Node.INTERNAL_MODE_BACK)

## The source instances with \`mesh\`; a mesh node placed inside its GLB (to_root) moves with every instance.
static func _part_multimesh(source: MultiMesh, mesh: Mesh, to_root: Transform3D) -> MultiMesh:
\tvar multimesh := MultiMesh.new()
\tmultimesh.transform_format = MultiMesh.TRANSFORM_3D
\tmultimesh.use_colors = source.use_colors
\tmultimesh.instance_count = source.instance_count
\tmultimesh.mesh = mesh
\tmultimesh.buffer = source.buffer
\tif not to_root.is_equal_approx(Transform3D.IDENTITY):
\t\tfor i in multimesh.instance_count:
\t\t\tmultimesh.set_instance_transform(i, multimesh.get_instance_transform(i) * to_root)
\treturn multimesh

## The detail levels of an imported GLB (lists of parts), cached per path; empty when it cannot be loaded.
func _asset_levels(path: String, cache: Dictionary) -> Array:
\tif cache.has(path):
\t\treturn cache[path]
\tvar levels: Array = []
\tvar packed: PackedScene = load(path) as PackedScene if ResourceLoader.exists(path) else null
\tif packed == null:
\t\tpush_warning("Vegetation asset could not be loaded: " + path)
\telse:
\t\tvar root := packed.instantiate()
\t\tlevels = asset_levels(root)
\t\troot.free()
\t\tif levels.is_empty():
\t\t\tpush_warning("Vegetation asset has no mesh: " + path)
\tcache[path] = levels
\treturn levels

## Every MeshInstance3D under root as a part [mesh, transform to root, material override or null] of its level (node
## names ending in _LOD<n>, else level 0). The imported meshes are used as they are, so they keep their automatic LODs.
## Levels come back in order, at most MAX_LEVELS.
static func asset_levels(root: Node) -> Array:
\tvar levels := {}
\tfor node in root.find_children("*", "MeshInstance3D", true, false):
\t\tvar instance := node as MeshInstance3D
\t\tif instance.mesh == null or instance.mesh.get_surface_count() == 0:
\t\t\tcontinue
\t\tvar level := lod_level(String(instance.name))
\t\tif not levels.has(level):
\t\t\tlevels[level] = []
\t\tvar material := instance.material_override
\t\tif material == null and instance.mesh.get_surface_count() == 1:
\t\t\tmaterial = instance.get_surface_override_material(0)
\t\t(levels[level] as Array).append(_part(instance.mesh, _to_root(root, instance), material))
\tvar keys := levels.keys()
\tkeys.sort()
\tvar out: Array = []
\tfor key in keys:
\t\tif out.size() < MAX_LEVELS:
\t\t\tvar parts: Array = levels[key]
\t\t\tout.append(parts if parts.size() <= MAX_LEVEL_PARTS else [_part(merge_parts(parts))])
\treturn out

## The parts of a level as one ArrayMesh, their transforms and materials applied (it has no automatic LODs).
static func merge_parts(parts: Array) -> ArrayMesh:
\tvar target := ArrayMesh.new()
\tfor part in parts:
\t\t_append_surfaces(target, part[0], part[1], part[2])
\treturn target

static func _append_surfaces(target: ArrayMesh, mesh: Mesh, to_root: Transform3D, material: Material) -> void:
\tvar normal_basis := to_root.basis.inverse().transposed()
\tfor s in mesh.get_surface_count():
\t\tif target.get_surface_count() >= RenderingServer.MAX_MESH_SURFACES:
\t\t\treturn
\t\tvar arrays := mesh.surface_get_arrays(s)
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
\t\t# Only an ArrayMesh reports its primitive; other meshes (PrimitiveMesh) are triangles.
\t\tvar primitive := (mesh as ArrayMesh).surface_get_primitive_type(s) if mesh is ArrayMesh else Mesh.PRIMITIVE_TRIANGLES
\t\ttarget.add_surface_from_arrays(primitive, arrays)
\t\ttarget.surface_set_material(target.get_surface_count() - 1, material if material != null else mesh.surface_get_material(s))

## A shadow-only stand-in for the parts of a level: a closed spindle of IMPOSTOR_SIDES sides around their vertical axis,
## from their lowest to their highest point, widest (their widest reach) at the height where they reach furthest out.
static func impostor_mesh(parts: Array) -> ArrayMesh:
\tvar points := PackedVector3Array()
\tfor part in parts:
\t\tvar to_root: Transform3D = part[1]
\t\tfor point in (part[0] as Mesh).get_faces():
\t\t\tpoints.append(to_root * point)
\tvar box := AABB(points[0] if not points.is_empty() else Vector3.ZERO, Vector3.ZERO)
\tfor point in points:
\t\tbox = box.expand(point)
\tvar centre := box.get_center()
\tvar reach := 0.0
\tvar waist := centre.y
\tfor point in points:
\t\tvar out := Vector2(point.x - centre.x, point.z - centre.z).length()
\t\tif out > reach:
\t\t\treach = out
\t\t\twaist = point.y
\tvar bottom := Vector3(centre.x, box.position.y, centre.z)
\tvar top := Vector3(centre.x, box.end.y, centre.z)
\tvar faces := PackedVector3Array()
\tfor k in IMPOSTOR_SIDES:
\t\tvar a := TAU * k / IMPOSTOR_SIDES
\t\tvar b := TAU * (k + 1) / IMPOSTOR_SIDES
\t\tvar p := Vector3(centre.x + cos(a) * reach, waist, centre.z + sin(a) * reach)
\t\tvar q := Vector3(centre.x + cos(b) * reach, waist, centre.z + sin(b) * reach)
\t\tfaces.append_array(PackedVector3Array([top, q, p, bottom, p, q]))
\tvar arrays := []
\tarrays.resize(Mesh.ARRAY_MAX)
\tarrays[Mesh.ARRAY_VERTEX] = faces
\tvar mesh := ArrayMesh.new()
\tmesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
\t# Two-sided, so the spindle casts its full shadow whichever way the light comes.
\tvar material := StandardMaterial3D.new()
\tmaterial.cull_mode = BaseMaterial3D.CULL_DISABLED
\tmesh.surface_set_material(0, material)
\treturn mesh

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
