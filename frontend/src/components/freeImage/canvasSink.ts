import { AgentImageImportError } from '../../agentImage/context'

/** Where a finished Free Image generation lands; set by the mounted canvas so jobs survive navigation. */
export interface CanvasSink {
  addGenerated: (file: File, meta: GeneratedMeta) => Promise<void>
  recordFailure: (prompt: string, detail: string) => void
}

export interface GeneratedMeta {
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
