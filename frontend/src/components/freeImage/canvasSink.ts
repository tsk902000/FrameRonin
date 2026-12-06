import { AgentImageImportError } from '../../agentImage/context'

/** Where a finished Free Image generation lands; set by the mounted canvas so jobs survive navigation. */
export interface CanvasSink {
  addGenerated: (file: File, meta: GeneratedMeta) => Promise<void>
  recordFailure: (prompt: string, detail: string) => void
}

export interface GeneratedMeta {
  /** Stable ID when a provider task can be recovered more than once. */
  cardId?: string
  parent: string | null
  prompt: string
}

let activeSink: CanvasSink | null = null

export function setCanvasSink(sink: CanvasSink | null): void {
  activeSink = sink
}

export async function deliverToCanvas(file: File, meta: GeneratedMeta): Promise<void> {
  if (!activeSink) throw new AgentImageImportError('Open Free Image Canvas to add this result, or download it from the job dock.')
  await activeSink.addGenerated(file, meta)
}

export function reportCanvasFailure(prompt: string, detail: string): void {
  activeSink?.recordFailure(prompt, detail)
}

const MAX_WAITING_RETURNS = 8
const waitingReturns: { file: File; meta: GeneratedMeta }[] = []

/**
 * Hands a result from another tool back to the canvas (e.g. Perfect Directions for a card sent there). While the
 * canvas is closed it waits and is added as soon as the canvas opens again.
 */
export async function returnToCanvas(file: File, meta: GeneratedMeta): Promise<void> {
  if (activeSink) {
    await activeSink.addGenerated(file, meta)
    return
  }
  if (meta.cardId && waitingReturns.some(item => item.meta.cardId === meta.cardId)) return
  if (waitingReturns.length >= MAX_WAITING_RETURNS) throw new AgentImageImportError('Too many results are waiting for Free Image Canvas.')
  waitingReturns.push({ file, meta })
}

/** Results waiting for the canvas; taking them empties the queue. */
export function takeWaitingReturns(): { file: File; meta: GeneratedMeta }[] {
  return waitingReturns.splice(0)
}
