import { useCallback, useEffect, useRef } from 'react'
import type { ReskinPostOptions } from '../../lib/reskin'
import type { ReskinHistoryEntry } from '../../lib/reskinHistory'
import type { RenderPlan } from '../../lib/reskinOptions'
import { renderPage } from '../../lib/reskinPages'
import type { Rgb } from '../../lib/reskinPost'
import { processDraw, type PreparedReskin, type ReskinDraw } from '../../lib/reskinRun'
import { useDrawTabs, type DrawMeta } from './useDrawTabs'
import { usePageRun, type PageStatus } from './usePageRun'
import { useReskinHistorySaver } from './useReskinHistorySaver'

export type { PageStatus } from './usePageRun'

/** One submitted reskin: its prepared pages, post-processing and the history row it fills. */
export interface ReskinRun {
  id: string
  prepared: PreparedReskin
  post: Omit<ReskinPostOptions, 'aa' | 'signal'>
  planned: number
  backdrop?: Rgb
  /** Appearance references sent after each page's motion reference. */
  attachments: File[]
  /** Input values the run was prepared from; a page run is stale once any of them changes. */
  inputs: readonly unknown[]
  entry: ReskinHistoryEntry
}

export interface ReskinRuns {
  draws: ReskinDraw[]
  planned: number
  active: number
  setActive: (index: number) => void
  changeDraw: (index: number, draw: ReskinDraw) => void
  lastRaws: File[]
  meta: DrawMeta
  pageStatus: PageStatus | null
  historyRevision: number
  historyError: string
  begin: (run: ReskinRun) => void
  /** rawFirst records the received images before processing so a rejected result can still be downloaded. */
  receive: (raws: File[], run: ReskinRun, rawFirst?: boolean) => Promise<void>
  receivePage: (index: number, file: File, run: ReskinRun) => Promise<void>
  showRestored: (run: ReskinRun, draws: ReskinDraw[]) => void
  resetPages: () => void
}

/** Turns received images into draws, collecting multi-page runs first and saving every draw to local history. */
export function useReskinRuns(resizeLabel: (plan: RenderPlan) => string): ReskinRuns {
  const { show, restore, setLastRaws, ...tabs } = useDrawTabs()
  const { pageStatus, begin, add: addPage, reset: resetPages } = usePageRun()
  const { revision: historyRevision, error: historyError, saveDraw, track } = useReskinHistorySaver()
  const matte = useRef<AbortController | null>(null)
  useEffect(() => () => matte.current?.abort(), [])

  const receive = useCallback(async (raws: File[], context: ReskinRun, rawFirst = true) => {
    if (rawFirst) setLastRaws(raws)
    matte.current?.abort()
    const controller = new AbortController()
    matte.current = controller
    const draw = await processDraw(raws, context.prepared, { ...context.post, signal: controller.signal }, resizeLabel(context.prepared.plan))
    controller.signal.throwIfAborted()
    if (!rawFirst) setLastRaws(raws)
    show(context, draw)
    saveDraw(context, raws)
  }, [resizeLabel, saveDraw, setLastRaws, show])

  const receivePage = useCallback(async (index: number, file: File, context: ReskinRun) => {
    await renderPage(file, context.prepared.pages[index], context.prepared.plan)
    const files = addPage(index, file, context)
    if (!files) return
    await receive(files, context)
    resetPages()
  }, [addPage, receive, resetPages])

  const showRestored = useCallback((context: ReskinRun, draws: ReskinDraw[]) => {
    track(context)
    resetPages()
    restore(context, draws)
  }, [resetPages, restore, track])

  return { ...tabs, pageStatus, historyRevision, historyError, begin, receive, receivePage, showRestored, resetPages }
}
