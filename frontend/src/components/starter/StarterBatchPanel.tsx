import { useState } from 'react'
import { Alert, Button, Flex, Input, Radio, Select, Typography } from 'antd'
import { getImageAgents, type ImageAgent } from '../../api'
import { useAgentImageSession } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { materialArchive, validMaterials, type MaterialJob, type MaterialScale } from '../../lib/starterBatch'
import { measureSample } from '../../lib/starterImage'
import { downloadBlob, errorText, IMAGE_TYPES } from '../../lib/spriteCanvas'
import { fill, type StarterCopy } from './copy'
import { useMaterialBatch } from './useMaterialBatch'

const AGENTS: { value: ImageAgent; label: string }[] = [
  { value: 'codex', label: 'Codex' }, { value: 'antigravity', label: 'Antigravity' }, { value: 'claude', label: 'Claude Code' },
]
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

function AgentBar({ disabled }: { disabled: boolean }) {
  const { t } = useLanguage()
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [error, setError] = useState('')
  const token = connection.token.trim()
  async function connect() {
    setError('')
    try {
      const agents = await getImageAgents(token)
      setConnection(current => current.token.trim() === token ? { ...current, agents } : current)
    } catch (cause) { setError(errorText(cause)) }
  }
  return <Flex gap={8} wrap="wrap" align="end">
    <label>{t('agentImageProvider')} <Select<ImageAgent> aria-label={t('agentImageProvider')} value={provider} options={AGENTS} disabled={disabled} onChange={setProvider} style={{ minWidth: 140 }} /></label>
    <label>{t('agentImageToken')} <Input.Password aria-label={t('agentImageToken')} autoComplete="off" value={connection.token} disabled={disabled}
      onChange={event => setConnection({ token: event.target.value, agents: null })} /></label>
    <Button disabled={disabled || !token} onClick={() => void connect()}>{t('agentImageConnect')}</Button>
    {connection.agents && <Typography.Text type={connection.agents[provider] ? 'success' : 'warning'}>
      {t(connection.agents[provider] ? 'agentImageAvailable' : 'agentImageUnavailable', { name: AGENTS.find(agent => agent.value === provider)?.label ?? provider })}
    </Typography.Text>}
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}

interface MaterialJobListProps {
  copy: StarterCopy
  jobs: readonly MaterialJob[]
  canRetry: boolean
  retryDisabled: boolean
  onRetry: (id: string) => void
}

/** Each material with its status, its converted file and a retry for a failed one. */
function MaterialJobList({ copy, jobs, canRetry, retryDisabled, onRetry }: MaterialJobListProps) {
  const statusText = { pending: copy.pending, running: copy.running, done: copy.done, failed: copy.failedStatus }
  return <ol>{jobs.map(job => <li key={job.id}>
    {job.file.name} · {statusText[job.status]}{job.result && ` · ${job.result.width}×${job.result.height}`}
    {job.detail && <div>{job.detail}</div>}
    {job.result && <Button type="link" onClick={() => downloadBlob(job.result!.blob, job.result!.name)}>{job.result.name}</Button>}
    {job.status === 'failed' && canRetry && <Button size="small" disabled={retryDisabled} onClick={() => onRetry(job.id)}>{copy.retry}</Button>}
  </li>)}</ol>
}

interface StarterBatchPanelProps {
  copy: StarterCopy
  background: string | null
  /** Told when a run starts and ends; leaving the panel mid-run would abort it and drop the converted results. */
  onRunningChange?: (running: boolean) => void
}

/** Converts many material images, one local agent request each, to one consistent pixel scale. */
export default function StarterBatchPanel({ copy, background, onRunningChange }: StarterBatchPanelProps) {
  const [sample, setSample] = useState<{ file: File; height: number }>()
  const [character, setCharacter] = useState<File>()
  const [scale, setScale] = useState<MaterialScale>('grid')
  const [error, setError] = useState('')
  const local = LOCAL_HOSTS.includes(window.location.hostname)
  const batch = useMaterialBatch({ background, sample, character, scale }, local, onRunningChange)
  const { jobs, running, ready } = batch

  async function chooseMaterials(files: File[]) {
    setError('')
    if (!await validMaterials(files)) { setError(copy.materialLimit); return }
    batch.load(files)
  }

  async function chooseSample(file: File | undefined) {
    setError('')
    if (!file) { setSample(undefined); setScale('grid'); return }
    try { setSample({ file, height: await measureSample(file) }); setScale('sample') } catch { setError(copy.invalidImage) }
  }

  const run = (only?: string) => { setError(''); void batch.run(only) }
  const pending = jobs.filter(job => job.status === 'pending').length
  const finished = jobs.filter(job => job.result)
  return <Flex vertical gap={10} style={{ marginTop: 12, maxWidth: 720 }}>
    <Typography.Text type="secondary">{copy.batchHint}</Typography.Text>
    <label>{copy.materials} <input type="file" multiple aria-label={copy.materials} accept={IMAGE_TYPES.join(',')} disabled={running}
      onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; void chooseMaterials(files) }} /></label>
    <label>{copy.batchSample} <input type="file" aria-label={copy.batchSample} accept={IMAGE_TYPES.join(',')} disabled={running}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void chooseSample(file) }} /></label>
    {sample && <Typography.Text>{sample.file.name} · {fill(copy.sampleHeight, { height: sample.height })}</Typography.Text>}
    <label>{copy.batchCharacter} <input type="file" aria-label={copy.batchCharacter} accept={IMAGE_TYPES.join(',')} disabled={running}
      onChange={event => { setCharacter(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /></label>
    {character && <Typography.Text>{character.name}</Typography.Text>}
    <Flex gap={8} align="center"><span>{copy.scale}</span>
      <Radio.Group aria-label={copy.scale} value={scale} disabled={running} onChange={event => setScale(event.target.value)}
        options={[{ value: 'sample', label: copy.scaleSample, disabled: !sample }, { value: 'grid', label: copy.scaleGrid }]} /></Flex>
    {local ? <AgentBar disabled={running} /> : <Alert type="info" showIcon title={copy.notLocal} />}
    {local && batch.limit !== null && <Typography.Text type="secondary">{fill(copy.parallel, { count: batch.limit })}</Typography.Text>}
    <Flex gap={8} wrap="wrap">
      {running ? <Button disabled={batch.stopping} onClick={batch.stop}>{copy.stop}</Button>
        : <Button type="primary" disabled={!ready || !pending} onClick={() => run()}>{fill(copy.run, { count: pending })}</Button>}
      <Button disabled={!finished.length} onClick={() => void materialArchive(jobs).then(blob => downloadBlob(blob, 'starter-materials.zip')).catch(cause => setError(errorText(cause)))}>{copy.zip}</Button>
      <Button disabled={running || !jobs.length} onClick={batch.clear}>{copy.clear}</Button>
    </Flex>
    {error && <Alert type="error" showIcon title={error} />}
    <MaterialJobList copy={copy} jobs={jobs} canRetry={!running} retryDisabled={!ready} onRetry={run} />
  </Flex>
}
