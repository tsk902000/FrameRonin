import { useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Checkbox, Empty, Flex, Input, Radio, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { NPC_ROLES } from '../../lib/npcLibrary'
import { buildNpcLibraryZip, folderSource, scanNpcLibrary, skipExisting, zipSource, type NpcFileSource, type NpcRecord, type ScannedNpc } from '../../lib/npcLibraryArchive'
import { listNpcIds, saveNpcRecords } from '../../lib/npcLibraryStore'
import { buildNpcGodotProject } from '../../lib/npcGodotProject'
import { buildNpcTileWorldProject } from '../../lib/npcTileWorld'
import type { NpcSceneDimension } from '../../lib/npcGodotScene'
import { godotAddonZip, godotAddonZipName } from '../../lib/godotAddons'
import { loadGodotAddon } from '../../lib/godotAddonSources'
import { downloadBlob, errorText, npcCopy, type NpcCopy } from './npcCopy'
import NpcCard from './NpcCard'
import NpcEntryEditor from './NpcEntryEditor'
import NpcIssueList from './NpcIssueList'
import NpcPagedGrid from './NpcPagedGrid'

interface Props {
  records: readonly NpcRecord[]
  selectedId?: string
  onSelect: (id?: string) => void
}

interface Filters { query: string; style: string; category: string; role: string }
type Run = (label: string, task: () => Promise<void>) => Promise<void>
const NO_FILTERS: Filters = { query: '', style: '', category: '', role: '' }

const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))

function matches(record: NpcRecord, { query, style, category, role }: Filters): boolean {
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

function FilterBar({ records, filters, count, copy, onChange }: {
  records: readonly NpcRecord[]; filters: Filters; count: number; copy: NpcCopy; onChange: (patch: Partial<Filters>) => void
}) {
  const select = (label: string, key: 'style' | 'category' | 'role', all: string, options: readonly string[], names?: Record<string, string>) =>
    <select aria-label={label} value={filters[key]} onChange={event => onChange({ [key]: event.target.value })}>
      <option value="">{all}</option>
      {options.map(option => <option key={option} value={option}>{names?.[option] ?? option}</option>)}
    </select>
  return <Flex gap={8} wrap="wrap" align="center">
    <Input.Search aria-label={copy.searchLabel} placeholder={copy.search} allowClear value={filters.query}
      onChange={event => onChange({ query: event.target.value })} style={{ width: 240 }} />
    {select(copy.styleFilter, 'style', copy.allStyles, distinct(records.map(r => r.npc.meta.style)))}
    {select(copy.categoryFilter, 'category', copy.allCategories, distinct(records.map(r => r.npc.meta.category)))}
    {select(copy.roleFilter, 'role', copy.allRoles, NPC_ROLES, copy.roles)}
    <Typography.Text type="secondary">{copy.count(count)}</Typography.Text>
  </Flex>
}

/** Import keeps NPCs already in the library unless the user chooses to replace them. */
function ImportBar({ records, busy, copy, run, onReport }: {
  records: readonly NpcRecord[]; busy: string; copy: NpcCopy; run: Run; onReport: (report: ScannedNpc[] | null) => void
}) {
  const zipInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [replace, setReplace] = useState(false)
  const importFrom = (load: () => Promise<NpcFileSource>) => run('import', async () => {
    onReport(null)
    const scanned = await scanNpcLibrary(await load())
    const report = replace ? scanned : skipExisting(scanned, await listNpcIds())
    const valid = report.flatMap(item => item.record ? [item.record] : [])
    if (valid.length) await saveNpcRecords(valid)
    onReport(report)
  })
  return <Flex gap={8} wrap="wrap" align="center">
    <Button loading={busy === 'import'} onClick={() => zipInput.current?.click()}>{copy.importZip}</Button>
    <Button disabled={busy === 'import'} onClick={() => folderInput.current?.click()}>{copy.importFolder}</Button>
    <Button loading={busy === 'export'} disabled={!records.length} onClick={() => run('export', async () =>
      downloadBlob(await buildNpcLibraryZip(records), 'SpriteBook-NPC-Library.zip'))}>{copy.exportZip}</Button>
    <Checkbox checked={replace} onChange={event => setReplace(event.target.checked)}>{copy.replaceExisting}</Checkbox>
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
}

function ExportCard({ chosen, shown, busy, copy, run, onCheck }: {
  chosen: readonly NpcRecord[]; shown: readonly NpcRecord[]; busy: string; copy: NpcCopy; run: Run; onCheck: (ids: ReadonlySet<string>) => void
}) {
  const [dimension, setDimension] = useState<NpcSceneDimension>('3d')
  const [proxies, setProxies] = useState(false)
  const [withAddon, setWithAddon] = useState(false)
  const exportProject = () => run('godot', async () => {
    const addon = withAddon ? await loadGodotAddon('npc') : undefined
    downloadBlob(await buildNpcGodotProject(chosen, dimension, { proxies, addon }), `spritebook-npcs-${dimension}.zip`)
  })
  return <Card size="small" title={copy.exportTitle}>
    <Flex gap={8} wrap="wrap" align="center">
      <Radio.Group value={dimension} onChange={event => setDimension(event.target.value)} optionType="button"
        options={[{ label: '2D', value: '2d' }, { label: '3D', value: '3d' }]} />
      <Button onClick={() => onCheck(new Set(shown.map(record => record.npc.id)))}>{copy.selectShown}</Button>
      <Button disabled={!chosen.length} onClick={() => onCheck(new Set())}>{copy.clearSelection}</Button>
      <Checkbox checked={proxies} onChange={event => setProxies(event.target.checked)}>{copy.useProxies}</Checkbox>
      <Checkbox checked={withAddon} title={copy.addonHint} onChange={event => setWithAddon(event.target.checked)}>{copy.includeAddon}</Checkbox>
      <Button type="primary" loading={busy === 'godot'} disabled={!chosen.length} onClick={() => void exportProject()}>{copy.exportSelected(chosen.length)}</Button>
      <Button loading={busy === 'addon'} onClick={() => run('addon', async () =>
        downloadBlob(await godotAddonZip('npc', await loadGodotAddon('npc')), godotAddonZipName('npc')))}>{copy.addonOnly}</Button>
      <Button loading={busy === 'world'} disabled={!chosen.length} onClick={() => run('world', async () =>
        downloadBlob(await buildNpcTileWorldProject(chosen), 'spritebook-npc-tile-world.zip'))}>{copy.tileWorld}</Button>
    </Flex>
    {withAddon && <Typography.Text type="secondary">{copy.addonHint}</Typography.Text>}
    <Typography.Text type="secondary">{copy.tileWorldHelp}</Typography.Text>
  </Card>
}

export default function NpcLibraryBrowser({ records, selectedId, onSelect }: Props) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang]
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [report, setReport] = useState<ScannedNpc[] | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const shown = useMemo(() => records.filter(record => matches(record, filters)), [records, filters])
  const chosen = records.filter(record => checked.has(record.npc.id))
  const selected = records.find(record => record.npc.id === selectedId)
  const run: Run = async (label, task) => {
    setBusy(label)
    setError('')
    try { await task() } catch (cause) { setError(errorText(cause)) } finally { setBusy('') }
  }
  const toggle = (id: string, on: boolean) => setChecked(previous => new Set([...previous].filter(item => item !== id).concat(on ? [id] : [])))

  return <Flex vertical gap={14}>
    {selected && <NpcEntryEditor key={`${selected.npc.id}-${selected.savedAt}`} record={selected} onClose={() => onSelect(undefined)} />}
    <FilterBar records={records} filters={filters} count={shown.length} copy={copy} onChange={patch => setFilters(previous => ({ ...previous, ...patch }))} />
    <ImportBar records={records} busy={busy} copy={copy} run={run} onReport={setReport} />
    <Typography.Text type="secondary">{copy.folderNote}</Typography.Text>
    {error && <Alert type="error" title={error} />}
    {report && <ScanReport report={report} copy={copy} />}
    <ExportCard chosen={chosen} shown={shown} busy={busy} copy={copy} run={run} onCheck={setChecked} />
    {!records.length ? <Empty description={copy.empty} /> : !shown.length ? <Empty description={copy.noMatch} /> :
      <NpcPagedGrid items={shown} resetKey={JSON.stringify(filters)} label={copy.tabLibrary} render={record =>
        <NpcCard key={record.npc.id} record={record} copy={copy} checked={checked.has(record.npc.id)}
          active={record.npc.id === selectedId} onToggle={on => toggle(record.npc.id, on)} onOpen={() => onSelect(record.npc.id)} />} />}
  </Flex>
}
