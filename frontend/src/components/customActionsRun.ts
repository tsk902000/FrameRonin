import { createBatchStore, type BatchState, type BatchStatus } from '../lib/batchRun'
import { faceSideViews } from '../lib/customActions/facing'
import { assembleAtlas, type AtlasPiece, type AtlasRow, type GenerationSettings, type JobPlan } from '../lib/customActions/jobs'
import { processActionSheet, processMaxSheet, type CleanupOptions } from '../lib/customActions/pipeline'
import { saveRecent } from '../lib/customActions/recent'
import type { MaxCleanReport } from '../lib/maxSheetClean'
import { cleanName, defaultWeaponConfig, type CustomResult } from '../lib/customActions/result'

export { useRunDraft } from './useRunDraft'

export type JobStatus = BatchStatus
export interface JobState extends BatchState {
  aspect?: boolean
  /** What the sprite clean-up found: rows the model did not draw or drew with fewer frames. */
  report?: MaxCleanReport
  /** Side-view actions drawn facing right, turned to face left. */
  mirrored?: string[]
}
/** One generation: an action sheet (plan) or the optional Max+1 sheet (plan null). */
export interface JobEntry { key: string; plan: JobPlan | null; index: number }

export const MAX_JOB_KEY = 'max-plus-one'
const RESULT_NAME_LENGTH = 40

/** Everything needed to process and assemble the sheets of one run, captured when a sheet arrives. */
export interface RunContext {
  rows: readonly AtlasRow[]
  plans: readonly JobPlan[]
  maxPlusOne: boolean
  cell: number
  cleanup: CleanupOptions
  settings: GenerationSettings
  reference?: File
  /** Fallback result name when the description is empty. */
  title: string
}

/** State of the One Image Custom generations; it outlives the page (see lib/batchRun). */
export const customRunStore = createBatchStore<JobState, CustomResult>()
// Background processing must not stop when the page unmounts; there is no per-page abort.
const NEVER = new AbortController().signal

export function jobKey(plan: JobPlan, cell: number): string {
  return `${cell}:${plan.key}`
}

export function runEntries(plans: readonly JobPlan[], maxPlusOne: boolean, cell: number): JobEntry[] {
  return [
    ...plans.map((plan, index) => ({ key: jobKey(plan, cell), plan, index })),
    ...(maxPlusOne ? [{ key: MAX_JOB_KEY, plan: null, index: plans.length }] : []),
  ]
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Builds the result: the combined action atlas, or the Max+1 sheet alone when no catalogue action was chosen.
 * A partial build uses only the finished sheets and leaves the other actions out of the result.
 */
async function buildResult(context: RunContext, states: Readonly<Record<string, JobState>>, partial: boolean): Promise<CustomResult | null> {
  const pieces = context.plans.map(plan => ({ plan, file: states[jobKey(plan, context.cell)]?.file }))
  const ready = pieces.filter((piece): piece is AtlasPiece => !!piece.file)
  const maxFile = states[MAX_JOB_KEY]?.file
  if (!partial && (ready.length < pieces.length || (context.maxPlusOne && !maxFile))) return null
  const built = new Set(ready.flatMap(piece => piece.plan.rows.map(row => row.id)))
  const rows = context.rows.filter(row => built.has(row.id))
  if (!rows.length && !maxFile) return null
  const atlas = rows.length ? await assembleAtlas(rows, context.cell, ready) : maxFile!
  const weaponMode = context.settings.weaponMode && rows.length > 0
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), cell: context.cell, fps: 8, rows: [...rows], atlas,
    name: cleanName(context.settings.description, RESULT_NAME_LENGTH) || context.title,
    maxPlusOne: context.maxPlusOne ? maxFile : undefined, weapon: defaultWeaponConfig(rows, weaponMode, context.cell),
  }
}

/** Assembles and stores the result (by default only once every sheet is done); the page opens it now or on return. */
export async function assembleRun(context: RunContext, partial = false): Promise<void> {
  try {
    const result = await buildResult(context, customRunStore.snapshot().states, partial)
    if (!result) return
    await saveRecent(result).catch(() => undefined)
    customRunStore.finish(result)
  } catch (error) {
    customRunStore.fail(errorText(error))
  }
}

/** Cleans up one generated or imported sheet; returns false (and records the error) when it cannot be used. */
export async function acceptSheet(entry: JobEntry, raw: File, context: RunContext): Promise<boolean> {
  const update = customRunStore.update
  update(entry.key, { status: 'running', raw })
  try {
    if (entry.plan) {
      const { file, aspectWarning, report } = await processActionSheet(raw, entry.plan, context.cell, context.cleanup, NEVER)
      // The facing check is a correction on top of a usable sheet: if it cannot run, the sheet stays as cleaned.
      const faced = await faceSideViews(file, entry.plan.rows, context.cell, context.reference).catch(() => ({ file, mirrored: [] }))
      update(entry.key, { status: 'done', raw, file: faced.file, aspect: aspectWarning, report, mirrored: faced.mirrored })
    } else {
      update(entry.key, { status: 'done', raw, file: await processMaxSheet(raw, context.cleanup, NEVER) })
    }
  } catch (error) {
    update(entry.key, { status: 'failed', raw, error: errorText(error) })
    return false
  }
  const entries = runEntries(context.plans, context.maxPlusOne, context.cell)
  if (entries.every(item => customRunStore.snapshot().states[item.key]?.status === 'done')) await assembleRun(context)
  return true
}
