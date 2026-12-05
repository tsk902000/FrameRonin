import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Divider, Flex, Spin, Typography } from 'antd'
import { useAgentImageSession, type AgentImageDraw } from '../agentImage/context'
import type { TemplateHistoryEntry } from '../agentImage/templateHistory'
import { useLanguage } from '../i18n/context'
import { drawRandomDescription } from '../lib/randomCharacter'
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
import { createTemplateEntry, useCharacterDesigner, useTemplateReferences, useTemplateResults, type ReferenceState } from './templateJobHooks'
import { templateText, type TemplateText } from './templateUiText'

const EMPTY_PLAN: ReferencePlan = { layoutCount: 0, layoutKind: 'none', packed: false, hasRole: false }

interface TemplateJobDialogProps {
  templateId: string
  restore?: TemplateHistoryEntry
  onBusyChange: (busy: boolean) => void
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

function TemplateJob({ template, restore, onBusyChange }: Omit<TemplateJobDialogProps, 'templateId'> & { template: ApiTemplate }) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const { provider } = useAgentImageSession()
  const [settings, setSettings] = useState<TemplateSettings>(() => restore ? sanitizeTemplateSettings(template, restore.settings) : loadTemplateSettings(template))
  const [role, setRole] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const designer = useCharacterDesigner()
  const drawDescriptions = useRef(new Map<number, string>())
  const refs = useTemplateReferences(template, settings.variant, settings.layoutSource, role)
  const { results, add, process, retrySave } = useTemplateResults(restore)
  const plan = refs?.prepared?.plan ?? EMPTY_PLAN
  const prompt = composeTemplatePrompt(template, settings, plan)

  useEffect(() => saveTemplateSettings(template, settings), [template, settings])

  const changeBusy = useCallback((next: boolean) => {
    setBusy(next)
    onBusyChange(next)
  }, [onBusyChange])

  const promptForDraw = settings.randomEachDraw && !template.promptOnly ? (index: number) => {
    const description = drawRandomDescription(designer.design, lang)
    drawDescriptions.current.set(index, description)
    return composeTemplatePrompt(template, settings, plan, description)
  } : undefined

  const handleImage = async (file: File, draw?: AgentImageDraw) => {
    const entry = createTemplateEntry({
      template, lang, settings, file, drawIndex: draw?.index ?? 0,
      provider: draw?.source === 'import' ? 'import' : provider, prompt: draw?.prompt ?? prompt,
      description: (draw && drawDescriptions.current.get(draw.index)) ?? settings.description,
    })
    add(entry, settings.autoProcess ? template.workflow?.presetId : undefined)
  }

  const applyDescription = (value: string, mode: DescriptionMode) => setSettings(current => {
    const joined = mode === 'append' && current.description.trim() ? `${current.description.trim()}; ${value}` : value
    return { ...current, description: joined.slice(0, MAX_DESCRIPTION_LENGTH) }
  })

  return (
    <Flex vertical gap={12} data-template-job={template.id}>
      {restore && <Alert type="info" showIcon title={text.restored} />}
      <TemplateSettingsPanel template={template} settings={settings} onChange={setSettings} disabled={busy}
        role={role} onRole={setRole} onOpenDesigner={() => designer.setOpen(true)} />
      {template.publisherPreview && <TemplatePublisherPreview path={template.publisherPreview} title={template.title[lang]} />}
      <ReferenceSummary refs={refs} text={text} />
      <Divider style={{ margin: '4px 0' }} />
      {refs?.prepared && <AgentImageGenerator key={`${round}|${prompt}|${refs.prepared.files.map(f => f.name).join(',')}`}
        initialPrompt={prompt} referenceImages={refs.prepared.files} showTitle={false} onBusyChange={changeBusy}
        batch={{ count: settings.count, onImage: handleImage, promptForDraw }} />}
      {results.length > 0 && !busy && <Button style={{ alignSelf: 'start' }} onClick={() => setRound(value => value + 1)}>{text.newRound}</Button>}
      <TemplateResultList template={template} results={results} onRetrySave={retrySave}
        onProcess={(id, processorId) => {
          const found = results.find(result => result.entry.id === id)
          if (found) void process(found.entry, processorId)
        }} />
      <RandomCharacterDialog open={designer.open} design={designer.design} onDesignChange={designer.changeDesign} onApply={applyDescription}
        onClose={() => designer.setOpen(false)} autoFill={designer.autoFill} onAutoFillChange={designer.setAutoFill} />
    </Flex>
  )
}

/** Template layer of the image dialog: settings, layout references, generation, post-processing and history. */
export default function TemplateJobDialog({ templateId, restore, onBusyChange }: TemplateJobDialogProps) {
  const template = findTemplate(templateId)
  if (!template) return <Alert type="error" showIcon title={`Unknown template: ${templateId}`} />
  return <TemplateJob template={template} restore={restore} onBusyChange={onBusyChange} />
}
