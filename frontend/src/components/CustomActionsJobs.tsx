import { useRef } from 'react'
import { Alert, Button, Flex, Input, Select, Tag, Typography } from 'antd'
import type { ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { CATALOG_BY_ID } from '../lib/customActions/catalog'
import { catalogAction } from '../lib/customActions/jobs'
import { fill, type CustomCopy } from '../lib/customActions/copy'
import type { MaxCleanReport } from '../lib/maxSheetClean'
import { useFileUrl } from './mapStitch/useFileUrl'
import { jobReferences, type JobEntry, type JobState } from './useCustomActionJobs'

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]']

interface JobRowProps {
  entry: JobEntry
  state?: JobState
  copy: CustomCopy
  disabled: boolean
  onGenerate: () => void
  onImport: (file: File) => void
}

function download(file: File) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/** The cleaned frames of a finished sheet, and the generated image it came from. */
function SheetPreview({ file, raw, title, copy }: { file: File; raw?: File; title: string; copy: CustomCopy }) {
  const url = useFileUrl(file)
  return <div className="ca-job-preview">
    {url && <img src={url} alt={fill(copy.batchFrames, { title })} />}
    {raw && <Button size="small" type="link" onClick={() => download(raw)}>{copy.originalImage}</Button>}
  </div>
}

export function JobRow({ entry, state, copy, disabled, onGenerate, onImport }: JobRowProps) {
  const { lang } = useLanguage()
  const input = useRef<HTMLInputElement>(null)
  const status = state?.status ?? 'pending'
  const title = entry.plan ? fill(copy.jobSummary, { index: entry.index + 1, rows: entry.plan.rows.length, columns: entry.plan.columns }) : copy.maxJob
  const importLabel = entry.plan ? fill(copy.importPng, { index: entry.index + 1 }) : copy.maxPng
  const names = entry.plan?.rows.map(row => catalogAction(row.id).names[lang]).join(' · ')
  return <div className="ca-job" data-status={status} data-job={entry.index + 1}>
    <Typography.Text strong>{title}</Typography.Text>
    <Tag>{copy[status]}</Tag>
    {names && <Typography.Text type="secondary" style={{ flexBasis: '100%' }}>{names}</Typography.Text>}
    <Button size="small" type="primary" disabled={disabled || status === 'running'} onClick={onGenerate}>{copy.generateJob}</Button>
    <Button size="small" disabled={status === 'running'} onClick={() => input.current?.click()}>{importLabel}</Button>
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={importLabel} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) onImport(file)
    }} />
    {entry.plan && <Button size="small" type="link" onClick={() => void jobReferences(entry).then(([guide]) => download(guide))}>{copy.guide}</Button>}
    {state?.error && <Typography.Text type="danger" style={{ flexBasis: '100%' }}>{state.error}</Typography.Text>}
    {state?.aspect && <Typography.Text type="warning" style={{ flexBasis: '100%' }}>{copy.aspect}</Typography.Text>}
    {state?.report && <CleanNotes report={state.report} copy={copy} />}
    {!!state?.mirrored?.length && <Typography.Text type="secondary" style={{ flexBasis: '100%' }} data-facing-notes>
      {fill(copy.jobMirrored, { names: state.mirrored.map(id => catalogAction(id).names[lang]).join(' · ') })}
    </Typography.Text>}
    {status === 'done' && state?.file && <SheetPreview file={state.file} raw={state.raw} title={title} copy={copy} />}
  </div>
}

/** Rows of this sheet that the model did not draw, or drew with fewer frames than asked. */
function CleanNotes({ report, copy }: { report: MaxCleanReport; copy: CustomCopy }) {
  const { lang } = useLanguage()
  const name = (id: string) => CATALOG_BY_ID.get(id)?.names[lang] ?? id
  const notes = [
    ...report.missing.map(item => fill(copy.jobMissing, { name: name(item.name) })),
    ...report.short.map(item => fill(copy.jobShort, { name: name(item.name), found: item.found, expected: item.expected })),
  ]
  return notes.length ? <Typography.Text type="warning" style={{ flexBasis: '100%' }} data-clean-notes>{notes.join(' · ')}</Typography.Text> : null
}

interface RunnerProps {
  copy: CustomCopy; busy: boolean; disabled: boolean; onRun: (provider: ImageAgent, token: string) => void; onStop: () => void
  /** Run button text, e.g. "Generate One Image Max+1" when only Max+1 is chosen. */
  runLabel?: string
}

/** Queues every pending generation in the app-wide job dock; they keep running after the page is left. */
export function AgentRunner({ copy, busy, disabled, onRun, onStop, runLabel }: RunnerProps) {
  const { t } = useLanguage()
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const local = LOCAL_HOSTS.includes(location.hostname)
  return <Flex vertical gap={8} align="start">
    <Flex gap={8} wrap align="center">
      <label>{t('agentImageProvider')} <Select<ImageAgent> aria-label={t('agentImageProvider')} value={provider} onChange={setProvider} disabled={busy} style={{ minWidth: 140 }}
        options={[{ value: 'codex', label: 'Codex' }, { value: 'antigravity', label: 'Antigravity' }, { value: 'claude', label: 'Claude' }]} /></label>
      <label>{t('agentImageToken')} <Input.Password aria-label={t('agentImageToken')} autoComplete="off" disabled={busy} value={connection.token} style={{ width: 220 }}
        onChange={event => setConnection({ token: event.target.value, agents: null })} /></label>
      {busy
        ? <Button onClick={onStop}>{copy.stop}</Button>
        : <Button type="primary" disabled={disabled || !local || !connection.token.trim()} onClick={() => onRun(provider, connection.token.trim())}>{runLabel ?? copy.runAll}</Button>}
    </Flex>
    {!local && <Alert type="info" title={copy.localOnly} />}
  </Flex>
}
