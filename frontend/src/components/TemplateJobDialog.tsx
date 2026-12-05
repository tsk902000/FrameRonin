import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Divider, Flex, Spin, Typography } from 'antd'
import type { TemplateHistoryEntry } from '../agentImage/templateHistory'
import { useLanguage } from '../i18n/context'
import { findTemplate, type ApiTemplate } from '../lib/templateCatalog'
import {
  MAX_DESCRIPTION_LENGTH, composeTemplatePrompt, loadTemplateSettings, sanitizeTemplateSettings, saveTemplateSettings,
  type ReferencePlan, type TemplateSettings,
} from '../lib/templateSettings'
import AgentImageGenerator from './AgentImageGenerator'
import RandomCharacterDialog, { type DescriptionMode } from './RandomCharacterDialog'
import TemplatePublisherPreview from './TemplatePublisherPreview'
import TemplateResultList from './TemplateResultList'
import TemplateSettingsPanel from './TemplateSettingsPanel'
import {
  useCharacterDesigner, useTemplateDraws, useTemplateReferences, useTemplateResults, type ReferenceState, type TemplateDraws,
} from './templateJobHooks'
import { templateText, type TemplateText } from './templateUiText'

const EMPTY_PLAN: ReferencePlan = { layoutCount: 0, layoutKind: 'none', packed: false, hasRole: false }

interface TemplateJobDialogProps {
  templateId: string
  restore?: TemplateHistoryEntry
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
  count: number
  draws: TemplateDraws
  onBusyChange: (busy: boolean) => void
  canStartRound: boolean
  newRoundLabel: string
  jobTitle: string
  onBackground?: () => void
}

/** The batch generator for the current settings; a new round remounts it with a fresh draw counter. */
function TemplateGeneratorSection({ references, prompt, count, draws, onBusyChange, canStartRound, newRoundLabel, jobTitle, onBackground }: TemplateGeneratorSectionProps) {
  const [round, setRound] = useState(0)
  return (
    <>
      {references && <AgentImageGenerator key={`${round}|${prompt}|${references.map(f => f.name).join(',')}`}
        initialPrompt={prompt} referenceImages={references} showTitle={false} onBusyChange={onBusyChange}
        jobTitle={jobTitle} onBackground={onBackground}
        batch={{ count, onImage: draws.onImage, promptForDraw: draws.promptForDraw, repaint: true }} />}
      {canStartRound && <Button style={{ alignSelf: 'start' }} onClick={() => setRound(value => value + 1)}>{newRoundLabel}</Button>}
    </>
  )
}

function TemplateJob({ template, restore, onBusyChange, onBackground }: Omit<TemplateJobDialogProps, 'templateId'> & { template: ApiTemplate }) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const [settings, setSettings] = useState<TemplateSettings>(() => restore ? sanitizeTemplateSettings(template, restore.settings) : loadTemplateSettings(template))
  const [role, setRole] = useState<File>()
  const [busy, setBusy] = useState(false)
  const designer = useCharacterDesigner()
  const refs = useTemplateReferences(template, settings.variant, settings.layoutSource, role)
  const { results, add, processById, retrySave } = useTemplateResults(restore)
  const plan = refs?.prepared?.plan ?? EMPTY_PLAN
  const prompt = composeTemplatePrompt(template, settings, plan)
  const draws = useTemplateDraws({ template, lang, settings, plan, prompt, design: designer.design, onEntry: add })

  useEffect(() => saveTemplateSettings(template, settings), [template, settings])

  const changeBusy = useCallback((next: boolean) => {
    setBusy(next)
    onBusyChange(next)
  }, [onBusyChange])

  return (
    <Flex vertical gap={12} data-template-job={template.id}>
      {restore && <Alert type="info" showIcon title={text.restored} />}
      <TemplateSettingsPanel template={template} settings={settings} onChange={setSettings} disabled={busy}
        role={role} onRole={setRole} onOpenDesigner={() => designer.setOpen(true)} />
      {template.publisherPreview && <TemplatePublisherPreview path={template.publisherPreview} title={template.title[lang]} />}
      <ReferenceSummary refs={refs} text={text} />
      <Divider style={{ margin: '4px 0' }} />
      <TemplateGeneratorSection references={refs?.prepared?.files} prompt={prompt} count={settings.count} draws={draws}
        onBusyChange={changeBusy} canStartRound={results.length > 0 && !busy} newRoundLabel={text.newRound}
        jobTitle={template.title[lang]} onBackground={onBackground} />
      <TemplateResultList template={template} results={results} onRetrySave={retrySave} onProcess={processById} />
      <RandomCharacterDialog open={designer.open} design={designer.design} onDesignChange={designer.changeDesign}
        onApply={(value, mode) => setSettings(current => appendDescription(current, value, mode))}
        onClose={() => designer.setOpen(false)} autoFill={designer.autoFill} onAutoFillChange={designer.setAutoFill} />
    </Flex>
  )
}

/** Template layer of the image dialog: settings, layout references, generation, post-processing and history. */
export default function TemplateJobDialog({ templateId, restore, onBusyChange, onBackground }: TemplateJobDialogProps) {
  const template = findTemplate(templateId)
  if (!template) return <Alert type="error" showIcon title={`Unknown template: ${templateId}`} />
  return <TemplateJob template={template} restore={restore} onBusyChange={onBusyChange} onBackground={onBackground} />
}
