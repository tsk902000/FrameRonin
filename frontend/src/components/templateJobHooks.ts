import { useCallback, useEffect, useState } from 'react'
import { useAgentImageSession, type AgentImageBatch, type AgentImageDraw } from '../agentImage/context'
import { saveTemplateHistory, type TemplateHistoryEntry } from '../agentImage/templateHistory'
import type { Lang } from '../i18n/locales'
import { drawRandomDescription, loadDesign, saveDesign, type CharacterDesign } from '../lib/randomCharacter'
import type { ApiTemplate } from '../lib/templateCatalog'
import { prepareTemplateReferences, type PreparedReferences } from '../lib/templateReferences'
import { composeTemplatePrompt, type LayoutSource, type ReferencePlan, type TemplateSettings } from '../lib/templateSettings'
import { runTemplateProcessor } from '../lib/templateWorkflows'
import type { TemplateResult } from './TemplateResultList'

export interface ReferenceState {
  prepared?: PreparedReferences
  error?: string
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error)
}

/** Prepares layout references (publisher sample, local guide or none) plus the character image. Undefined while loading. */
export function useTemplateReferences(template: ApiTemplate, variant: string, source: LayoutSource, role: File | undefined, layout?: File): ReferenceState | undefined {
  const key = [template.id, variant, source, ...[role, layout].map(file => file && `${file.name}:${file.size}:${file.lastModified}`)].join('|')
  const [result, setResult] = useState<ReferenceState & { key: string }>()
  useEffect(() => {
    const controller = new AbortController()
    prepareTemplateReferences(template, variant, source, role, controller.signal, layout)
      .then(prepared => { if (!controller.signal.aborted) setResult({ key, prepared }) })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error: errorText(error) }) })
    return () => controller.abort()
  }, [key, template, variant, source, role, layout])
  return result?.key === key ? result : undefined
}

function restoredResults(restore: TemplateHistoryEntry | undefined): TemplateResult[] {
  return restore ? [{ entry: restore, status: restore.processed.length ? 'done' : 'idle', saved: 'saved' }] : []
}

export interface TemplateResultsApi {
  results: readonly TemplateResult[]
  add: (entry: TemplateHistoryEntry, processorId?: string) => void
  /** Processes a result; `partnerId` names the result whose sheet feeds image 2 of a two-sheet preset. */
  processById: (id: string, processorId: string, partnerId?: string) => void
  retrySave: (id: string) => void
}

/** Keeps the dialog's results, saves each one to template history and runs post-processing. */
export function useTemplateResults(restore: TemplateHistoryEntry | undefined): TemplateResultsApi {
  const [results, setResults] = useState<TemplateResult[]>(() => restoredResults(restore))
  const update = useCallback((id: string, change: (result: TemplateResult) => TemplateResult) => {
    setResults(list => list.map(result => result.entry.id === id ? change(result) : result))
  }, [])
  const persist = useCallback((entry: TemplateHistoryEntry) => {
    update(entry.id, result => ({ ...result, saved: 'pending' }))
    saveTemplateHistory(entry).then(
      () => update(entry.id, result => ({ ...result, saved: 'saved' })),
      () => update(entry.id, result => ({ ...result, saved: 'failed' })),
    )
  }, [update])
  const process = useCallback(async (entry: TemplateHistoryEntry, processorId: string, partner?: TemplateHistoryEntry) => {
    update(entry.id, result => ({ ...result, status: 'processing', error: undefined }))
    try {
      const sheets = partner ? [entry.original.blob, partner.original.blob] : [entry.original.blob]
      const processed = await runTemplateProcessor(processorId, sheets, entry.original.name)
      const next: TemplateHistoryEntry = { ...entry, processorId, processed }
      update(entry.id, result => ({ ...result, entry: next, status: 'done' }))
      persist(next)
    } catch (error) {
      update(entry.id, result => ({ ...result, status: 'error', error: errorText(error) }))
    }
  }, [persist, update])
  const add = useCallback((entry: TemplateHistoryEntry, processorId?: string) => {
    setResults(list => [...list, { entry, status: 'idle', saved: 'pending' }])
    persist(entry)
    if (processorId) void process(entry, processorId)
  }, [persist, process])
  const processById = useCallback((id: string, processorId: string, partnerId?: string) => {
    const found = results.find(result => result.entry.id === id)
    const partner = partnerId ? results.find(result => result.entry.id === partnerId) : undefined
    if (found) void process(found.entry, processorId, partner?.entry)
  }, [process, results])
  const retrySave = useCallback((id: string) => {
    const found = results.find(result => result.entry.id === id)
    if (found) persist(found.entry)
  }, [persist, results])
  return { results, add, processById, retrySave }
}

function timestamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
}

export interface TemplateEntryInput {
  template: ApiTemplate
  lang: Lang
  provider: TemplateHistoryEntry['provider']
  prompt: string
  description: string
  settings: TemplateSettings
  file: File
  drawIndex: number
}

/** A new history entry for one generated or imported sheet. */
export function createTemplateEntry(input: TemplateEntryInput): TemplateHistoryEntry {
  const createdAt = Date.now()
  const { template } = input
  return {
    id: crypto.randomUUID(), createdAt, templateId: template.id, title: template.title[input.lang],
    provider: input.provider, prompt: input.prompt, description: input.description, settings: input.settings,
    processorId: template.workflow?.presetId,
    original: { name: `${template.id}_${timestamp(createdAt)}_${input.drawIndex + 1}.png`, blob: input.file }, processed: [],
  }
}

export interface CharacterDesignerState {
  design: CharacterDesign
  changeDesign: (design: CharacterDesign) => void
  open: boolean
  setOpen: (open: boolean) => void
  autoFill: boolean
  setAutoFill: (value: boolean) => void
}

/** The random character designer's persisted fields plus its dialog state. */
export function useCharacterDesigner(): CharacterDesignerState {
  const [design, setDesign] = useState<CharacterDesign>(loadDesign)
  const [open, setOpen] = useState(false)
  const [autoFill, setAutoFill] = useState(false)
  const changeDesign = useCallback((next: CharacterDesign) => {
    setDesign(next)
    saveDesign(next)
  }, [])
  return { design, changeDesign, open, setOpen, autoFill, setAutoFill }
}

export interface TemplateDrawsInput {
  template: ApiTemplate
  lang: Lang
  settings: TemplateSettings
  plan: ReferencePlan
  prompt: string
  design: CharacterDesign
  onEntry: (entry: TemplateHistoryEntry, processorId?: string) => void
}

export type TemplateDraws = Pick<AgentImageBatch, 'onImage' | 'promptForDraw' | 'background'>

/**
 * Builds each draw's request (a fresh random character when enabled) and turns every generated or imported
 * sheet into a history entry. The per-draw description travels on the draw itself, so it can never leak
 * into a later round or an imported image.
 */
export function useTemplateDraws({ template, lang, settings, plan, prompt, design, onEntry }: TemplateDrawsInput): TemplateDraws {
  const { provider } = useAgentImageSession()
  const promptForDraw = settings.randomEachDraw && !template.promptOnly ? () => {
    const description = drawRandomDescription(design, lang)
    return { prompt: composeTemplatePrompt(template, settings, plan, description), description }
  } : undefined
  const onImage = async (file: File, draw?: AgentImageDraw) => {
    const entry = createTemplateEntry({
      template, lang, settings, file, drawIndex: draw?.index ?? 0,
      provider: draw?.source === 'import' ? 'import' : draw?.provider ?? provider, prompt: draw?.prompt ?? prompt,
      description: draw?.description ?? settings.description,
    })
    onEntry(entry, settings.autoProcess ? template.workflow?.presetId : undefined)
  }
  return { onImage, promptForDraw }
}
