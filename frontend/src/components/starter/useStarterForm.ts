import { useState } from 'react'
import { AgentImageImportError, useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { errorText } from '../../lib/spriteCanvas'
import { compressReference, measureSample } from '../../lib/starterImage'
import {
  normalizeHex, starterPrompt, starterTemplate, validHeight, type StarterTemplate, type StarterTemplateId,
} from '../../lib/starterTemplates'
import { fill, type StarterCopy } from './copy'
import type { DrawContext, StarterDrawsState } from './useStarterDraws'

const MAX_KEPT_DRAWS = 20

/** The settings row: template, target height, backdrop, number of draws and body type. */
export interface StarterSettings {
  templateId: StarterTemplateId
  heightChoice: number | 'custom'
  customHeight: number
  background: string
  drawCount: number
  nonHumanoid: boolean
}

export interface StarterSample {
  file: File
  height: number
}

/** What the form below the settings row supplies for one generation. */
export interface StarterInputs {
  description: string
  reference?: File
  sample?: StarterSample
}

export interface StarterFormState {
  inputs: StarterInputs
  setDescription: (description: string) => void
  setReference: (reference: File | undefined) => void
  chooseSample: (file: File | undefined) => Promise<void>
  busy: boolean
  error: string
  clearError: () => void
  generate: (settings: StarterSettings) => Promise<void>
}

export function settingsHeight(settings: StarterSettings): number {
  return settings.heightChoice === 'custom' ? settings.customHeight : settings.heightChoice
}

function problemFor(copy: StarterCopy, settings: StarterSettings, inputs: StarterInputs, kept: number): string {
  const template = starterTemplate(settings.templateId)
  if (!normalizeHex(settings.background)) return copy.invalidHex
  if (template.id === 'custom-height' && (!inputs.sample || !inputs.reference)) return copy.needsSample
  if (template.reference === 'required' && !inputs.reference) return copy.needsReference
  if (template.usesHeight && !validHeight(settingsHeight(settings))) return copy.customHeightLabel
  if (kept + settings.drawCount > MAX_KEPT_DRAWS) return copy.drawLimit
  return ''
}

async function referenceFiles(template: StarterTemplate, { reference, sample }: StarterInputs): Promise<File[]> {
  if (template.id === 'custom-height') return [sample!.file, await compressReference(reference!, 500 * 1024)]
  if (!reference || template.reference === 'none') return []
  return [await compressReference(reference, template.id === 'source-height' ? 500 * 1024 : 300 * 1024)]
}

/** Holds the description and reference images, validates them and opens the agent dialog; every image becomes a draw. */
export function useStarterForm(copy: StarterCopy, draws: StarterDrawsState): StarterFormState {
  const { t } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const [inputs, setInputs] = useState<StarterInputs>({ description: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function chooseSample(file: File | undefined) {
    setError('')
    if (!file) { setInputs(current => ({ ...current, sample: undefined })); return }
    try {
      const sample = { file, height: await measureSample(file) }
      setInputs(current => ({ ...current, sample }))
    } catch { setError(copy.invalidImage) }
  }

  async function generate(settings: StarterSettings) {
    const problem = problemFor(copy, settings, inputs, draws.draws.length)
    const hex = normalizeHex(settings.background)
    setError(problem)
    if (problem || !hex) return
    setBusy(true)
    try {
      const template = starterTemplate(settings.templateId)
      const height = settingsHeight(settings)
      const files = await referenceFiles(template, inputs)
      const { description, sample } = inputs
      const context: DrawContext = { templateId: template.id, height, sampleHeight: sample?.height, description: description.trim() }
      const prompt = starterPrompt({ template, description, nonHumanoid: settings.nonHumanoid, background: hex.toUpperCase(), height, hasReference: files.length > 0, sampleHeight: sample?.height })
      const use = async (file: File) => {
        try { await draws.addDraw(file, context) } catch (cause) { throw new AgentImageImportError(fill(copy.failed, { reason: errorText(cause) })) }
      }
      const request = { title: t('starterCharacterTitle'), initialPrompt: prompt, referenceImages: files.length ? files : undefined }
      // Draws are independent and addDraw keeps arrival order, so they may run at once up to the bridge's limit.
      openGenerator(settings.drawCount > 1 ? { ...request, batch: { count: settings.drawCount, onImage: use, parallel: true } } : { ...request, onUseImage: use })
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }

  return {
    inputs, busy, error, chooseSample, generate,
    setDescription: description => setInputs(current => ({ ...current, description })),
    setReference: reference => setInputs(current => ({ ...current, reference })),
    clearError: () => setError(''),
  }
}
