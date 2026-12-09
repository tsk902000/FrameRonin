import { useCallback, useEffect } from 'react'
import { renderLayoutGuide } from '../../lib/assetStudio/guide'
import { outputCell, sheetGrid, type BatchPlan } from '../../lib/assetStudio/plan'
import { SheetError, assembleSheet, batchLayout, processSheet, type SheetErrorCode, type SheetReport } from '../../lib/assetStudio/process'
import { batchPrompt } from '../../lib/assetStudio/prompt'
import { DEFAULT_FPS, resultRows, saveRecent, type StudioResult } from '../../lib/assetStudio/results'
import type { StudioRow } from '../../lib/assetStudio/selection'
import type { StudioSettings } from '../../lib/assetStudio/settings'
import type { StudioKind } from '../../lib/assetStudio/types'
import { createBatchStore, type BatchState, type BatchStore } from '../../lib/batchRun'
import { cleanName } from '../../lib/customActions/result'
import { errorText } from '../../lib/spriteCanvas'
import { useBatchJobs, type BatchEntry, type BatchJobs } from '../useBatchJobs'

export interface AssetBatchState extends BatchState {
  /** Why the sheet cannot be used, when the page has a message for it; `error` holds the text otherwise. */
  errorCode?: SheetErrorCode
  report?: SheetReport
  /** Output size and sizing mode the cleaned sheet was made for (see sheetLayoutKey). */
  layout?: string
}

/** One generated sheet of a run. */
export interface AssetBatch extends BatchEntry { plan: BatchPlan }

/** Everything needed to process and assemble the sheets of one run, captured when a sheet arrives. */
export interface AssetRunContext {
  kind: StudioKind
  rows: readonly StudioRow[]
  plans: readonly BatchPlan[]
  /** Cell size for weapons and effects, tile size for objects. */
  unit: number
  settings: StudioSettings
  reference?: File
  /** Result name; falls back to the theme, then to `title`. */
  name: string
  title: string
}

const RESULT_NAME_LENGTH = 40

/** Each studio has its own run, so a weapon run and an effect run can be in progress together. */
const STORES: Readonly<Record<StudioKind, BatchStore<AssetBatchState, StudioResult>>> = {
  weapon: createBatchStore(), object: createBatchStore(), effect: createBatchStore(),
}

export function batchEntries(context: AssetRunContext): AssetBatch[] {
  return context.plans.map((plan, index) => ({ key: plan.key, plan, index }))
}

/**
 * What a cleaned sheet depends on besides its image: the output size and the sizing mode. When either changes, the
 * image is cleaned again; it is not generated again.
 */
function sheetLayoutKey(context: AssetRunContext): string {
  return `${context.unit}:${context.settings.relative ? 'relative' : 'fill'}`
}

/** Reference images of one generation: the layout guide and the style reference. */
export async function batchReferences(kind: StudioKind, plan: BatchPlan, settings: StudioSettings, reference?: File): Promise<File[]> {
  return [...(settings.guide ? [await renderLayoutGuide(kind, plan, settings)] : []), ...(reference ? [reference] : [])]
}

/** Builds the result sheet. A partial build uses only the finished sheets and leaves the other entries out. */
async function buildResult(context: AssetRunContext, partial: boolean): Promise<StudioResult | null> {
  const { kind, unit, settings } = context
  const states = STORES[kind].snapshot().states
  const entries = batchEntries(context)
  const layout = sheetLayoutKey(context)
  const ready = entries.flatMap(entry => {
    const state = states[entry.key]
    return state?.file && state.layout === layout ? [{ plan: entry.plan, file: state.file, cell: outputCell(kind, entry.plan.rows, unit) }] : []
  })
  if (!partial && ready.length < entries.length) return null
  const built = new Set(ready.flatMap(piece => piece.plan.rows.map(row => row.id)))
  const rows = context.rows.filter(row => built.has(row.id))
  if (!rows.length) return null
  const cell = outputCell(kind, rows, unit)
  const grid = sheetGrid(kind, rows)
  return {
    id: crypto.randomUUID(), kind, createdAt: Date.now(), cell, columns: grid.columns, fps: DEFAULT_FPS[kind], view: settings.view,
    name: cleanName(context.name, RESULT_NAME_LENGTH) || cleanName(settings.theme, RESULT_NAME_LENGTH) || context.title,
    rows: resultRows(kind, rows, unit, settings.relative, grid.starts, settings.view), sheet: await assembleSheet(kind, rows, grid, cell, ready),
  }
}

/** Assembles and stores the result (by default only once every sheet is done); the page opens it now or on return. */
export async function assembleStudio(context: AssetRunContext, partial = false): Promise<void> {
  const store = STORES[context.kind]
  try {
    const result = await buildResult(context, partial)
    if (!result) return
    // The result opens even when the browser cannot keep it; the page says why it is missing from recent results.
    const unsaved = await saveRecent(result).then(() => '', errorText)
    store.finish(result)
    if (unsaved) store.fail(unsaved)
  } catch (error) {
    store.fail(errorText(error))
  }
}

/** Cleans up one generated or imported sheet; returns false (and records the error) when it cannot be used. */
export async function acceptBatch(entry: AssetBatch, raw: File, context: AssetRunContext): Promise<boolean> {
  const { kind, unit, settings } = context
  const store = STORES[kind]
  store.update(entry.key, { status: 'running', raw })
  try {
    const { file, report } = await processSheet(kind, raw, entry.plan, batchLayout(kind, entry.plan, unit, settings.relative), settings.background)
    store.update(entry.key, { status: 'done', raw, file, report, layout: sheetLayoutKey(context) })
  } catch (error) {
    store.update(entry.key, { status: 'failed', raw, error: errorText(error), errorCode: error instanceof SheetError ? error.code : undefined })
    return false
  }
  const layout = sheetLayoutKey(context)
  const finished = (key: string) => { const state = store.snapshot().states[key]; return state?.status === 'done' && state.layout === layout }
  if (batchEntries(context).every(item => finished(item.key))) await assembleStudio(context)
  return true
}

export interface AssetStudioJobs extends BatchJobs<AssetBatch, AssetBatchState, StudioResult> {
  entries: AssetBatch[]
  accept: (entry: AssetBatch, file: File) => Promise<boolean>
  /** Builds the result; `partial` uses only the finished sheets. */
  assemble: (partial?: boolean) => Promise<void>
}

/** Generations of one asset studio: the shared batch queue (see useBatchJobs) with this studio's prompts and clean-up. */
export function useAssetStudioJobs(context: AssetRunContext): AssetStudioJobs {
  const { kind, settings, reference } = context
  const entries = batchEntries(context)
  const accept = useCallback((entry: AssetBatch, file: File) => acceptBatch(entry, file, context), [context])
  const jobs = useBatchJobs({
    store: STORES[kind], entries, owner: `${kind}-studio`, accept,
    request: async (entry: AssetBatch) => ({
      prompt: batchPrompt(kind, entry.plan, settings, !!reference),
      references: await batchReferences(kind, entry.plan, settings, reference),
      fileName: `${kind}-studio-sheet-${entry.index + 1}.png`,
    }),
  })
  // A finished sheet cleaned for another output size or sizing mode is cleaned again from its image, not generated
  // again. Cleaning marks the sheet as running straight away, so each one is picked up once.
  const layout = sheetLayoutKey(context)
  const staleKeys = entries.filter(entry => {
    const state = jobs.states[entry.key]
    return state?.status === 'done' && !!state.raw && state.layout !== layout
  }).map(entry => entry.key).join('|')
  useEffect(() => {
    if (!staleKeys) return
    const stale = new Set(staleKeys.split('|'))
    for (const entry of batchEntries(context)) {
      const raw = STORES[context.kind].snapshot().states[entry.key]?.raw
      if (stale.has(entry.key) && raw) void acceptBatch(entry, raw, context)
    }
  }, [staleKeys, context])
  return { ...jobs, entries, accept, assemble: (partial?: boolean) => assembleStudio(context, partial) }
}
