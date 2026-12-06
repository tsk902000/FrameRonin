// GDScript and README written next to a Terrain Editor export (original FrameRonin code).
import { CONTROL_ARRAY_FILE, MAX_SPLAT_SAMPLERS, usesControlArray } from './terrainSplat'

/**
 * Extends the world terrain_data.gd lookups with the paint layers and, when the terrain has holes, replaces the
 * HeightMapShape3D collision with a trimesh of the imported terrain.glb triangles (which already leave the holes open).
 * At run time paint_material and set_hole change the layers, the splat control maps, the mesh and the collision.
 */
export const TERRAIN_LAYERS_GD = `extends "res://terrain/terrain_data.gd"
## Paint layers of a FrameRonin terrain: material slots, wetness, holes and named regions.
## HeightMapShape3D cannot have holes. terrain.tscn keeps one on Ground so the terrain always has collision (also
## in the editor, and when the terrain data cannot load); when the terrain has holes, _ready replaces the shape at
## collision_path with a ConcavePolygonShape3D of the meshes under mesh_path, which terrain.glb cuts at every hole.
## Run-time edits: paint_material(pos, radius, slot) repaints the splat control maps (or the layers of the control
## map array above 16 slots); set_hole(pos, radius, cut) cuts or fills the ground, rebuilding the mesh and switching
## the collision between trimesh and height map. In a region-tiled world the region loader rebuilds both.
## The layers are stored on the project grid (data_path's side). When TerrainData reads a finer height grid
## (height_path: the detail grid of a region-tiled world), they are resampled onto it, nearest sample, at load.
## save_edits() writes the painted material slots and holes with the heights; restore_saved loads them back.

var slot_names := PackedStringArray()
var materials := PackedByteArray()
var wetness := PackedByteArray()
var holes := PackedByteArray()
var hole_count := 0
var regions: Array[Dictionary] = []

var _height_shape: HeightMapShape3D = null
var _height_transform := Transform3D.IDENTITY
var _control_images: Array[Image] = []
var _control_textures: Array[ImageTexture] = []
var _control_array: Texture2DArray = null
var _weights := PackedFloat32Array()

func _ready() -> void:
\tsuper._ready()
\t# A FrameRoninTerrain (Terrain add-on) as parent or at mesh_path may build its collision after this _ready.
\tvar terrain := get_node_or_null(mesh_path)
\tvar addon := get_parent().has_method("end_stroke") or (terrain != null and terrain.has_method("end_stroke"))
\tif not _restored.is_empty() and materials.size() == side * side:
\t\t_update_controls.call_deferred(Rect2i(0, 0, side, side))
\tif not collision_path.is_empty() and get_node_or_null(collision_path) == null and addon:
\t\t_bind_collision.call_deferred()
\t\treturn
\t_bind_collision()

## Keeps the height-map shape at collision_path and, with holes, swaps in a trimesh of the meshes under mesh_path.
func _bind_collision() -> void:
\tif collision_path.is_empty():
\t\treturn
\tvar shape_node := get_node_or_null(collision_path) as CollisionShape3D
\tif shape_node == null:
\t\tpush_warning("No CollisionShape3D at %s" % collision_path)
\t\treturn
\t_height_shape = shape_node.shape as HeightMapShape3D
\t_height_transform = shape_node.transform
\tif hole_count == 0 or mesh_path.is_empty() or shape_node.shape is ConcavePolygonShape3D:
\t\treturn
\tvar shape := build_collision_shape(shape_node.get_parent() as Node3D)
\tif shape == null:
\t\tpush_warning("No terrain mesh at %s; Ground keeps its HeightMapShape3D, so holes stay solid" % mesh_path)
\t\treturn
\tshape_node.transform = Transform3D.IDENTITY
\tshape_node.shape = shape

func load_data() -> bool:
\tif side > 1:
\t\treturn true
\tif not super.load_data():
\t\treturn false
\tvar parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(data_path))
\tif typeof(parsed) != TYPE_DICTIONARY or typeof((parsed as Dictionary).get("paint")) != TYPE_DICTIONARY:
\t\treturn true
\tvar paint: Dictionary = (parsed as Dictionary)["paint"]
\tvar layer_side := int((parsed as Dictionary).get("side", side))
\tfor slot in paint.get("slots", []):
\t\tslot_names.append(str((slot as Dictionary).get("name", "")))
\tmaterials = _layer(paint, "material", layer_side)
\twetness = _layer(paint, "wetness", layer_side)
\tholes = _layer(paint, "holes", layer_side)
\t_restore_layers(layer_side)
\thole_count = holes.count(1)
\t# Region boxes are in project-grid samples; scale them onto the height grid.
\tvar to_grid := float(side - 1) / float(maxi(1, layer_side - 1))
\tfor region in paint.get("regions", []):
\t\tvar box := (region as Dictionary).duplicate()
\t\tfor key in ["x0", "z0", "x1", "z1"]:
\t\t\tbox[key] = float(box.get(key, 0)) * to_grid
\t\tregions.append(box)
\treturn true

## A layer of the project grid (layer_side x layer_side) on the height grid (side x side), or empty when it is malformed.
func _layer(paint: Dictionary, key: String, layer_side: int) -> PackedByteArray:
\tvar bytes := Marshalls.base64_to_raw(str(paint.get(key, "")))
\tif layer_side < 2 or bytes.size() != layer_side * layer_side:
\t\tpush_warning("Terrain layer %s does not match the grid" % key)
\t\treturn PackedByteArray()
\tif layer_side == side:
\t\treturn bytes
\tvar image := Image.create_from_data(layer_side, layer_side, false, Image.FORMAT_L8, bytes)
\timage.resize(side, side, Image.INTERPOLATE_NEAREST)
\treturn image.get_data()

## Takes the material and hole layers of a copy restore_saved loaded (same grid; slot indices and holes in range).
func _restore_layers(layer_side: int) -> void:
\tvar paint: Variant = _restored.get("paint")
\tif typeof(paint) != TYPE_DICTIONARY or layer_side != side:
\t\treturn
\tvar saved_materials := _layer(paint, "material", layer_side)
\tvar saved_holes := _layer(paint, "holes", layer_side)
\tif saved_materials.size() == side * side and _highest(saved_materials) < maxi(1, slot_names.size()):
\t\tmaterials = saved_materials
\tif saved_holes.size() == side * side and _highest(saved_holes) <= 1:
\t\tholes = saved_holes
\t\t_indices_dirty = true

static func _highest(bytes: PackedByteArray) -> int:
\tvar top := 0
\tfor b in bytes:
\t\ttop = maxi(top, b)
\treturn top

## data_path's document with the edited heights, material slots and holes (on the project grid).
func _saved_doc() -> Dictionary:
\tvar doc := super._saved_doc()
\tvar paint: Variant = doc.get("paint")
\tif typeof(paint) != TYPE_DICTIONARY or materials.size() != side * side:
\t\treturn doc
\tvar project_side := int(doc.get("side", side))
\tvar layers: Dictionary = (paint as Dictionary).duplicate()
\tlayers["material"] = Marshalls.raw_to_base64(_on_project_grid(materials, project_side))
\tif holes.size() == side * side:
\t\tlayers["holes"] = Marshalls.raw_to_base64(_on_project_grid(holes, project_side))
\tdoc["paint"] = layers
\treturn doc

func _on_project_grid(layer: PackedByteArray, project_side: int) -> PackedByteArray:
\tif project_side == side:
\t\treturn layer
\tvar image := Image.create_from_data(side, side, false, Image.FORMAT_L8, layer)
\timage.resize(project_side, project_side, Image.INTERPOLATE_NEAREST)
\treturn image.get_data()

func _grid(world_position: Vector3) -> Vector2:
\tvar local := _to_local(world_position)
\treturn Vector2((local.x / span + 0.5) * (side - 1), (local.z / span + 0.5) * (side - 1))

func _index(world_position: Vector3) -> int:
\tif not load_data():
\t\treturn -1
\tvar g := _grid(world_position)
\treturn clampi(roundi(g.y), 0, side - 1) * side + clampi(roundi(g.x), 0, side - 1)

## True where the hole brush cut the ground (no mesh and no collision around this sample).
func is_hole(world_position: Vector3) -> bool:
\tvar i := _index(world_position)
\treturn i >= 0 and i < holes.size() and holes[i] != 0

## Index of the material slot painted under a global position, or -1.
func get_material_index(world_position: Vector3) -> int:
\tvar i := _index(world_position)
\tif i < 0 or i >= materials.size():
\t\treturn -1
\treturn materials[i]

## Name of the material slot painted under a global position, or "".
func get_material(world_position: Vector3) -> String:
\tvar slot := get_material_index(world_position)
\tif slot < 0 or slot >= slot_names.size():
\t\treturn ""
\treturn slot_names[slot]

## Wetness from 0 (dry) to 1 (soaked) under a global position.
func get_wetness(world_position: Vector3) -> float:
\tvar i := _index(world_position)
\tif i < 0 or i >= wetness.size():
\t\treturn 0.0
\treturn wetness[i] / 255.0

## Name of the last named region containing a global position, or "".
func get_region(world_position: Vector3) -> String:
\tif not load_data():
\t\treturn ""
\tvar g := _grid(world_position)
\tvar found := ""
\tfor region in regions:
\t\tif g.x >= float(region["x0"]) and g.x <= float(region["x1"]) and g.y >= float(region["z0"]) and g.y <= float(region["z1"]):
\t\t\tfound = str(region["name"])
\treturn found

## Trimesh of every triangle of the meshes under mesh_path, in the space of body (null when either is missing).
func build_collision_shape(body: Node3D) -> ConcavePolygonShape3D:
\tvar source := get_node_or_null(mesh_path)
\tif body == null or source == null:
\t\treturn null
\tvar to_body := body.global_transform.affine_inverse()
\tvar faces := PackedVector3Array()
\tfor child in source.find_children("*", "MeshInstance3D", true, false):
\t\tvar mesh_instance := child as MeshInstance3D
\t\tif mesh_instance.mesh == null:
\t\t\tcontinue
\t\tvar mesh_to_body := to_body * mesh_instance.global_transform
\t\tfor vertex in mesh_instance.mesh.get_faces():
\t\t\tfaces.append(mesh_to_body * vertex)
\tif faces.is_empty():
\t\treturn null
\tvar shape := ConcavePolygonShape3D.new()
\tshape.backface_collision = true
\tshape.set_faces(faces)
\treturn shape

# ---------- run-time painting ----------

## Paints material slot \`slot\` in a circle of \`radius\` metres (hard edge, like the editor brush).
func paint_material(world_position: Vector3, radius: float, slot: int) -> void:
\tif not load_data() or materials.size() != side * side or slot_names.is_empty():
\t\treturn
\tvar value := clampi(slot, 0, slot_names.size() - 1)
\tvar rect := _visit_circle(world_position, radius)
\tfor i in _circle_cells:
\t\tmaterials[i] = value
\t_update_controls(rect.grow(1).intersection(Rect2i(0, 0, side, side)))
\t_mark(rect)

## Cuts (cut = true) or fills the ground in a circle of \`radius\` metres; the mesh, collision and is_hole follow.
func set_hole(world_position: Vector3, radius: float, cut := true) -> void:
\tif not load_data():
\t\treturn
\tif holes.size() != side * side:
\t\tholes.resize(side * side)
\t\tholes.fill(0)
\tvar rect := _visit_circle(world_position, radius)
\tfor i in _circle_cells:
\t\tholes[i] = 1 if cut else 0
\thole_count = holes.count(1)
\t_indices_dirty = true
\t_mark(rect)

func _is_cut(index: int) -> bool:
\treturn index < holes.size() and holes[index] != 0

func _update_collision(rect: Rect2i) -> void:
\tvar shape_node := get_node_or_null(collision_path) as CollisionShape3D
\tif shape_node == null:
\t\treturn
\tif hole_count > 0:
\t\tvar trimesh := build_collision_shape(shape_node.get_parent() as Node3D)
\t\tif trimesh:
\t\t\tshape_node.transform = Transform3D.IDENTITY
\t\t\tshape_node.shape = trimesh
\t\treturn
\tif _height_shape == null:
\t\t# The terrain started with holes (a trimesh); the last hole was filled, so build the height map now.
\t\t_height_shape = HeightMapShape3D.new()
\t\t_height_shape.map_width = side
\t\t_height_shape.map_depth = side
\t\tvar step := span / maxf(1.0, side - 1.0)
\t\t_height_transform = Transform3D(Basis.IDENTITY.scaled(Vector3(step, step, step)), Vector3.ZERO)
\tif shape_node.shape != _height_shape:
\t\tshape_node.shape = _height_shape
\t\tshape_node.transform = _height_transform
\t\trect = Rect2i(0, 0, side, side)
\tsuper._update_collision(rect)

func _splat_material() -> ShaderMaterial:
\tvar root := get_node_or_null(mesh_path)
\tif root and "material" in root and root.get("material") is ShaderMaterial:
\t\treturn root.get("material") as ShaderMaterial
\tvar mesh := _terrain_mesh()
\treturn mesh.material_override as ShaderMaterial if mesh else null

## Recomputes the splat control maps (3 x 3 blend of the slot per sample, weights summing to 255) inside rect.
func _update_controls(rect: Rect2i) -> void:
\tvar material := _splat_material()
\tif material == null:
\t\treturn
\tvar maps := ceili(slot_names.size() / 4.0)
\tif _control_images.is_empty():
\t\tfor k in maps:
\t\t\t_control_images.append(_control_image(material, k))
\tfor z in range(rect.position.y, rect.end.y):
\t\tfor x in range(rect.position.x, rect.end.x):
\t\t\t_control_texel(x, z)
\tif material.get_shader_parameter("control_maps") is TextureLayered:
\t\t_update_control_array(material)
\t\treturn
\tfor k in maps:
\t\tif k < _control_textures.size():
\t\t\t_control_textures[k].update(_control_images[k])
\t\telse:
\t\t\tvar texture := ImageTexture.create_from_image(_control_images[k])
\t\t\t_control_textures.append(texture)
\t\t\tmaterial.set_shader_parameter("control_map_%d" % k, texture)

## Above 16 slots the control maps are the layers of one Texture2DArray; the first edit swaps in an editable copy.
func _update_control_array(material: ShaderMaterial) -> void:
\tif _control_array == null:
\t\t_control_array = Texture2DArray.new()
\t\t_control_array.create_from_images(_control_images)
\t\tmaterial.set_shader_parameter("control_maps", _control_array)
\t\treturn
\tfor k in _control_images.size():
\t\t_control_array.update_layer(_control_images[k], k)

func _control_image(material: ShaderMaterial, k: int) -> Image:
\tvar image: Image = null
\tvar layered := material.get_shader_parameter("control_maps") as TextureLayered
\tif layered:
\t\tif k < layered.get_layers():
\t\t\timage = layered.get_layer_data(k)
\telse:
\t\tvar texture := material.get_shader_parameter("control_map_%d" % k) as Texture2D
\t\tif texture:
\t\t\timage = texture.get_image()
\tif image and not image.is_empty():
\t\timage = image.duplicate() as Image
\t\timage.decompress()
\t\timage.convert(Image.FORMAT_RGBA8)
\t\t# The control maps are on the project grid; a detail height grid edits them at its own resolution.
\t\tif image.get_width() != side or image.get_height() != side:
\t\t\timage.resize(side, side, Image.INTERPOLATE_BILINEAR)
\t\treturn image
\timage = Image.create_empty(side, side, false, Image.FORMAT_RGBA8)
\tfor z in side:
\t\tfor x in side:
\t\t\t_control_texel_into(image, k, x, z)
\treturn image

func _control_texel(x: int, z: int) -> void:
\tfor k in _control_images.size():
\t\t_control_texel_into(_control_images[k], k, x, z)

func _control_texel_into(image: Image, map: int, x: int, z: int) -> void:
\tvar count := slot_names.size()
\t_weights.resize(count)
\t_weights.fill(0.0)
\tvar total := 0.0
\tfor dz in range(-1, 2):
\t\tfor dx in range(-1, 2):
\t\t\tvar nx := x + dx
\t\t\tvar nz := z + dz
\t\t\tif nx < 0 or nz < 0 or nx >= side or nz >= side:
\t\t\t\tcontinue
\t\t\tvar w := float(4 >> (absi(dx) + absi(dz)))
\t\t\t_weights[mini(count - 1, materials[nz * side + nx])] += w
\t\t\ttotal += w
\tvar largest := 0
\tvar sum := 0
\tvar bytes := PackedInt32Array()
\tbytes.resize(count)
\tfor s in count:
\t\tbytes[s] = roundi(_weights[s] / total * 255.0)
\t\tsum += bytes[s]
\t\tif bytes[s] > bytes[largest]:
\t\t\tlargest = s
\tbytes[largest] += 255 - sum
\tvar color := Color(0.0, 0.0, 0.0, 0.0)
\tfor channel in 4:
\t\tvar s := map * 4 + channel
\t\tif s < count:
\t\t\tcolor[channel] = (bytes[s] + 0.5) / 255.0
\timage.set_pixel(x, z, color)
`

/** TERRAIN_LAYERS_GD for a project folder ('terrain' for the Terrain Editor, 'world' for a refined world). */
export function terrainLayersScript(dir: string): string {
  return TERRAIN_LAYERS_GD.replace('extends "res://terrain/terrain_data.gd"', `extends "res://${dir}/terrain_data.gd"`)
}

export interface TerrainReadmeInfo {
  side: number; heightmap: number; slots: number; textures: number; droppedTextures: number; regions: number; holes: number
  plants: number; textureArray: boolean; water: boolean
  /** Plant asset files bundled in terrain/vegetation/. */
  assets?: number
  /** Format of terrain/terrain.project.json (frameronin-terrain-3, -4 with flowers, -5 above 16 slots). */
  format: string
}

/** README line for the splat material: separate control maps, or one control map array above 16 slots. */
function splatLine(slots: number): string {
  const head = 'terrain/terrain_splat.tres   ShaderMaterial (terrain_splat.gdshader) blending ' + slots + ' material slots by '
  return usesControlArray(slots)
    ? head + CONTROL_ARRAY_FILE + ', a Texture2DArray with one RGBA layer per 4 slots (weights sum to 255), with cloud shadows.'
    : head + 'control.png' + (slots > 4 ? ' and control2.png ...' : '') + ' (RGBA = 4 slots per map, weights sum to 255), with cloud shadows.'
}

export function terrainReadme(info: TerrainReadmeInfo): string {
  return [
    'FrameRonin terrain export (Godot 4)',
    '',
    'main.tscn                    Terrain, the environment (terrain/environment.tscn) and an overview camera.',
    'terrain/terrain.tscn         Mesh (terrain.glb + splat material), Ground collision, TerrainData, Regions, Vegetation, Navigation'
      + (info.water ? ' and Sea.' : '.'),
    'terrain/terrain.glb          Height grid ' + info.side + 'x' + info.side + ' with baked colours; triangles touching a hole are cut.',
    splatLine(info.slots),
    'terrain/materials/           Material library: library.json (names, colours, tiling, control channel) and ' + info.textures + ' texture(s)'
      + (info.textureArray ? '; slot_array.png packs all of them into one Texture2DArray.' : '.'),
    'terrain/tint.png, wetness.png Colour tint (RGB + amount) and wetness maps, written only when painted.',
    '                             Data maps ship .import files (lossless, no mipmaps, no alpha-border fix) so Godot keeps the weights exact.',
    'terrain/terrain_layers.gd    TerrainData: get_height, get_normal, is_hole, get_material, get_wetness, get_region;',
    '                             run-time edits: set_height, deform, flatten, paint_material and set_hole (mesh, collision and plants follow);',
    '                             save_edits() writes them as a terrain project to user:// (restore_saved loads it back at start).',
    'terrain/environment.tscn     Cloud sky, fog, a day/night sun and rain or snow; environment.gd set_weather() and set_cloud_cover().',
    'terrain/navigation.gd        NavigationRegion3D baked at start from the ground, trunks and rocks; it bakes again after terrain edits.',
    'terrain/vegetation.gd        ' + info.plants + ' painted plant(s) as MultiMesh with detail levels (trees are culled beyond the last);',
    '                             trunks and rocks get static collision.',
    ...(info.assets ? ['terrain/vegetation/           ' + info.assets + ' plant asset file(s) from the Asset Dock (GLB meshes, sprite PNGs);'
      + ' terrain.project.json leaves them out, so import them again after "Load project".'] : []),
    'terrain/terrain.project.json The Terrain Editor project (format ' + info.format + '); reopen it in FrameRonin to keep editing.',
    'terrain/heightmap.r16        ' + info.heightmap + 'x' + info.heightmap + ' little-endian unsigned 16-bit heights; heightmap16.png holds the same values.',
    '',
    info.holes
      ? 'Holes: ' + info.holes + ' sample(s) are cut. Ground ships a HeightMapShape3D (no holes), so there is always collision, also in the editor;'
        + ' when the scene runs, terrain_layers.gd replaces it with a ConcavePolygonShape3D of the terrain.glb triangles, which leave the holes open.'
      : 'Holes: none, so Ground uses a HeightMapShape3D.',
    'Textures: the splat shader declares at most ' + MAX_SPLAT_SAMPLERS + ' samplers (one control map per 4 slots, or one control array above 16'
      + ' slots, tint.png, wetness.png, then slot textures).'
      + ' WebGL 2 and many mobile GPUs give a shader 16 texture units, and the Compatibility renderer binds its own textures down to unit 7.'
      + (info.textureArray ? ' More textured slots than separate samplers allow, so every slot texture is one layer of materials/slot_array.png.' : '')
      + (info.droppedTextures ? ' ' + info.droppedTextures + ' textured slot(s) over that budget use their colour; their textures stay in terrain.project.json.' : ''),
    'Regions: ' + info.regions + ' named Area3D box(es) under Terrain/Regions (metadata/name, metadata/region_id); get_region(pos) returns the name.',
    'Add *.json to the export filter of your export preset so TerrainData can read its files in exported builds.',
    '',
  ].join('\n')
}
