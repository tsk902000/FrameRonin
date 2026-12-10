import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PictureOutlined } from '@ant-design/icons'
import { Alert, AutoComplete, Button, Checkbox, Flex, Input, InputNumber, Select, Switch, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { CATALOG_BY_ID, carriedWeapon } from '../lib/customActions/catalog'
import { CUSTOM_COPY, fill, type CustomCopy } from '../lib/customActions/copy'
import { CELL_SIZES, MAX_JOB_ROWS, planJobs, totalFrames, type AtlasRow, type GenerationSettings } from '../lib/customActions/jobs'
import { localMatteAvailable } from '../lib/localMatte'
import { BACKGROUND_COLORS, compressReference, parseBackground, REFERENCE_TYPES, referencePrompt } from '../lib/customActions/reference'
import type { CustomResult } from '../lib/customActions/result'
import { AgentRunner, JobRow } from './CustomActionsJobs'
import CustomActionsReferencePicker from './CustomActionsReferencePicker'
import { useRunDraft, type RunContext } from './customActionsRun'
import { useReferenceUpload } from './useReferenceUpload'
import { entryPrompt, jobReferences, useCustomActionJobs, type JobEntry } from './useCustomActionJobs'

interface Props {
  rows: AtlasRow[]
  maxPlusOne: boolean
  weaponMode: boolean
  onWeaponMode: (value: boolean) => void
  onResult: (result: CustomResult) => void
  /** The Actions step: ready-made sets, the chosen actions and the catalogue. */
  actions: ReactNode
}

interface ReferenceProps {
  copy: CustomCopy
  reference?: File
  onChange: (file?: File) => void
  /** Generates a three-view reference of the described character first. */
  onGenerate: () => void
}

function ReferencePicker({ copy, reference, onChange, onGenerate }: ReferenceProps) {
  const input = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const { note, pick, clear } = useReferenceUpload(onChange)
  return <Flex vertical gap={6}>
    <Flex gap={6} wrap>
      <Button onClick={onGenerate}>{copy.generateReference}</Button>
      <Button onClick={() => setPicking(true)}>{copy.pickReference}</Button>
      <Button icon={<PictureOutlined />} title={copy.referenceHint} onClick={() => input.current?.click()}>{copy.reference}</Button>
    </Flex>
    <CustomActionsReferencePicker open={picking} onClose={() => setPicking(false)} onPick={file => void pick(file)} />
    <input ref={input} type="file" hidden accept={REFERENCE_TYPES.join(',')} aria-label={copy.reference} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void pick(file)
    }} />
    {reference && <Flex gap={6} wrap align="center"><Typography.Text>{reference.name} · {Math.ceil(reference.size / 1024)} KB</Typography.Text>
      <Button type="link" size="small" onClick={clear}>{copy.removeReference}</Button></Flex>}
    {note && <Typography.Text type="secondary">{note}</Typography.Text>}
  </Flex>
}

/** The large reference beside the steps, so the character every batch copies stays in view. */
function ReferencePreview({ copy, reference }: { copy: CustomCopy; reference?: File }) {
  const url = useMemo(() => reference ? URL.createObjectURL(reference) : '', [reference])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url ? <figure className="ca-reference"><img src={url} alt={copy.referencePreview} /></figure> : null
}

/**
 * One Image Custom as three steps on the left (character, actions, generate) and the output on the right
 * (reference, batches), so the whole setup fits on one screen.
 */
export default function CustomActionsGenerate({ rows, maxPlusOne, weaponMode, onWeaponMode, onResult, actions }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  // Kept while the page is closed so running sheets keep their rows and progress when the user returns.
  const [description, setDescription] = useRunDraft('description', '')
  const [reference, setReference] = useRunDraft<File | undefined>('reference', undefined)
  const [background, setBackground] = useRunDraft('background', '#00FF00')
  const [keyBackground, setKeyBackground] = useRunDraft('keyBackground', true)
  const [aiCutout, setAiCutout] = useRunDraft('aiCutout', false)
  const [cell, setCell] = useRunDraft<number>('cell', 96)
  // Two actions per batch: each frame gets far more pixels than in one big sheet, and a bad batch is cheap to redo.
  const [rowsPerJob, setRowsPerJob] = useRunDraft('rowsPerJob', 2)
  const [perAction, setPerAction] = useRunDraft('perAction', false)
  const [caster, setCaster] = useRunDraft('caster', false)
  const [carryWeapon, setCarryWeapon] = useRunDraft('carryWeapon', true)
  const [building, setBuilding] = useState(false)
  const parsed = parseBackground(background)
  // The weapon is the whole run's, so an idle on one sheet holds what the attack on another does.
  const carried = useMemo(() => carryWeapon ? carriedWeapon(rows.map(row => row.id)) : undefined, [carryWeapon, rows])
  const settings: GenerationSettings = { description, background: parsed?.hex ?? '#00ff00', backgroundName: parsed?.name ?? 'green', weaponMode, caster, carried }
  const cleanup = useMemo(() => ({ keyBackground, aiCutout, background: parsed?.hex ?? '#00ff00' }), [keyBackground, aiCutout, parsed?.hex])
  const plans = useMemo(() => planJobs(rows, rowsPerJob, perAction), [rows, rowsPerJob, perAction])
  const context: RunContext = { rows, plans, maxPlusOne, cell, cleanup, settings, reference, title: copy.title }
  const jobs = useCustomActionJobs(context)
  const { pendingResult, takeResult } = jobs
  // Max+1 can be generated on its own; catalogue actions are optional when it is ticked.
  const ready = (!!rows.length || maxPlusOne) && !!parsed && (!!description.trim() || !!reference)
  const titleFor = (entry: JobEntry) => entry.plan ? fill(copy.jobSummary, { index: entry.index + 1, rows: entry.plan.rows.length, columns: entry.plan.columns }) : copy.maxJob
  const runLabel = maxPlusOne ? (rows.length ? copy.maxAndActions : copy.maxOnly)
    : plans.length > 1 ? fill(copy.runBatches, { n: rows.length, m: plans.length })
    : rows.length === 1 ? copy.runOne : fill(copy.runActions, { n: rows.length })

  // A result finished in the background (also while this page was closed) opens as soon as the page shows it.
  useEffect(() => {
    if (!pendingResult) return
    const result = takeResult()
    if (result) onResult(result)
  }, [pendingResult, takeResult, onResult])

  async function accept(entry: JobEntry, file: File) {
    return jobs.accept(entry, file)
  }

  async function assemble(partial: boolean) {
    setBuilding(true)
    try { await jobs.assemble(partial) } finally { setBuilding(false) }
  }

  function generateReference() {
    if (!description.trim()) {
      void message.warning(copy.referenceNeedsDescription)
      return
    }
    openGenerator({
      title: copy.referenceDialog,
      initialPrompt: referencePrompt(description, settings.background, settings.backgroundName, caster),
      onUseImage: async file => setReference(await compressReference(file)),
    })
  }

  async function openDialog(entry: JobEntry) {
    const references = await jobReferences(entry, reference, weaponMode)
    openGenerator({
      title: titleFor(entry),
      initialPrompt: entryPrompt(entry, settings, reference),
      referenceImages: references.length ? references : undefined,
      onUseImage: file => accept(entry, file),
    })
  }

  const doneCount = jobs.entries.filter(entry => jobs.states[entry.key]?.status === 'done').length
  const allDone = jobs.entries.length > 0 && doneCount === jobs.entries.length
  return <div className="ca-studio">
    <div className="ca-steps">
      <section className="ca-step" aria-labelledby="ca-step-character">
        <Typography.Title level={5} id="ca-step-character">{copy.stepCharacter}</Typography.Title>
        <label>{copy.description}<Input.TextArea aria-label={copy.description} rows={2} maxLength={600} value={description}
          placeholder={copy.descriptionPlaceholder} onChange={event => setDescription(event.target.value)} /></label>
        <ReferencePicker copy={copy} reference={reference} onChange={setReference} onGenerate={generateReference} />
      </section>

      <section className="ca-step" aria-labelledby="ca-step-actions">
        <Typography.Title level={5} id="ca-step-actions">{copy.stepActions}</Typography.Title>
        {actions}
      </section>

      <section className="ca-step" aria-labelledby="ca-generate">
        <Typography.Title level={5} id="ca-generate">{copy.stepGenerate}</Typography.Title>
        <Flex gap={8} align="center" title={copy.casterHint}><Switch aria-label={copy.caster} checked={caster} onChange={setCaster} />
          <Typography.Text strong>{copy.caster}</Typography.Text></Flex>
        <Flex gap={8} align="center" title={copy.weaponModeHint}><Switch aria-label={copy.weaponMode} checked={weaponMode} disabled={caster} onChange={onWeaponMode} />
          <Typography.Text strong>{copy.weaponMode}</Typography.Text></Flex>
        {!ready && <Typography.Text type="warning">{rows.length || maxPlusOne ? copy.needIdentity : copy.needSelection}</Typography.Text>}
        <AgentRunner copy={copy} busy={jobs.busy} disabled={!ready} onStop={jobs.stop} runLabel={runLabel}
          onRun={(provider, token) => void jobs.runAll(provider, token, titleFor)} />
        <details className="ca-advanced">
          <summary>{copy.advanced}</summary>
          <Flex vertical gap={10} style={{ marginTop: 10 }}>
            <Flex gap={8} wrap align="center">
              <label>{copy.background} <AutoComplete aria-label={copy.background} value={background} onChange={setBackground} style={{ width: 160 }}
                options={BACKGROUND_COLORS.map(color => ({ value: color.names[lang], label: `${color.names[lang]} · ${color.hex}` }))} /></label>
              <span aria-hidden style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid #9a8b78', background: parsed?.hex ?? 'transparent' }} />
              <Typography.Text type={parsed ? 'secondary' : 'danger'}>{parsed ? copy.backgroundHint : copy.backgroundInvalid}</Typography.Text>
            </Flex>
            <Checkbox checked={keyBackground} onChange={event => setKeyBackground(event.target.checked)}>{copy.keyBackground}</Checkbox>
            <Checkbox checked={aiCutout} disabled={!localMatteAvailable()} onChange={event => setAiCutout(event.target.checked)} title={copy.aiCutoutLocal}>{copy.aiCutout}</Checkbox>
            <Flex gap={12} wrap align="center">
              <label>{copy.cell} <Select<number> aria-label={copy.cell} value={cell} onChange={setCell} style={{ width: 110 }}
                options={CELL_SIZES.map(size => ({ value: size, label: `${size}×${size}` }))} /></label>
              <label>{copy.rowsPerJob} <InputNumber aria-label={copy.rowsPerJob} min={1} max={MAX_JOB_ROWS} precision={0} value={rowsPerJob} disabled={perAction}
                onChange={value => { if (value !== null) setRowsPerJob(value) }} /></label>
            </Flex>
            <Checkbox checked={perAction} onChange={event => setPerAction(event.target.checked)}>{copy.perAction}</Checkbox>
            <Checkbox checked={carryWeapon && !caster && !weaponMode} disabled={caster || weaponMode} onChange={event => setCarryWeapon(event.target.checked)}>{copy.carryWeapon}</Checkbox>
            <Typography.Text type="secondary">{copy.carryWeaponHint}</Typography.Text>
            <Typography.Text type="secondary">{copy.casterHint}</Typography.Text>
            <Typography.Text type="secondary">{copy.weaponModeHint}</Typography.Text>
          </Flex>
        </details>
      </section>
    </div>

    <div className="ca-output">
      <ReferencePreview copy={copy} reference={reference} />
      <section className="ca-step" aria-labelledby="ca-batches">
        <Typography.Title level={5} id="ca-batches">{copy.batches}</Typography.Title>
        <Typography.Text>{fill(copy.total, { frames: totalFrames(rows), jobs: jobs.entries.length })}</Typography.Text>
        {rows.some(row => CATALOG_BY_ID.get(row.id)?.maxClip) && <Typography.Text type="secondary">{copy.max2Hint}</Typography.Text>}
        <Flex vertical gap={8}>
          {jobs.entries.map(entry => <JobRow key={entry.key} entry={entry} state={jobs.states[entry.key]} copy={copy} disabled={!ready || jobs.busy}
            onGenerate={() => void openDialog(entry)} onImport={file => void accept(entry, file)} />)}
        </Flex>
        <Typography.Text type="secondary" className="custom-actions-caption">{copy.continueNote}</Typography.Text>
        {jobs.paused && <Alert type="warning" showIcon title={fill(copy.quotaPaused, { reason: jobs.paused })} data-quota-paused />}
        {jobs.error && <Typography.Paragraph type="danger" role="alert">{jobs.error}</Typography.Paragraph>}
        <Flex gap={8} wrap>
          <Button disabled={!doneCount || building} loading={building} onClick={() => void assemble(!allDone)}>
            {allDone ? copy.assemble : fill(copy.assemblePartial, { done: doneCount, total: jobs.entries.length })}
          </Button>
          <Button disabled={jobs.busy} onClick={jobs.reset}>{copy.resetJobs}</Button>
        </Flex>
      </section>
    </div>
  </div>
}
