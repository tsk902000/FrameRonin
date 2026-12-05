import { useCallback, useEffect, useRef, useState } from 'react'
import { generateAgentImage, type ImageAgent } from '../api'
import { jobPrompt, renderGuide, type GenerationSettings, type JobPlan } from '../lib/customActions/jobs'
import { maxPlusOnePrompt, processActionSheet, processMaxSheet, type CleanupOptions } from '../lib/customActions/pipeline'

export type JobStatus = 'pending' | 'running' | 'done' | 'failed'
export interface JobState { status: JobStatus; raw?: File; file?: File; error?: string; aspect?: boolean }
/** One generation: an action sheet (plan) or the optional Max+1 sheet (plan null). */
export interface JobEntry { key: string; plan: JobPlan | null; index: number }

export const MAX_JOB_KEY = 'max-plus-one'

interface Options {
  plans: JobPlan[]
  maxPlusOne: boolean
  cell: number
  cleanup: CleanupOptions
  settings: GenerationSettings
  reference?: File
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function jobKey(plan: JobPlan, cell: number): string {
  return `${cell}:${plan.key}`
}

/** Reference images for one generation: the pose guide (action sheets only) and the appearance reference. */
export async function jobReferences(entry: JobEntry, reference?: File): Promise<File[]> {
  const guide = entry.plan ? [await renderGuide(entry.plan)] : []
  return [...guide, ...(reference ? [reference] : [])]
}

export function entryPrompt(entry: JobEntry, settings: GenerationSettings, reference?: File): string {
  return entry.plan ? jobPrompt(entry.plan, settings, !!reference) : maxPlusOnePrompt(settings, !!reference)
}

export function useCustomActionJobs({ plans, maxPlusOne, cell, cleanup, settings, reference }: Options) {
  const [states, setStates] = useState<Record<string, JobState>>({})
  const [busy, setBusy] = useState(false)
  const statesRef = useRef(states)
  const stopRef = useRef(false)
  const abort = useRef(new AbortController())
  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    return () => controller.abort()
  }, [])

  const entries: JobEntry[] = [
    ...plans.map((plan, index) => ({ key: jobKey(plan, cell), plan, index })),
    ...(maxPlusOne ? [{ key: MAX_JOB_KEY, plan: null, index: plans.length }] : []),
  ]

  // The ref is the source of truth so a finished queue can read every result synchronously.
  const update = useCallback((key: string, state: JobState) => {
    statesRef.current = { ...statesRef.current, [key]: state }
    setStates(statesRef.current)
  }, [])

  const accept = useCallback(async (entry: JobEntry, raw: File) => {
    update(entry.key, { status: 'running', raw })
    try {
      const signal = abort.current.signal
      if (entry.plan) {
        const { file, aspectWarning } = await processActionSheet(raw, entry.plan, cell, cleanup, signal)
        update(entry.key, { status: 'done', raw, file, aspect: aspectWarning })
      } else {
        update(entry.key, { status: 'done', raw, file: await processMaxSheet(raw, cleanup, signal) })
      }
      return true
    } catch (error) {
      update(entry.key, { status: 'failed', raw, error: errorText(error) })
      return false
    }
  }, [cell, cleanup, update])

  async function runAll(provider: ImageAgent, token: string) {
    stopRef.current = false
    setBusy(true)
    try {
      for (const entry of entries) {
        if (stopRef.current) break
        if (statesRef.current[entry.key]?.status === 'done') continue
        update(entry.key, { status: 'running' })
        try {
          const references = await jobReferences(entry, reference)
          const png = await generateAgentImage(provider, entryPrompt(entry, settings, reference), token, abort.current.signal, references)
          const raw = new File([png], `custom-actions-sheet-${entry.index + 1}.png`, { type: 'image/png' })
          if (!await accept(entry, raw)) break
        } catch (error) {
          update(entry.key, { status: 'failed', error: errorText(error) })
          break
        }
      }
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    statesRef.current = {}
    setStates({})
  }

  return { entries, states, busy, accept, runAll, reset, snapshot: () => statesRef.current, stop: () => { stopRef.current = true } }
}
