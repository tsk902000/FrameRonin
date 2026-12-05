import { useCallback, useState } from 'react'
import type { DirectionRecord, DirectionResult } from '../../lib/perfectDirectionsHistory'
import { useDirectionHistory, type DirectionHistoryState } from './useDirectionHistory'

export type DirectionTab = 'result' | 'history'

export interface DirectionResultsState {
  result: DirectionResult | null
  tab: DirectionTab
  setTab: (tab: DirectionTab) => void
  history: DirectionHistoryState
  /** Shows a new result and keeps it in the local history. */
  add: (result: DirectionResult) => void
  /** Shows a result restored from the history. */
  show: (result: DirectionResult) => void
  /** Deletes a record, clearing the result tab when it shows that record. */
  removeRecord: (record: DirectionRecord) => Promise<void>
}

/** The result on screen, the active tab and the locally kept records behind the history tab. */
export function useDirectionResults(onStorageError: (kind: 'read' | 'save' | 'delete') => void): DirectionResultsState {
  const [result, setResult] = useState<DirectionResult | null>(null)
  const [tab, setTab] = useState<DirectionTab>('result')
  const history = useDirectionHistory(onStorageError)
  const { save, remove } = history
  const show = useCallback((next: DirectionResult) => {
    setResult(next)
    setTab('result')
  }, [])
  const add = useCallback((next: DirectionResult) => {
    show(next)
    void save(next)
  }, [save, show])
  const removeRecord = useCallback(async (record: DirectionRecord) => {
    if (await remove(record)) setResult(current => current?.id === record.id ? null : current)
  }, [remove])
  return { result, tab, setTab, history, add, show, removeRecord }
}
