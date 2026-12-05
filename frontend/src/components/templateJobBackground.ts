import type { ImageAgent } from '../api'
import type { AgentImageDraw, BackgroundDelivery } from '../agentImage/context'
import type { ImageJobWorkflow } from '../agentImage/jobs'
import { saveTemplateHistory, type TemplateHistoryEntry } from '../agentImage/templateHistory'
import type { Lang } from '../i18n/locales'
import type { ApiTemplate } from '../lib/templateCatalog'
import type { TemplateSettings } from '../lib/templateSettings'
import { runTemplateProcessor } from '../lib/templateWorkflows'
import { createTemplateEntry } from './templateJobHooks'

export interface TemplateBackgroundInput {
  template: ApiTemplate
  lang: Lang
  settings: TemplateSettings
  provider: ImageAgent
  /** Name of the template's processing preset for the dock button. */
  processorLabel: string
  /** Notice shown on the card when template history could not store the processed result. */
  saveFailed: string
}

function asFile(blob: Blob, name: string): File {
  return blob instanceof File && blob.name === name ? blob : new File([blob], name, { type: blob.type || 'image/png' })
}

/**
 * Per-job delivery for background template draws. Each result is saved to template history on its own (so it no
 * longer depends on the closed dialog), and the dock card offers, or auto-runs, the template's processing preset
 * and shows its outputs and errors.
 */
export function templateBackgroundDelivery(input: TemplateBackgroundInput): (draw: AgentImageDraw) => BackgroundDelivery {
  const { template, settings } = input
  const processorId = template.workflow?.presetId
  return () => {
    let entry: TemplateHistoryEntry | undefined
    const entryFor = (file: File, draw: AgentImageDraw): TemplateHistoryEntry => {
      entry ??= createTemplateEntry({
        template, lang: input.lang, settings, file, drawIndex: draw.index, provider: input.provider,
        prompt: draw.prompt, description: draw.description ?? settings.description,
      })
      return entry
    }
    const workflow: ImageJobWorkflow | undefined = processorId ? {
      label: input.processorLabel,
      auto: settings.autoProcess,
      run: async (file, draw) => {
        const base = entryFor(file, draw)
        const processed = await runTemplateProcessor(processorId, base.original.blob, base.original.name)
        const next: TemplateHistoryEntry = { ...base, processorId, processed }
        entry = next
        const files = processed.map(asset => asFile(asset.blob, asset.name))
        try {
          await saveTemplateHistory(next)
          return { files }
        } catch {
          return { files, warning: input.saveFailed }
        }
      },
    } : undefined
    return {
      templateId: template.id,
      onImage: async (file, draw) => { await saveTemplateHistory(entryFor(file, draw)) },
      workflow,
    }
  }
}
