import { useEffect, useMemo, useRef, useState } from 'react'
import { PictureOutlined } from '@ant-design/icons'
import { Alert, AutoComplete, Button, Checkbox, Flex, Input, Select, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { planBatches, totalCells } from '../../lib/assetStudio/plan'
import { batchPrompt } from '../../lib/assetStudio/prompt'
import type { StudioResult } from '../../lib/assetStudio/results'
import { resolveRows, type Chosen } from '../../lib/assetStudio/selection'
import { BATCH_SIZES, DEFAULT_BATCH, DEFAULT_UNIT, UNITS, VIEWS, type StudioSettings } from '../../lib/assetStudio/settings'
import type { StudioKind } from '../../lib/assetStudio/types'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { BACKGROUND_COLORS, parseBackground, REFERENCE_TYPES } from '../../lib/customActions/reference'
import { errorText } from '../../lib/spriteCanvas'
import { AgentRunner } from '../CustomActionsJobs'
import { useFileUrl } from '../mapStitch/useFileUrl'
import { useReferenceUpload } from '../useReferenceUpload'
import { useRunDraft } from '../useRunDraft'
import AssetStudioBatch from './AssetStudioBatch'
import AssetStudioPicker from './AssetStudioPicker'
import { batchReferences, useAssetStudioJobs, type AssetBatch, type AssetRunContext } from './assetStudioRun'

interface Props {
  kind: StudioKind
  choices: Chosen[]
  onChoices: (choices: Chosen[]) => void
  onResult: (result: StudioResult) => void
}

/** Magenta is rare in weapons, plants and potions, unlike green or blue. */
const DEFAULT_BACKGROUND = { input: '#FF00FF', hex: '#ff00ff', name: 'magenta' }
const MAX_THEME = 300
const MAX_NAME = 40

/** An optional image whose art style every sheet copies. */
function StyleReference({ reference, onChange }: { reference?: File; onChange: (file?: File) => void }) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const input = useRef<HTMLInputElement>(null)
  const { note, pick, clear } = useReferenceUpload(onChange)
  return <Flex vertical gap={6}>
    <Flex gap={6} wrap align="center">
      <Button icon={<PictureOutlined />} title={shared.referenceHint} onClick={() => input.current?.click()}>{copy.styleReference}</Button>
      {reference && <><Typography.Text>{reference.name} · {Math.ceil(reference.size / 1024)} KB</Typography.Text>
        <Button type="link" size="small" onClick={clear}>{shared.removeReference}</Button></>}
    </Flex>
    <input ref={input} type="file" hidden accept={REFERENCE_TYPES.join(',')} aria-label={copy.styleReference} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void pick(file)
    }} />
    <Typography.Text type="secondary">{note || copy.styleReferenceHint}</Typography.Text>
  </Flex>
}

function ReferencePreview({ reference, label }: { reference: File; label: string }) {
  const url = useFileUrl(reference)
  return url ? <figure className="ca-reference"><img src={url} alt={label} /></figure> : null
}

/**
 * A studio's setup as three steps on the left (style, entries, generate) and the output on the right (reference,
 * sheets), in the same layout as Character Studio.
 */
export default function AssetStudioSetup({ kind, choices, onChoices, onResult }: Props) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang], text = copy.kinds[kind]
  const { openGenerator } = useAgentImageGenerator()
  // Kept while the page is closed, so running sheets keep their rows and progress when the user returns.
  const [name, setName] = useRunDraft(`${kind}:name`, '')
  const [theme, setTheme] = useRunDraft(`${kind}:theme`, '')
  const [reference, setReference] = useRunDraft<File | undefined>(`${kind}:reference`, undefined)
  const [background, setBackground] = useRunDraft(`${kind}:background`, DEFAULT_BACKGROUND.input)
  const [unit, setUnit] = useRunDraft(`${kind}:unit`, DEFAULT_UNIT[kind])
  const [batchSize, setBatchSize] = useRunDraft(`${kind}:batch`, DEFAULT_BATCH[kind])
  const [view, setView] = useRunDraft(`${kind}:view`, VIEWS[kind][0]!)
  const [relative, setRelative] = useRunDraft(`${kind}:relative`, false)
  const [guide, setGuide] = useRunDraft(`${kind}:guide`, true)
  const [building, setBuilding] = useState(false)
  const parsed = parseBackground(background)
  const hex = parsed?.hex ?? DEFAULT_BACKGROUND.hex, backgroundName = parsed?.name ?? DEFAULT_BACKGROUND.name
  const settings: StudioSettings = useMemo(() => ({ theme, background: hex, backgroundName, view, relative: kind === 'weapon' && relative, guide }),
    [theme, hex, backgroundName, view, kind, relative, guide])
  const rows = useMemo(() => resolveRows(kind, choices), [kind, choices])
  const plans = useMemo(() => planBatches(kind, rows, batchSize), [kind, rows, batchSize])
  const context: AssetRunContext = useMemo(() => ({ kind, rows, plans, unit, settings, reference, name, title: text.title }),
    [kind, rows, plans, unit, settings, reference, name, text.title])
  const jobs = useAssetStudioJobs(context)
  const { pendingResult, takeResult } = jobs
  const ready = rows.length > 0 && !!parsed
  const sheetTitle = (entry: AssetBatch) => fill(shared.jobSummary, { index: entry.index + 1, rows: entry.plan.lines, columns: entry.plan.columns })
  const titleFor = (entry: AssetBatch) => `${text.title} · ${sheetTitle(entry)}`
  const runLabel = fill(text.run, { n: rows.length }) + (plans.length > 1 ? fill(copy.inSheets, { m: plans.length }) : '')

  // A result finished in the background (also while this page was closed) opens as soon as the page shows it.
  useEffect(() => {
    if (!pendingResult) return
    const result = takeResult()
    if (result) onResult(result)
  }, [pendingResult, takeResult, onResult])

  async function assemble(partial: boolean) {
    setBuilding(true)
    try { await jobs.assemble(partial) } finally { setBuilding(false) }
  }

  async function openDialog(entry: AssetBatch) {
    try {
      const references = await batchReferences(kind, entry.plan, settings, reference)
      openGenerator({
        title: titleFor(entry),
        initialPrompt: batchPrompt(kind, entry.plan, settings, !!reference),
        referenceImages: references.length ? references : undefined,
        onUseImage: file => jobs.accept(entry, file),
      })
    } catch (error) {
      void message.error(errorText(error))
    }
  }

  const doneCount = jobs.entries.filter(entry => jobs.states[entry.key]?.status === 'done').length
  const allDone = jobs.entries.length > 0 && doneCount === jobs.entries.length
  return <div className="ca-studio">
    <div className="ca-steps">
      <section className="ca-step" aria-labelledby="as-step-style">
        <Typography.Title level={5} id="as-step-style">{copy.stepStyle}</Typography.Title>
        <label>{copy.packName}<Input aria-label={copy.packName} maxLength={MAX_NAME} value={name} placeholder={text.name} onChange={event => setName(event.target.value)} /></label>
        <label>{copy.theme}<Input.TextArea aria-label={copy.theme} rows={2} maxLength={MAX_THEME} value={theme} placeholder={text.theme}
          onChange={event => setTheme(event.target.value)} /></label>
        <StyleReference reference={reference} onChange={setReference} />
      </section>

      <section className="ca-step" aria-labelledby="as-step-entries">
        <Typography.Title level={5} id="as-step-entries">{text.step}</Typography.Title>
        <AssetStudioPicker kind={kind} choices={choices} onChange={onChoices} />
      </section>

      <section className="ca-step" aria-labelledby="as-generate">
        <Typography.Title level={5} id="as-generate">{shared.stepGenerate}</Typography.Title>
        <label>{text.view} <Select<string> aria-label={text.view} value={view} onChange={setView} style={{ minWidth: 250 }}
          options={VIEWS[kind].map(value => ({ value, label: copy.views[value] ?? value }))} /></label>
        {!ready && <Typography.Text type="warning">{rows.length ? shared.backgroundInvalid : copy.needItems}</Typography.Text>}
        <AgentRunner copy={shared} busy={jobs.busy} disabled={!ready} onStop={jobs.stop} runLabel={runLabel}
          onRun={(provider, token) => void jobs.runAll(provider, token, titleFor)} />
        <details className="ca-advanced">
          <summary>{shared.advanced}</summary>
          <Flex vertical gap={10} style={{ marginTop: 10 }}>
            <Flex gap={12} wrap align="center">
              <label>{text.unit} <Select<number> aria-label={text.unit} value={unit} onChange={setUnit} style={{ width: 110 }}
                options={UNITS[kind].map(size => ({ value: size, label: `${size}×${size}` }))} /></label>
              <label>{text.batch} <Select<number> aria-label={text.batch} value={batchSize} onChange={setBatchSize} style={{ width: 80 }}
                options={BATCH_SIZES[kind].map(size => ({ value: size, label: String(size) }))} /></label>
            </Flex>
            {kind === 'weapon' && <>
              <Checkbox checked={relative} onChange={event => setRelative(event.target.checked)}>{copy.relative}</Checkbox>
              <Typography.Text type="secondary">{copy.relativeHint}</Typography.Text>
            </>}
            <Flex gap={8} wrap align="center">
              <label>{shared.background} <AutoComplete aria-label={shared.background} value={background} onChange={setBackground} style={{ width: 160 }}
                options={BACKGROUND_COLORS.map(color => ({ value: color.names[lang], label: `${color.names[lang]} · ${color.hex}` }))} /></label>
              <span aria-hidden style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid #9a8b78', background: parsed?.hex ?? 'transparent' }} />
              <Typography.Text type={parsed ? 'secondary' : 'danger'}>{parsed ? shared.backgroundHint : shared.backgroundInvalid}</Typography.Text>
            </Flex>
            <Checkbox checked={guide} onChange={event => setGuide(event.target.checked)}>{copy.guide}</Checkbox>
            <Typography.Text type="secondary">{copy.guideHint}</Typography.Text>
          </Flex>
        </details>
      </section>
    </div>

    <div className="ca-output">
      {reference && <ReferencePreview reference={reference} label={copy.styleReference} />}
      <section className="ca-step" aria-labelledby="as-batches">
        <Typography.Title level={5} id="as-batches">{shared.batches}</Typography.Title>
        <Typography.Text>{fill(copy.total, { cells: totalCells(rows), jobs: jobs.entries.length })}</Typography.Text>
        <Flex vertical gap={8}>
          {jobs.entries.map(entry => <AssetStudioBatch key={entry.key} kind={kind} entry={entry} state={jobs.states[entry.key]} settings={settings}
            disabled={!ready || jobs.busy} onGenerate={() => void openDialog(entry)} onImport={file => void jobs.accept(entry, file)} />)}
        </Flex>
        <Typography.Text type="secondary" className="custom-actions-caption">{shared.continueNote}</Typography.Text>
        {jobs.paused && <Alert type="warning" showIcon title={fill(shared.quotaPaused, { reason: jobs.paused })} data-quota-paused />}
        {jobs.error && <Typography.Paragraph type="danger" role="alert">{jobs.error}</Typography.Paragraph>}
        <Flex gap={8} wrap>
          <Button disabled={!doneCount || building} loading={building} onClick={() => void assemble(!allDone)}>
            {allDone ? shared.assemble : fill(shared.assemblePartial, { done: doneCount, total: jobs.entries.length })}
          </Button>
          <Button disabled={jobs.busy} onClick={jobs.reset}>{shared.resetJobs}</Button>
        </Flex>
      </section>
    </div>
  </div>
}
