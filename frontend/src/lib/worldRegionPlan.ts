// Region-tiled terrain output for large world exports: how many regions, which height grid their meshes and collision
// use (the generator grid, or the 513/1025 detail grid behind 2048/4096 heightmaps), the level-of-detail and streaming
// distances, and a memory estimate that is checked before an export starts.
import { detailSide } from './worldDetail'
import { generatorSide, isLargeOutput, STANDARD_MAX_SIDE } from './worldLargeGrid'
import { heightmapMegabytes } from './worldRasters'
import type { WorldOptions } from './worldTypes'

/** Exported world width in metres from which 'auto' tiles the terrain. */
export const REGION_AUTO_SPAN = 2048
/** 'auto' aims for this many mesh cells across one region. */
export const AUTO_REGION_CELLS = 64
/** Fewest mesh cells across one region, so its quarter-resolution level still has two cells. */
export const MIN_REGION_CELLS = 8
/** Sample steps of the region levels: LOD0 full, LOD1 half and LOD2 (the always-loaded far mesh) quarter resolution. */
export const REGION_LOD_STEPS = [1, 2, 4] as const
/** Largest estimated export memory (MB) before a tiled export is refused. */
export const MAX_REGION_EXPORT_MB = 1536
/** Share of the device memory a tiled export may use, where the browser reports it (navigator.deviceMemory). */
const DEVICE_MEMORY_SHARE = 0.4
/** Bytes per vertex while exporting: float arrays, the GLB copy and the glTF-Transform working set. */
const BYTES_PER_VERTEX = 160
/** Bytes per mesh-grid sample: collision text (UTF-16) and the float heights file. */
const BYTES_PER_SAMPLE = 28
/** Region widths (centre to centre) at which LOD0 ends, LOD1 ends (the far mesh begins), and regions load and unload. */
const LOD0_END = 1.5, LOD1_END = 3, LOAD_RADIUS = 3.5, UNLOAD_RADIUS = 4.5, LOD_MARGIN = 0.1

export interface RegionPlanInput {
  options: WorldOptions
  /** Generator grid side. */
  side: number
  /**
   * Detail grid side of the export heightmap (0 without one). Refined (painted) worlds may use it too: their paint
   * layers and holes are resampled onto it.
   */
  detailSide: number
}

export interface RegionPlan {
  /** N: the terrain is cut into N × N regions. */
  count: number
  /** Samples per side of the grid the region meshes and collision use. */
  side: number
  /** Mesh cells across one region: (side - 1) / count. */
  cells: number
  /** True when that grid is the detail grid of a 2048 or 4096 heightmap. */
  detail: boolean
  /** Vertices over every region and level, skirts included. */
  vertices: number
  /** Estimated export memory in MB (meshes, collision, heights and the heightmap). */
  megabytes: number
}

/** Visibility and streaming distances of a tiled terrain, in metres of the exported world. */
export interface RegionDistances { regionSize: number; lod0End: number; lod1End: number; margin: number; loadRadius: number; unloadRadius: number }

/** Regions per side for these options on a mesh grid, or 0 when the terrain stays one mesh. */
export function regionCount(options: WorldOptions, meshSide: number, detail: boolean): number {
  const cells = meshSide - 1
  const most = Math.floor(cells / MIN_REGION_CELLS)
  if (options.regionTiles === 'off' || most < 2) return 0
  if (options.regionTiles !== 'auto') return Math.min(options.regionTiles, most)
  // Wide exports, the detail grid and large-output generator grids (above 257 samples) are tiled.
  const large = options.span * options.exportScale >= REGION_AUTO_SPAN || detail || meshSide > STANDARD_MAX_SIDE
  return large ? Math.min(16, most, Math.max(2, cells / AUTO_REGION_CELLS)) : 0
}

/** The region layout of an export, or null when the terrain is written as one terrain.glb. */
export function planRegions({ options, side, detailSide: fine }: RegionPlanInput): RegionPlan | null {
  const detail = options.regionDetail && fine > side
  const meshSide = detail ? fine : side
  const count = regionCount(options, meshSide, detail)
  if (count < 2) return null
  const cells = (meshSide - 1) / count
  const perRegion = REGION_LOD_STEPS.reduce((sum, step) => {
    const row = cells / step + 1
    return sum + row * row + 4 * row
  }, 0)
  const vertices = count * count * perRegion
  const megabytes = Math.ceil((vertices * BYTES_PER_VERTEX + meshSide * meshSide * BYTES_PER_SAMPLE) / 1048576) + heightmapMegabytes(options.heightmapSize)
  return { count, side: meshSide, cells, detail, vertices, megabytes }
}

/**
 * The plan the World Generator settings will export (before the world exists). `refined`: the world is generated on a
 * refined terrain, which keeps its own generator grid. Large output generates on the detail grid itself.
 */
export function regionPlanForOptions(options: WorldOptions, refined = false): RegionPlan | null {
  const side = generatorSide(options, refined)
  return planRegions({ options, side, detailSide: isLargeOutput(options, refined) ? 0 : detailSide(options.heightmapSize) })
}

/** LOD switch, margin and streaming distances for regions of `span / count` metres. */
export function regionDistances(span: number, count: number): RegionDistances {
  const regionSize = span / count
  return {
    regionSize, lod0End: regionSize * LOD0_END, lod1End: regionSize * LOD1_END, margin: regionSize * LOD_MARGIN,
    loadRadius: regionSize * LOAD_RADIUS, unloadRadius: regionSize * UNLOAD_RADIUS,
  }
}

/** Thrown before a tiled export that would need more memory than this device should give it. */
export class RegionMemoryError extends Error {
  readonly megabytes: number
  readonly limit: number
  constructor(megabytes: number, limit: number) {
    super(`A region-tiled export needs about ${megabytes} MB, more than the ${limit} MB allowed here`)
    this.name = 'RegionMemoryError'
    this.megabytes = megabytes
    this.limit = limit
  }
}

/** navigator.deviceMemory in GB where the browser reports it. */
function deviceMemoryGb(): number | undefined {
  if (typeof navigator === 'undefined') return undefined
  const reported = (navigator as Navigator & { deviceMemory?: unknown }).deviceMemory
  return typeof reported === 'number' && reported > 0 ? reported : undefined
}

/** Memory (MB) a tiled export may estimate to use: MAX_REGION_EXPORT_MB, or less on a device that reports little memory. */
export function regionMemoryLimit(deviceGb: number | undefined = deviceMemoryGb()): number {
  return deviceGb ? Math.min(MAX_REGION_EXPORT_MB, Math.floor(deviceGb * 1024 * DEVICE_MEMORY_SHARE)) : MAX_REGION_EXPORT_MB
}

/** Throws RegionMemoryError when the plan's estimate is over the limit. */
export function assertRegionMemory(plan: RegionPlan, limit: number = regionMemoryLimit()): void {
  if (plan.megabytes > limit) throw new RegionMemoryError(plan.megabytes, limit)
}
