// World generator pipeline: landform, drainage, climate, town sites, hotspots, roads and ecology from one seed.
// Kept free of export and DOM code so it also runs inside the world Web Worker.
import { buildClimate } from './worldClimate'
import { buildDetail, detailSide } from './worldDetail'
import { findHotspots } from './worldHotspots'
import { buildLandform, type Landform } from './worldLandform'
import {
  assertGeneratorMemory, generatorSide, refineLandform, scaleVolcanoes, stageReporter, type GenerateHooks,
} from './worldLargeGrid'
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
 * Heights and volcanoes the pipeline starts from on a `side` grid: a refined terrain's heights, or the landform shaped
 * on options.side (refined onto the detail grid for large output).
 */
function startingLandform(options: WorldOptions, relief: number, side: number, terrain?: TerrainOverride): Landform {
  const shaped = !terrain || options.climate === 'volcanic' ? buildLandform(options, relief, options.span / (options.side - 1)) : null
  if (terrain) return { heights: Float32Array.from(terrain.heights), volcanoes: shaped?.volcanoes ?? [] }
  if (!shaped || side === options.side) return shaped!
  const coarse: WorldField = { side: options.side, span: options.span, relief, step: options.span / (options.side - 1), sea: options.water / 100, heights: shaped.heights }
  return { heights: refineLandform(coarse, options.seed, side), volcanoes: scaleVolcanoes(shaped.volcanoes, options.side, side) }
}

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
 *
 * Large output (options.detailGenerator with a 2048/4096 heightmap, no refined terrain): stage 1 shapes the landform
 * on options.side and refines it onto the 513/1025 detail grid; stages 2-9 run on that grid and stage 10 is skipped.
 * `hooks` reports each stage as it starts and stops the run with WorldTimeoutError once its time budget is spent;
 * WorldMemoryError is thrown first when the grid needs more memory than this device should give it.
 */
export function generateWorld(overrides: Partial<WorldOptions> = {}, terrain?: TerrainOverride, hooks: GenerateHooks = {}): GeneratedWorld {
  const options = readWorldOptions({ ...defaultWorld, ...overrides, ...(terrain ? { side: terrain.side } : {}) })
  const { span, seed } = options
  const side = generatorSide(options, Boolean(terrain))
  assertGeneratorMemory(side)
  const stage = stageReporter(hooks)
  stage('landform')
  const relief = terrain ? Math.max(1, terrain.relief) : reliefFor(span), step = span / (side - 1)
  if (terrain && terrain.heights.length !== side * side) throw new Error('Invalid world parameter: terrain')
  const { heights, volcanoes } = startingLandform(options, relief, side, terrain)
  const landform = heights.slice()
  const field: WorldField = { side, span, relief, step, sea: options.water / 100, heights }
  stage('drainage')
  const drainage = carveDrainage(field, options.rivers)
  stage('climate')
  const climate = buildClimate(field, options, drainage.water, volcanoes)
  stage('sites')
  // A refined terrain keeps the town sites of the world it was refined from (see pinnedSites).
  const sites = terrain?.sites?.length ? pinnedSites(field, options, drainage.water, climate.biomes, terrain.sites) : chooseSites(field, options, drainage.water, climate.biomes)
  const padMask = flattenPads(field, sites, drainage)
  stage('hotspots')
  const spots = findHotspots({ field, options, water: drainage.water, biomes: climate.biomes, padMask, lakes: drainage.lakes, sites, volcanoes })
  stage('roads')
  const network = carveRoads({ field, options, water: drainage.water, surface: drainage.surface, padMask, sites, hotspots: spots })
  const hotspots = spots.map(h => h.type === 'lake' || h.type === 'town' ? h : { ...h, y: sampleHeight(field, h.x, h.z) })
  const vegetationInput = {
    field, options, water: drainage.water, biomes: climate.biomes, temperature: climate.temperature,
    moisture: climate.moisture, roadMask: network.roadMask, padMask,
  }
  stage('vegetation')
  const vegetation = terrain?.paint ? placePlants(vegetationInput, terrain.paint.plants) : scatterVegetation(vegetationInput)
  stage('detail')
  // Large output already runs on the detail grid, so it gets no second, finer one.
  const detail = detailSide(options.heightmapSize) > side ? detailSide(options.heightmapSize) : 0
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
