import { useState } from 'react'
import { Button, Flex, Tag, Typography } from 'antd'
import type { HistoryEntry } from '../../lib/freeImageCanvas'
import { useCardText } from './useCardText'

interface HistoryPanelProps {
  history: readonly HistoryEntry[]
  onDeleteFailed: () => void
  onShowCard: (cardId: string) => void
}

const EXCERPT = 90

/** Generation attempts saved with the canvas, newest first, with failed-record cleanup. */
export default function HistoryPanel({ history, onDeleteFailed, onShowCard }: HistoryPanelProps) {
  const ct = useCardText()
  const [open, setOpen] = useState(false)
  const failed = history.filter(entry => entry.status === 'failed').length
  return <section aria-label={ct('history')}>
    <Flex gap={8} align="center" wrap>
      <Button size="small" aria-expanded={open} onClick={() => setOpen(value => !value)}>{ct('history')} ({history.length})</Button>
      <Button size="small" danger disabled={!failed} onClick={onDeleteFailed}>{ct('deleteFailed')} ({failed})</Button>
    </Flex>
    {open && (history.length
      ? <ol style={{ margin: '8px 0 0', paddingInlineStart: 20, maxHeight: 260, overflowY: 'auto' }}>
        {[...history].reverse().map(entry => <li key={entry.id} data-history-status={entry.status} style={{ marginBottom: 6 }}>
          <Flex gap={6} align="center" wrap>
            <Tag color={entry.status === 'done' ? 'success' : 'error'}>{ct(entry.status === 'done' ? 'statusDone' : 'statusFailed')}</Tag>
            <time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleTimeString()}</time>
            <span title={entry.prompt}>{entry.prompt.length > EXCERPT ? entry.prompt.slice(0, EXCERPT) + '…' : entry.prompt}</span>
            {entry.cardId && <Button size="small" type="link" onClick={() => onShowCard(entry.cardId!)}>{ct('showCard')}</Button>}
          </Flex>
          {entry.detail && <Typography.Text type="danger" style={{ fontSize: 12 }}>{entry.detail}</Typography.Text>}
        </li>)}
      </ol>
      : <Typography.Text type="secondary">{ct('historyEmpty')}</Typography.Text>)}
  </section>
}
