import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Radio, Select, Typography } from 'antd'
import { generateAgentImage, getImageAgents, type ImageAgent } from '../../api'
import { useAgentImageSession } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import {
  finishMaterial, materialArchive, materialName, newMaterialJobs, validMaterials, type MaterialJob, type MaterialScale,
} from '../../lib/starterBatch'
import { compressReference, measureSample } from '../../lib/starterImage'
import { materialPrompt } from '../../lib/starterTemplates'
import { canvasBlob, downloadBlob, errorText, IMAGE_TYPES } from '../../lib/spriteCanvas'
import { fill, type StarterCopy } from './copy'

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

interface StarterBatchPanelProps {
  copy: StarterCopy
  background: string | null
}

/** Converts many material images, one local agent request each, to one consistent pixel scale. */
export default function StarterBatchPanel({ copy, background }: StarterBatchPanelProps) {
  const { provider, connection } = useAgentImageSession()
  const [jobs, setJobs] = useState<MaterialJob[]>([])
  const jobsRef = useRef<MaterialJob[]>([])
  const [sample, setSample] = useState<{ file: File; height: number }>()
  const [character, setCharacter] = useState<File>()
  const [scale, setScale] = useState<MaterialScale>('grid')
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const local = LOCAL_HOSTS.includes(window.location.hostname)
  const ready = local && !!background && !!connection.agents?.[provider] && !running
  const commit = (next: MaterialJob[]) => { jobsRef.current = next; setJobs(next) }
  const update = (id: string, patch: Partial<MaterialJob>) => commit(jobsRef.current.map(job => job.id === id ? { ...job, ...patch } : job))

  async function chooseMaterials(files: File[]) {
    setError('')
    if (!await validMaterials(files)) { setError(copy.materialLimit); return }
    commit(newMaterialJobs(files))
  }

  async function chooseSample(file: File | undefined) {
    setError('')
    if (!file) { setSample(undefined); setScale('grid'); return }
    try { setSample({ file, height: await measureSample(file) }); setScale('sample') } catch { setError(copy.invalidImage) }
  }

  async function convert(job: MaterialJob, signal: AbortSignal, used: Set<string>) {
    const art = character ? await compressReference(character, 500 * 1024) : undefined
    const references = [job.file, ...(sample ? [sample.file] : []), ...(art ? [art] : [])]
    const prompt = materialPrompt({ background: background!.toUpperCase(), hasSample: !!sample, hasCharacter: !!art, sampleHeight: sample?.height })
    const png = await generateAgentImage(provider, prompt, connection.token.trim(), signal, references)
    const canvas = await finishMaterial(png, scale, sample?.height)
    return { blob: await canvasBlob(canvas), name: materialName(job.file, used), width: canvas.width, height: canvas.height }
  }

  async function run(only?: string) {
    if (!ready) return
    stop.current = false
    setStopping(false)
    setRunning(true)
    setError('')
    controller.current = new AbortController()
    const used = new Set(jobsRef.current.flatMap(job => job.result ? [job.result.name] : []))
    try {
      for (const job of jobsRef.current) {
        if (stop.current || controller.current.signal.aborted) break
        if (only ? job.id !== only : job.status !== 'pending') continue
        update(job.id, { status: 'running', detail: undefined })
        try { update(job.id, { status: 'done', result: await convert(job, controller.current.signal, used) }) }
        catch (cause) { update(job.id, { status: 'failed', detail: errorText(cause) }) }
      }
    } finally { setRunning(false); setStopping(false) }
  }

  const pending = jobs.filter(job => job.status === 'pending').length
  const finished = jobs.filter(job => job.result)
  const statusText = { pending: copy.pending, running: copy.running, done: copy.done, failed: copy.failedStatus }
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
    <Flex gap={8} wrap="wrap">
      {running ? <Button disabled={stopping} onClick={() => { stop.current = true; setStopping(true) }}>{copy.stop}</Button>
        : <Button type="primary" disabled={!ready || !pending} onClick={() => void run()}>{fill(copy.run, { count: pending })}</Button>}
      <Button disabled={!finished.length} onClick={() => void materialArchive(jobs).then(blob => downloadBlob(blob, 'starter-materials.zip')).catch(cause => setError(errorText(cause)))}>{copy.zip}</Button>
      <Button disabled={running || !jobs.length} onClick={() => commit([])}>{copy.clear}</Button>
    </Flex>
    {error && <Alert type="error" showIcon title={error} />}
    <ol>{jobs.map(job => <li key={job.id}>
      {job.file.name} · {statusText[job.status]}{job.result && ` · ${job.result.width}×${job.result.height}`}
      {job.detail && <div>{job.detail}</div>}
      {job.result && <Button type="link" onClick={() => downloadBlob(job.result!.blob, job.result!.name)}>{job.result.name}</Button>}
      {job.status === 'failed' && !running && <Button size="small" disabled={!ready} onClick={() => void run(job.id)}>{copy.retry}</Button>}
    </li>)}</ol>
  </Flex>
}
