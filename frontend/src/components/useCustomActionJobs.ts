import { useCallback } from 'react'
import { jobPrompt, renderGuide, type GenerationSettings } from '../lib/customActions/jobs'
import { maxPlusOnePrompt } from '../lib/customActions/pipeline'
import { maxPoseGuide } from '../lib/maxPoseGuide'
import type { CustomResult } from '../lib/customActions/result'
import { MAX_JOB_KEY, acceptSheet, assembleRun, customRunStore, jobKey, runEntries, type JobEntry, type JobState, type RunContext } from './customActionsRun'
import { useBatchJobs, type BatchJobs } from './useBatchJobs'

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

export interface CustomActionJobs extends BatchJobs<JobEntry, JobState, CustomResult> {
  entries: JobEntry[]
  accept: (entry: JobEntry, file: File) => Promise<boolean>
  /** Builds the result; `partial` uses only the finished sheets. */
  assemble: (partial?: boolean) => Promise<void>
}

/** One Image Custom generations: the shared batch queue (see useBatchJobs) with this studio's prompts and clean-up. */
export function useCustomActionJobs(context: RunContext): CustomActionJobs {
  const entries = runEntries(context.plans, context.maxPlusOne, context.cell)
  const accept = useCallback((entry: JobEntry, file: File) => acceptSheet(entry, file, context), [context])
  const jobs = useBatchJobs({
    store: customRunStore, entries, owner: 'custom-actions', accept,
    request: async (entry: JobEntry) => ({
      prompt: entryPrompt(entry, context.settings, context.reference),
      references: await jobReferences(entry, context.reference, context.settings.weaponMode),
      fileName: `custom-actions-sheet-${entry.index + 1}.png`,
    }),
  })
  return { ...jobs, entries, accept, assemble: (partial?: boolean) => assembleRun(context, partial) }
}
