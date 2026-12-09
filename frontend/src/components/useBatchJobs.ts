import { useSyncExternalStore } from 'react'
import type { ImageAgent } from '../api'
import { useAgentImageJobs } from '../agentImage/context'
import { isActive, type ImageJob, type ImageJobRequest } from '../agentImage/jobs'
import type { BatchState, BatchStore } from '../lib/batchRun'

/** One generation of a run. */
export interface BatchEntry { key: string; index: number }

/** What one generation sends to the image agent, and the name its image is delivered under. */
export interface BatchRequest { prompt: string; references: File[]; fileName: string }

interface Options<E extends BatchEntry, S extends BatchState, R> {
  store: BatchStore<S, R>
  entries: readonly E[]
  /** Owner tag of the queued jobs in the app-wide dock. */
  owner: string
  request: (entry: E) => Promise<BatchRequest>
  /** Cleans up one delivered sheet; false (with the error recorded in the store) when it cannot be used. */
  accept: (entry: E, file: File) => Promise<boolean>
}

export interface BatchJobs<E extends BatchEntry, S extends BatchState, R> {
  /** Sheet states, shown as running while their job waits in the app-wide job runner. */
  states: Readonly<Record<string, S>>
  busy: boolean
  runAll: (provider: ImageAgent, token: string, titleFor: (entry: E) => string) => Promise<void>
  /** Cancels sheets that have not started yet; running ones finish. */
  stop: () => void
  reset: () => void
  /** A result assembled in the background (possibly while the page was closed); taking it clears it. */
  pendingResult: R | null
  takeResult: () => R | null
  error: string
  /** Why the remaining sheets were held back, shown until the next run. */
  paused: string
}

function waiting(job: ImageJob | undefined): boolean {
  return !!job && (job.status === 'queued' || isActive(job))
}

/** The bridge's answer when the provider's image quota or server capacity ran out (HTTP 429). */
const QUOTA_FAILURE = /quota|capacity/i

/**
 * Generations of one studio run. Sheets go through the app-wide job runner (up to the bridge's parallel limit) and
 * their state lives in the studio's module store, so leaving the page keeps them running and returning shows their
 * progress.
 */
export function useBatchJobs<E extends BatchEntry, S extends BatchState, R>({ store, entries, owner, request, accept }: Options<E, S, R>): BatchJobs<E, S, R> {
  const { runner, jobs } = useAgentImageJobs()
  const run = useSyncExternalStore(store.subscribe, store.snapshot)
  // Status changes made here carry no studio-specific fields.
  const plain: BatchStore<BatchState, R> = store
  const jobFor = (key: string) => jobs.find(job => job.id === run.jobIds[key])
  const states: Record<string, S> = {}
  for (const entry of entries) {
    const state = run.states[entry.key]
    if (state) states[entry.key] = waiting(jobFor(entry.key)) && state.status !== 'done' ? { ...state, status: 'running' } : state
  }
  const busy = entries.some(entry => waiting(jobFor(entry.key)))

  async function runAll(provider: ImageAgent, token: string, titleFor: (entry: E) => string) {
    const todo = entries.filter(entry => !['done', 'running'].includes(run.states[entry.key]?.status ?? '') && !waiting(jobFor(entry.key)))
    if (!todo.length) return
    store.pause('')
    todo.forEach(entry => plain.update(entry.key, { status: 'running' }))
    try {
      const requests = await Promise.all(todo.map(entry => sheetRequest(entry, provider, token, titleFor(entry))))
      const ids = await runner.enqueue(requests)
      store.remember(Object.fromEntries(todo.map((entry, index) => [entry.key, ids[index]!])))
      // A reset while the requests were being prepared dropped the states; the queued jobs still show as running.
      todo.forEach(entry => { if (!store.snapshot().states[entry.key]) plain.update(entry.key, { status: 'running' }) })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      todo.forEach(entry => plain.update(entry.key, { status: 'failed', error: message }))
    }
  }

  /** One background job; its delivery cleans the sheet up and assembles the result when it is the last one. */
  async function sheetRequest(entry: E, provider: ImageAgent, token: string, title: string): Promise<ImageJobRequest> {
    const { prompt, references, fileName } = await request(entry)
    return {
      title, prompt, provider, token, owner, references, draw: { index: entry.index, prompt, source: 'agent' },
      onImage: async (file: File) => {
        const raw = new File([file], fileName, { type: 'image/png' })
        if (!await accept(entry, raw)) throw new Error(store.snapshot().states[entry.key]?.error ?? 'Processing failed')
      },
      onFailure: (message: string) => {
        if (message === 'cancelled') return plain.update(entry.key, { status: 'pending' })
        plain.update(entry.key, { status: 'failed', error: message })
        if (QUOTA_FAILURE.test(message)) holdQueued(message)
      },
    }
  }

  /** Keeps the sheets that have not started from spending more requests while the provider is out of quota. */
  function holdQueued(reason: string) {
    const ids = new Set(Object.values(store.snapshot().jobIds))
    for (const job of runner.snapshot()) {
      if (ids.has(job.id) && (job.status === 'queued' || job.status === 'waiting')) runner.cancel(job.id)
    }
    store.pause(reason)
  }

  function stop() {
    for (const entry of entries) {
      const job = jobFor(entry.key)
      if (job?.status === 'queued') runner.cancel(job.id)
    }
  }

  return { states, busy, runAll, stop, reset: store.reset, pendingResult: run.result, takeResult: store.takeResult, error: run.error, paused: run.paused }
}
