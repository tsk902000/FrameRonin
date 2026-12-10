import { useCallback, useEffect } from 'react'
import { SheetError, type SheetErrorCode } from '../../lib/assetStudio/process'
import { createBatchStore, type BatchState, type BatchStore } from '../../lib/batchRun'
import { MAX_RESULT_NAME, cleanName } from '../../lib/customActions/result'
import { renderParallaxGuide } from '../../lib/parallax/guide'
import { readLayers, readSheet, type LayerReport } from '../../lib/parallax/process'
import { parallaxPrompt, type ParallaxSettings } from '../../lib/parallax/prompt'
import { buildResult, saveRecent, spreadSpeeds, type ParallaxResult } from '../../lib/parallax/results'
import type { LayerSpec, ViewSize } from '../../lib/parallax/types'
import { errorText } from '../../lib/spriteCanvas'
import { useBatchJobs, type BatchEntry, type BatchJobs } from '../useBatchJobs'

export interface SheetState extends BatchState {
  /** Why the sheet cannot be used, when the page has a message for it; `error` holds the text otherwise. */
  errorCode?: SheetErrorCode
  report?: LayerReport
  /** View size and screen colour the layers were cut for (see layoutKey). */
  layout?: string
}

/** Everything needed to turn a sheet into a background, captured when the sheet arrives. */
export interface ParallaxRunContext {
  layers: readonly LayerSpec[]
  view: ViewSize
  settings: ParallaxSettings
  reference?: File
  /** Result name; falls back to the theme, then to `title`. */
  name: string
  title: string
}

/** What own images are turned into layers with: no layer list, since every image is a layer. */
export type ImportContext = Pick<ParallaxRunContext, 'view' | 'settings' | 'name' | 'title'>

const STORE: BatchStore<SheetState, ParallaxResult> = createBatchStore()

/** The one generation of a background: its sheet. A sheet drawn for other layers cannot be reused, so the layers are its key. */
export function sheetEntry(layers: readonly LayerSpec[]): BatchEntry {
  return { key: `strips:${layers.map(layer => `${layer.id}:${layer.kind}`).join('|')}`, index: 0 }
}

/**
 * What the layers cut from a sheet depend on besides its image: the view size and the screen colour. When either
 * changes, the image is cut again; it is not generated again.
 */
function layoutKey(context: ParallaxRunContext): string {
  return `${context.view[0]}x${context.view[1]}:${context.settings.background}`
}

function resultName(context: ImportContext): string {
  return cleanName(context.name, MAX_RESULT_NAME) || cleanName(context.settings.theme, MAX_RESULT_NAME) || context.title
}

/** Reference images of the generation: the layout guide and the style reference. */
export async function sheetReferences(layers: readonly LayerSpec[], settings: ParallaxSettings, reference?: File): Promise<File[]> {
  return [...(settings.guide ? [await renderParallaxGuide(layers, settings)] : []), ...(reference ? [reference] : [])]
}

/** Stores the background for the page to open. It opens even when the browser cannot keep it; the page says why it is missing from recent results. */
async function finish(result: ParallaxResult): Promise<void> {
  const unsaved = await saveRecent(result).then(() => '', errorText)
  STORE.finish(result)
  if (unsaved) STORE.fail(unsaved)
}

/** Cuts a generated or imported sheet into its layers and builds the background; false (with the error recorded) when it cannot be used. */
export async function acceptSheet(key: string, raw: File, context: ParallaxRunContext): Promise<boolean> {
  STORE.update(key, { status: 'running', raw })
  try {
    const { layers, report } = await readSheet(raw, context.layers.map(layer => layer.kind), context.view[1], context.settings.background)
    const result = await buildResult(resultName(context), context.view, context.layers.map((layer, index) => ({
      label: layer.label, slug: layer.slug, kind: layer.kind, speed: layer.speed, drift: layer.drift, image: layers[index]!,
    })))
    STORE.update(key, { status: 'done', raw, report, layout: layoutKey(context) })
    await finish(result)
    return true
  } catch (error) {
    STORE.update(key, { status: 'failed', raw, error: errorText(error), errorCode: error instanceof SheetError ? error.code : undefined })
    return false
  }
}

/**
 * Builds a background from the user's own images, one per layer. They are stacked in file-name order (numbers
 * compared as numbers, so layer2 comes before layer10), named after their files and given speeds that rise from the
 * back to the front.
 */
export async function importOwnLayers(files: readonly File[], context: ImportContext): Promise<void> {
  const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  const read = await readLayers(ordered, context.view[1], context.settings.background)
  const speeds = spreadSpeeds(read.length)
  await finish(await buildResult(resultName(context), context.view, read.map(({ image, kind }, index) => ({
    label: ordered[index]!.name.replace(/\.[^.]+$/, ''), slug: '', kind, speed: speeds[index]!, drift: 0, image,
  }))))
}

export interface ParallaxJobs extends BatchJobs<BatchEntry, SheetState, ParallaxResult> {
  entry: BatchEntry
  state: SheetState | undefined
  accept: (file: File) => Promise<boolean>
}

/** The generation of a background: the shared batch queue (see useBatchJobs) with one sheet, this studio's prompt and its clean-up. */
export function useParallaxJobs(context: ParallaxRunContext): ParallaxJobs {
  const { layers, settings, reference } = context
  const entry = sheetEntry(layers)
  const { key } = entry
  const accept = useCallback((file: File) => acceptSheet(key, file, context), [key, context])
  const jobs = useBatchJobs({
    store: STORE, entries: [entry], owner: 'background-studio', accept: (_: BatchEntry, file: File) => accept(file),
    request: async () => ({
      prompt: parallaxPrompt(layers, settings, !!reference),
      references: await sheetReferences(layers, settings, reference),
      fileName: 'background-studio-sheet.png',
    }),
  })
  const state = jobs.states[key]
  // A sheet cut for another view size or screen colour is cut again from its image, not generated again. Cutting
  // marks the sheet as running straight away, so it is picked up once.
  const stale = state?.status === 'done' && !!state.raw && state.layout !== layoutKey(context)
  useEffect(() => {
    if (!stale) return
    const raw = STORE.snapshot().states[key]?.raw
    if (raw) void acceptSheet(key, raw, context)
  }, [stale, key, context])
  return { ...jobs, entry, state, accept }
}
