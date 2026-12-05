import { useAgentImageGenerator, useAgentImageJobs, useAgentImageSession, type AgentImageDraw } from '../../agentImage/context'
import type { ImageJobRequest } from '../../agentImage/jobs'
import { deliverToCanvas, reportCanvasFailure } from './canvasSink'

export interface CanvasGenerationRequest {
  title: string
  prompt: string
  references: readonly File[]
  count: number
  /** Card the results branch from, if any. */
  parent: string | null
  /** Post-processing of each returned PNG before it becomes a card (e.g. a lasso composite). */
  finish?: (png: Blob) => Promise<Blob>
}

export interface CanvasGeneration {
  /** True when a local agent is connected, so jobs can go straight to the background dock. */
  connected: boolean
  queue: (request: CanvasGenerationRequest) => Promise<string[]>
  openDialog: (request: CanvasGenerationRequest) => void
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

function asPng(blob: Blob, name: string): File {
  return blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'image/png' })
}

/** Sends Free Image requests either to the background job dock or through the generator dialog. */
export function useCanvasGeneration(): CanvasGeneration {
  const { openGenerator } = useAgentImageGenerator()
  const { runner } = useAgentImageJobs()
  const { provider, connection } = useAgentImageSession()
  const connected = LOCAL_HOSTS.includes(window.location.hostname) && !!connection.token.trim() && !!connection.agents?.[provider]

  function queue(request: CanvasGenerationRequest): Promise<string[]> {
    const jobs: ImageJobRequest[] = Array.from({ length: request.count }, (_, index) => ({
      title: request.title, prompt: request.prompt, provider, token: connection.token.trim(), references: request.references,
      draw: { index, prompt: request.prompt, source: 'agent' }, owner: 'free-image', finishImage: request.finish,
      onImage: file => deliverToCanvas(file, { parent: request.parent, prompt: request.prompt }),
      onFailure: detail => reportCanvasFailure(request.prompt, detail),
    }))
    return runner.enqueue(jobs)
  }

  function openDialog(request: CanvasGenerationRequest): void {
    const onImage = async (file: File, draw?: AgentImageDraw) => {
      const finished = request.finish ? asPng(await request.finish(file), file.name) : file
      await deliverToCanvas(finished, { parent: request.parent, prompt: draw?.prompt ?? request.prompt })
    }
    openGenerator({
      title: request.title, initialPrompt: request.prompt, referenceImages: request.references,
      batch: request.count > 1 ? { count: request.count, onImage } : undefined,
      onUseImage: onImage,
      // The canvas sink delivers after the canvas unmounts, or throws so the result stays in the dock.
      background: true,
    })
  }

  return { connected, queue, openDialog }
}
