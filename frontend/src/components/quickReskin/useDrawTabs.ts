import { useCallback, useRef, useState } from 'react'
import type { Rgb } from '../../lib/reskinPost'
import type { ReskinDraw } from '../../lib/reskinRun'
import type { ReskinRun } from './useReskinRuns'

export interface DrawMeta { pixelArt: boolean; backdrop?: Rgb }

export interface DrawTabs {
  draws: ReskinDraw[]
  planned: number
  active: number
  setActive: (index: number) => void
  changeDraw: (index: number, draw: ReskinDraw) => void
  lastRaws: File[]
  setLastRaws: (raws: File[]) => void
  meta: DrawMeta
  /** Show a finished draw: a new run starts a fresh set of tabs, the run on screen gains a tab. */
  show: (run: ReskinRun, draw: ReskinDraw) => void
  /** Replace the tabs with the draws of a run reopened from history. */
  restore: (run: ReskinRun, draws: ReskinDraw[]) => void
}

const metaOf = (run: ReskinRun): DrawMeta => ({ pixelArt: !run.prepared.plan.smooth, backdrop: run.backdrop })

/** The draws shown as result tabs, plus the raw images and display settings of the run they belong to. */
export function useDrawTabs(): DrawTabs {
  const [draws, setDraws] = useState<ReskinDraw[]>([])
  const [planned, setPlanned] = useState(1)
  const [active, setActive] = useState(0)
  const [lastRaws, setLastRaws] = useState<File[]>([])
  const [meta, setMeta] = useState<DrawMeta>({ pixelArt: true })
  const shown = useRef<{ id: string; count: number } | null>(null)

  const show = useCallback((run: ReskinRun, draw: ReskinDraw) => {
    const replacing = shown.current?.id !== run.id
    const count = replacing ? 1 : (shown.current?.count ?? 0) + 1
    shown.current = { id: run.id, count }
    setDraws(current => replacing ? [draw] : [...current, draw])
    setActive(count - 1)
    if (!replacing) return
    setPlanned(run.planned)
    setMeta(metaOf(run))
  }, [])

  const restore = useCallback((run: ReskinRun, restored: ReskinDraw[]) => {
    shown.current = { id: run.id, count: restored.length }
    setDraws(restored)
    setPlanned(restored.length)
    setActive(0)
    setLastRaws(restored[0]?.raws ?? [])
    setMeta(metaOf(run))
  }, [])

  const changeDraw = useCallback((index: number, draw: ReskinDraw) => {
    setDraws(list => list.map((entry, i) => i === index ? draw : entry))
  }, [])

  return { draws, planned, active, setActive, changeDraw, lastRaws, setLastRaws, meta, show, restore }
}
