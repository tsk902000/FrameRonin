// Writes a generated world into a Godot 4 project ZIP (scaled once by options.exportScale).
import JSZip from 'jszip'
import { surfaceColors } from './worldClimate'
import { cloudSettings, writeEnvironmentFiles } from './worldEnvironment'
import { TERRAIN_DATA_GD, VEGETATION_GD, WATER_SHADER, WORLD_GD, worldReadme } from './worldGodotScripts'
import { overviewScene, worldScene } from './worldGodotScene'
import { lakeMesh, partsGLB, riverMesh, roadMesh } from './worldMeshes'
import { NAVIGATION_GD, NAVIGATION_SCRIPT } from './worldNavigation'
import { biomePng, controlMap, heightmap16 } from './worldRasters'
import { scaleWorld, worldField } from './worldSample'
import { terrainGLB, type Terrain } from './terrain'
import { writePaintedSplat } from './terrainGodot'
import { terrainLayersScript } from './terrainGodotScripts'
import type { TerrainPaint } from './terrainPaint'
import { terrainProjectJson } from './terrainProject'
import { nameSeed, noiseTexture, writeSplat, type SplatSlot } from './terrainSplat'
import { BIOMES, BIOME_COLORS, VEGETATION_KINDS, type GeneratedWorld } from './worldTypes'

export const WORLD_DATA_FORMAT = 'frameronin-world-2'

/** The four control.png slots (R grass, G rock, B snow, A sand) of the world material library. */
export const WORLD_SLOTS: readonly { name: string; color: readonly [number, number, number] }[] = [
  { name: 'Grass', color: [108, 140, 76] }, { name: 'Rock', color: [128, 122, 112] },
  { name: 'Snow', color: [236, 240, 246] }, { name: 'Sand', color: [214, 198, 150] },
]
/** Share of the biome vertex colour mixed into the splat albedo so forests, plateaus and volcanoes stay distinct. */
export const WORLD_BIOME_MIX = 0.5
const WORLD_TILE_METRES = 8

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

/** The world terrain with its paint layers when it came back refined from the Terrain Editor. */
const paintedTerrain = (terrain: Terrain): (Terrain & { paint: TerrainPaint }) | null => terrain.paint ? { ...terrain, paint: terrain.paint } : null

/** Adds the world/ folder (scenes, scripts, meshes, rasters and data) to a Godot project ZIP. */
export async function writeGodotWorld(zip: JSZip, source: GeneratedWorld): Promise<void> {
  const world = scaleWorld(source, source.options.exportScale)
  const { terrain } = world
  const water = await partsGLB([
    { name: 'Rivers', mesh: riverMesh(world), color: [0.12, 0.38, 0.5, 0.82], roughness: 0.15 },
    { name: 'Lakes', mesh: lakeMesh(world), color: [0.1, 0.33, 0.46, 0.85], roughness: 0.12 },
  ])
  const roads = await partsGLB([{ name: 'Roads', mesh: roadMesh(world), color: [0.55, 0.45, 0.32, 1], roughness: 0.95 }])
  const heightmap = world.detail
    ? heightmap16(world.detail.heights, world.detail.side, world.options.heightmapSize)
    : heightmap16(terrain.heights, terrain.side, world.options.heightmapSize)
  const painted = paintedTerrain(terrain)
  zip.file('world/terrain.glb', await terrainGLB(terrain, painted ? undefined : surfaceColors(worldField(world), world.biomes)))
  if (water) zip.file('world/water.glb', water)
  if (roads) zip.file('world/roads.glb', roads)
  zip.file('world/terrain.project.json', worldTerrainJson(world))
  zip.file('world/world.data.json', worldDataJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 2, ...world.options, sites: world.sites, biomes: BIOMES }, null, 2))
  zip.file('world/heightmap.r16', heightmap.r16)
  zip.file('world/heightmap16.png', heightmap.png)
  const environment = { dir: 'world', span: terrain.span, relief: terrain.relief, weather: world.options.weather }
  const clouds = cloudSettings(environment)
  if (painted) await writePaintedSplat(zip, 'world', painted, clouds)
  else writeSplat(zip, {
    dir: 'world', side: terrain.side, slots: worldSplatSlots(world.options.exportScale), controls: [controlMap(world)], vertexColorMix: WORLD_BIOME_MIX, clouds,
  })
  zip.file('world/biome_map.png', biomePng(world))
  zip.file('world/world.gd', WORLD_GD)
  zip.file('world/terrain_data.gd', TERRAIN_DATA_GD)
  if (painted) zip.file('world/terrain_layers.gd', terrainLayersScript('world'))
  zip.file('world/' + NAVIGATION_SCRIPT, NAVIGATION_GD)
  if (world.vegetation.length) zip.file('world/vegetation.gd', VEGETATION_GD)
  zip.file('world/water.gdshader', WATER_SHADER)
  writeEnvironmentFiles(zip, environment)
  zip.file('world/world.tscn', worldScene(world, { water: Boolean(water), roads: Boolean(roads) }))
  zip.file('world/README.txt', worldReadme({ heightmap: heightmap.size, side: terrain.side, detail: world.detail?.side ?? 0, painted: Boolean(painted) }))
}

export async function worldProject(world: GeneratedWorld): Promise<Blob> {
  const zip = new JSZip()
  await writeGodotWorld(zip, world)
  zip.file('project.godot', 'config_version=5\n[application]\nconfig/name="FrameRonin World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
  zip.file('overview.tscn', overviewScene(scaleWorld(world, world.options.exportScale)))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', streamFiles: true })
}
