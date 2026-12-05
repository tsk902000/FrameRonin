import { Button, Flex, Popconfirm, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import type { StarterRecord } from '../../lib/starterRecords'
import BlobImage from '../BlobImage'
import { TEMPLATE_TEXT, type StarterCopy } from './copy'

/** Scene Character Draw keeps its draws in the same store; they are labelled with their module. */
const SCENE_DRAW_LABEL: Record<Lang, string> = { zh: '场景抽角色', en: 'Scene Character Draw', ja: 'シーンキャラクターガチャ' }

function Thumbnail({ blob }: { blob: Blob }) {
  return <BlobImage blob={blob} width={56} height={56} style={{ objectFit: 'contain', imageRendering: 'pixelated' }} />
}

interface StarterRecordsPanelProps {
  lang: Lang
  copy: StarterCopy
  records: readonly StarterRecord[]
  onView: (record: StarterRecord) => void
  onDelete: (record: StarterRecord) => void
}

/** Locally kept Starter draws; viewing one adds it back to the current candidates. */
export default function StarterRecordsPanel({ lang, copy, records, onView, onDelete }: StarterRecordsPanelProps) {
  return <details style={{ marginTop: 20 }}>
    <summary>{copy.records} ({records.length})</summary>
    {!records.length && <Typography.Text type="secondary">{copy.recordsEmpty}</Typography.Text>}
    <Flex vertical gap={8} role="list" style={{ marginTop: 8 }}>
      {records.map(record => {
        const kind = record.origin === 'sceneDraw' ? SCENE_DRAW_LABEL[lang] : TEMPLATE_TEXT[lang][record.templateId].label
        const label = `${kind} · ${new Date(record.createdAt).toLocaleString()}`
        return <Flex key={record.id} role="listitem" aria-label={label} gap={10} align="center">
          {record.outputs[0] && <Thumbnail blob={record.outputs[0].blob} />}
          <Flex vertical style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text>{label}</Typography.Text>
            {record.description && <Typography.Text type="secondary" ellipsis>{record.description}</Typography.Text>}
          </Flex>
          <Button onClick={() => onView(record)}>{copy.view}</Button>
          <Popconfirm title={copy.deleteConfirm} okText={copy.remove2} cancelText={copy.cancel} onConfirm={() => onDelete(record)}>
            <Button danger>{copy.remove2}</Button>
          </Popconfirm>
        </Flex>
      })}
    </Flex>
  </details>
}
