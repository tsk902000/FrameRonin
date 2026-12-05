/** Shared types for the local building and town generator (original geometry, no publisher assets). */

export const buildingStyles = ['wuxia', 'forest', 'city', 'desert', 'wasteland', 'mixed'] as const
export type BuildingStyle = typeof buildingStyles[number]

export const layouts = ['single', 'lane', 'grid', 'cluster', 'curve'] as const
export type TownLayout = typeof layouts[number]

/** 'auto' uses the class default. Chinese roofs: 歇山 xieshan, 庑殿 wudian, 攒尖 cuanjian, 硬山 yingshan. */
export const roofs = ['auto', 'xieshan', 'wudian', 'cuanjian', 'yingshan', 'gable', 'flat', 'shed', 'dome', 'vault'] as const
export type Roof = typeof roofs[number]
export type RoofKind = Exclude<Roof, 'auto'>

export const doorStyles = ['plain', 'double', 'arched', 'open', 'garage'] as const
export type DoorStyle = typeof doorStyles[number]

export const landmarks = ['none', 'well', 'fountain', 'plaza', 'stage', 'market', 'tree', 'pagoda', 'shrine', 'noticeBoard', 'statue', 'bellTower', 'pond'] as const
export type Landmark = typeof landmarks[number]

/** 'moat' is a city wall with a water moat outside it and a bridge in front of every gate. */
export const enclosures = ['none', 'fence', 'palisade', 'wall', 'moat'] as const
export type Enclosure = typeof enclosures[number]

export const categories = ['dwelling', 'inn', 'shop', 'sacred', 'workshop', 'civic', 'defense', 'bridge', 'water'] as const
export type BuildingCategory = typeof categories[number]

export type Trilingual = { zh: string; en: string; ja: string }

/**
 * Geometry primitives; each maps to a Godot primitive mesh (BoxMesh, PrismMesh, CylinderMesh, SphereMesh).
 * 'mesh' is a triangle mesh carried in Part.mesh and written as an ArrayMesh (curved eaves).
 */
export type PartShape = 'box' | 'prism' | 'cylinder' | 'dome' | 'mesh'

/**
 * Triangle mesh in part space (flat xyz arrays). Triangles wind counter-clockwise seen from outside, so
 * (b - a) × (c - a) points out of the surface; `normals` holds one unit normal per vertex.
 */
export type PartMeshData = { positions: readonly number[]; normals: readonly number[]; triangles: readonly number[] }

/**
 * Which eave geometry a part belongs to. A roof with upturned eaves carries both sets: 'straight' primitive skirts and
 * corner pieces, and a 'curved' triangle mesh. Exactly one set is used (see partsFor in buildingEaves.ts).
 */
export type EaveSet = 'straight' | 'curved'

/**
 * One mesh in building space. (x, y, z) is the centre of the part, (w, h, d) its size along local x, y and z.
 * Rotation uses Godot's YXZ Euler order in radians. A prism is a triangle across x with the ridge along z.
 * Cylinders and domes use w and d as the local x and z diameters; `top` is the top-to-bottom radius ratio.
 */
export type Part = {
  name: string
  shape?: PartShape
  x: number; y: number; z: number
  w: number; h: number; d: number
  rx?: number; ry?: number; rz?: number
  color: string
  solid?: boolean
  /** wall: receives the wall texture; glow: windows and lamps that light up at night. */
  role?: 'wall' | 'glow'
  segments?: number
  top?: number
  /** Prism apex position across x, 0..1 (Godot PrismMesh.left_to_right). */
  apex?: number
  /** Triangles of a 'mesh' part; w, h and d then give its bounding box size. */
  mesh?: PartMeshData
  eaves?: EaveSet
}

export type BuildParams = {
  width: number; depth: number; floors: number; floorHeight: number; plinth: number
  roof: RoofKind; roofPitch: number; overhang: number; eaveCurve: number; doubleEave: boolean
  windows: number; windowSize: number; door: DoorStyle
  balcony: boolean; columns: boolean; sign: boolean; chimney: boolean; lanterns: boolean
  wall: string; tile: string; trim: string; accent: string
}

export type BuildContext = { p: BuildParams; rand: () => number; style: BuildingStyle }

export type BuildingClass = {
  id: string
  style: BuildingStyle
  category: BuildingCategory
  names: Trilingual
  /** Whether a town may place this class on a street plot. */
  plot: boolean
  roofs: readonly RoofKind[]
  footprint: { w: readonly [number, number]; d: readonly [number, number] }
  floors: readonly [number, number]
  defaults: Partial<BuildParams>
  tags?: string
  build: (ctx: BuildContext) => Part[]
}

export type Vec2 = { x: number; z: number }

export type TownItemKind = 'building' | 'landmark' | 'enclosure' | 'gate'

/** A placed object. rotY is the yaw in degrees (Godot convention, the local +z front turns towards +x). */
export type TownItem = {
  id: string
  kind: TownItemKind
  classId: string
  style: BuildingStyle
  x: number; y: number; z: number
  rotY: number
  footprint: { w: number; d: number }
  floors: number
  parts: Part[]
  /** Parameters the building was generated with (buildings only). */
  params?: BuildParams
  /** Seed for random details, kept so an override can rebuild the same building. */
  seed?: number
  overridden?: boolean
}

export type Street = { id: string; points: Vec2[]; width: number; color: string }

export type TownBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

export type Town = {
  buildings: TownItem[]
  props: TownItem[]
  streets: Street[]
  plaza?: { x: number; z: number; radius: number }
  bounds: TownBounds
  night: boolean
}

/** Parameters one building overrides on top of the town recipe (floors has its own override field). */
export type BuildingParamPatch = Partial<Omit<BuildParams, 'floors'>>
export type BuildingOverride = { x?: number; z?: number; rotY?: number; y?: number; floors?: number; classId?: string; params?: BuildingParamPatch }
export type BuildingOverrides = Readonly<Record<string, BuildingOverride>>
