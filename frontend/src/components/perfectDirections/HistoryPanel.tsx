import { Button, Flex, Popconfirm, Typography } from 'antd'
import type { DirectionRecord } from '../../lib/perfectDirectionsHistory'
import BlobImage from '../BlobImage'
import { fill, type PerfectCopy } from './copy'

function RecordThumbnail({ blob, label }: { blob: Blob; label: string }) {
  return <BlobImage blob={blob} alt={label} width={90} height={90} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />
}

interface HistoryPanelProps {
  copy: PerfectCopy
  records: readonly DirectionRecord[]
  loading: boolean
  disabled: boolean
  onView: (record: DirectionRecord) => void
  onDelete: (record: DirectionRecord) => void
}

/** Locally kept direction results with view and delete. */
export default function HistoryPanel({ copy, records, loading, disabled, onView, onDelete }: HistoryPanelProps) {
  if (!records.length) return <Typography.Text type="secondary">{loading ? copy.loading : copy.historyEmpty}</Typography.Text>
  return <Flex vertical gap={10} role="list">
    {records.map(record => {
      const kind = record.kind === 'complex' ? copy.kindComplex : fill(copy.kindBasic, { count: record.count })
      const when = new Date(record.createdAt).toLocaleString()
      return <Flex key={record.id} role="listitem" gap={12} align="center" aria-label={`${kind} · ${when}`}>
        <RecordThumbnail blob={record.diagonal ?? record.grid} label={kind} />
        <Flex vertical style={{ flex: 1, minWidth: 0 }}>
          <Typography.Text>{kind}</Typography.Text>
          <Typography.Text type="secondary">{when}</Typography.Text>
          {record.brief && <Typography.Text type="secondary" ellipsis>{record.brief}</Typography.Text>}
        </Flex>
        <Button disabled={disabled} onClick={() => onView(record)}>{copy.view}</Button>
        <Popconfirm title={copy.deleteConfirm} okText={copy.remove2} cancelText={copy.cancel} onConfirm={() => onDelete(record)}>
          <Button danger disabled={disabled}>{copy.remove2}</Button>
        </Popconfirm>
      </Flex>
    })}
  </Flex>
}
