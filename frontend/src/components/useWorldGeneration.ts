import { useCallback, useEffect, useRef, useState } from 'react'
import { createWorldGeneratorClient, type WorldGeneratorClient } from '../lib/worldGeneratorClient'
import type { GeneratedWorld, WorldOptions } from '../lib/worldTypes'

/** Quiet time after the last option change before a world is generated, so typing or dragging queues one world. */
const SETTLE_MS = 150

interface Generated { world: GeneratedWorld | null; options: WorldOptions | null; failed: boolean }
interface Request { options: WorldOptions; promise: Promise<GeneratedWorld> }

export interface WorldGeneration {
  /** Latest finished world; it may lag behind the options while the next one is generated. */
  world: GeneratedWorld | null
  failed: boolean
  /** True while the shown world was made from older options. */
  pending: boolean
  /** The world for exactly these options: the shown one when it matches, otherwise generated in the worker. */
  worldFor(options: WorldOptions): Promise<GeneratedWorld>
}

/** Generates worlds in a Web Worker after the options settle, so the page stays responsive. */
export function useWorldGeneration(options: WorldOptions): WorldGeneration {
  const client = useRef<WorldGeneratorClient | null>(null)
  const latest = useRef<Request | null>(null)
  const [generated, setGenerated] = useState<Generated>({ world: null, options: null, failed: false })

  useEffect(() => {
    const created = createWorldGeneratorClient()
    client.current = created
    return () => { created.dispose(); client.current = null; latest.current = null }
  }, [])

  const request = useCallback((target: WorldOptions): Promise<GeneratedWorld> => {
    if (latest.current?.options === target) return latest.current.promise
    if (!client.current) return Promise.reject(new Error('World generator closed'))
    const promise = client.current.generate(target)
    latest.current = { options: target, promise }
    return promise
  }, [])

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      request(options).then(
        world => { if (current) setGenerated({ world, options, failed: false }) },
        () => { if (current) setGenerated({ world: null, options, failed: true }) },
      )
    }, SETTLE_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [options, request])

  const worldFor = useCallback((target: WorldOptions) =>
    generated.options === target && generated.world ? Promise.resolve(generated.world) : request(target), [generated, request])

  return { world: generated.world, failed: generated.failed, pending: generated.options !== options, worldFor }
}
