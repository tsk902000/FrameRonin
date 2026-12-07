// Typed data model shared by the world generator, its previews and its Godot export.
import type { Surface, Terrain } from './terrain'
import type { TerrainPaint } from './terrainPaint'

export const WORLD_SHAPES = ['island', 'mainland', 'archipelago', 'peninsula'] as const
export const WORLD_CLIMATES = ['temperate', 'arid', 'cold', 'volcanic'] as const
export const WORLD_WEATHER = ['clear', 'rain', 'snow'] as const
export const WORLD_SIDES = [65, 129, 257] as const
export const HEIGHTMAP_SIZES = [0, 512, 1024, 2048, 4096] as const
export const PAD_SHAPES = ['circle', 'rect'] as const
/** Region-tiled terrain output: 'auto' tiles large exports, 'off' keeps one terrain.glb, a number is N × N regions. */
export const REGION_TILES = ['auto', 'off', 2, 4, 8, 16] as const
export type RegionTiles = typeof REGION_TILES[number]

export type WorldShape = typeof WORLD_SHAPES[number]
export type WorldClimate = typeof WORLD_CLIMATES[number]
export type WorldWeather = typeof WORLD_WEATHER[number]

export interface WorldOptions {
  seed: string
  shape: WorldShape
  climate: WorldClimate
  side: typeof WORLD_SIDES[number]
  /** World width in metres. */
  span: number
  /** Sea level as a percentage of the height range. */
  water: number
  siteCount: number
  /** 0-100: hotspot count, vegetation and extra road loops. */
  density: number
  /** 0-100 strength of each landform pass. */
  ridges: number
  terraces: number
  erosion: number
  /** 0-100: how many cells become rivers. */
  rivers: number
  /** Flat town pad half-size in metres (radius, or half of the long side). */
  padRadius: number
  padShape: typeof PAD_SHAPES[number]
  /** Short side divided by long side for rectangular pads. */
  padAspect: number
  weather: WorldWeather
  /** One factor applied to terrain, water, roads, markers and vegetation in the Godot export. */
  exportScale: number
  /** 16-bit heightmap resolution; 0 keeps the generator grid. */
  heightmapSize: typeof HEIGHTMAP_SIZES[number]
  /** Terrain output as N × N regions (per-region GLB with LOD meshes and collision chunks, plus a loader scene). */
  regionTiles: RegionTiles
  /** Tiled regions take their meshes and collision from the 513/1025 detail grid of 2048/4096 heightmaps. */
  regionDetail: boolean
  /**
   * Large output: with a 2048/4096 heightmap, rivers, roads, town pads, climate and vegetation are generated on the
   * 513/1025 detail grid instead of the `side` grid (which then only shapes the landform). Ignored for refined terrains.
   */
  detailGenerator: boolean
}

export const defaultWorld: WorldOptions = {
  seed: 'Jade Coast', shape: 'island', climate: 'temperate', side: 129, span: 384, water: 28, siteCount: 4,
  density: 50, ridges: 45, terraces: 25, erosion: 40, rivers: 50,
  padRadius: 14, padShape: 'circle', padAspect: 0.65, weather: 'clear', exportScale: 1, heightmapSize: 0,
  regionTiles: 'auto', regionDetail: true, detailGenerator: false,
}

export const BIOMES = ['sea', 'coast', 'grassland', 'forest', 'plateau', 'desert', 'snowfield', 'volcano'] as const
export type BiomeName = typeof BIOMES[number]
/** sRGB colours for each biome, indexed like BIOMES. */
export const BIOME_COLORS: Readonly<Record<BiomeName, readonly [number, number, number]>> = {
  sea: [35, 102, 128], coast: [214, 198, 150], grassland: [118, 150, 84], forest: [56, 102, 64],
  plateau: [150, 132, 98], desert: [221, 178, 112], snowfield: [236, 240, 246], volcano: [72, 60, 58],
}

export const HOTSPOT_TYPES = ['town', 'pass', 'ruins', 'lake', 'lookout', 'landmark'] as const
export type HotspotType = typeof HOTSPOT_TYPES[number]

/** Plant kinds; new kinds go at the end, since saved plants store the index. */
export const VEGETATION_KINDS = ['conifer', 'broadleaf', 'shrub', 'rock', 'flower'] as const
export type VegetationKind = typeof VEGETATION_KINDS[number]

export const WATER_NONE = 0, WATER_SEA = 1, WATER_LAKE = 2, WATER_RIVER = 3
export const ROAD_NONE = 0, ROAD_TRAIL = 1, ROAD_MAIN = 2, ROAD_BRIDGE = 3

export interface WorldPoint { x: number; y: number; z: number }

export interface SiteFootprint {
  shape: 'circle' | 'rect'
  /** Radius of the guaranteed flat area (half of the short side for rectangles). */
  radius: number
  /** Full long side and short side in metres; equal to the diameter for circles. */
  width: number
  depth: number
  /** Rotation about +Y in radians (Godot convention); the long side runs along (cos r, 0, -sin r). */
  rotation: number
  /** Width of the blended slope around the flat pad in metres. */
  skirt: number
}

export interface SiteEntrance { x: number; y: number; z: number; bearing: number; roadId: string }

export interface WorldSite extends WorldPoint {
  id: string
  name: string
  gridX: number
  gridZ: number
  /** Kept for older consumers: same as footprint.radius. */
  radius: number
  footprint: SiteFootprint
  score: number
  entrances: SiteEntrance[]
  /** Set when the site came from a pin of a refined terrain: 'kept' there, or 'moved' because the pin is no longer buildable. */
  pin?: 'kept' | 'moved'
}

/**
 * A town site kept across a terrain refinement: its id, name, centre as fractions of the terrain width (u east, v
 * south) and pad rotation. Fractions survive a new grid size or width.
 */
export interface SitePin { id: string; name: string; u: number; v: number; rotation: number }

export interface WorldHotspot extends WorldPoint {
  id: string
  type: HotspotType
  name: string
  gridX: number
  gridZ: number
  /** Combined placement score in [0, 1]. */
  score: number
  visibility: number
  access: number
  siteId?: string
}

export interface RiverPoint extends WorldPoint { width: number }
export interface WorldRiver { id: string; cells: number[]; points: RiverPoint[]; flow: number; outlet: 'sea' | 'lake' | 'edge' | 'river' }
export interface WorldLake extends WorldPoint { id: string; level: number; cells: number[]; area: number }

export interface WorldRoad {
  id: string
  kind: 'main' | 'trail'
  from: string
  to: string
  cells: number[]
  points: WorldPoint[]
  width: number
  length: number
  /** Index ranges into `points` that cross rivers on a bridge deck. */
  bridges: [number, number][]
}

export interface VegetationInstance { kind: VegetationKind; x: number; y: number; z: number; rotation: number; scale: number; tint: [number, number, number] }

/**
 * A terrain refined in the Terrain Editor that a world is generated on instead of its own landform: drainage, climate,
 * town pads, hotspots and roads then run on these heights, and paint layers (materials, holes, plants) are kept.
 */
export interface TerrainOverride {
  side: typeof WORLD_SIDES[number]
  /** Normalised landform heights (0-1), side × side, before rivers, pads and roads are carved. */
  heights: Float32Array
  /** Height range in metres. */
  relief: number
  paint?: TerrainPaint
  /** Town sites of the world the terrain was refined from; generateWorld keeps them where they are still buildable. */
  sites?: readonly SitePin[]
}

/** Finer height grid behind 2048 and 4096 exports: the terrain plus noise octaves the generator grid cannot hold. */
export interface DetailGrid { side: number; heights: Float32Array }

export interface GeneratedWorld {
  version: 2
  options: WorldOptions
  /** Final normalised heights; span and relief are metres. */
  terrain: Terrain & { surface: Surface }
  seaLevel: number
  /** Metres between neighbouring height samples. */
  step: number
  /** Per-cell index into BIOMES. */
  biomes: Uint8Array
  temperature: Float32Array
  moisture: Float32Array
  /** Per-cell WATER_* code. */
  water: Uint8Array
  /** Per-cell ROAD_* code. */
  roadMask: Uint8Array
  rivers: WorldRiver[]
  lakes: WorldLake[]
  roads: WorldRoad[]
  sites: WorldSite[]
  hotspots: WorldHotspot[]
  vegetation: VegetationInstance[]
  /** Heights as the landform left them, before rivers, town pads and roads were carved (same grid as terrain). */
  landform: Float32Array
  /** Present when the 16-bit heightmap export asks for 2048 or more. */
  detail?: DetailGrid
  /** Terrain height in metres at world position (x, z), bilinear between samples. */
  heightAt(x: number, z: number): number
  /** Unit surface normal at (x, z). */
  normalAt(x: number, z: number): [number, number, number]
  biomeAt(x: number, z: number): BiomeName
}

/** A generated world without its lookup functions: plain data that can cross a Web Worker boundary. */
export type WorldData = Omit<GeneratedWorld, 'heightAt' | 'normalAt' | 'biomeAt'>

/** Mutable working state passed through the generation passes. */
export interface WorldField {
  side: number
  span: number
  relief: number
  step: number
  sea: number
  heights: Float32Array
}

export const SURFACE_FOR_CLIMATE: Readonly<Record<WorldClimate, Surface>> = {
  temperate: 'highlands', arid: 'desert', cold: 'alpine', volcanic: 'highlands',
}

/** World width in metres the generator accepts (the export scale multiplies it). */
export const WORLD_SPAN_RANGE = [64, 1024] as const
/** Export scale range: one factor for terrain, water, roads, markers and vegetation in the Godot export. */
export const EXPORT_SCALE_RANGE = [0.1, 16] as const

const RANGES: Readonly<Record<string, readonly [number, number, boolean]>> = {
  span: [...WORLD_SPAN_RANGE, false], water: [0, 65, false], siteCount: [1, 8, true], density: [0, 100, false],
  ridges: [0, 100, false], terraces: [0, 100, false], erosion: [0, 100, false], rivers: [0, 100, false],
  padRadius: [4, 80, false], padAspect: [0.3, 1, false], exportScale: [...EXPORT_SCALE_RANGE, false],
}

function oneOf<T extends string | number>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value)
}

/** Validates untrusted options (UI state, recipe files) and fills omitted fields with defaults. */
export function readWorldOptions(input: unknown): WorldOptions {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid world parameters')
  const raw = { ...defaultWorld, ...(input as Partial<WorldOptions>) }
  for (const [key, [low, high, integer]] of Object.entries(RANGES)) {
    const value = raw[key as keyof WorldOptions]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high || (integer && !Number.isInteger(value))) {
      throw new Error('Invalid world parameter: ' + key)
    }
  }
  if (typeof raw.seed !== 'string' || raw.seed.length > 128) throw new Error('Invalid world parameter: seed')
  if (!oneOf(WORLD_SHAPES, raw.shape) || !oneOf(WORLD_CLIMATES, raw.climate) || !oneOf(WORLD_WEATHER, raw.weather) ||
    !oneOf(WORLD_SIDES, raw.side) || !oneOf(HEIGHTMAP_SIZES, raw.heightmapSize) || !oneOf(PAD_SHAPES, raw.padShape) ||
    !oneOf(REGION_TILES, raw.regionTiles) || typeof raw.regionDetail !== 'boolean' || typeof raw.detailGenerator !== 'boolean') {
    throw new Error('Invalid world parameters')
  }
  if (raw.padRadius * 2 > raw.span * 0.4) throw new Error('Invalid world parameter: padRadius')
  return Object.fromEntries(Object.keys(defaultWorld).map(key => [key, raw[key as keyof WorldOptions]])) as unknown as WorldOptions
}

export const WORLD_RECIPE_FORMAT = 'spritebook-world-recipe-1'

export function worldRecipeJson(options: WorldOptions): string {
  return JSON.stringify({ format: WORLD_RECIPE_FORMAT, options }, null, 2)
}

/**
 * Options of a recipe saved before region tiles existed (no regionTiles key): they keep the single terrain.glb layout
 * they were made with, since 'auto' would tile their 2048/4096 heightmap or wide exports. New worlds default to 'auto'.
 */
function migrateRecipeOptions(options: unknown): unknown {
  if (!options || typeof options !== 'object' || Array.isArray(options) || 'regionTiles' in options) return options
  return { ...options, regionTiles: 'off' }
}

export function readWorldRecipe(text: string): WorldOptions {
  if (text.length > 100_000) throw new Error('Recipe too large')
  const parsed: unknown = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || (parsed as { format?: unknown }).format !== WORLD_RECIPE_FORMAT) {
    throw new Error('Not a world recipe')
  }
  return readWorldOptions(migrateRecipeOptions((parsed as { options?: unknown }).options))
}
