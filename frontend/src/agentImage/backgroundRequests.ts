import type { ImageAgent } from '../api'
import { AgentImageImportError, type AgentImageBatch, type AgentImageDraw, type UseAgentImage } from './context'
import type { ImageJobRequest } from './jobs'

export interface BackgroundRequestInput {
  title: string
  description: string
  provider: ImageAgent
  token: string
  references: readonly File[]
  batch?: AgentImageBatch
  completed: number
  onUseImage?: UseAgentImage
  owner?: string
  onFailure?: (message: string) => void
}

/** Turns a single image result callback into a job delivery that reports a declined import. */
function deliveryFor(onUseImage: UseAgentImage | undefined): ImageJobRequest['onImage'] {
  if (!onUseImage) return undefined
  return async (file: File) => {
    const used = await onUseImage(file)
    if (used === false) throw new AgentImageImportError('The tool did not accept this image.')
  }
}

/** One job per remaining draw; a batch keeps its per-draw prompts and delivery callback (or its per-job background delivery). */
export function buildBackgroundRequests(input: BackgroundRequestInput): ImageJobRequest[] {
  const { batch, completed } = input
  const count = batch ? Math.max(0, batch.count - completed) : 1
  const onImage = batch ? batch.onImage : deliveryFor(input.onUseImage)
  return Array.from({ length: count }, (_, offset) => {
    const index = completed + offset
    const drawRequest = batch?.promptForDraw?.(index)
    const prompt = drawRequest?.prompt ?? input.description
    const draw: AgentImageDraw = { index, prompt, description: drawRequest?.description, source: 'agent' }
    const delivery = batch?.background?.(draw)
    return {
      title: input.title, prompt, provider: input.provider, token: input.token, references: input.references,
      draw, owner: input.owner, onImage: delivery ? delivery.onImage : onImage, onFailure: input.onFailure,
      templateId: delivery?.templateId, workflow: delivery?.workflow,
    }
  })
}
