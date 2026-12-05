// World generator: landform, drainage, climate, town sites, hotspots, roads and ecology from one seed.
import { buildClimate } from './worldClimate'
import { findHotspots } from './worldHotspots'
import { buildLandform } from './worldLandform'
import { buildRoads } from './worldRoads'
import { cellAt, sampleHeight, sampleNormal } from './worldSample'
import { placeSites } from './worldSites'
import { scatterVegetation } from './worldVegetation'
import { buildWater } from './worldWater'
import { BIOMES, SURFACE_FOR_CLIMATE, defaultWorld, readWorldOptions, type GeneratedWorld, type WorldField, type WorldOptions } from './worldTypes'

export { defaultWorld, readWorldOptions, readWorldRecipe, worldRecipeJson } from './worldTypes'
export type { GeneratedWorld, WorldHotspot, WorldOptions, WorldRiver, WorldRoad, WorldSite, SiteFootprint } from './worldTypes'
export { worldDataJson, worldProject, worldTerrainJson, writeGodotWorld } from './worldGodotExport'
export { scaleWorld } from './worldSample'

/** Relief in metres for a world width (kept from the first world generator). */
export const reliefFor = (span: number): number => span * 0.18

/**
 * Generates a deterministic world. Every option is validated; omitted options use defaultWorld.
 * Throws Error('Invalid world parameter...') for out-of-range input.
 */
export function generateWorld(overrides: Partial<WorldOptions> = {}): GeneratedWorld {
  const options = readWorldOptions({ ...defaultWorld, ...overrides })
  const { side, span, seed } = options
  const relief = reliefFor(span), step = span / (side - 1)
  const { heights, volcanoes } = buildLandform(options, relief, step)
  const field: WorldField = { side, span, relief, step, sea: options.water / 100, heights }
  const drainage = buildWater(field, options.rivers)
  const climate = buildClimate(field, options, drainage.water, volcanoes)
  const placed = placeSites(field, options, drainage.water, climate.biomes)
  const spots = findHotspots({ field, options, water: drainage.water, biomes: climate.biomes, padMask: placed.padMask, lakes: drainage.lakes, sites: placed.sites, volcanoes })
  const network = buildRoads({ field, options, water: drainage.water, surface: drainage.surface, padMask: placed.padMask, sites: placed.sites, hotspots: spots })
  const hotspots = spots.map(h => h.type === 'lake' || h.type === 'town' ? h : { ...h, y: sampleHeight(field, h.x, h.z) })
  const vegetation = scatterVegetation({
    field, options, water: drainage.water, biomes: climate.biomes, temperature: climate.temperature,
    moisture: climate.moisture, roadMask: network.roadMask, padMask: placed.padMask,
  })
  return {
    version: 2, options, step, seaLevel: field.sea * relief,
    terrain: { seed, side, span, relief, heights, surface: SURFACE_FOR_CLIMATE[options.climate] },
    biomes: climate.biomes, temperature: climate.temperature, moisture: climate.moisture,
    water: drainage.water, roadMask: network.roadMask,
    rivers: drainage.rivers, lakes: drainage.lakes, roads: network.roads, sites: network.sites, hotspots, vegetation,
    heightAt: (x, z) => sampleHeight(field, x, z),
    normalAt: (x, z) => sampleNormal(field, x, z),
    biomeAt: (x, z) => BIOMES[climate.biomes[cellAt(field, x, z)]],
  }
}
