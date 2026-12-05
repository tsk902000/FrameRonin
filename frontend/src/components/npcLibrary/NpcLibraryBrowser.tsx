import { useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Empty, Flex, Input, Radio, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { NPC_ROLES } from '../../lib/npcLibrary'
import { buildNpcLibraryZip, folderSource, scanNpcLibrary, zipSource, type NpcFileSource, type NpcRecord, type ScannedNpc } from '../../lib/npcLibraryArchive'
import { saveNpcRecords } from '../../lib/npcLibraryStore'
import { buildNpcGodotProject } from '../../lib/npcGodotProject'
import type { NpcSceneDimension } from '../../lib/npcGodotScene'
import { downloadBlob, errorText, npcCopy, type NpcCopy } from './npcCopy'
import NpcCard from './NpcCard'
import NpcEntryEditor from './NpcEntryEditor'
import NpcIssueList from './NpcIssueList'

interface Props {
  records: readonly NpcRecord[]
  selectedId?: string
  onSelect: (id?: string) => void
}

const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))

function matches(record: NpcRecord, query: string, style: string, category: string, role: string): boolean {
  const { meta, id, gameplay } = record.npc
  const q = query.trim().toLowerCase()
  return (!q || [meta.displayName, id, ...meta.tags].some(text => text.toLowerCase().includes(q)))
    && (!style || meta.style === style) && (!category || meta.category === category) && (!role || gameplay.role === role)
}

function ScanReport({ report, copy }: { report: readonly ScannedNpc[]; copy: NpcCopy }) {
  const problems = report.filter(item => !item.record)
  return <Flex vertical gap={8}>
    <Alert type={problems.length ? 'warning' : 'success'} title={copy.scanSummary(report.length - problems.length, report.length)} />
    {problems.length > 0 && <Typography.Text strong>{copy.scanProblems}</Typography.Text>}
    <div className="npc-lib-grid">
      {problems.map(item => <article key={item.path} className="npc-lib-card has-issues" aria-label={item.displayName || item.path}>
        <div className="npc-lib-card-body">
          <strong>{item.displayName || item.id}</strong>
          <code className="npc-lib-card-id">{item.path}</code>
          <Typography.Text type="danger">{copy.issues(item.issues.length)}</Typography.Text>
          <NpcIssueList issues={item.issues} copy={copy} />
        </div>
      </article>)}
    </div>
  </Flex>
}

export default function NpcLibraryBrowser({ records, selectedId, onSelect }: Props) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const [query, setQuery] = useState('')
  const [style, setStyle] = useState('')
  const [category, setCategory] = useState('')
  const [role, setRole] = useState('')
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [dimension, setDimension] = useState<NpcSceneDimension>('3d')
  const [report, setReport] = useState<ScannedNpc[] | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const zipInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const shown = useMemo(() => records.filter(record => matches(record, query, style, category, role)), [records, query, style, category, role])
  const chosen = records.filter(record => checked.has(record.npc.id))
  const selected = records.find(record => record.npc.id === selectedId)

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label)
    setError('')
    try { await task() } catch (cause) { setError(errorText(cause)) } finally { setBusy('') }
  }
  const importFrom = (load: () => Promise<NpcFileSource>) => run('import', async () => {
    setReport(null)
    const scanned = await scanNpcLibrary(await load())
    const valid = scanned.flatMap(item => item.record ? [item.record] : [])
    if (valid.length) await saveNpcRecords(valid)
    setReport(scanned)
  })
  const toggle = (id: string, on: boolean) => setChecked(previous => new Set([...previous].filter(item => item !== id).concat(on ? [id] : [])))
  const filter = (label: string, value: string, set: (value: string) => void, all: string, options: readonly string[], names?: Record<string, string>) =>
    <select aria-label={label} value={value} onChange={event => set(event.target.value)}>
      <option value="">{all}</option>
      {options.map(option => <option key={option} value={option}>{names?.[option] ?? option}</option>)}
    </select>

  return <Flex vertical gap={14}>
    {selected && <NpcEntryEditor key={`${selected.npc.id}-${selected.savedAt}`} record={selected} onClose={() => onSelect(undefined)} />}
    <Flex gap={8} wrap="wrap" align="center">
      <Input.Search aria-label={copy.searchLabel} placeholder={copy.search} allowClear value={query} onChange={event => setQuery(event.target.value)} style={{ width: 240 }} />
      {filter(copy.styleFilter, style, setStyle, copy.allStyles, distinct(records.map(r => r.npc.meta.style)))}
      {filter(copy.categoryFilter, category, setCategory, copy.allCategories, distinct(records.map(r => r.npc.meta.category)))}
      {filter(copy.roleFilter, role, setRole, copy.allRoles, NPC_ROLES, copy.roles)}
      <Typography.Text type="secondary">{copy.count(shown.length)}</Typography.Text>
    </Flex>
    <Flex gap={8} wrap="wrap">
      <Button loading={busy === 'import'} onClick={() => zipInput.current?.click()}>{copy.importZip}</Button>
      <Button disabled={busy === 'import'} onClick={() => folderInput.current?.click()}>{copy.importFolder}</Button>
      <Button loading={busy === 'export'} disabled={!records.length} onClick={() => run('export', async () =>
        downloadBlob(await buildNpcLibraryZip(records), 'FrameRonin-NPC-Library.zip'))}>{copy.exportZip}</Button>
      <input ref={zipInput} type="file" accept=".zip,application/zip" hidden aria-label={copy.importZip} onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void importFrom(() => zipSource(file))
      }} />
      <input ref={node => { folderInput.current = node; node?.setAttribute('webkitdirectory', '') }} type="file" multiple hidden
        aria-label={copy.importFolder} onChange={event => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) void importFrom(async () => folderSource(files))
        }} />
    </Flex>
    <Typography.Text type="secondary">{copy.folderNote}</Typography.Text>
    {error && <Alert type="error" title={error} />}
    {report && <ScanReport report={report} copy={copy} />}
    <Card size="small" title={copy.exportTitle}>
      <Flex gap={8} wrap="wrap" align="center">
        <Radio.Group value={dimension} onChange={event => setDimension(event.target.value)} optionType="button"
          options={[{ label: '2D', value: '2d' }, { label: '3D', value: '3d' }]} />
        <Button onClick={() => setChecked(new Set(shown.map(record => record.npc.id)))}>{copy.selectShown}</Button>
        <Button disabled={!checked.size} onClick={() => setChecked(new Set())}>{copy.clearSelection}</Button>
        <Button type="primary" loading={busy === 'godot'} disabled={!chosen.length} onClick={() => run('godot', async () =>
          downloadBlob(await buildNpcGodotProject(chosen, dimension), `frameronin-npcs-${dimension}.zip`))}>{copy.exportSelected(chosen.length)}</Button>
      </Flex>
    </Card>
    {!records.length ? <Empty description={copy.empty} /> : !shown.length ? <Empty description={copy.noMatch} /> :
      <div className="npc-lib-grid">
        {shown.map(record => <NpcCard key={record.npc.id} record={record} copy={copy} checked={checked.has(record.npc.id)}
          active={record.npc.id === selectedId} onToggle={on => toggle(record.npc.id, on)} onOpen={() => onSelect(record.npc.id)} />)}
      </div>}
  </Flex>
}
