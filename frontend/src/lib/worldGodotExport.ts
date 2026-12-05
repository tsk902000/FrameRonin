// Writes a generated world into a Godot 4 project ZIP (scaled once by options.exportScale).
import JSZip from 'jszip'
import { enableEditorPlugins, writeGodotAddon, type GodotAddonFiles } from './godotAddons'
import { surfaceColors } from './worldClimate'
import { cloudSettings, writeEnvironmentFiles } from './worldEnvironment'
import { TERRAIN_DATA_GD, VEGETATION_GD, WATER_SHADER, WORLD_GD, worldReadme } from './worldGodotScripts'
import { overviewScene, worldScene } from './worldGodotScene'
import { lakeMesh, partsGLB, riverMesh, roadMesh } from './worldMeshes'
import { NAVIGATION_GD, NAVIGATION_SCRIPT } from './worldNavigation'
import { paintedWorldTerrain, WORLD_BIOME_MIX, WORLD_SLOTS, WORLD_TILE_METRES, worldControls } from './worldPaint'
import { biomePng, heightmap16 } from './worldRasters'
import { scaleWorld, worldField } from './worldSample'
import { terrainGLB, type Terrain } from './terrain'
import { writePaintedSplat } from './terrainGodot'
import { terrainLayersScript } from './terrainGodotScripts'
import type { TerrainPaint } from './terrainPaint'
import { terrainProjectJson } from './terrainProject'
import { nameSeed, noiseTexture, writeSplat, type SplatSlot } from './terrainSplat'
import { writeVegetationAssets, type VegetationExportOptions } from './vegetationGodot'
import { BIOMES, BIOME_COLORS, VEGETATION_KINDS, type GeneratedWorld } from './worldTypes'

export const WORLD_DATA_FORMAT = 'frameronin-world-2'
export { WORLD_BIOME_MIX, WORLD_SLOTS } from './worldPaint'

/** Optional parts of a world export. */
export interface WorldExportOptions {
  /** FrameRonin Terrain add-on files: included and enabled, and world.tscn's Terrain becomes an editable FrameRoninTerrain. */
  addon?: GodotAddonFiles
  /** Plant assets (bundled in world/vegetation/) and far-level shadows of the vegetation. */
  vegetation?: VegetationExportOptions
}

/** Material library slots with procedural tileable textures; tiling follows the export scale. */
export function worldSplatSlots(exportScale: number): SplatSlot[] {
  return WORLD_SLOTS.map(slot => ({ ...slot, tile: WORLD_TILE_METRES * exportScale, texture: noiseTexture(slot.color, nameSeed(slot.name)) }))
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

interface WorldMeshFiles { water: boolean; roads: boolean; heightmap: number }

/** Water, road and terrain meshes plus the height rasters; returns which optional GLBs were written. */
async function writeWorldMeshes(zip: JSZip, world: GeneratedWorld, layered: Terrain & { paint: TerrainPaint }, painted: boolean): Promise<WorldMeshFiles> {
  const { terrain } = world
  const water = await partsGLB([
    { name: 'Rivers', mesh: riverMesh(world), color: [0.12, 0.38, 0.5, 0.82], roughness: 0.15 },
    { name: 'Lakes', mesh: lakeMesh(world), color: [0.1, 0.33, 0.46, 0.85], roughness: 0.12 },
  ])
  const roads = await partsGLB([{ name: 'Roads', mesh: roadMesh(world), color: [0.55, 0.45, 0.32, 1], roughness: 0.95 }])
  const heightmap = world.detail
    ? heightmap16(world.detail.heights, world.detail.side, world.options.heightmapSize)
    : heightmap16(terrain.heights, terrain.side, world.options.heightmapSize)
  zip.file('world/terrain.glb', painted ? await terrainGLB(layered) : await terrainGLB(terrain, surfaceColors(worldField(world), world.biomes)))
  if (water) zip.file('world/water.glb', water)
  if (roads) zip.file('world/roads.glb', roads)
  zip.file('world/heightmap.r16', heightmap.r16)
  zip.file('world/heightmap16.png', heightmap.png)
  return { water: Boolean(water), roads: Boolean(roads), heightmap: heightmap.size }
}

/**
 * Adds the world/ folder (scenes, scripts, meshes, rasters and data) to a Godot project ZIP. terrain.project.json
 * always carries paint layers (refined, or seeded from the biomes), so TerrainData offers paint_material and set_hole.
 * With `options.addon` the terrain is the add-on's editable FrameRoninTerrain and the splat blends the paint layers.
 */
export async function writeGodotWorld(zip: JSZip, source: GeneratedWorld, options: WorldExportOptions = {}): Promise<void> {
  const world = scaleWorld(source, source.options.exportScale)
  const { terrain } = world
  const editable = Boolean(options.addon)
  const layered = paintedWorldTerrain(world, world.options.exportScale)
  const painted = Boolean(terrain.paint) || editable
  const meshes = await writeWorldMeshes(zip, world, layered, painted)
  zip.file('world/terrain.project.json', terrainProjectJson(layered))
  zip.file('world/world.data.json', worldDataJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 2, ...world.options, sites: world.sites, biomes: BIOMES }, null, 2))
  const environment = { dir: 'world', span: terrain.span, relief: terrain.relief, weather: world.options.weather }
  const clouds = cloudSettings(environment)
  if (painted) await writePaintedSplat(zip, 'world', layered, clouds)
  else writeSplat(zip, {
    dir: 'world', side: terrain.side, slots: worldSplatSlots(world.options.exportScale), controls: worldControls(world), vertexColorMix: WORLD_BIOME_MIX, clouds,
  })
  zip.file('world/biome_map.png', biomePng(world))
  zip.file('world/world.gd', WORLD_GD)
  zip.file('world/terrain_data.gd', TERRAIN_DATA_GD)
  zip.file('world/terrain_layers.gd', terrainLayersScript('world'))
  zip.file('world/' + NAVIGATION_SCRIPT, NAVIGATION_GD)
  if (world.vegetation.length) zip.file('world/vegetation.gd', VEGETATION_GD)
  const assets = writeVegetationAssets(zip, 'world', options.vegetation?.assets)
  zip.file('world/water.gdshader', WATER_SHADER)
  writeEnvironmentFiles(zip, environment)
  zip.file('world/world.tscn', worldScene(world, { water: meshes.water, roads: meshes.roads, editable, vegetation: options.vegetation }))
  zip.file('world/README.txt', worldReadme({ heightmap: meshes.heightmap, side: terrain.side, detail: world.detail?.side ?? 0, painted, editable, assets }))
  if (options.addon) writeGodotAddon(zip, 'terrain', options.addon)
}

const WORLD_PROJECT = 'config_version=5\n[application]\nconfig/name="FrameRonin World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n'

/** A runnable Godot 4 project of the world; with `options.addon` the terrain add-on is included and enabled. */
export async function worldProject(world: GeneratedWorld, options: WorldExportOptions = {}): Promise<Blob> {
  const zip = new JSZip()
  await writeGodotWorld(zip, world, options)
  zip.file('project.godot', options.addon ? enableEditorPlugins(WORLD_PROJECT, ['terrain']) : WORLD_PROJECT)
  zip.file('overview.tscn', overviewScene(scaleWorld(world, world.options.exportScale)))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true })
}
