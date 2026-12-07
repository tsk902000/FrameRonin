import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { faceSideViews } from '../lib/customActions/facing'
import { assembleAtlas, type AtlasPiece, type AtlasRow, type GenerationSettings, type JobPlan } from '../lib/customActions/jobs'
import { processActionSheet, processMaxSheet, type CleanupOptions } from '../lib/customActions/pipeline'
import { saveRecent } from '../lib/customActions/recent'
import type { MaxCleanReport } from '../lib/maxSheetClean'
import { cleanName, defaultWeaponConfig, type CustomResult } from '../lib/customActions/result'

export type JobStatus = 'pending' | 'running' | 'done' | 'failed'
export interface JobState {
  status: JobStatus
  raw?: File
  file?: File
  error?: string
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

/**
 * State of the One Image Custom generations. It lives at module level, so jobs queued in the app-wide job runner keep
 * landing here, and a result assembled while the page is closed waits until the user comes back.
 */
export interface RunSnapshot {
  states: Readonly<Record<string, JobState>>
  /** Job runner ids of queued sheets, by entry key. */
  jobIds: Readonly<Record<string, string>>
  /** Assembled result that the page has not opened yet. */
  result: CustomResult | null
  error: string
  /** Why the remaining sheets were held back (a provider quota), until the next run. */
  paused: string
}

let current: RunSnapshot = { states: {}, jobIds: {}, result: null, error: '', paused: '' }
const listeners = new Set<() => void>()
// Background processing must not stop when the page unmounts; there is no per-page abort.
const NEVER = new AbortController().signal

function commit(patch: Partial<RunSnapshot>): void {
  current = { ...current, ...patch }
  for (const listener of listeners) listener()
}

export const customRunStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  snapshot(): RunSnapshot {
    return current
  },
}

export function jobKey(plan: JobPlan, cell: number): string {
  return `${cell}:${plan.key}`
}

export function runEntries(plans: readonly JobPlan[], maxPlusOne: boolean, cell: number): JobEntry[] {
  return [
    ...plans.map((plan, index) => ({ key: jobKey(plan, cell), plan, index })),
    ...(maxPlusOne ? [{ key: MAX_JOB_KEY, plan: null, index: plans.length }] : []),
  ]
}

export function updateJob(key: string, state: JobState): void {
  commit({ states: { ...current.states, [key]: state } })
}

export function rememberJobs(ids: Readonly<Record<string, string>>): void {
  commit({ jobIds: { ...current.jobIds, ...ids } })
}

export function resetRun(): void {
  commit({ states: {}, jobIds: {}, error: '', paused: '' })
}

/** Records why the remaining sheets were held back; `''` clears it when a new run starts. */
export function pauseRun(reason: string): void {
  if (current.paused !== reason) commit({ paused: reason })
}

/** Hands the waiting result to the page (once). */
export function takeResult(): CustomResult | null {
  const result = current.result
  if (result) commit({ result: null })
  return result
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
    const result = await buildResult(context, current.states, partial)
    if (!result) return
    await saveRecent(result).catch(() => undefined)
    commit({ result, error: '' })
  } catch (error) {
    commit({ error: errorText(error) })
  }
}

/** Cleans up one generated or imported sheet; returns false (and records the error) when it cannot be used. */
export async function acceptSheet(entry: JobEntry, raw: File, context: RunContext): Promise<boolean> {
  updateJob(entry.key, { status: 'running', raw })
  try {
    if (entry.plan) {
      const { file, aspectWarning, report } = await processActionSheet(raw, entry.plan, context.cell, context.cleanup, NEVER)
      // The facing check is a correction on top of a usable sheet: if it cannot run, the sheet stays as cleaned.
      const faced = await faceSideViews(file, entry.plan.rows, context.cell, context.reference).catch(() => ({ file, mirrored: [] }))
      updateJob(entry.key, { status: 'done', raw, file: faced.file, aspect: aspectWarning, report, mirrored: faced.mirrored })
    } else {
      updateJob(entry.key, { status: 'done', raw, file: await processMaxSheet(raw, context.cleanup, NEVER) })
    }
  } catch (error) {
    updateJob(entry.key, { status: 'failed', raw, error: errorText(error) })
    return false
  }
  const entries = runEntries(context.plans, context.maxPlusOne, context.cell)
  if (entries.every(item => current.states[item.key]?.status === 'done')) await assembleRun(context)
  return true
}

const drafts = new Map<string, unknown>()

/**
 * Page state that outlives the page while generations run (selection and generation settings), so returning shows the
 * same sheets with their progress. It stays in memory only, like the jobs themselves.
 */
export function useRunDraft<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => drafts.has(key) ? drafts.get(key) as T : initial)
  useEffect(() => { drafts.set(key, value) }, [key, value])
  return [value, setValue]
}
