import type { RefObject } from 'react'
import { App } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import { asFile, buildGenerationPrompt, checkCapacity, type ImageProject } from '../../lib/freeImageCanvas'
import { useCanvasGeneration, type CanvasGenerationRequest } from './useCanvasGeneration'
import { useCardText } from './useCardText'

const MAX_REFERENCE_BYTES = 20 * 1024 * 1024
const MAX_PROMPT_LENGTH = 4000

export interface CanvasRequests {
  connected: boolean
  /** Opens the generator dialog for the canvas description. */
  generate: () => void
  /** Sends the canvas description straight to the background job dock. */
  queue: () => void
  /** Queues a card action (repaint, replace), or opens the dialog when no agent is connected. */
  submitCard: (request: CanvasGenerationRequest) => Promise<void>
}

/** Builds generation requests from the canvas settings and routes them to the dialog or the job dock. */
export function useCanvasRequests(project: ImageProject, projectRef: RefObject<ImageProject>, setError: (error: string) => void): CanvasRequests {
  const { lang, t } = useLanguage()
  const ct = useCardText()
  const { message } = App.useApp()
  const generation = useCanvasGeneration()
  function request(): CanvasGenerationRequest | null {
    const { prompt, references } = buildGenerationPrompt(project)
    // References beyond the bridge's limit are listed in the reference tray notice, not sent.
    if (prompt.length > MAX_PROMPT_LENGTH) { setError(canvasText(lang, 'promptLimit')); return null }
    const files = references.map(asFile)
    if (files.reduce((bytes, file) => bytes + file.size, 0) > MAX_REFERENCE_BYTES) { setError(t('hd2dReferenceTotalLimit')); return null }
    try { checkCapacity(project.cards, project.draws) }
    catch (cause) { setError(String(cause)); return null }
    setError('')
    return { title: canvasText(lang, 'freeImageTitle'), prompt, references: files, count: project.draws, parent: project.content ?? project.styles[0] ?? null }
  }
  return {
    connected: generation.connected,
    generate: () => {
      const next = request()
      if (next) generation.openDialog(next)
    },
    queue: () => {
      const next = request()
      if (next) void generation.queue(next).then(() => message.success(ct('queued')))
    },
    submitCard: async next => {
      checkCapacity(projectRef.current.cards, next.count)
      if (!generation.connected) { generation.openDialog(next); return }
      await generation.queue(next)
      void message.success(ct('queued'))
    },
  }
}
