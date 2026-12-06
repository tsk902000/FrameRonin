// World generator pipeline: landform, drainage, climate, town sites, hotspots, roads and ecology from one seed.
// Kept free of export and DOM code so it also runs inside the world Web Worker.
import { buildClimate } from './worldClimate'
import { buildDetail, detailSide } from './worldDetail'
import { findHotspots } from './worldHotspots'
import { buildLandform } from './worldLandform'
import { carveRoads } from './worldRoads'
import { hydrateWorld, sampleHeight } from './worldSample'
import { chooseSites, flattenPads, pinnedSites } from './worldSites'
import { placePlants, scatterVegetation } from './worldVegetation'
import { carveDrainage } from './worldWater'
import {
  SURFACE_FOR_CLIMATE, defaultWorld, readWorldOptions, type GeneratedWorld, type TerrainOverride, type WorldField, type WorldOptions,
} from './worldTypes'

/** Relief in metres for a world width (kept from the first world generator). */
export const reliefFor = (span: number): number => span * 0.18

/**
 * Generates a deterministic world. Every option is validated; omitted options use defaultWorld.
 * Throws Error('Invalid world parameter...') for out-of-range input.
 *
 * Stage order. field.heights is one shared buffer (it becomes terrain.heights) and only the stages
 * marked "mutates" write to it, so later stages always read the terrain left by earlier ones:
 *   1. buildLandform   new height grid and volcanoes.
 *   2. carveDrainage   mutates: fills small pits, carves river beds and shapes their banks; water mask, lakes, rivers.
 *   3. buildClimate    reads: temperature, moisture, biomes.
 *   4. chooseSites     reads: town sites.
 *   5. flattenPads     mutates: flat pads with skirts (river banks stay above the water).
 *   6. findHotspots    reads: typed hotspots, heights as of stage 5.
 *   7. carveRoads      mutates: routes roads one by one and flattens their corridors and bridge ramps.
 *   8. hotspot heights are sampled again, because stage 7 may have moved the ground under them.
 *   9. scatterVegetation reads the final terrain (a refined terrain keeps its painted plants instead).
 *  10. buildDetail samples a 513 or 1025 grid for 2048 and 4096 heightmap exports (it keeps the generator heights
 *      under water, roads, pads, vegetation and hotspots).
 *
 * With a refined `terrain`, stage 1 is replaced by its heights (the landform settings are ignored, the grid size
 * follows the terrain) and its paint layers are kept on the generated world.
 */
export function generateWorld(overrides: Partial<WorldOptions> = {}, terrain?: TerrainOverride): GeneratedWorld {
  const options = readWorldOptions({ ...defaultWorld, ...overrides, ...(terrain ? { side: terrain.side } : {}) })
  const { side, span, seed } = options
  const relief = terrain ? Math.max(1, terrain.relief) : reliefFor(span), step = span / (side - 1)
  if (terrain && terrain.heights.length !== side * side) throw new Error('Invalid world parameter: terrain')
  const generated = !terrain || options.climate === 'volcanic' ? buildLandform(options, relief, step) : null
  const heights = terrain ? Float32Array.from(terrain.heights) : generated!.heights
  const volcanoes = generated?.volcanoes ?? []
  const landform = heights.slice()
  const field: WorldField = { side, span, relief, step, sea: options.water / 100, heights }
  const drainage = carveDrainage(field, options.rivers)
  const climate = buildClimate(field, options, drainage.water, volcanoes)
  // A refined terrain keeps the town sites of the world it was refined from (see pinnedSites).
  const sites = terrain?.sites?.length ? pinnedSites(field, options, drainage.water, climate.biomes, terrain.sites) : chooseSites(field, options, drainage.water, climate.biomes)
  const padMask = flattenPads(field, sites, drainage)
  const spots = findHotspots({ field, options, water: drainage.water, biomes: climate.biomes, padMask, lakes: drainage.lakes, sites, volcanoes })
  const network = carveRoads({ field, options, water: drainage.water, surface: drainage.surface, padMask, sites, hotspots: spots })
  const hotspots = spots.map(h => h.type === 'lake' || h.type === 'town' ? h : { ...h, y: sampleHeight(field, h.x, h.z) })
  const vegetationInput = {
    field, options, water: drainage.water, biomes: climate.biomes, temperature: climate.temperature,
    moisture: climate.moisture, roadMask: network.roadMask, padMask,
  }
  const vegetation = terrain?.paint ? placePlants(vegetationInput, terrain.paint.plants) : scatterVegetation(vegetationInput)
  const detail = detailSide(options.heightmapSize)
  const keepFlat = (i: number) => drainage.water[i] > 0 || network.roadMask[i] > 0 || padMask[i] > 0
  // Plants and hotspot markers stand on these heights in world.tscn; the detail grid leaves the ground under them alone.
  const anchors = [...vegetation, ...hotspots]
  return hydrateWorld({
    version: 2, options, step, seaLevel: field.sea * relief, landform,
    ...(detail ? { detail: buildDetail({ field, seed, keepFlat, anchors }, detail) } : {}),
    terrain: { seed, side, span, relief, heights, surface: SURFACE_FOR_CLIMATE[options.climate], ...(terrain?.paint ? { paint: terrain.paint } : {}) },
    biomes: climate.biomes, temperature: climate.temperature, moisture: climate.moisture,
    water: drainage.water, roadMask: network.roadMask,
    rivers: drainage.rivers, lakes: drainage.lakes, roads: network.roads, sites: network.sites, hotspots, vegetation,
  })
}
