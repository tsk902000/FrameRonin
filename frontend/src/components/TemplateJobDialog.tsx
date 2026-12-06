import ProtectedTemplateJob from './ProtectedTemplateJob'
import { protectedAccounts } from '../lib/protectedTemplate'
import TemplateBodyImport from './TemplateBodyImport'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Divider, Flex, Spin, Typography } from 'antd'
import { useAgentImageSession } from '../agentImage/context'
import type { TemplateHistoryEntry } from '../agentImage/templateHistory'
import { useLanguage } from '../i18n/context'
import { PRO_TEMPLATE_ID } from '../lib/battleContinuation'
import { findTemplate, type ApiTemplate } from '../lib/templateCatalog'
import { findProcessor } from '../lib/templateWorkflows'
import {
  IMPORTED_BODY_LIMIT, MAX_DESCRIPTION_LENGTH, composeTemplatePrompt, loadTemplateSettings, sanitizeTemplateSettings, saveTemplateSettings,
  type ReferencePlan, type TemplateSettings,
} from '../lib/templateSettings'
import AgentImageGenerator from './AgentImageGenerator'
import ContinueBattle from './ContinueBattle'
import RandomCharacterDialog, { type DescriptionMode } from './RandomCharacterDialog'
import TemplatePublisherPreview from './TemplatePublisherPreview'
import { PublisherAssetPicker } from './PublisherAssets'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import TemplateResultList from './TemplateResultList'
import TemplateSettingsPanel from './TemplateSettingsPanel'
import {
  createTemplateEntry, useCharacterDesigner, useTemplateDraws, useTemplateReferences, useTemplateResults, type ReferenceState, type TemplateDraws,
} from './templateJobHooks'
import { templateBackgroundDelivery } from './templateJobBackground'
import { templateText, type TemplateText } from './templateUiText'

const EMPTY_PLAN: ReferencePlan = { layoutCount: 0, layoutKind: 'none', packed: false, hasRole: false }

interface TemplateJobDialogProps {
  templateId: string
  restore?: TemplateHistoryEntry
  /** Character image the dialog starts with (e.g. the front and back views handed over by 续战八). */
  role?: File
  onBusyChange: (busy: boolean) => void
  /** Closes the host dialog after draws were queued in the background job dock. */
  onBackground?: () => void
}

function ReferenceThumb({ file, caption }: { file: File; caption: string }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <figure style={{ margin: 0, textAlign: 'center' }}>
      <img ref={image} alt={`${caption}: ${file.name}`} style={{ width: 72, height: 72, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.15)' }} />
      <figcaption style={{ fontSize: 11 }}>{caption}</figcaption>
    </figure>
  )
}

function ReferenceSummary({ refs, text }: { refs: ReferenceState | undefined; text: TemplateText }) {
  if (!refs) return <Flex gap={8} align="center"><Spin size="small" /><Typography.Text type="secondary">{text.layoutLoading}</Typography.Text></Flex>
  if (refs.error) return <Alert type="error" showIcon title={refs.error} />
  const prepared = refs.prepared!
  if (!prepared.files.length) return null
  return (
    <Flex vertical gap={6} aria-label={text.referenceSummary}>
      <Typography.Text type="secondary">{text.referenceSummary}</Typography.Text>
      <Flex gap={8} wrap>{prepared.files.map((file, index) => (
        <ReferenceThumb key={`${index}-${file.name}`} file={file}
          caption={prepared.plan.hasRole && index === prepared.files.length - 1 ? text.roleImage : `${text.layoutSource} ${index + 1}`} />
      ))}</Flex>
      {prepared.fallback && <Alert type="warning" showIcon title={text.layoutFallback} />}
      {prepared.plan.packed && <Typography.Text type="secondary">{text.layoutPacked}</Typography.Text>}
      {prepared.plan.layoutKind === 'publisher' && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{text.sourceNote}</Typography.Text>}
    </Flex>
  )
}

function appendDescription(current: TemplateSettings, value: string, mode: DescriptionMode): TemplateSettings {
  const joined = mode === 'append' && current.description.trim() ? `${current.description.trim()}; ${value}` : value
  return { ...current, description: joined.slice(0, MAX_DESCRIPTION_LENGTH) }
}

interface TemplateGeneratorSectionProps {
  references: readonly File[] | undefined
  prompt: string
  onPromptChange: (value: string) => void
  count: number
  draws: TemplateDraws
  onBusyChange: (busy: boolean) => void
  canStartRound: boolean
  newRoundLabel: string
  jobTitle: string
  onBackground?: () => void
}

/**
 * The batch generator for the current settings. The request text is held by the dialog, so setting changes update it
 * without remounting; only a new round or other reference images remount it with a fresh draw counter.
 */
function TemplateGeneratorSection({ references, prompt, onPromptChange, count, draws, onBusyChange, canStartRound, newRoundLabel, jobTitle, onBackground }: TemplateGeneratorSectionProps) {
  const [round, setRound] = useState(0)
  return (
    <>
      {references && <AgentImageGenerator key={`${round}|${references.map(f => f.name).join(',')}`}
        initialPrompt={prompt} prompt={prompt} onPromptChange={onPromptChange} referenceImages={references} showTitle={false}
        onBusyChange={onBusyChange} jobTitle={jobTitle} onBackground={onBackground}
        batch={{ count, onImage: draws.onImage, promptForDraw: draws.promptForDraw, background: draws.background, repaint: true }} />}
      {canStartRound && <Button style={{ alignSelf: 'start' }} onClick={() => setRound(value => value + 1)}>{newRoundLabel}</Button>}
    </>
  )
}

/** Hand edits of the request text survive setting changes; the notice offers the template text back. */
function PromptEditNotice({ edited, randomEachDraw, onReset, text }: { edited: boolean; randomEachDraw: boolean; onReset: () => void; text: TemplateText }) {
  if (!edited) return null
  return <Alert type={randomEachDraw ? 'warning' : 'info'} showIcon
    title={randomEachDraw ? text.promptIgnored : text.promptEdited}
    action={<Button size="small" onClick={onReset}>{text.promptReset}</Button>} />
}

function TemplateJob({ template, restore, role: initialRole, onBusyChange, onBackground }: Omit<TemplateJobDialogProps, 'templateId'> & { template: ApiTemplate }) {
  const { lang, t } = useLanguage()
  const text = templateText(lang)
  const { provider } = useAgentImageSession()
  const [settings, setSettings] = useState<TemplateSettings>(() => restore ? sanitizeTemplateSettings(template, restore.settings) : loadTemplateSettings(template))
  const [role, setRole] = useState<File | undefined>(initialRole)
  const [layoutFile, setLayoutFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [editedPrompt, setEditedPrompt] = useState<string | null>(null)
  const designer = useCharacterDesigner()
  const refs = useTemplateReferences(template, settings.variant, settings.layoutSource, role, layoutFile)
  const { results, add, processById, retrySave } = useTemplateResults(restore)
  const plan = refs?.prepared?.plan ?? EMPTY_PLAN
  const composed = composeTemplatePrompt(template, settings, plan)
  const prompt = editedPrompt ?? composed
  const drawHooks = useTemplateDraws({ template, lang, settings, plan, prompt, design: designer.design, onEntry: add })
  const draws = {
    ...drawHooks,
    background: templateBackgroundDelivery({
      template, lang, settings, provider, saveFailed: text.saveFailed,
      processorLabel: findProcessor(template.workflow?.presetId)?.label(lang, t) ?? '',
    }),
  }

  useEffect(() => saveTemplateSettings(template, settings), [template, settings])

  const changeBusy = (next: boolean) => {
    setBusy(next)
    onBusyChange(next)
  }

  return (
    <Flex vertical gap={12} data-template-job={template.id}>
      {restore && <Alert type="info" showIcon title={text.restored} />}
      {protectedAccounts[template.id] && <ProtectedTemplateJob key={template.id} id={template.id} settings={settings} role={role}
        disabled={busy} onBusy={changeBusy} onImage={file => add(createTemplateEntry({ template, lang,
          provider: 'publisher-template', prompt: settings.description, description: settings.description, settings, file, drawIndex: 0,
        }), settings.autoProcess ? template.workflow?.presetId : undefined)} />}
      <TemplateBodyImport body={settings.importedBody ?? ''} limit={IMPORTED_BODY_LIMIT} disabled={busy} onChange={importedBody => {
        setEditedPrompt(null)
        setSettings(current => ({ ...current, importedBody }))
      }} />
      <TemplateSettingsPanel template={template} settings={settings} onChange={next => {
        if (next.layoutSource !== settings.layoutSource || next.variant !== settings.variant) setLayoutFile(undefined)
        setSettings(next)
      }} disabled={busy} layoutFile={layoutFile} onLayoutSource={layoutSource => {
        setLayoutFile(undefined)
        setSettings(current => ({ ...current, layoutSource }))
      }}
        role={role} onRole={setRole} onOpenDesigner={() => designer.setOpen(true)} />
      {!template.promptOnly && <PublisherAssetPicker kinds={['preset']} disabled={busy} onChoose={async file => {
        const image = await decodeBoundedRaster(file, 16 * 1024 * 1024, 16 * 1024 * 1024)
        image.close()
        setLayoutFile(file)
      }} />}
      {template.publisherPreview && <TemplatePublisherPreview path={template.publisherPreview} title={template.title[lang]} />}
      <ReferenceSummary refs={refs} text={text} />
      <Divider style={{ margin: '4px 0' }} />
      <PromptEditNotice edited={editedPrompt !== null} randomEachDraw={settings.randomEachDraw && !template.promptOnly}
        onReset={() => setEditedPrompt(null)} text={text} />
      <TemplateGeneratorSection references={refs?.prepared?.files} prompt={prompt}
        onPromptChange={value => setEditedPrompt(value === composed ? null : value)} count={settings.count} draws={draws}
        onBusyChange={changeBusy} canStartRound={results.length > 0 && !busy} newRoundLabel={text.newRound}
        jobTitle={template.title[lang]} onBackground={onBackground} />
      <TemplateResultList template={template} results={results} onRetrySave={retrySave} onProcess={processById}
        extra={template.id === PRO_TEMPLATE_ID ? result => <ContinueBattle sheet={result.entry.original.blob} disabled={busy} /> : undefined} />
      <RandomCharacterDialog open={designer.open} design={designer.design} onDesignChange={designer.changeDesign}
        onApply={(value, mode) => setSettings(current => appendDescription(current, value, mode))}
        onClose={() => designer.setOpen(false)} autoFill={designer.autoFill} onAutoFillChange={designer.setAutoFill} />
    </Flex>
  )
}

/** Template layer of the image dialog: settings, layout references, generation, post-processing and history. */
export default function TemplateJobDialog({ templateId, restore, role, onBusyChange, onBackground }: TemplateJobDialogProps) {
  const template = findTemplate(templateId)
  if (!template) return <Alert type="error" showIcon title={`Unknown template: ${templateId}`} />
  return <TemplateJob template={template} restore={restore} role={role} onBusyChange={onBusyChange} onBackground={onBackground} />
}
