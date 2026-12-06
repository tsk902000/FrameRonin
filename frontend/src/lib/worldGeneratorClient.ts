// Runs generateWorld in a Web Worker (one job at a time, in request order); falls back to the main thread without one.
// Large-output worlds report their stages and carry a time budget: a worker still busy well past it is stopped and
// replaced. A newer preview request replaces older preview requests that have not started yet.
import { generateWorld } from './worldGenerate'
import { generationBudget, WorldMemoryError, WorldTimeoutError, type WorldProgress } from './worldLargeGrid'
import { hydrateWorld } from './worldSample'
import type { GeneratedWorld, TerrainOverride, WorldOptions } from './worldTypes'
import type { WorldJob, WorldJobFailure, WorldJobResult } from './worldWorker'

/** How one request is run. */
export interface GenerateSettings {
  onProgress?: (progress: WorldProgress) => void
  /** A preview request: a newer replaceable request drops it while it still waits (it rejects with WorldSupersededError). */
  replaceable?: boolean
}

export interface WorldGeneratorClient {
  /** Generates a world; with `terrain`, on that refined terrain instead of a new landform. */
  generate(options: WorldOptions, terrain?: TerrainOverride, settings?: GenerateSettings): Promise<GeneratedWorld>
  dispose(): void
}

/** Rejects a waiting preview request that a newer one replaced. */
export class WorldSupersededError extends Error {
  constructor() {
    super('A newer world was requested')
    this.name = 'WorldSupersededError'
  }
}

/** Extra time after the budget before a worker that has not answered is stopped. */
const WATCHDOG_GRACE_MS = 15_000

interface Job {
  id: number; options: WorldOptions; terrain?: TerrainOverride; settings: GenerateSettings; budgetMs?: number
  resolve: (world: GeneratedWorld) => void; reject: (error: Error) => void
}

function generateLater(job: Job): Promise<GeneratedWorld> {
  return new Promise((resolve, reject) => setTimeout(() => {
    try { resolve(generateWorld(job.options, job.terrain, { onProgress: job.settings.onProgress, budgetMs: job.budgetMs })) }
    catch (error) { reject(error instanceof Error ? error : new Error(String(error))) }
  }, 0))
}

function startWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  try { return new Worker(new URL('./worldWorker.ts', import.meta.url), { type: 'module' }) } catch { return null }
}

/** The typed error behind a failed job message. */
function failureError(message: string, failure?: WorldJobFailure): Error {
  if (failure?.kind === 'timeout') return new WorldTimeoutError(failure.seconds)
  if (failure?.kind === 'memory') return new WorldMemoryError(failure.megabytes, failure.limit)
  return new Error(message)
}

export function createWorldGeneratorClient(): WorldGeneratorClient {
  let worker: Worker | null = null
  let nextId = 1, closed = false
  let active: Job | null = null
  let watchdog: ReturnType<typeof setTimeout> | null = null
  const queue: Job[] = []

  const stopWatchdog = () => { if (watchdog) clearTimeout(watchdog); watchdog = null }
  const finish = (job: Job, outcome: () => void) => {
    if (active !== job) return
    stopWatchdog()
    active = null
    outcome()
    pump()
  }
  const runHere = (job: Job) => { generateLater(job).then(world => finish(job, () => job.resolve(world)), error => finish(job, () => job.reject(error))) }

  // The worker went silent long past the budget: stop it, fail its job, and carry on with a fresh worker.
  const armWatchdog = (job: Job) => {
    if (watchdog || job.budgetMs === undefined) return
    const seconds = Math.round(job.budgetMs / 1000)
    watchdog = setTimeout(() => {
      watchdog = null
      worker?.terminate()
      worker = attach(startWorker())
      finish(job, () => job.reject(new WorldTimeoutError(seconds)))
    }, job.budgetMs + WATCHDOG_GRACE_MS)
  }

  const onMessage = ({ data }: MessageEvent<WorldJobResult>) => {
    const job = active
    if (!job || job.id !== data.id) return
    if ('progress' in data) { armWatchdog(job); job.settings.onProgress?.(data.progress); return }
    if ('error' in data) finish(job, () => job.reject(failureError(data.error, data.failure)))
    else finish(job, () => job.resolve(hydrateWorld(data.world)))
  }

  // A worker that fails to load or crashes is dropped; its job and all later ones run on the main thread.
  function attach(created: Worker | null): Worker | null {
    if (!created) return null
    created.onmessage = onMessage
    created.onerror = event => {
      event.preventDefault()
      created.terminate()
      if (worker !== created) return
      worker = null
      stopWatchdog()
      if (active) runHere(active)
    }
    return created
  }

  function pump() {
    if (active || closed || !queue.length) return
    const job = queue.shift()!
    active = job
    if (!worker) { runHere(job); return }
    worker.postMessage({ id: job.id, options: job.options, ...(job.terrain ? { terrain: job.terrain } : {}), budgetMs: job.budgetMs } satisfies WorldJob)
  }

  worker = attach(startWorker())
  return {
    generate(options, terrain, settings = {}) {
      if (closed) return Promise.reject(new Error('World generator closed'))
      return new Promise<GeneratedWorld>((resolve, reject) => {
        if (settings.replaceable) {
          for (const stale of queue.filter(job => job.settings.replaceable)) stale.reject(new WorldSupersededError())
          queue.splice(0, queue.length, ...queue.filter(job => !job.settings.replaceable))
        }
        queue.push({ id: nextId++, options, terrain, settings, budgetMs: generationBudget(options, Boolean(terrain)), resolve, reject })
        pump()
      })
    },
    dispose() {
      closed = true
      stopWatchdog()
      worker?.terminate()
      worker = null
      for (const job of [...(active ? [active] : []), ...queue]) job.reject(new Error('World generator closed'))
      active = null
      queue.length = 0
    },
  }
}
