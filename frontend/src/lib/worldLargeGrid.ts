// Large output: the world generator pipeline (rivers, roads, town pads, climate, hotspots and vegetation) on the
// 513/1025 detail grid of a 2048/4096 heightmap. The landform is still shaped on the `side` grid (65/129/257) and
// refined onto the detail grid with the detail noise octaves, so a seed keeps its coasts and mountains; every later
// pass then runs on the fine grid. Also: generation stages for progress reports, and the time and memory guards.
import { buildDetail, detailSide } from './worldDetail'
import type { Volcano } from './worldLandform'
import type { WorldField, WorldOptions } from './worldTypes'

/** Largest grid of the standard generator and of the Terrain Editor. */
export const STANDARD_MAX_SIDE = 257
/** Time a large-output world may take (the worker is stopped a little later if one pass runs on past it). */
export const LARGE_GENERATION_MS = 180_000
/** Largest estimated generator memory (MB) before a large-output world is refused. */
export const MAX_GENERATOR_MB = 1024
/** Share of the device memory the generator may use, where the browser reports it (navigator.deviceMemory). */
const DEVICE_MEMORY_SHARE = 0.25
/** Bytes per grid sample while generating: height, climate and drainage arrays, the flow sort and road searches. */
const BYTES_PER_SAMPLE = 180

export const WORLD_STAGES = ['landform', 'drainage', 'climate', 'sites', 'hotspots', 'roads', 'vegetation', 'detail'] as const
export type WorldStage = typeof WORLD_STAGES[number]

/** A generation stage that is starting: `done` of `total` stages are finished. */
export interface WorldProgress { stage: WorldStage; done: number; total: number }

/** Optional progress callback and time budget of one generation. */
export interface GenerateHooks {
  onProgress?: (progress: WorldProgress) => void
  /** Milliseconds the generation may take; a stage that starts later throws WorldTimeoutError. */
  budgetMs?: number
}

/** Thrown when a world takes longer than its time budget. */
export class WorldTimeoutError extends Error {
  readonly seconds: number
  constructor(seconds: number) {
    super(`World generation took longer than ${seconds} s`)
    this.name = 'WorldTimeoutError'
    this.seconds = seconds
  }
}

/** Thrown before a large-output world that would need more memory than this device should give it. */
export class WorldMemoryError extends Error {
  readonly megabytes: number
  readonly limit: number
  constructor(megabytes: number, limit: number) {
    super(`A large-output world needs about ${megabytes} MB, more than the ${limit} MB allowed here`)
    this.name = 'WorldMemoryError'
    this.megabytes = megabytes
    this.limit = limit
  }
}

/**
 * Grid the pipeline runs on: the detail grid (513 or 1025) for large output, otherwise options.side. A refined
 * terrain keeps its own grid (its paint layers live there).
 */
export function generatorSide(options: WorldOptions, refined = false): number {
  const fine = !refined && options.detailGenerator ? detailSide(options.heightmapSize) : 0
  return fine > options.side ? fine : options.side
}

/** True when these options generate on the detail grid. */
export const isLargeOutput = (options: WorldOptions, refined = false): boolean => generatorSide(options, refined) > options.side

/** The landform on a finer grid: bilinear heights plus the detail octaves (nothing is carved yet, so nothing is kept flat). */
export function refineLandform(field: WorldField, seed: string, side: number): Float32Array {
  return buildDetail({ field, seed, keepFlat: () => false, anchors: [] }, side).heights
}

/** Volcano centres and radii moved from a `from`-sample grid onto a `to`-sample grid. */
export function scaleVolcanoes(volcanoes: readonly Volcano[], from: number, to: number): Volcano[] {
  const k = (to - 1) / (from - 1)
  return volcanoes.map(v => ({ gridX: v.gridX * k, gridZ: v.gridZ * k, radius: v.radius * k }))
}

/** Estimated generator memory in MB for a side × side grid. */
export const generatorMegabytes = (side: number): number => Math.ceil(side * side * BYTES_PER_SAMPLE / 1048576)

/** navigator.deviceMemory in GB where the browser (or worker) reports it. */
function deviceMemoryGb(): number | undefined {
  if (typeof navigator === 'undefined') return undefined
  const reported = (navigator as Navigator & { deviceMemory?: unknown }).deviceMemory
  return typeof reported === 'number' && reported > 0 ? reported : undefined
}

/** Memory (MB) the generator may estimate to use: MAX_GENERATOR_MB, or less on a device that reports little memory. */
export function generatorMemoryLimit(deviceGb: number | undefined = deviceMemoryGb()): number {
  return deviceGb ? Math.min(MAX_GENERATOR_MB, Math.floor(deviceGb * 1024 * DEVICE_MEMORY_SHARE)) : MAX_GENERATOR_MB
}

/** Throws WorldMemoryError when a large-output grid of this side is over the limit (standard grids always pass). */
export function assertGeneratorMemory(side: number, limit: number = generatorMemoryLimit()): void {
  if (side <= STANDARD_MAX_SIDE) return
  const megabytes = generatorMegabytes(side)
  if (megabytes > limit) throw new WorldMemoryError(megabytes, limit)
}

/** Time budget of a generation: LARGE_GENERATION_MS for large output, none for standard grids. */
export function generationBudget(options: WorldOptions, refined = false): number | undefined {
  return isLargeOutput(options, refined) ? LARGE_GENERATION_MS : undefined
}

/** Reports each stage as it starts and throws WorldTimeoutError once the budget is spent. */
export function stageReporter(hooks: GenerateHooks = {}, now: () => number = Date.now): (stage: WorldStage) => void {
  const start = now()
  return stage => {
    if (hooks.budgetMs !== undefined && now() - start > hooks.budgetMs) throw new WorldTimeoutError(Math.round(hooks.budgetMs / 1000))
    hooks.onProgress?.({ stage, done: WORLD_STAGES.indexOf(stage), total: WORLD_STAGES.length })
  }
}
