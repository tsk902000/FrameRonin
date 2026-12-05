import { useCallback, useEffect, useRef, useState } from 'react'
import { directionHistory, toDirectionRecord, type DirectionRecord, type DirectionResult } from '../../lib/perfectDirectionsHistory'

export interface DirectionHistoryState {
  records: DirectionRecord[]
  loading: boolean
  save: (result: DirectionResult) => Promise<boolean>
  remove: (record: DirectionRecord) => Promise<boolean>
}

/** Loads the local direction records once and keeps the list in step with saves and deletes. */
export function useDirectionHistory(onError: (message: 'read' | 'save' | 'delete') => void): DirectionHistoryState {
  const [records, setRecords] = useState<DirectionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const mounted = useRef(true)
  const report = useRef(onError)
  useEffect(() => { report.current = onError }, [onError])
  useEffect(() => {
    mounted.current = true
    directionHistory.list()
      .then(rows => { if (mounted.current) setRecords(rows) })
      .catch(() => { if (mounted.current) report.current('read') })
      .finally(() => { if (mounted.current) setLoading(false) })
    return () => { mounted.current = false }
  }, [])
  const save = useCallback(async (result: DirectionResult) => {
    const record = toDirectionRecord(result)
    try {
      await directionHistory.put(record)
      const rows = await directionHistory.list()
      if (mounted.current) setRecords(rows)
      return true
    } catch {
      if (mounted.current) report.current('save')
      return false
    }
  }, [])
  const remove = useCallback(async (record: DirectionRecord) => {
    try {
      await directionHistory.remove(record.id)
      if (mounted.current) setRecords(current => current.filter(row => row.id !== record.id))
      return true
    } catch {
      if (mounted.current) report.current('delete')
      return false
    }
  }, [])
  return { records, loading, save, remove }
}
