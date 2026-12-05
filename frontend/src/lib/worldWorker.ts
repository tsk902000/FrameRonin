// Web Worker entry: generates a world off the main thread and transfers its typed arrays back.
import { generateWorld } from './worldGenerate'
import { worldData } from './worldSample'
import type { TerrainOverride, WorldData, WorldOptions } from './worldTypes'

export interface WorldJob { id: number; options: WorldOptions; terrain?: TerrainOverride }
export type WorldJobResult = { id: number; world: WorldData } | { id: number; error: string }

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

scope.onmessage = ({ data: job }) => {
  try {
    const world = worldData(generateWorld(job.options, job.terrain))
    scope.postMessage({ id: job.id, world }, transferables(world))
  } catch (error) {
    scope.postMessage({ id: job.id, error: error instanceof Error ? error.message : String(error) })
  }
}
