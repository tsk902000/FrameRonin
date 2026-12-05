import { useMemo, useRef, useState } from 'react'
import { PictureOutlined } from '@ant-design/icons'
import { AutoComplete, Button, Checkbox, Flex, Input, InputNumber, Select, Switch, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill, type CustomCopy } from '../lib/customActions/copy'
import { assembleAtlas, CELL_SIZES, MAX_JOB_ROWS, planJobs, totalFrames, type AtlasPiece, type AtlasRow, type GenerationSettings } from '../lib/customActions/jobs'
import { localMatteAvailable } from '../lib/localMatte'
import { BACKGROUND_COLORS, compressReference, parseBackground, ReferenceError, REFERENCE_TYPES } from '../lib/customActions/reference'
import { cleanName, defaultWeaponConfig, type CustomResult } from '../lib/customActions/result'
import { AgentRunner, JobRow } from './CustomActionsJobs'
import { entryPrompt, jobKey, jobReferences, MAX_JOB_KEY, useCustomActionJobs, type JobEntry, type JobState } from './useCustomActionJobs'

const RESULT_NAME_LENGTH = 40

interface Props {
  rows: AtlasRow[]
  maxPlusOne: boolean
  weaponMode: boolean
  onWeaponMode: (value: boolean) => void
  onResult: (result: CustomResult) => void
}

function ReferencePicker({ copy, reference, onChange }: { copy: CustomCopy; reference?: File; onChange: (file?: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  async function pick(file: File) {
    try {
      const compressed = await compressReference(file)
      setNote(compressed === file ? '' : fill(copy.compressed, { size: Math.ceil(compressed.size / 1024) }))
      onChange(compressed)
    } catch (error) {
      const code = error instanceof ReferenceError ? error.code : 'decode'
      setNote('')
      void message.error(code === 'type' ? copy.referenceType : code === 'compress' ? copy.referenceCompress : copy.referenceDecode)
    }
  }
  return <Flex gap={8} wrap align="center">
    <Button icon={<PictureOutlined />} onClick={() => input.current?.click()}>{copy.reference}</Button>
    <input ref={input} type="file" hidden accept={REFERENCE_TYPES.join(',')} aria-label={copy.reference} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void pick(file)
    }} />
    {reference && <><Typography.Text>{reference.name} · {Math.ceil(reference.size / 1024)} KB</Typography.Text>
      <Button type="link" size="small" onClick={() => { setNote(''); onChange(undefined) }}>{copy.removeReference}</Button></>}
    <Typography.Text type="secondary">{note || copy.referenceHint}</Typography.Text>
  </Flex>
}

export default function CustomActionsGenerate({ rows, maxPlusOne, weaponMode, onWeaponMode, onResult }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState<File>()
  const [background, setBackground] = useState('#00FF00')
  const [keyBackground, setKeyBackground] = useState(true)
  const [aiCutout, setAiCutout] = useState(false)
  const [cell, setCell] = useState<number>(96)
  const [rowsPerJob, setRowsPerJob] = useState(6)
  const [perAction, setPerAction] = useState(false)
  const [building, setBuilding] = useState(false)
  const parsed = parseBackground(background)
  const settings: GenerationSettings = { description, background: parsed?.hex ?? '#00ff00', backgroundName: parsed?.name ?? 'green', weaponMode }
  const cleanup = useMemo(() => ({ keyBackground, aiCutout, background: parsed?.hex ?? '#00ff00' }), [keyBackground, aiCutout, parsed?.hex])
  const plans = useMemo(() => planJobs(rows, rowsPerJob, perAction), [rows, rowsPerJob, perAction])
  const jobs = useCustomActionJobs({ plans, maxPlusOne, cell, cleanup, settings, reference })
  const ready = !!rows.length && !!parsed && (!!description.trim() || !!reference)

  async function build(snapshot: Record<string, JobState>) {
    const pieces = plans.map(plan => ({ plan, file: snapshot[jobKey(plan, cell)]?.file }))
    const maxFile = snapshot[MAX_JOB_KEY]?.file
    if (!rows.length || pieces.some(piece => !piece.file) || (maxPlusOne && !maxFile)) return
    setBuilding(true)
    try {
      const atlas = await assembleAtlas(rows, cell, pieces as AtlasPiece[])
      onResult({
        id: crypto.randomUUID(), createdAt: Date.now(), name: cleanName(description, RESULT_NAME_LENGTH) || copy.title, cell, fps: 8, rows, atlas,
        maxPlusOne: maxPlusOne ? maxFile : undefined, weapon: defaultWeaponConfig(rows, weaponMode, cell),
      })
    } catch (error) {
      void message.error(error instanceof Error ? error.message : String(error))
    } finally { setBuilding(false) }
  }

  async function accept(entry: JobEntry, file: File) {
    const ok = await jobs.accept(entry, file)
    if (ok) await build(jobs.snapshot())
    return ok
  }

  async function openDialog(entry: JobEntry) {
    const references = await jobReferences(entry, reference)
    openGenerator({
      title: entry.plan ? fill(copy.jobSummary, { index: entry.index + 1, rows: entry.plan.rows.length, columns: entry.plan.columns }) : copy.maxJob,
      initialPrompt: entryPrompt(entry, settings, reference),
      referenceImages: references.length ? references : undefined,
      onUseImage: file => accept(entry, file),
    })
  }

  const allDone = jobs.entries.length > 0 && jobs.entries.every(entry => jobs.states[entry.key]?.status === 'done')
  return <section className="ca-section" aria-labelledby="ca-generate">
    <Typography.Title level={4} id="ca-generate">{copy.generate}</Typography.Title>
    <Flex vertical gap={10} align="stretch" style={{ maxWidth: 760 }}>
      <label>{copy.description}<Input.TextArea aria-label={copy.description} rows={2} maxLength={600} value={description}
        placeholder={copy.descriptionPlaceholder} onChange={event => setDescription(event.target.value)} /></label>
      <ReferencePicker copy={copy} reference={reference} onChange={setReference} />
      <Flex gap={12} wrap align="center">
        <label>{copy.background} <AutoComplete aria-label={copy.background} value={background} onChange={setBackground} style={{ width: 180 }}
          options={BACKGROUND_COLORS.map(color => ({ value: color.names[lang], label: `${color.names[lang]} · ${color.hex}` }))} /></label>
        <span aria-hidden style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid #9a8b78', background: parsed?.hex ?? 'transparent' }} />
        <Typography.Text type={parsed ? 'secondary' : 'danger'}>{parsed ? copy.backgroundHint : copy.backgroundInvalid}</Typography.Text>
      </Flex>
      <Flex gap={16} wrap align="center">
        <Checkbox checked={keyBackground} onChange={event => setKeyBackground(event.target.checked)}>{copy.keyBackground}</Checkbox>
        <Checkbox checked={aiCutout} disabled={!localMatteAvailable()} onChange={event => setAiCutout(event.target.checked)} title={copy.aiCutoutLocal}>{copy.aiCutout}</Checkbox>
      </Flex>
      <Flex gap={16} wrap align="center">
        <label>{copy.cell} <Select<number> aria-label={copy.cell} value={cell} onChange={setCell} style={{ width: 110 }}
          options={CELL_SIZES.map(size => ({ value: size, label: `${size}×${size}` }))} /></label>
        <label>{copy.rowsPerJob} <InputNumber aria-label={copy.rowsPerJob} min={1} max={MAX_JOB_ROWS} precision={0} value={rowsPerJob} disabled={perAction}
          onChange={value => { if (value !== null) setRowsPerJob(value) }} /></label>
        <Checkbox checked={perAction} onChange={event => setPerAction(event.target.checked)}>{copy.perAction}</Checkbox>
      </Flex>
      <Flex gap={8} align="center"><Switch aria-label={copy.weaponMode} checked={weaponMode} onChange={onWeaponMode} />
        <Typography.Text strong>{copy.weaponMode}</Typography.Text></Flex>
      <Typography.Text type="secondary">{copy.weaponModeHint}</Typography.Text>
    </Flex>
    <Typography.Title level={5}>{copy.jobs}</Typography.Title>
    <Typography.Text>{fill(copy.total, { frames: totalFrames(rows), jobs: jobs.entries.length })}</Typography.Text>
    {!ready && <Typography.Paragraph type="warning">{rows.length ? copy.needIdentity : copy.needSelection}</Typography.Paragraph>}
    <Flex vertical gap={8} style={{ marginBlock: 12 }}>
      {jobs.entries.map(entry => <JobRow key={entry.key} entry={entry} state={jobs.states[entry.key]} copy={copy} disabled={!ready || jobs.busy}
        onGenerate={() => void openDialog(entry)} onImport={file => void accept(entry, file)} />)}
    </Flex>
    <AgentRunner copy={copy} busy={jobs.busy} disabled={!ready} onStop={jobs.stop}
      onRun={(provider, token) => void jobs.runAll(provider, token).then(() => build(jobs.snapshot()))} />
    <Flex gap={8} style={{ marginTop: 12 }}>
      <Button disabled={!allDone || building} loading={building} onClick={() => void build(jobs.snapshot())}>{copy.assemble}</Button>
      <Button disabled={jobs.busy} onClick={jobs.reset}>{copy.resetJobs}</Button>
    </Flex>
  </section>
}
