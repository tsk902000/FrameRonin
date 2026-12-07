// Writes a generated world into a Godot 4 project ZIP (scaled once by options.exportScale). The terrain is one of:
//   static single  terrain.glb with the splat material and one HeightMapShape3D (small worlds, Wuxia Dream)
//   static tiled   N × N regions (per-region GLB with levels of detail, collision chunks and a streaming loader)
//   editable       the SpriteBook Terrain add-on's SpriteBookTerrain, built from terrain.project.json (one terrain:
//                  an export with the add-on is never region-tiled, whatever the Terrain regions setting says)
// Every export writes paint layers to terrain.project.json (refined, or seeded from the biome material library), so
// TerrainData (terrain_layers.gd) offers paint_material and set_hole in each of them.
import JSZip from 'jszip'
import { enableEditorPlugins, writeGodotAddon, type GodotAddonFiles } from './godotAddons'
import { surfaceColors } from './worldClimate'
import { cloudSettings, writeEnvironmentFiles } from './worldEnvironment'
import { TERRAIN_DATA_GD, VEGETATION_GD, WATER_SHADER, WORLD_GD, worldReadme } from './worldGodotScripts'
import { overviewScene, worldScene } from './worldGodotScene'
import { WORLD_SLOTS, worldSlotArray, worldSplatSlots } from './worldMaterials'
import { lakeMesh, partsGLB, riverMesh, roadMesh } from './worldMeshes'
import { NAVIGATION_GD, NAVIGATION_SCRIPT } from './worldNavigation'
import { NAVIGATION_TILES_GD, NAVIGATION_TILES_SCRIPT } from './worldNavigationTiles'
import { paintedWorldTerrain, WORLD_BIOME_MIX, worldControls } from './worldPaint'
import { biomePng, heightmap16 } from './worldRasters'
import { assertRegionMemory, planRegions, type RegionPlan } from './worldRegionPlan'
import { writeRegions } from './worldRegions'
import { scaleWorld, worldField } from './worldSample'
import { terrainGLB, type Terrain } from './terrain'
import { writePaintedSplat } from './terrainGodot'
import { terrainLayersScript } from './terrainGodotScripts'
import type { TerrainPaint } from './terrainPaint'
import { MAX_PLANT_SCALE, MIN_PLANT_SCALE, plantsFromVegetation } from './terrainPlants'
import { terrainProjectJson } from './terrainProject'
import { writeSplat } from './terrainSplat'
import { writeVegetationAssets, type VegetationExportOptions } from './vegetationGodot'
import { BIOMES, BIOME_COLORS, VEGETATION_KINDS, type GeneratedWorld } from './worldTypes'

export const WORLD_DATA_FORMAT = 'spritebook-world-2'
export { WORLD_SLOTS, worldSplatSlots } from './worldMaterials'
export { WORLD_BIOME_MIX } from './worldPaint'

/** Optional parts of a world export. */
export interface WorldExportOptions {
  /**
   * SpriteBook Terrain add-on files: included and enabled, and world.tscn's Terrain becomes an editable
   * SpriteBookTerrain. The add-on edits one terrain, so the export is then never region-tiled.
   */
  addon?: GodotAddonFiles
  /** Plant assets (bundled in world/vegetation/), far-level shadows and shadow proxies of the vegetation. */
  vegetation?: VegetationExportOptions
}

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

/**
 * Region layout of an export of `world` (already scaled), or null when the terrain stays one mesh. An editable
 * (add-on) export is always one mesh: the SpriteBookTerrain node cannot be split into regions.
 */
export function worldRegionPlan(world: GeneratedWorld, editable = false): RegionPlan | null {
  if (editable) return null
  return planRegions({ options: world.options, side: world.terrain.side, detailSide: world.detail?.side ?? 0 })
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

/**
 * The splat material: the paint layers (a refined world, or an editable one, whose add-on rewrites the control maps
 * from its material layer), or the 12-slot biome material library with its slot texture array. Returns the slot count.
 */
async function writeWorldSplat(zip: JSZip, world: GeneratedWorld, layered: Terrain & { paint: TerrainPaint } | null,
  clouds: { cover: number; scale: number }, allLayers = false): Promise<number> {
  if (layered) return (await writePaintedSplat(zip, 'world', layered, clouds, allLayers)).slots
  writeSplat(zip, {
    dir: 'world', side: world.terrain.side, slots: worldSplatSlots(world.options.exportScale), controls: worldControls(world),
    slotArray: worldSlotArray(), vertexColorMix: WORLD_BIOME_MIX, clouds,
  })
  return WORLD_SLOTS.length
}

/**
 * The painted terrain with the plants the export shows (the world's vegetation, kept out of rivers, roads, pads and
 * a Wuxia town): the Terrain add-on rebuilds the Vegetation node from terrain.project.json's plants.
 */
function withShownPlants(layered: Terrain & { paint: TerrainPaint }, world: GeneratedWorld): Terrain & { paint: TerrainPaint } {
  const plants = plantsFromVegetation(world.vegetation, world.terrain.span)
    .map(p => ({ ...p, scale: Math.min(MAX_PLANT_SCALE, Math.max(MIN_PLANT_SCALE, p.scale)) }))
  return { ...layered, paint: { ...layered.paint, plants } }
}

/**
 * The terrain mesh: N × N regions when the plan asks for them, otherwise one terrain.glb (coloured by the paint
 * layers when the splat blends them, by the biomes otherwise; an editable world keeps it as a snapshot).
 */
async function writeWorldTerrain(zip: JSZip, world: GeneratedWorld, plan: RegionPlan | null, layered: Terrain | null): Promise<void> {
  if (plan) {
    await writeRegions(zip, world, plan)
    return
  }
  zip.file('world/terrain.glb', layered ? await terrainGLB(layered) : await terrainGLB(world.terrain, surfaceColors(worldField(world), world.biomes)))
}

/**
 * Adds the world/ folder (scenes, scripts, meshes, rasters and data) to a Godot project ZIP and returns its region
 * layout (null for one mesh). terrain.project.json always carries paint layers (refined, or seeded from the biomes),
 * so TerrainData offers paint_material and set_hole. With `options.addon` the terrain is the add-on's editable
 * SpriteBookTerrain (one mesh) and the splat blends the paint layers. Throws RegionMemoryError before writing anything
 * when a region-tiled export would need more memory than this device should give it.
 */
export async function writeGodotWorld(zip: JSZip, source: GeneratedWorld, options: WorldExportOptions = {}): Promise<RegionPlan | null> {
  const world = scaleWorld(source, source.options.exportScale)
  const { terrain } = world
  const editable = Boolean(options.addon)
  const plan = worldRegionPlan(world, editable)
  if (plan) assertRegionMemory(plan)
  const seeded = paintedWorldTerrain(world, world.options.exportScale)
  const layered = editable ? withShownPlants(seeded, world) : seeded
  const painted = Boolean(terrain.paint) || editable
  const features = await writeFeatures(zip, world)
  const heightmap = world.detail
    ? heightmap16(world.detail.heights, world.detail.side, world.options.heightmapSize)
    : heightmap16(terrain.heights, terrain.side, world.options.heightmapSize)
  await writeWorldTerrain(zip, world, plan, painted ? layered : null)
  zip.file('world/terrain.project.json', terrainProjectJson(layered))
  zip.file('world/world.data.json', worldDataJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 2, ...world.options, sites: world.sites, biomes: BIOMES }, null, 2))
  zip.file('world/heightmap.r16', heightmap.r16)
  zip.file('world/heightmap16.png', heightmap.png)
  const environment = { dir: 'world', span: terrain.span, relief: terrain.relief, weather: world.options.weather }
  const slots = await writeWorldSplat(zip, world, painted ? layered : null, cloudSettings(environment), editable)
  zip.file('world/biome_map.png', biomePng(world))
  zip.file('world/world.gd', WORLD_GD)
  zip.file('world/terrain_data.gd', TERRAIN_DATA_GD)
  zip.file('world/terrain_layers.gd', terrainLayersScript('world'))
  zip.file('world/' + NAVIGATION_SCRIPT, NAVIGATION_GD)
  if (plan) zip.file('world/' + NAVIGATION_TILES_SCRIPT, NAVIGATION_TILES_GD)
  if (world.vegetation.length || editable) zip.file('world/vegetation.gd', VEGETATION_GD)
  const assets = writeVegetationAssets(zip, 'world', options.vegetation?.assets)
  zip.file('world/water.gdshader', WATER_SHADER)
  writeEnvironmentFiles(zip, environment)
  const regions = plan ? { regions: { detail: plan.detail } } : {}
  const vegetation = editable ? { ...options.vegetation, scriptAlways: true, fromPlantList: true } : options.vegetation
  zip.file('world/world.tscn', worldScene(world, { ...features, editable, vegetation, ...regions }))
  zip.file('world/README.txt', worldReadme({
    heightmap: heightmap.size, side: terrain.side, detail: world.detail?.side ?? 0, painted, slots, editable, assets,
    ...(plan ? { regions: { count: plan.count, cells: plan.cells, side: plan.side, detail: plan.detail } } : {}),
  }))
  if (options.addon) writeGodotAddon(zip, 'terrain', options.addon)
  return plan
}

const WORLD_PROJECT = 'config_version=5\n[application]\nconfig/name="SpriteBook World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n'

/** A runnable Godot 4 project of the world; with `options.addon` the terrain add-on is included and enabled. */
export async function worldProject(world: GeneratedWorld, options: WorldExportOptions = {}): Promise<Blob> {
  const zip = new JSZip()
  const plan = await writeGodotWorld(zip, world, options)
  zip.file('project.godot', options.addon ? enableEditorPlugins(WORLD_PROJECT, ['terrain']) : WORLD_PROJECT)
  zip.file('overview.tscn', overviewScene(scaleWorld(world, world.options.exportScale), { tiled: plan !== null }))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true })
}
