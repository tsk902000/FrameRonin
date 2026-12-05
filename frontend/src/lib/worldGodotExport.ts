// Writes a generated world into a Godot 4 project ZIP (scaled once by options.exportScale). Large worlds are written
// as N × N terrain regions (per-region GLB with levels of detail, collision chunks and a streaming loader).
import JSZip from 'jszip'
import { surfaceColors } from './worldClimate'
import { cloudSettings, writeEnvironmentFiles } from './worldEnvironment'
import { TERRAIN_DATA_GD, VEGETATION_GD, WATER_SHADER, WORLD_GD, worldReadme } from './worldGodotScripts'
import { overviewScene, worldScene } from './worldGodotScene'
import { WORLD_SLOTS, worldControlMaps, worldSlotArray, worldSplatSlots } from './worldMaterials'
import { lakeMesh, partsGLB, riverMesh, roadMesh } from './worldMeshes'
import { NAVIGATION_GD, NAVIGATION_SCRIPT } from './worldNavigation'
import { biomePng, heightmap16 } from './worldRasters'
import { assertRegionMemory, planRegions, type RegionPlan } from './worldRegionPlan'
import { writeRegions } from './worldRegions'
import { scaleWorld, worldField } from './worldSample'
import { terrainGLB, type Terrain } from './terrain'
import { writePaintedSplat } from './terrainGodot'
import { terrainLayersScript } from './terrainGodotScripts'
import type { TerrainPaint } from './terrainPaint'
import { terrainProjectJson } from './terrainProject'
import { writeSplat } from './terrainSplat'
import { BIOMES, BIOME_COLORS, VEGETATION_KINDS, type GeneratedWorld } from './worldTypes'

export const WORLD_DATA_FORMAT = 'frameronin-world-2'

export { WORLD_SLOTS, worldSplatSlots } from './worldMaterials'
/** Share of the biome vertex colour mixed into the splat albedo so forests, plateaus and volcanoes stay distinct. */
export const WORLD_BIOME_MIX = 0.5

/** The Terrain Editor project file for a world (same format the editor saves). */
export function worldTerrainJson({ terrain }: GeneratedWorld): string {
  return terrainProjectJson(terrain)
}

/** Typed world data for game code and later workbenches (heights live in terrain.project.json). */
export function worldDataJson(world: GeneratedWorld): string {
  const { terrain } = world
  return JSON.stringify({
    format: WORLD_DATA_FORMAT, options: world.options, side: terrain.side, span: terrain.span, relief: terrain.relief,
    seaLevel: world.seaLevel, step: world.step,
    biomeNames: BIOMES, biomeColors: BIOMES.map(name => BIOME_COLORS[name]), biomes: Array.from(world.biomes),
    sites: world.sites, hotspots: world.hotspots,
    roads: world.roads.map(road => ({ ...road, cells: undefined })),
    rivers: world.rivers.map(river => ({ ...river, cells: undefined })),
    lakes: world.lakes.map(lake => ({ ...lake, cells: undefined, cellCount: lake.cells.length })),
    vegetation: Object.fromEntries(VEGETATION_KINDS.map(kind => [kind, world.vegetation.filter(v => v.kind === kind).length])),
  })
}

export { worldField } from './worldSample'

/** The world terrain with its paint layers when it came back refined from the Terrain Editor. */
const paintedTerrain = (terrain: Terrain): (Terrain & { paint: TerrainPaint }) | null => terrain.paint ? { ...terrain, paint: terrain.paint } : null

/** Region layout of an export of `world` (already scaled), or null when the terrain stays one terrain.glb. */
export function worldRegionPlan(world: GeneratedWorld): RegionPlan | null {
  return planRegions({ options: world.options, side: world.terrain.side, detailSide: world.detail?.side ?? 0, painted: Boolean(world.terrain.paint) })
}

/** Rivers, lakes and roads as GLB files; returns which ones exist. */
async function writeFeatures(zip: JSZip, world: GeneratedWorld): Promise<{ water: boolean; roads: boolean }> {
  const water = await partsGLB([
    { name: 'Rivers', mesh: riverMesh(world), color: [0.12, 0.38, 0.5, 0.82], roughness: 0.15 },
    { name: 'Lakes', mesh: lakeMesh(world), color: [0.1, 0.33, 0.46, 0.85], roughness: 0.12 },
  ])
  const roads = await partsGLB([{ name: 'Roads', mesh: roadMesh(world), color: [0.55, 0.45, 0.32, 1], roughness: 0.95 }])
  if (water) zip.file('world/water.glb', water)
  if (roads) zip.file('world/roads.glb', roads)
  return { water: Boolean(water), roads: Boolean(roads) }
}

/** The splat material: the painted slots of a refined world, or the biome material library with its texture array. */
async function writeWorldSplat(zip: JSZip, world: GeneratedWorld, clouds: { cover: number; scale: number }): Promise<number> {
  const painted = paintedTerrain(world.terrain)
  if (painted) return (await writePaintedSplat(zip, 'world', painted, clouds)).slots
  writeSplat(zip, {
    dir: 'world', side: world.terrain.side, slots: worldSplatSlots(world.options.exportScale), controls: worldControlMaps(world),
    slotArray: worldSlotArray(), vertexColorMix: WORLD_BIOME_MIX, clouds,
  })
  return WORLD_SLOTS.length
}

/** The terrain mesh: N × N regions when the plan asks for them, otherwise one terrain.glb. */
async function writeWorldTerrain(zip: JSZip, world: GeneratedWorld, plan: RegionPlan | null): Promise<void> {
  if (plan) {
    await writeRegions(zip, world, plan)
    return
  }
  const painted = paintedTerrain(world.terrain)
  zip.file('world/terrain.glb', await terrainGLB(world.terrain, painted ? undefined : surfaceColors(worldField(world), world.biomes)))
}

/**
 * Adds the world/ folder (scenes, scripts, meshes, rasters and data) to a Godot project ZIP and returns its region
 * layout (null for one terrain.glb). Throws RegionMemoryError before writing anything when a region-tiled export would
 * need more memory than this device should give it.
 */
export async function writeGodotWorld(zip: JSZip, source: GeneratedWorld): Promise<RegionPlan | null> {
  const world = scaleWorld(source, source.options.exportScale)
  const { terrain } = world
  const plan = worldRegionPlan(world)
  if (plan) assertRegionMemory(plan)
  const features = await writeFeatures(zip, world)
  const heightmap = world.detail
    ? heightmap16(world.detail.heights, world.detail.side, world.options.heightmapSize)
    : heightmap16(terrain.heights, terrain.side, world.options.heightmapSize)
  const painted = Boolean(terrain.paint)
  await writeWorldTerrain(zip, world, plan)
  zip.file('world/terrain.project.json', worldTerrainJson(world))
  zip.file('world/world.data.json', worldDataJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 2, ...world.options, sites: world.sites, biomes: BIOMES }, null, 2))
  zip.file('world/heightmap.r16', heightmap.r16)
  zip.file('world/heightmap16.png', heightmap.png)
  const environment = { dir: 'world', span: terrain.span, relief: terrain.relief, weather: world.options.weather }
  const slots = await writeWorldSplat(zip, world, cloudSettings(environment))
  zip.file('world/biome_map.png', biomePng(world))
  zip.file('world/world.gd', WORLD_GD)
  zip.file('world/terrain_data.gd', TERRAIN_DATA_GD)
  if (painted) zip.file('world/terrain_layers.gd', terrainLayersScript('world'))
  zip.file('world/' + NAVIGATION_SCRIPT, NAVIGATION_GD)
  if (world.vegetation.length) zip.file('world/vegetation.gd', VEGETATION_GD)
  zip.file('world/water.gdshader', WATER_SHADER)
  writeEnvironmentFiles(zip, environment)
  zip.file('world/world.tscn', worldScene(world, { ...features, ...(plan ? { regions: { detail: plan.detail } } : {}) }))
  zip.file('world/README.txt', worldReadme({
    heightmap: heightmap.size, side: terrain.side, detail: world.detail?.side ?? 0, painted, slots,
    ...(plan ? { regions: { count: plan.count, cells: plan.cells, side: plan.side, detail: plan.detail } } : {}),
  }))
  return plan
}

export async function worldProject(world: GeneratedWorld): Promise<Blob> {
  const zip = new JSZip()
  const plan = await writeGodotWorld(zip, world)
  zip.file('project.godot', 'config_version=5\n[application]\nconfig/name="FrameRonin World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
  zip.file('overview.tscn', overviewScene(scaleWorld(world, world.options.exportScale), { tiled: plan !== null }))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true })
}
