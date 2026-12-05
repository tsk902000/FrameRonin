import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, Empty, Flex, Input, Segmented, Typography } from 'antd'
import type { SequenceResultArchive } from '../../lib/sequenceResultArchive'
import { fillArchive, type ArchiveCopy } from './archiveCopy'

const PAGE_SIZE = 6

function Thumb({ file, label, size = 72 }: { file: File; label: string; size?: number }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const image = ref.current
    if (!image) return
    const url = URL.createObjectURL(file)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={ref} alt={label} style={{ width: size, height: size, objectFit: 'contain', imageRendering: 'pixelated', background: '#e4dbcf', borderRadius: 4 }} />
}

function savedDate(entry: SequenceResultArchive, copy: ArchiveCopy, locale: string): string {
  return entry.createdAt ? fillArchive(copy.saved, { date: new Date(entry.createdAt).toLocaleString(locale) }) : copy.unknownDate
}

interface DetailsProps {
  entry: SequenceResultArchive
  copy: ArchiveCopy
  locale: string
  busy: boolean
  onOpen: () => void
  onDelete: () => void
  onBack: () => void
}

function ArchiveDetails({ entry, copy, locale, busy, onOpen, onDelete, onBack }: DetailsProps) {
  return <Card size="small" title={entry.name} data-testid="archive-details">
    <Flex vertical gap={8}>
      <Flex gap={12} wrap="wrap">
        <figure style={{ margin: 0 }}><Thumb file={entry.original} label={copy.original} size={140} /><figcaption>{copy.original}</figcaption></figure>
        {entry.processed && <figure style={{ margin: 0 }}><Thumb file={entry.processed} label={copy.processed} size={140} /><figcaption>{copy.processed}</figcaption></figure>}
      </Flex>
      <Typography.Text>{fillArchive(copy.layout, { columns: entry.columns, rows: entry.rows, frames: entry.frames.length })}</Typography.Text>
      <Typography.Text type="secondary">{savedDate(entry, copy, locale)}</Typography.Text>
      <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{entry.description || copy.noPrompt}</Typography.Paragraph>
      {entry.character && <Typography.Text>{copy.character}: {entry.character}</Typography.Text>}
      <Flex gap={8} wrap="wrap">
        <Button type="primary" disabled={busy} onClick={onOpen}>{copy.open}</Button>
        <Button danger disabled={busy} onClick={onDelete}>{copy.delete}</Button>
        <Button onClick={onBack}>{copy.back}</Button>
      </Flex>
    </Flex>
  </Card>
}

export interface ArchiveBrowserProps {
  entries: readonly SequenceResultArchive[]
  busy: boolean
  copy: ArchiveCopy
  locale: string
  onOpen: (entry: SequenceResultArchive) => void
  onDelete: (entry: SequenceResultArchive) => void
}

function matches(entry: SequenceResultArchive, query: string): boolean {
  const text = query.trim().toLowerCase()
  return !text || [entry.name, entry.description, entry.character].some(value => value.toLowerCase().includes(text))
}

/** Searchable, sortable, paged list of archived results with a details view. */
export function ArchiveBrowser({ entries, busy, copy, locale, onOpen, onDelete }: ArchiveBrowserProps) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = useState(0)
  const [detail, setDetail] = useState<string | null>(null)
  const shown = useMemo(() => entries.filter(entry => matches(entry, query))
    .sort((a, b) => (order === 'newest' ? -1 : 1) * ((a.createdAt ?? 0) - (b.createdAt ?? 0)) || a.name.localeCompare(b.name)), [entries, query, order])
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const selected = entries.find(entry => entry.name === detail)
  if (selected) return <ArchiveDetails entry={selected} copy={copy} locale={locale} busy={busy} onBack={() => setDetail(null)}
    onOpen={() => onOpen(selected)} onDelete={() => { setDetail(null); onDelete(selected) }} />
  return <Flex vertical gap={8} style={{ width: '100%' }}>
    <Flex gap={8} wrap="wrap" align="center">
      <Input.Search aria-label={copy.search} placeholder={copy.searchHint} allowClear value={query} style={{ maxWidth: 280 }}
        onChange={event => { setQuery(event.target.value); setPage(0) }} />
      <Segmented aria-label={copy.sort} value={order} onChange={value => setOrder(value as typeof order)}
        options={[{ value: 'newest', label: copy.newest }, { value: 'oldest', label: copy.oldest }]} />
      <Typography.Text type="secondary">{fillArchive(copy.total, { count: entries.length })}</Typography.Text>
    </Flex>
    {!entries.length ? <Empty description={copy.empty} /> : !shown.length ? <Empty description={copy.noMatches} /> : <>
      <ul aria-label={copy.archive} style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
        {shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(entry => <li key={entry.name} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Thumb file={entry.processed ?? entry.original} label={entry.name} />
          <Flex vertical style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text strong ellipsis>{entry.name}</Typography.Text>
            <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>{entry.description || copy.noPrompt}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fillArchive(copy.layout, { columns: entry.columns, rows: entry.rows, frames: entry.frames.length })} · {savedDate(entry, copy, locale)}</Typography.Text>
          </Flex>
          <Button size="small" type="primary" disabled={busy} aria-label={`${copy.open} ${entry.name}`} onClick={() => onOpen(entry)}>{copy.open}</Button>
          <Button size="small" aria-label={`${copy.details} ${entry.name}`} onClick={() => setDetail(entry.name)}>{copy.details}</Button>
          <Button size="small" danger disabled={busy} aria-label={`${copy.delete} ${entry.name}`} onClick={() => onDelete(entry)}>{copy.delete}</Button>
        </li>)}
      </ul>
      <Flex gap={8} align="center">
        <Button size="small" disabled={current === 0} onClick={() => setPage(current - 1)}>{copy.previous}</Button>
        <Typography.Text>{fillArchive(copy.page, { page: current + 1, pages })}</Typography.Text>
        <Button size="small" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>{copy.next}</Button>
      </Flex>
    </>}
  </Flex>
}
