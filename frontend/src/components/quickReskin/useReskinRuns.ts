import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReskinPostOptions } from '../../lib/reskin'
import { saveReskinHistory, type ReskinHistoryEntry } from '../../lib/reskinHistory'
import type { RenderPlan } from '../../lib/reskinOptions'
import { renderPage } from '../../lib/reskinPages'
import type { Rgb } from '../../lib/reskinPost'
import { processDraw, type PreparedReskin, type ReskinDraw } from '../../lib/reskinRun'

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

export interface PageStatus { run: ReskinRun; total: number; done: number; next: number }

export interface ReskinRuns {
  draws: ReskinDraw[]
  planned: number
  active: number
  setActive: (index: number) => void
  changeDraw: (index: number, draw: ReskinDraw) => void
  lastRaws: File[]
  meta: { pixelArt: boolean; backdrop?: Rgb }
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

interface PageRun { run: ReskinRun; files: (File | undefined)[] }

export function useReskinRuns(resizeLabel: (plan: RenderPlan) => string): ReskinRuns {
  const [draws, setDraws] = useState<ReskinDraw[]>([])
  const [planned, setPlanned] = useState(1)
  const [active, setActive] = useState(0)
  const [lastRaws, setLastRaws] = useState<File[]>([])
  const [meta, setMeta] = useState<{ pixelArt: boolean; backdrop?: Rgb }>({ pixelArt: true })
  const [pageRun, setPageRun] = useState<PageRun | null>(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [historyError, setHistoryError] = useState('')
  const entries = useRef(new Map<string, ReskinHistoryEntry>())
  const shown = useRef<{ id: string; count: number } | null>(null)
  const pages = useRef<PageRun | null>(null)
  const matte = useRef<AbortController | null>(null)
  useEffect(() => () => matte.current?.abort(), [])

  const saveDraw = useCallback((context: ReskinRun, raws: File[]) => {
    const latest = entries.current.get(context.id) ?? context.entry
    const entry = { ...latest, draws: [...latest.draws, raws] }
    entries.current.set(context.id, entry)
    saveReskinHistory(entry).then(() => { setHistoryError(''); setHistoryRevision(r => r + 1) })
      .catch(cause => setHistoryError(cause instanceof Error ? cause.message : String(cause)))
  }, [])

  const receive = useCallback(async (raws: File[], context: ReskinRun, rawFirst = true) => {
    if (rawFirst) setLastRaws(raws)
    matte.current?.abort()
    const controller = new AbortController()
    matte.current = controller
    const draw = await processDraw(raws, context.prepared, { ...context.post, signal: controller.signal }, resizeLabel(context.prepared.plan))
    controller.signal.throwIfAborted()
    if (!rawFirst) setLastRaws(raws)
    const replacing = shown.current?.id !== context.id
    const count = replacing ? 1 : (shown.current?.count ?? 0) + 1
    shown.current = { id: context.id, count }
    setDraws(current => replacing ? [draw] : [...current, draw])
    setActive(count - 1)
    if (replacing) {
      setPlanned(context.planned)
      setMeta({ pixelArt: !context.prepared.plan.smooth, backdrop: context.backdrop })
    }
    saveDraw(context, raws)
  }, [resizeLabel, saveDraw])

  const receivePage = useCallback(async (index: number, file: File, context: ReskinRun) => {
    await renderPage(file, context.prepared.pages[index], context.prepared.plan)
    const previous = pages.current?.run.id === context.id ? pages.current.files : []
    const files = context.prepared.pages.map((_, i) => i === index ? file : previous[i])
    const next = { run: context, files }
    pages.current = next
    setPageRun(next)
    if (files.every(Boolean)) {
      await receive(files as File[], context)
      pages.current = null
      setPageRun(null)
    }
  }, [receive])

  const begin = useCallback((context: ReskinRun) => {
    const next = context.prepared.pages.length > 1 ? { run: context, files: context.prepared.pages.map(() => undefined) } : null
    pages.current = next
    setPageRun(next)
  }, [])

  const showRestored = useCallback((context: ReskinRun, restored: ReskinDraw[]) => {
    entries.current.set(context.id, context.entry)
    shown.current = { id: context.id, count: restored.length }
    pages.current = null
    setPageRun(null)
    setDraws(restored)
    setPlanned(restored.length)
    setActive(0)
    setLastRaws(restored[0]?.raws ?? [])
    setMeta({ pixelArt: !context.prepared.plan.smooth, backdrop: context.backdrop })
  }, [])

  const resetPages = useCallback(() => {
    pages.current = null
    setPageRun(null)
  }, [])

  const done = pageRun ? pageRun.files.filter(Boolean).length : 0
  const pageStatus = pageRun
    ? { run: pageRun.run, total: pageRun.files.length, done, next: pageRun.files.findIndex(file => !file) } : null

  return {
    draws, planned, active, setActive, lastRaws, meta, pageStatus, historyRevision, historyError,
    changeDraw: (index, draw) => setDraws(list => list.map((entry, i) => i === index ? draw : entry)),
    begin, receive, receivePage, showRestored, resetPages,
  }
}
