import { useCallback, useEffect, useRef, useState } from 'react'
import { createWorldGeneratorClient, type WorldGeneratorClient } from '../lib/worldGeneratorClient'
import type { GeneratedWorld, TerrainOverride, WorldOptions } from '../lib/worldTypes'

/** Quiet time after the last option change before a world is generated, so typing or dragging queues one world. */
const SETTLE_MS = 150

interface Generated { world: GeneratedWorld | null; options: WorldOptions | null; terrain: TerrainOverride | undefined; failed: boolean }
interface Request { options: WorldOptions; terrain: TerrainOverride | undefined; promise: Promise<GeneratedWorld> }

export interface WorldGeneration {
  /** Latest finished world; it may lag behind the options while the next one is generated. */
  world: GeneratedWorld | null
  failed: boolean
  /** True while the shown world was made from older options. */
  pending: boolean
  /** The world for exactly these options (and the refined terrain): the shown one when it matches, otherwise generated in the worker. */
  worldFor(options: WorldOptions): Promise<GeneratedWorld>
}

/**
 * Generates worlds in a Web Worker after the options settle, so the page stays responsive. With a refined `terrain`
 * the worlds are generated on it instead of a new landform.
 */
export function useWorldGeneration(options: WorldOptions, terrain?: TerrainOverride): WorldGeneration {
  const client = useRef<WorldGeneratorClient | null>(null)
  const latest = useRef<Request | null>(null)
  const [generated, setGenerated] = useState<Generated>({ world: null, options: null, terrain: undefined, failed: false })

  useEffect(() => {
    const created = createWorldGeneratorClient()
    client.current = created
    return () => { created.dispose(); client.current = null; latest.current = null }
  }, [])

  const request = useCallback((target: WorldOptions, ground: TerrainOverride | undefined): Promise<GeneratedWorld> => {
    if (latest.current?.options === target && latest.current.terrain === ground) return latest.current.promise
    if (!client.current) return Promise.reject(new Error('World generator closed'))
    const promise = client.current.generate(target, ground)
    latest.current = { options: target, terrain: ground, promise }
    return promise
  }, [])

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      request(options, terrain).then(
        world => { if (current) setGenerated({ world, options, terrain, failed: false }) },
        () => { if (current) setGenerated({ world: null, options, terrain, failed: true }) },
      )
    }, SETTLE_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [options, terrain, request])

  const worldFor = useCallback((target: WorldOptions) =>
    generated.options === target && generated.terrain === terrain && generated.world ? Promise.resolve(generated.world) : request(target, terrain),
  [generated, request, terrain])

  return { world: generated.world, failed: generated.failed, pending: generated.options !== options || generated.terrain !== terrain, worldFor }
}
