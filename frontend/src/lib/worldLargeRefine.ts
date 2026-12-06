// A large-output world (generated on the 513/1025 detail grid) brought down to its landform grid (options.side, at
// most 257 samples) for the Terrain Editor and terrain project downloads, which work on grids of at most 257 × 257.
import { resampleHeights } from './worldRasters'
import { hydrateWorld, worldData } from './worldSample'
import type { GeneratedWorld } from './worldTypes'

/** Nearest sample of a byte grid on a coarser grid. */
function nearestBytes(values: Uint8Array, side: number, target: number): Uint8Array {
  const k = (side - 1) / (target - 1), out = new Uint8Array(target * target)
  for (let z = 0; z < target; z++) for (let x = 0; x < target; x++) out[z * target + x] = values[Math.round(z * k) * side + Math.round(x * k)]
  return out
}

/** Highest code of a byte grid over the block each coarse sample covers, so narrow rivers and roads survive. */
function strongestBytes(values: Uint8Array, side: number, target: number): Uint8Array {
  const k = (side - 1) / (target - 1), reach = Math.floor(k / 2), out = new Uint8Array(target * target)
  for (let z = 0; z < target; z++) for (let x = 0; x < target; x++) {
    const cx = Math.round(x * k), cz = Math.round(z * k)
    let top = 0
    for (let fz = Math.max(0, cz - reach); fz <= Math.min(side - 1, cz + reach); fz++) {
      for (let fx = Math.max(0, cx - reach); fx <= Math.min(side - 1, cx + reach); fx++) top = Math.max(top, values[fz * side + fx])
    }
    out[z * target + x] = top
  }
  return out
}

/**
 * The world on its landform grid when it was generated larger (large output); otherwise the world itself. Heights and
 * climate are resampled, biomes taken from the nearest sample, and water and roads from the strongest sample around.
 * Sites, roads, rivers, hotspots and vegetation keep their positions in metres; their grid indices (site gridX/gridZ,
 * road, river and lake cells) still refer to the generator grid, so the result is only for the Terrain Editor hand-off
 * and terrain project files, not for exports or the map.
 */
export function landformGridWorld(world: GeneratedWorld): GeneratedWorld {
  const { side, span } = world.terrain, target = world.options.side
  if (side <= target) return world
  const down = (values: Float32Array) => resampleHeights(values, side, target)
  const data = worldData(world)
  return hydrateWorld({
    ...data,
    detail: undefined,
    step: span / (target - 1),
    terrain: { ...world.terrain, side: target, heights: down(world.terrain.heights) },
    landform: down(world.landform), temperature: down(world.temperature), moisture: down(world.moisture),
    biomes: nearestBytes(world.biomes, side, target),
    water: strongestBytes(world.water, side, target), roadMask: strongestBytes(world.roadMask, side, target),
  })
}
