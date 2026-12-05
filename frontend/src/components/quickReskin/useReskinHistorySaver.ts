import { useCallback, useRef, useState } from 'react'
import { saveReskinHistory, type ReskinHistoryEntry } from '../../lib/reskinHistory'
import type { ReskinRun } from './useReskinRuns'

export interface ReskinHistorySaver {
  /** Increments after every successful save so the history list can reload. */
  revision: number
  error: string
  /** Append one draw's generated pages to its run's history row and save the row. */
  saveDraw: (run: ReskinRun, raws: File[]) => void
  /** Continue a run reopened from history, so later draws extend its saved row. */
  track: (run: ReskinRun) => void
}

/** Keeps each run's history row in step with its draws and reports save failures. */
export function useReskinHistorySaver(): ReskinHistorySaver {
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const entries = useRef(new Map<string, ReskinHistoryEntry>())

  const saveDraw = useCallback((run: ReskinRun, raws: File[]) => {
    const latest = entries.current.get(run.id) ?? run.entry
    const entry = { ...latest, draws: [...latest.draws, raws] }
    entries.current.set(run.id, entry)
    saveReskinHistory(entry).then(() => { setError(''); setRevision(r => r + 1) })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
  }, [])

  const track = useCallback((run: ReskinRun) => { entries.current.set(run.id, run.entry) }, [])

  return { revision, error, saveDraw, track }
}
