import { useEffect, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { clearReskinHistory, deleteReskinHistory, listReskinHistory, type ReskinHistoryEntry } from '../../lib/reskinHistory'
import type { ReskinCopy } from './copy'

export interface ReskinHistoryPanelProps {
  /** Bumped by the parent after each saved draw so the list refreshes. */
  revision: number
  disabled: boolean
  onOpen: (entry: ReskinHistoryEntry) => Promise<void>
  copy: ReskinCopy
  lang: string
}

/** Local runs saved in IndexedDB: reopen settings, sources and every draw without generating again. */
export default function ReskinHistoryPanel({ revision, disabled, onOpen, copy, lang }: ReskinHistoryPanelProps) {
  const [entries, setEntries] = useState<ReskinHistoryEntry[]>([])
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let current = true
    listReskinHistory()
      .then(list => { if (current) setEntries(list) })
      .catch(cause => { if (current) setError(cause instanceof Error ? cause.message : String(cause)) })
    return () => { current = false }
  }, [revision, reload])
  const act = async (task: () => Promise<void>) => {
    try { await task(); setError('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    setReload(n => n + 1)
  }
  return <details>
    <summary>{copy.history} ({entries.length})</summary>
    <Flex vertical gap={6} style={{ marginTop: 6 }}>
      <Typography.Text type="secondary">{copy.historyHelp}</Typography.Text>
      {!entries.length && <Typography.Text>{copy.historyEmpty}</Typography.Text>}
      {entries.map(entry => <Flex key={entry.id} gap={8} align="center" wrap>
        <span>{new Date(entry.createdAt).toLocaleString(lang)} · {entry.appearance.slice(0, 48)} · {copy.historySummary(entry.sources.length, entry.draws.length)}</span>
        <Button size="small" disabled={disabled || !entry.draws.length} onClick={() => void act(() => onOpen(entry))}>{copy.historyOpen}</Button>
        <Button size="small" disabled={disabled} onClick={() => void act(() => deleteReskinHistory(entry.id))}>{copy.historyDelete}</Button>
      </Flex>)}
      {entries.length > 0 && <div><Button size="small" disabled={disabled} onClick={() => void act(clearReskinHistory)}>{copy.historyClear}</Button></div>}
      {error && <Alert type="error" title={error} />}
    </Flex>
  </details>
}
