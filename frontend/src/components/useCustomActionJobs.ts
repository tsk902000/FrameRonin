import { useCallback, useSyncExternalStore } from 'react'
import type { ImageAgent } from '../api'
import { useAgentImageJobs } from '../agentImage/context'
import { isActive, type ImageJob, type ImageJobRequest } from '../agentImage/jobs'
import { jobPrompt, renderGuide, type GenerationSettings } from '../lib/customActions/jobs'
import { maxPlusOnePrompt } from '../lib/customActions/pipeline'
import { maxPoseGuide } from '../lib/maxPoseGuide'
import type { CustomResult } from '../lib/customActions/result'
import {
  MAX_JOB_KEY, acceptSheet, assembleRun, customRunStore, jobKey, pauseRun, rememberJobs, resetRun, runEntries, takeResult, updateJob,
  type JobEntry, type JobState, type RunContext,
} from './customActionsRun'

export { MAX_JOB_KEY, jobKey, type JobEntry, type JobState }
export type { JobStatus } from './customActionsRun'

/** Reference images for one generation: the pose guide (action sheets & Max+1) and the appearance reference. */
export async function jobReferences(entry: JobEntry, reference?: File, weaponMode = false): Promise<File[]> {
  const guide = entry.plan ? [await renderGuide(entry.plan)] : [await maxPoseGuide(1, !weaponMode)]
  return [...guide, ...(reference ? [reference] : [])]
}

export function entryPrompt(entry: JobEntry, settings: GenerationSettings, reference?: File): string {
  return entry.plan ? jobPrompt(entry.plan, settings, !!reference) : maxPlusOnePrompt(settings, !!reference)
}

function waiting(job: ImageJob | undefined): boolean {
  return !!job && (job.status === 'queued' || isActive(job))
}

/** The bridge's answer when the provider's image quota or server capacity ran out (HTTP 429). */
const QUOTA_FAILURE = /quota|capacity/i

export interface CustomActionJobs {
  entries: JobEntry[]
  /** Sheet states, shown as running while their job waits in the app-wide job runner. */
  states: Readonly<Record<string, JobState>>
  busy: boolean
  accept: (entry: JobEntry, file: File) => Promise<boolean>
  runAll: (provider: ImageAgent, token: string, titleFor: (entry: JobEntry) => string) => Promise<void>
  /** Cancels sheets that have not started yet; running ones finish. */
  stop: () => void
  reset: () => void
  /** Builds the result; `partial` uses only the finished sheets. */
  assemble: (partial?: boolean) => Promise<void>
  /** A result assembled in the background (possibly while the page was closed); taking it clears it. */
  pendingResult: CustomResult | null
  takeResult: () => CustomResult | null
  error: string
  /** Why the remaining sheets were held back, shown until the next run. */
  paused: string
}

/**
 * One Image Custom generations. Sheets run through the app-wide job runner (up to the bridge's parallel limit) and
 * their state lives in a module store, so leaving the page keeps them running and returning shows their progress.
 */
export function useCustomActionJobs(context: RunContext): CustomActionJobs {
  const { runner, jobs } = useAgentImageJobs()
  const run = useSyncExternalStore(customRunStore.subscribe, customRunStore.snapshot)
  const entries = runEntries(context.plans, context.maxPlusOne, context.cell)
  const jobFor = (key: string) => jobs.find(job => job.id === run.jobIds[key])
  const states = Object.fromEntries(entries.map(entry => {
    const state = run.states[entry.key]
    return [entry.key, waiting(jobFor(entry.key)) && state?.status !== 'done' ? { ...state, status: 'running' as const } : state]
  }).filter(([, state]) => state)) as Record<string, JobState>
  const busy = entries.some(entry => waiting(jobFor(entry.key)))

  const accept = useCallback((entry: JobEntry, file: File) => acceptSheet(entry, file, context), [context])

  async function runAll(provider: ImageAgent, token: string, titleFor: (entry: JobEntry) => string) {
    const todo = entries.filter(entry => !['done', 'running'].includes(run.states[entry.key]?.status ?? '') && !waiting(jobFor(entry.key)))
    if (!todo.length) return
    pauseRun('')
    todo.forEach(entry => updateJob(entry.key, { status: 'running' }))
    try {
      const requests = await Promise.all(todo.map(entry => sheetRequest(entry, provider, token, titleFor(entry))))
      const ids = await runner.enqueue(requests)
      rememberJobs(Object.fromEntries(todo.map((entry, index) => [entry.key, ids[index]])))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      todo.forEach(entry => updateJob(entry.key, { status: 'failed', error: message }))
    }
  }

  /** One background job; its delivery cleans the sheet up and assembles the result when it is the last one. */
  async function sheetRequest(entry: JobEntry, provider: ImageAgent, token: string, title: string): Promise<ImageJobRequest> {
    const prompt = entryPrompt(entry, context.settings, context.reference)
    return {
      title, prompt, provider, token, owner: 'custom-actions',
      references: await jobReferences(entry, context.reference, context.settings.weaponMode), draw: { index: entry.index, prompt, source: 'agent' },
      onImage: async (file: File) => {
        const raw = new File([file], `custom-actions-sheet-${entry.index + 1}.png`, { type: 'image/png' })
        if (!await acceptSheet(entry, raw, context)) throw new Error(customRunStore.snapshot().states[entry.key]?.error ?? 'Processing failed')
      },
      onFailure: (message: string) => {
        if (message === 'cancelled') return updateJob(entry.key, { status: 'pending' })
        updateJob(entry.key, { status: 'failed', error: message })
        if (QUOTA_FAILURE.test(message)) holdQueued(message)
      },
    }
  }

  /** Keeps the sheets that have not started from spending more requests while the provider is out of quota. */
  function holdQueued(reason: string) {
    const ids = new Set(Object.values(customRunStore.snapshot().jobIds))
    for (const job of runner.snapshot()) {
      if (ids.has(job.id) && (job.status === 'queued' || job.status === 'waiting')) runner.cancel(job.id)
    }
    pauseRun(reason)
  }

  function stop() {
    for (const entry of entries) {
      const job = jobFor(entry.key)
      if (job?.status === 'queued') runner.cancel(job.id)
    }
  }

  return {
    entries, states, busy, accept, runAll, stop, reset: resetRun, assemble: (partial?: boolean) => assembleRun(context, partial),
    pendingResult: run.result, takeResult, error: run.error, paused: run.paused,
  }
}
