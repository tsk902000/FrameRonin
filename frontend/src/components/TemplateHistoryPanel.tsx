import { useEffect, useRef, useState } from 'react'
import { Alert, App, Button, Flex, Modal, Pagination, Popconfirm, Segmented, Spin, Typography } from 'antd'
import {
  TEMPLATE_HISTORY_PAGE_SIZE, listTemplateHistory, removeTemplateHistory, templateHistoryChanges,
  type TemplateHistoryAsset, type TemplateHistoryEntry,
} from '../agentImage/templateHistory'
import { useLanguage } from '../i18n/context'
import { templateText, type TemplateText } from './templateUiText'

interface TemplateHistoryPanelProps {
  onRestore: (entry: TemplateHistoryEntry) => void
}

function coverAsset(entry: TemplateHistoryEntry): TemplateHistoryAsset {
  return entry.processed[0] ?? entry.original
}

function BlobImage({ asset, size, alt }: { asset: TemplateHistoryAsset; size: number; alt: string }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(asset.blob)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [asset.blob])
  return <img ref={image} alt={alt} style={{ width: size, height: size, objectFit: 'contain', imageRendering: 'pixelated', background: 'rgba(0,0,0,0.04)' }} />
}

function BlobLink({ asset }: { asset: TemplateHistoryAsset }) {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(asset.blob)
    if (link.current) link.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [asset.blob])
  return <a ref={link} download={asset.name}>{asset.name}</a>
}

function EntryActions({ entry, text, onRestore, onView }: { entry: TemplateHistoryEntry; text: TemplateText; onRestore: () => void; onView: () => void }) {
  const { message } = App.useApp()
  return (
    <Flex gap={6} wrap>
      <Button size="small" type="primary" onClick={onRestore}>{text.restore}</Button>
      <Button size="small" onClick={onView}>{text.view}</Button>
      <Popconfirm title={text.removeConfirm} zIndex={2400} onConfirm={() => {
        void removeTemplateHistory(entry.id).catch(() => message.error(text.historyUnavailable))
      }}>
        <Button size="small" danger>{text.remove}</Button>
      </Popconfirm>
    </Flex>
  )
}

function EntryRow({ entry, text, onRestore, onView }: { entry: TemplateHistoryEntry; text: TemplateText; onRestore: () => void; onView: () => void }) {
  const { lang } = useLanguage()
  return (
    <li style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid rgba(0,0,0,0.06)' }} data-template-history={entry.templateId}>
      <BlobImage asset={coverAsset(entry)} size={72} alt={`${entry.title}: ${coverAsset(entry).name}`} />
      <Flex vertical gap={4} style={{ minWidth: 0 }}>
        <Typography.Text strong>{entry.title}</Typography.Text>
        <Typography.Text type="secondary">{new Date(entry.createdAt).toLocaleString(lang)} · {entry.provider}</Typography.Text>
        {entry.description && <Typography.Text type="secondary" ellipsis style={{ maxWidth: 360 }}>{entry.description}</Typography.Text>}
        <Flex gap={8} wrap>{[entry.original, ...entry.processed].map(asset => <BlobLink key={asset.name} asset={asset} />)}</Flex>
        <EntryActions entry={entry} text={text} onRestore={onRestore} onView={onView} />
      </Flex>
    </li>
  )
}

function useTemplateHistory(): { entries: TemplateHistoryEntry[] | null; failed: boolean } {
  const [state, setState] = useState<{ entries: TemplateHistoryEntry[] | null; failed: boolean }>({ entries: null, failed: false })
  useEffect(() => {
    let version = 0
    const refresh = () => {
      const current = ++version
      listTemplateHistory().then(
        entries => { if (current === version) setState({ entries, failed: false }) },
        () => { if (current === version) setState(previous => ({ ...previous, failed: true })) },
      )
    }
    templateHistoryChanges.addEventListener('change', refresh)
    refresh()
    return () => {
      version++
      templateHistoryChanges.removeEventListener('change', refresh)
    }
  }, [])
  return state
}

export default function TemplateHistoryPanel({ onRestore }: TemplateHistoryPanelProps) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const { entries, failed } = useTemplateHistory()
  const [page, setPage] = useState(1)
  const [mode, setMode] = useState<'list' | 'grid'>('list')
  const [viewing, setViewing] = useState<TemplateHistoryEntry>()
  if (failed) return <Alert type="warning" title={text.historyUnavailable} />
  if (!entries) return <Spin />
  if (!entries.length) return <Typography.Paragraph>{text.historyEmpty}</Typography.Paragraph>
  const pages = Math.max(1, Math.ceil(entries.length / TEMPLATE_HISTORY_PAGE_SIZE))
  const current = Math.min(page, pages)
  const visible = entries.slice((current - 1) * TEMPLATE_HISTORY_PAGE_SIZE, current * TEMPLATE_HISTORY_PAGE_SIZE)
  return (
    <Flex vertical gap={8}>
      <Typography.Text type="secondary">{text.historyHint}</Typography.Text>
      <Segmented value={mode} onChange={value => setMode(value as 'list' | 'grid')}
        options={[{ value: 'list', label: text.list }, { value: 'grid', label: text.overview }]} />
      {mode === 'list'
        ? <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: '50vh', overflowY: 'auto' }}>
          {visible.map(entry => <EntryRow key={entry.id} entry={entry} text={text} onRestore={() => onRestore(entry)} onView={() => setViewing(entry)} />)}
        </ul>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {visible.map(entry => <button key={entry.id} type="button" aria-label={`${text.view}: ${entry.title}`} onClick={() => setViewing(entry)}
            style={{ border: '1px solid rgba(0,0,0,0.1)', background: 'none', padding: 4, cursor: 'pointer' }}>
            <BlobImage asset={coverAsset(entry)} size={96} alt="" />
          </button>)}
        </div>}
      <Pagination size="small" current={current} total={entries.length} pageSize={TEMPLATE_HISTORY_PAGE_SIZE} onChange={setPage} showSizeChanger={false} />
      <Modal open={Boolean(viewing)} title={viewing?.title} footer={null} zIndex={2300} onCancel={() => setViewing(undefined)}>
        {viewing && <Flex vertical gap={8}>
          <Flex gap={8} wrap>{[viewing.original, ...viewing.processed].map(asset => <BlobImage key={asset.name} asset={asset} size={220} alt={asset.name} />)}</Flex>
          <Typography.Paragraph type="secondary" style={{ whiteSpace: 'pre-wrap', maxHeight: 160, overflowY: 'auto' }}>{viewing.prompt}</Typography.Paragraph>
          <Button type="primary" onClick={() => { setViewing(undefined); onRestore(viewing) }}>{text.restore}</Button>
        </Flex>}
      </Modal>
    </Flex>
  )
}
