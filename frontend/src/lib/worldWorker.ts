// Web Worker entry: generates a world off the main thread, reports each stage, and transfers its typed arrays back.
import { generateWorld } from './worldGenerate'
import { WorldMemoryError, WorldTimeoutError, type WorldProgress } from './worldLargeGrid'
import { worldData } from './worldSample'
import type { TerrainOverride, WorldData, WorldOptions } from './worldTypes'

export interface WorldJob { id: number; options: WorldOptions; terrain?: TerrainOverride; budgetMs?: number }
/** Why a job failed: a time or memory guard, or anything else. */
export type WorldJobFailure = { kind: 'timeout'; seconds: number } | { kind: 'memory'; megabytes: number; limit: number } | { kind: 'other' }
export type WorldJobResult = { id: number; world: WorldData } | { id: number; error: string; failure?: WorldJobFailure } | { id: number; progress: WorldProgress }

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorldJob>) => void) | null
  postMessage(message: WorldJobResult, transfer?: Transferable[]): void
}
const scope = self as unknown as WorkerScope

/** Buffers of the world's typed arrays, each listed once. */
function transferables(world: WorldData): ArrayBuffer[] {
  const arrays = [world.terrain.heights, world.landform, world.biomes, world.temperature, world.moisture, world.water, world.roadMask,
    ...(world.detail ? [world.detail.heights] : [])]
  return [...new Set(arrays.map(array => array.buffer))].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer)
}

/** The guard behind an error, so the page can explain it. */
function jobFailure(error: unknown): WorldJobFailure {
  if (error instanceof WorldTimeoutError) return { kind: 'timeout', seconds: error.seconds }
  if (error instanceof WorldMemoryError) return { kind: 'memory', megabytes: error.megabytes, limit: error.limit }
  return { kind: 'other' }
}

scope.onmessage = ({ data: job }) => {
  try {
    const onProgress = (progress: WorldProgress) => scope.postMessage({ id: job.id, progress })
    const world = worldData(generateWorld(job.options, job.terrain, { onProgress, budgetMs: job.budgetMs }))
    scope.postMessage({ id: job.id, world }, transferables(world))
  } catch (error) {
    scope.postMessage({ id: job.id, error: error instanceof Error ? error.message : String(error), failure: jobFailure(error) })
  }
}
