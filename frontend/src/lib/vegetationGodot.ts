// Vegetation of world and terrain exports (original FrameRonin code): chunked MultiMeshInstance3D nodes per plant
// part with detail levels (visibility ranges, no never-culled trees), optional far-level shadow casting and shadow
// proxies, imported plant assets (GLB meshes, sprite billboards) and the trunk and rock collision data vegetation.gd
// builds at start.
import type JSZip from 'jszip'
import { assetFileName, assetList, type PlantAsset, type PlantAssets } from './plantAssets'
import type { SceneText } from './worldGodotScene'
import type { VegetationInstance, VegetationKind } from './worldTypes'

export const FLOATS_PER_INSTANCE = 16
export const VEGETATION_ASSET_DIR = 'vegetation'

/** Export settings of the vegetation: the Asset Dock slots and how detail levels cast shadows. */
export interface VegetationExportOptions {
  /** Imported GLB meshes or sprite PNGs that replace the procedural shape of their plant kind. */
  assets?: PlantAssets
  /** False: only the nearest detail level casts shadows (cheaper). Default true. */
  farShadows?: boolean
  /**
   * True: plants with detail levels cast their shadows from a shadow-only copy of their lowest-detail mesh (a shadow
   * proxy) instead of the visible levels (cheaper). Default false.
   */
  shadowProxies?: boolean
  /**
   * True: the Vegetation node gets vegetation.gd even without plants, so plants painted later (the Terrain add-on's
   * plant brush) have detail levels and collision. Default false.
   */
  scriptAlways?: boolean
  /**
   * True: the vegetation is exactly the plant list of the exported terrain.project.json. The Vegetation node is
   * stamped (metadata/frameronin_plant_list) so the Terrain add-on may rebuild it from that list when the scene loads.
   */
  fromPlantList?: boolean
  /**
   * True: beyond the first detail level, plants with detail levels cast their shadows from a shadow-only impostor (a
   * low-poly spindle fitted to the lowest level's bounds) instead of the visible levels; level 0 keeps its own shadow.
   * Needs farShadows; takes the place of shadowProxies. Default false.
   */
  shadowImpostors?: boolean
}

/**
 * Godot import settings of a plant asset GLB: automatic mesh LODs and shadow meshes are generated on import, and
 * vegetation.gd hands the imported meshes to its MultiMeshes unchanged, so they keep those LODs.
 */
export const PLANT_GLB_IMPORT = [
  '[remap]', '', 'importer="scene"', 'type="PackedScene"', '', '[params]', '',
  'meshes/generate_lods=true', 'meshes/create_shadow_meshes=true', '',
].join('\n')

export interface VegetationNodeOptions extends VegetationExportOptions {
  span: number
  /** res:// folder holding vegetation.gd (detail levels, assets, collision) and the vegetation/ asset files. */
  dir: string
}

type Part = VegetationKind | 'trunk'
interface PartShape { type: 'CylinderMesh' | 'SphereMesh'; mesh: string[]; offset: number; lods: string[][] }

const cone = (segments: number) => ['top_radius = 0.0', 'bottom_radius = 1.3', 'height = 4.2', `radial_segments = ${segments}`, 'rings = 1']
const crown = (segments: number, rings: number) => ['radius = 1.6', 'height = 2.8', `radial_segments = ${segments}`, `rings = ${rings}`]
const stem = (segments: number) => ['top_radius = 0.14', 'bottom_radius = 0.22', 'height = 2.0', `radial_segments = ${segments}`, 'rings = 1']

const PART_ORDER: readonly Part[] = ['conifer', 'broadleaf', 'trunk', 'shrub', 'rock', 'flower']
/** Level 0 mesh and the lower detail levels (fewer segments) of each procedural part. */
const PARTS: Readonly<Record<Part, PartShape>> = {
  conifer: { type: 'CylinderMesh', mesh: cone(7), offset: 2.9, lods: [cone(4), cone(3)] },
  broadleaf: { type: 'SphereMesh', mesh: crown(8, 4), offset: 3.2, lods: [crown(5, 2), crown(4, 1)] },
  trunk: { type: 'CylinderMesh', mesh: stem(5), offset: 1, lods: [stem(3)] },
  shrub: { type: 'SphereMesh', mesh: ['radius = 0.8', 'height = 1.0', 'radial_segments = 6', 'rings = 3'], offset: 0.4, lods: [] },
  rock: { type: 'SphereMesh', mesh: ['radius = 0.7', 'height = 0.8', 'radial_segments = 5', 'rings = 2'], offset: 0.15, lods: [] },
  flower: { type: 'SphereMesh', mesh: ['radius = 0.3', 'height = 0.42', 'radial_segments = 6', 'rings = 3'], offset: 0.2, lods: [] },
}
const TRUNK_TINT: readonly [number, number, number] = [0.33, 0.24, 0.17]
const RANGE_MARGIN = 8
const TREES: readonly VegetationKind[] = ['conifer', 'broadleaf']

const num = (n: number): string => {
  const v = Math.round(n * 1000) / 1000
  return Object.is(v, -0) ? '0' : String(v)
}
const text = (s: string) => JSON.stringify(s)
const isTree = (kind: VegetationKind) => TREES.includes(kind)

/**
 * End distance (metres) of each detail level of a part on a map `span` metres wide. Trees have three levels and are
 * culled beyond the last (far enough for the overview camera); trunks drop out after the second; shrubs, rocks and
 * flowers have one level (vegetation.gd spreads the artist-made levels of a GLB asset over it).
 */
export function vegetationRanges(part: Part, span: number): number[] {
  const tree = [Math.max(50, span * 0.15), Math.max(120, span * 0.5), Math.max(300, span * 2.5)]
  if (part === 'conifer' || part === 'broadleaf') return tree
  if (part === 'trunk') return tree.slice(0, 2)
  return [part === 'flower' ? Math.max(40, span * 0.3) : Math.max(60, span * 0.5)]
}

/** 16 floats per instance: a 3x4 row-major transform (rotation about Y, scale) then RGBA. */
function instanceFloats(v: VegetationInstance, part: Part, heightScale: number): number[] {
  const s = v.scale, sy = s * heightScale, c = Math.cos(v.rotation), n = Math.sin(v.rotation)
  const tint = part === 'trunk' ? TRUNK_TINT : v.tint
  return [c * s, 0, n * s, v.x, 0, sy, 0, v.y + PARTS[part].offset * sy, -n * s, 0, c * s, v.z, tint[0], tint[1], tint[2], 1]
}

/** An asset instance stands on its origin: uniform scale (times the mesh scale), white so the asset keeps its colours. */
function assetFloats(v: VegetationInstance, asset: PlantAsset): number[] {
  const s = v.scale * (asset.type === 'mesh' ? asset.size : 1), c = Math.cos(v.rotation), n = Math.sin(v.rotation)
  return [c * s, 0, n * s, v.x, 0, s, 0, v.y, -n * s, 0, c * s, v.z, 1, 1, 1, 1]
}

const chunks = (span: number) => Math.min(6, Math.max(1, Math.round(span / 64)))

/** "cx_cz" chunk of a plant on a chunks × chunks grid over the map. */
function chunkOf(v: VegetationInstance, span: number, count: number): string {
  const cx = Math.min(count - 1, Math.max(0, Math.floor((v.x / span + 0.5) * count)))
  const cz = Math.min(count - 1, Math.max(0, Math.floor((v.z / span + 0.5) * count)))
  return `${cx}_${cz}`
}

interface Group { part: Part; floats: number[]; members: VegetationInstance[] }

/** Instances per "part_cx_cz" key; a tree kind with an asset has no separate trunk part. */
function groupVegetation(vegetation: readonly VegetationInstance[], span: number, assets: PlantAssets): Map<string, Group> {
  const groups = new Map<string, Group>(), count = chunks(span)
  const push = (part: Part, v: VegetationInstance, floats: number[]) => {
    const key = `${part}_${chunkOf(v, span, count)}`
    const group = groups.get(key) ?? { part, floats: [], members: [] }
    group.floats.push(...floats)
    group.members.push(v)
    groups.set(key, group)
  }
  for (const v of vegetation) {
    const asset = assets[v.kind]
    push(v.kind, v, asset ? assetFloats(v, asset) : instanceFloats(v, v.kind, 1))
    if (isTree(v.kind) && !asset) push('trunk', v, instanceFloats(v, 'trunk', v.kind === 'conifer' ? 0.5 : 1))
  }
  return groups
}

/** Collision of trunks (cylinders) and rocks (spheres): x, y, z, radius, height per plant; height 0 is a sphere. */
function colliderFloats(members: readonly VegetationInstance[], part: Part, asset?: PlantAsset): number[] {
  const k = asset?.type === 'mesh' ? asset.size : 1
  if (part === 'rock') return members.flatMap(v => [v.x, v.y + 0.15 * v.scale * k, v.z, 0.5 * v.scale * k, 0])
  const trunks = part === 'trunk' || (!!asset && part !== 'shrub' && part !== 'flower')
  if (!trunks) return []
  return members.flatMap(v => {
    const sy = v.scale * k * (v.kind === 'conifer' ? 0.5 : 1)
    return [v.x, v.y + sy, v.z, 0.25 * v.scale * k, 2 * sy]
  })
}

/** Writes the asset files of the dock into <dir>/vegetation/ and returns how many were bundled. */
export function writeVegetationAssets(zip: JSZip, dir: string, assets?: PlantAssets): number {
  const list = assetList(assets)
  for (const asset of list) {
    const path = `${dir}/${VEGETATION_ASSET_DIR}/${assetFileName(asset)}`
    zip.file(path, asset.data)
    if (asset.type === 'mesh') zip.file(path + '.import', PLANT_GLB_IMPORT)
  }
  return list.length
}

/** Shared sub-resources: the plant material and each mesh, made once on first use. */
class VegetationResources {
  private meshes = new Map<string, string>()
  private material = ''
  private scene: SceneText
  private dir: string

  constructor(scene: SceneText, dir: string) {
    this.scene = scene
    this.dir = dir
  }

  private plantMaterial(): string {
    if (!this.material) this.material = this.scene.sub('StandardMaterial3D', 'VegetationMaterial', ['vertex_color_use_as_albedo = true', 'roughness = 0.9'])
    return this.material
  }

  /** Procedural mesh of a part at a detail level (0 = full). */
  mesh(part: Part, level = 0): string {
    const id = level ? `Mesh_${part}_lod${level}` : 'Mesh_' + part
    if (!this.meshes.has(id)) {
      const props = level ? PARTS[part].lods[level - 1] : PARTS[part].mesh
      this.meshes.set(id, this.scene.sub(PARTS[part].type, id, ['material = ' + this.plantMaterial(), ...props]))
    }
    return this.meshes.get(id)!
  }

  /** A camera-facing quad (turning about Y) textured with a sprite asset, standing on its lower edge. */
  sprite(asset: PlantAsset): string {
    const id = 'Sprite_' + asset.kind
    if (!this.meshes.has(id)) {
      const texture = this.scene.ext('Texture2D', `res://${this.dir}/${VEGETATION_ASSET_DIR}/${assetFileName(asset)}`)
      const material = this.scene.sub('StandardMaterial3D', 'SpriteMaterial_' + asset.kind, ['transparency = 2', 'alpha_scissor_threshold = 0.5',
        'cull_mode = 2', 'albedo_texture = ' + texture, 'roughness = 1.0', 'billboard_mode = 2', 'billboard_keep_scale = true'])
      const height = asset.size, width = height * asset.width / Math.max(1, asset.height)
      this.meshes.set(id, this.scene.sub('QuadMesh', id, ['material = ' + material, `size = Vector2(${num(width)}, ${num(height)})`,
        `center_offset = Vector3(0, ${num(height / 2)}, 0)`]))
    }
    return this.meshes.get(id)!
  }
}

/** Node properties of a group: detail levels for procedural parts and meshes, one level for sprites. */
function levelProps(group: Group, resources: VegetationResources, asset: PlantAsset | undefined, o: VegetationNodeOptions): string[] {
  const ranges = vegetationRanges(group.part, o.span), far = ranges[ranges.length - 1]
  const shadows = ['metadata/far_shadows = ' + (o.farShadows ?? true), ...(o.shadowProxies ? ['metadata/shadow_proxy = true'] : []),
    ...(o.shadowImpostors ? ['metadata/shadow_impostor = true'] : [])]
  if (asset?.type === 'sprite') return ['cast_shadow = 0', `visibility_range_end = ${num(far)}`, `visibility_range_end_margin = ${RANGE_MARGIN}.0`]
  const lodRanges = 'metadata/lod_ranges = PackedFloat32Array(' + ranges.map(num).join(', ') + ')'
  if (asset) {
    // asset_size lets the Terrain add-on's plant brush scale new instances like the exported ones.
    return [`metadata/asset = ${text(`res://${o.dir}/${VEGETATION_ASSET_DIR}/${assetFileName(asset)}`)}`,
      'metadata/fallback_mesh = ' + resources.mesh(group.part), lodRanges, ...shadows, 'metadata/asset_size = ' + num(asset.size)]
  }
  const lods = PARTS[group.part].lods.map((_, k) => resources.mesh(group.part, k + 1))
  // With a shadow proxy, level 0 (this node's own mesh) leaves its shadow to the proxy as well (an impostor leaves it).
  const proxied = o.shadowProxies && !(o.shadowImpostors && (o.farShadows ?? true))
  return [...(lods.length && proxied ? ['cast_shadow = 0'] : []), `visibility_range_end = ${num(ranges[0])}`,
    `visibility_range_end_margin = ${RANGE_MARGIN}.0`, ...(lods.length ? [lodRanges, 'metadata/lod_meshes = [' + lods.join(', ') + ']', ...shadows] : [])]
}

function multimesh(scene: SceneText, key: string, group: Group, mesh: string | null): string {
  return scene.sub('MultiMesh', 'MultiMesh_' + key, ['transform_format = 1', 'use_colors = true',
    'instance_count = ' + group.floats.length / FLOATS_PER_INSTANCE, ...(mesh ? ['mesh = ' + mesh] : []),
    'buffer = PackedFloat32Array(' + group.floats.map(num).join(', ') + ')'])
}

/**
 * Vegetation node: chunked MultiMeshInstance3D per plant part. Procedural parts show level 0 up to the first range and
 * list their lower levels in metadata (vegetation.gd adds them); a kind with a GLB asset lists the file instead and a
 * sprite asset is a billboard quad. Trunk and rock instances carry metadata/colliders for vegetation.gd's collision.
 */
export function addVegetationNodes(scene: SceneText, vegetation: readonly VegetationInstance[], options: VegetationNodeOptions): void {
  const script = vegetation.length || options.scriptAlways ? scene.ext('Script', `res://${options.dir}/vegetation.gd`) : ''
  scene.node('Vegetation', { type: 'Node3D' }, '.', [...(script ? ['script = ' + script] : []),
    ...(options.fromPlantList ? ['metadata/frameronin_plant_list = true'] : [])])
  if (!vegetation.length) return
  const assets = options.assets ?? {}
  const groups = groupVegetation(vegetation, options.span, assets)
  const resources = new VegetationResources(scene, options.dir)
  const rank = (key: string) => PART_ORDER.indexOf(key.split('_')[0] as Part)
  for (const key of [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
    const group = groups.get(key)!
    const asset = group.part === 'trunk' ? undefined : assets[group.part]
    const mesh = !asset ? resources.mesh(group.part) : asset.type === 'sprite' ? resources.sprite(asset) : null
    const colliders = colliderFloats(group.members, group.part, asset)
    scene.node(group.part[0].toUpperCase() + key.slice(1), { type: 'MultiMeshInstance3D' }, 'Vegetation', [
      'multimesh = ' + multimesh(scene, key, group, mesh), ...levelProps(group, resources, asset, options),
      'metadata/kind = ' + text(group.part),
      ...(colliders.length ? ['metadata/colliders = PackedFloat32Array(' + colliders.map(num).join(', ') + ')'] : []),
    ])
  }
}
