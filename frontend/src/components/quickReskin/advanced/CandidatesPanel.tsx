import { useState } from 'react'
import { Alert, Button, Flex, Input, InputNumber, Popconfirm, Tag, Typography } from 'antd'
import { MAX_CHUNK_FRAMES, MIN_CHUNK_FRAMES, type GenerationRun, type ReskinProject } from '../../../lib/reskinProject'
import { adoptRunFrames, removeRun, runProgress } from '../../../lib/reskinProjectOps'
import type { ReskinLang } from '../copy'
import { dedupeCopy } from '../dedupeCopy'
import { frameList, parseFrameList, type AdvancedCopy } from './advancedCopy'
import { errorMessage } from './advancedErrors'
import { DrawsSelect } from './DesignPanel'
import FrameSheet from './FrameSheet'
import { useComposedFrames } from './useCanvases'

export interface CandidatesPanelProps {
  copy: AdvancedCopy
  lang: ReskinLang
  project: ReskinProject
  disabled: boolean
  update: (change: (project: ReskinProject) => ReskinProject) => Promise<unknown>
  onGenerate: () => Promise<void>
  onContinue: (runId: string) => Promise<void>
}

/** Full-sequence generation settings and every generation candidate with adopt, continue and delete actions. */
export default function CandidatesPanel({ copy, lang, project, disabled, update, onGenerate, onContinue }: CandidatesPanelProps) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const locked = disabled || busy
  const settings = project.settings

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try { await task(); setError('') } catch (cause) { setError(errorMessage(copy, cause)) } finally { setBusy(false) }
  }

  const saveSettings = (patch: Partial<ReskinProject['settings']>) => run(() => update(current => ({ ...current, settings: { ...current.settings, ...patch } })))
  const runs = [...project.runs].reverse()
  return <Flex vertical gap={8}>
    <Typography.Title level={5} style={{ margin: 0 }}>{copy.candidatesTitle}</Typography.Title>
    <Flex gap={12} wrap align="center">
      <label>{copy.chunkFrames}{' '}
        <InputNumber aria-label={copy.chunkFrames} min={MIN_CHUNK_FRAMES} max={MAX_CHUNK_FRAMES} precision={0} value={settings.chunkFrames} disabled={locked}
          onChange={value => void saveSettings({ chunkFrames: Math.max(MIN_CHUNK_FRAMES, Math.min(MAX_CHUNK_FRAMES, Math.round(value ?? 16))) })} /></label>
      <DrawsSelect copy={copy} project={project} disabled={locked} update={update} />
    </Flex>
    <label><input type="checkbox" checked={settings.dedupe} disabled={locked} onChange={event => void saveSettings({ dedupe: event.target.checked })} />{' '}
      {dedupeCopy[lang].label}</label>
    <Typography.Text type="secondary">{dedupeCopy[lang].help}</Typography.Text>
    <Flex gap={8} align="center" wrap>
      <Button type="primary" disabled={locked || !project.adoptedDesignId} onClick={() => void run(onGenerate)}>{copy.generateSequence}</Button>
      {!project.adoptedDesignId && <Typography.Text type="secondary">{copy.designNeeded}</Typography.Text>}
    </Flex>
    {error && <Alert type="error" showIcon title={error} />}
    {!runs.length && <Typography.Text type="secondary">{copy.noCandidates}</Typography.Text>}
    {runs.map((item, index) => <RunCard key={item.id} copy={copy} project={project} run={item} number={runs.length - index} disabled={locked}
      onAdopt={frames => run(() => update(current => adoptRunFrames(current, item.id, frames)))}
      onContinue={() => run(() => onContinue(item.id))} onRegenerate={() => run(onGenerate)}
      onDelete={() => run(() => update(current => removeRun(current, item.id)))} />)}
  </Flex>
}

interface RunCardProps {
  copy: AdvancedCopy
  project: ReskinProject
  run: GenerationRun
  number: number
  disabled: boolean
  onAdopt: (frames: number[]) => Promise<void>
  onContinue: () => Promise<void>
  onRegenerate: () => Promise<void>
  onDelete: () => Promise<void>
}

function RunCard({ copy, project, run, number, disabled, onAdopt, onContinue, onRegenerate, onDelete }: RunCardProps) {
  const [open, setOpen] = useState(false)
  const progress = runProgress(run)
  const generating = progress.pending > 0
  const incomplete = !generating && progress.missing.length > 0
  const errors = [...new Set(run.chunks.flatMap(chunk => chunk.status === 'failed' && chunk.error ? [chunk.error] : []))]
  const title = `#${number} · ${copy.runTitle(run.kind, run.draw)}`
  return <section aria-label={title} style={{ border: '1px solid #d9d9d9', borderRadius: 8, padding: 10 }}>
    <Flex gap={8} wrap align="center">
      <Typography.Text strong>{title}</Typography.Text>
      <Typography.Text type="secondary">{new Date(run.createdAt).toLocaleString()} · {copy.progress(progress.generated, progress.requested)}</Typography.Text>
      <Tag color={generating ? 'processing' : incomplete ? 'warning' : 'success'}>
        {generating ? copy.generating : incomplete ? copy.incomplete : copy.complete}</Tag>
    </Flex>
    {incomplete && <Alert type="warning" showIcon style={{ marginTop: 8 }} title={copy.incompleteAsk}
      description={<Flex vertical gap={4}>
        <span>{copy.missing(frameList(progress.missing))}</span>
        {errors.map(text => <span key={text}>{text}</span>)}
      </Flex>}
      action={<Flex vertical gap={4}>
        <Button size="small" type="primary" disabled={disabled} onClick={() => void onContinue()}>{copy.continueRun}</Button>
        {run.kind === 'sequence' && <Button size="small" disabled={disabled} onClick={() => void onRegenerate()}>{copy.regenerate}</Button>}
      </Flex>} />}
    <Flex gap={8} wrap style={{ marginTop: 8 }}>
      <Button size="small" onClick={() => setOpen(!open)}>{open ? copy.hideCandidate : copy.viewCandidate}</Button>
      <Button size="small" disabled={disabled || !progress.generated} onClick={() => void onAdopt(run.requested)}>{copy.adoptAll}</Button>
      <Popconfirm title={copy.deleteRun} okText={copy.confirm} cancelText={copy.cancel} onConfirm={() => onDelete()}>
        <Button size="small" danger disabled={disabled}>{copy.deleteRun}</Button>
      </Popconfirm>
    </Flex>
    {open && <CandidateView copy={copy} project={project} run={run} disabled={disabled} onAdopt={onAdopt} />}
  </section>
}

interface CandidateViewProps {
  copy: AdvancedCopy
  project: ReskinProject
  run: GenerationRun
  disabled: boolean
  onAdopt: (frames: number[]) => Promise<void>
}

function CandidateView({ copy, project, run, disabled, onAdopt }: CandidateViewProps) {
  const source = project.source
  const [selected, setSelected] = useState<number[]>([])
  const [numbers, setNumbers] = useState('')
  const [error, setError] = useState('')
  const image = useComposedFrames(source?.width ?? 1, source?.height ?? 1, source?.frames, run.frames,
    `${source?.id}:${run.id}:${run.frames.map(blob => blob?.size ?? 0).join('.')}`)
  if (!source) return null
  const toggle = (index: number) => setSelected(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])
  function applyNumbers() {
    const picked = parseFrameList(numbers, source!.frames.length)
    if (!picked) { setError(copy.numbersInvalid); return }
    setError('')
    setSelected(picked)
  }
  return <Flex vertical gap={6} style={{ marginTop: 8 }}>
    <FrameSheet image={image} width={source.width} height={source.height} boxes={source.frames} selected={selected} numbers
      label={copy.candidatePreview} onToggle={toggle} />
    <Flex gap={8} wrap align="center">
      <label>{copy.candidateByNumber}{' '}
        <Input aria-label={copy.candidateByNumber} value={numbers} style={{ width: 180 }} placeholder="1, 3-5"
          onChange={event => setNumbers(event.target.value)} onPressEnter={applyNumbers} /></label>
      <Button size="small" onClick={applyNumbers}>{copy.apply}</Button>
      <Button size="small" type="primary" disabled={disabled || !selected.length} onClick={() => void onAdopt(selected).then(() => setSelected([]))}>
        {copy.adoptSelected}</Button>
      <Typography.Text type="secondary">{frameList(selected)}</Typography.Text>
    </Flex>
    {error && <Typography.Text type="danger">{error}</Typography.Text>}
  </Flex>
}
