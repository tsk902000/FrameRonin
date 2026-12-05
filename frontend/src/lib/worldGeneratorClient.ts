// Runs generateWorld in a Web Worker (one job at a time, in request order); falls back to the main thread without one.
import { generateWorld } from './worldGenerate'
import { hydrateWorld } from './worldSample'
import type { GeneratedWorld, WorldOptions } from './worldTypes'
import type { WorldJob, WorldJobResult } from './worldWorker'

export interface WorldGeneratorClient {
  generate(options: WorldOptions): Promise<GeneratedWorld>
  dispose(): void
}

interface Job { options: WorldOptions; resolve: (world: GeneratedWorld) => void; reject: (error: Error) => void }

function generateLater(options: WorldOptions): Promise<GeneratedWorld> {
  return new Promise((resolve, reject) => setTimeout(() => {
    try { resolve(generateWorld(options)) } catch (error) { reject(error instanceof Error ? error : new Error(String(error))) }
  }, 0))
}

function startWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  try { return new Worker(new URL('./worldWorker.ts', import.meta.url), { type: 'module' }) } catch { return null }
}

export function createWorldGeneratorClient(): WorldGeneratorClient {
  let worker = startWorker()
  let nextId = 1
  const pending = new Map<number, Job>()
  const settle = (job: Job, run: Promise<GeneratedWorld>) => { run.then(job.resolve, job.reject) }
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<WorldJobResult>) => {
      const job = pending.get(data.id)
      if (!job) return
      pending.delete(data.id)
      if ('error' in data) job.reject(new Error(data.error))
      else job.resolve(hydrateWorld(data.world))
    }
    // A worker that fails to load or crashes is dropped; its jobs and all later ones run on the main thread.
    worker.onerror = event => {
      event.preventDefault()
      worker?.terminate()
      worker = null
      for (const job of pending.values()) settle(job, generateLater(job.options))
      pending.clear()
    }
  }
  return {
    generate(options) {
      if (!worker) return generateLater(options)
      const id = nextId++
      const active = worker
      return new Promise((resolve, reject) => {
        pending.set(id, { options, resolve, reject })
        active.postMessage({ id, options } satisfies WorldJob)
      })
    },
    dispose() {
      worker?.terminate()
      worker = null
      for (const job of pending.values()) job.reject(new Error('World generator closed'))
      pending.clear()
    },
  }
}
