// Writes a generated world into a Godot 4 project ZIP (scaled once by options.exportScale).
import JSZip from 'jszip'
import { surfaceColors } from './worldClimate'
import { ENVIRONMENT_GD, TERRAIN_DATA_GD, WATER_SHADER, WORLD_GD, worldReadme } from './worldGodotScripts'
import { environmentScene, overviewScene, worldScene } from './worldGodotScene'
import { lakeMesh, partsGLB, riverMesh, roadMesh } from './worldMeshes'
import { biomePng, controlPng, heightmap16 } from './worldRasters'
import { scaleWorld } from './worldSample'
import { terrainGLB } from './terrain'
import { BIOMES, BIOME_COLORS, VEGETATION_KINDS, type GeneratedWorld, type WorldField } from './worldTypes'

export const WORLD_DATA_FORMAT = 'frameronin-world-2'

export function worldTerrainJson({ terrain }: GeneratedWorld): string {
  return JSON.stringify({ ...terrain, format: 'frameronin-terrain-1', heights: Array.from(terrain.heights) })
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

export function worldField(world: GeneratedWorld): WorldField {
  const { terrain } = world
  return { side: terrain.side, span: terrain.span, relief: terrain.relief, step: world.step, sea: world.seaLevel / terrain.relief, heights: terrain.heights }
}

/** Adds the world/ folder (scenes, scripts, meshes, rasters and data) to a Godot project ZIP. */
export async function writeGodotWorld(zip: JSZip, source: GeneratedWorld): Promise<void> {
  const world = scaleWorld(source, source.options.exportScale)
  const { terrain } = world
  const water = await partsGLB([
    { name: 'Rivers', mesh: riverMesh(world), color: [0.12, 0.38, 0.5, 0.82], roughness: 0.15 },
    { name: 'Lakes', mesh: lakeMesh(world), color: [0.1, 0.33, 0.46, 0.85], roughness: 0.12 },
  ])
  const roads = await partsGLB([{ name: 'Roads', mesh: roadMesh(world), color: [0.55, 0.45, 0.32, 1], roughness: 0.95 }])
  const heightmap = heightmap16(terrain.heights, terrain.side, world.options.heightmapSize)
  zip.file('world/terrain.glb', await terrainGLB(terrain, surfaceColors(worldField(world), world.biomes)))
  if (water) zip.file('world/water.glb', water)
  if (roads) zip.file('world/roads.glb', roads)
  zip.file('world/terrain.project.json', worldTerrainJson(world))
  zip.file('world/world.data.json', worldDataJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 2, ...world.options, sites: world.sites, biomes: BIOMES }, null, 2))
  zip.file('world/heightmap.r16', heightmap.r16)
  zip.file('world/heightmap16.png', heightmap.png)
  zip.file('world/control.png', controlPng(world))
  zip.file('world/biome_map.png', biomePng(world))
  zip.file('world/world.gd', WORLD_GD)
  zip.file('world/terrain_data.gd', TERRAIN_DATA_GD)
  zip.file('world/environment.gd', ENVIRONMENT_GD)
  zip.file('world/water.gdshader', WATER_SHADER)
  zip.file('world/world.tscn', worldScene(world, { water: Boolean(water), roads: Boolean(roads) }))
  zip.file('world/environment.tscn', environmentScene(world))
  zip.file('world/README.txt', worldReadme({ heightmap: heightmap.size, side: terrain.side }))
}

export async function worldProject(world: GeneratedWorld): Promise<Blob> {
  const zip = new JSZip()
  await writeGodotWorld(zip, world)
  zip.file('project.godot', 'config_version=5\n[application]\nconfig/name="FrameRonin World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
  zip.file('overview.tscn', overviewScene(scaleWorld(world, world.options.exportScale)))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
