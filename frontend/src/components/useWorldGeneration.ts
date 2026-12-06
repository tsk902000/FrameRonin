import { useCallback, useEffect, useRef, useState } from 'react'
import { createWorldGeneratorClient, WorldSupersededError, type WorldGeneratorClient } from '../lib/worldGeneratorClient'
import { WorldMemoryError, WorldTimeoutError, type WorldProgress } from '../lib/worldLargeGrid'
import type { GeneratedWorld, TerrainOverride, WorldOptions } from '../lib/worldTypes'

/** Quiet time after the last option change before a world is generated, so typing or dragging queues one world. */
const SETTLE_MS = 150

interface Generated { world: GeneratedWorld | null; options: WorldOptions | null; terrain: TerrainOverride | undefined; error: Error | null }
interface Request { options: WorldOptions; terrain: TerrainOverride | undefined; promise: Promise<GeneratedWorld> }

export interface WorldGeneration {
  /**
   * Latest finished world; it may lag behind the options while the next one is generated, and stays on screen when a
   * large world is stopped by its time or memory guard (other failures clear it).
   */
  world: GeneratedWorld | null
  failed: boolean
  /** Why the latest world failed (WorldTimeoutError and WorldMemoryError explain large-output guards). */
  error: Error | null
  /** True while the shown world was made from older options. */
  pending: boolean
  /** Stage of the world being generated (reported as each stage starts), or null when none is running. */
  progress: WorldProgress | null
  /** The world for exactly these options (and the refined terrain): the shown one when it matches, otherwise generated in the worker. */
  worldFor(options: WorldOptions): Promise<GeneratedWorld>
}

const asError = (error: unknown): Error => error instanceof Error ? error : new Error(String(error))

/** A large world stopped by its time or memory guard leaves the last valid world on screen (the page says so). */
const keepsLastWorld = (error: Error): boolean => error instanceof WorldTimeoutError || error instanceof WorldMemoryError

/**
 * Generates worlds in a Web Worker after the options settle, so the page stays responsive. With a refined `terrain`
 * the worlds are generated on it instead of a new landform. A newer preview replaces one that has not started yet.
 */
export function useWorldGeneration(options: WorldOptions, terrain?: TerrainOverride): WorldGeneration {
  const client = useRef<WorldGeneratorClient | null>(null)
  const latest = useRef<Request | null>(null)
  const [generated, setGenerated] = useState<Generated>({ world: null, options: null, terrain: undefined, error: null })
  const [progress, setProgress] = useState<WorldProgress | null>(null)

  useEffect(() => {
    const created = createWorldGeneratorClient()
    client.current = created
    return () => { created.dispose(); client.current = null; latest.current = null }
  }, [])

  const request = useCallback((target: WorldOptions, ground: TerrainOverride | undefined, preview: boolean): Promise<GeneratedWorld> => {
    if (latest.current?.options === target && latest.current.terrain === ground) return latest.current.promise
    if (!client.current) return Promise.reject(new Error('World generator closed'))
    let entry: Request | null = null
    const onProgress = (step: WorldProgress) => { if (latest.current === entry) setProgress(step) }
    const promise = client.current.generate(target, ground, { replaceable: preview, onProgress })
    entry = { options: target, terrain: ground, promise }
    latest.current = entry
    const done = () => { if (latest.current === entry) setProgress(null) }
    promise.then(done, done)
    return promise
  }, [])

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      request(options, terrain, true).then(
        world => { if (current) setGenerated({ world, options, terrain, error: null }) },
        (reason: unknown) => {
          if (!current || reason instanceof WorldSupersededError) return
          const error = asError(reason)
          setGenerated(previous => ({ world: keepsLastWorld(error) ? previous.world : null, options, terrain, error }))
        },
      )
    }, SETTLE_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [options, terrain, request])

  const worldFor = useCallback((target: WorldOptions) => {
    // The shown world belongs to these options only when it did not fail (a failed large world keeps the last valid one).
    const shown = generated.options === target && generated.terrain === terrain && !generated.error ? generated.world : null
    if (shown) return Promise.resolve(shown)
    // An export must not be dropped for a newer preview, so a replaced request is asked for again.
    return request(target, terrain, false).catch((error: unknown) => {
      if (!(error instanceof WorldSupersededError)) throw error
      // Forget the dropped request only when it is still the cached one, so a newer preview keeps its progress.
      if (latest.current?.options === target && latest.current.terrain === terrain) latest.current = null
      return request(target, terrain, false)
    })
  }, [generated, request, terrain])

  return {
    world: generated.world, failed: generated.error !== null, error: generated.error, progress,
    pending: generated.options !== options || generated.terrain !== terrain, worldFor,
  }
}
