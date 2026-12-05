import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { ImageAgent } from '../api'
import type { TemplateHistoryEntry } from './templateHistory'

export class AgentImageImportError extends Error {}

export type UseAgentImage = (file: File) => void | boolean | Promise<void | boolean>

/** Which draw of a batch produced an image, and the exact request text sent for it. */
export interface AgentImageDraw {
  index: number
  prompt: string
  source: 'agent' | 'import'
}

export interface AgentImageBatch {
  count: number
  onImage: (file: File, draw?: AgentImageDraw) => Promise<void>
  /** Optional per-draw request text, e.g. a new random character for every draw. */
  promptForDraw?: (index: number) => string
}

export interface AgentImageGeneratorOptions {
  batch?: AgentImageBatch
  initialPrompt?: string
  title?: string
  geminiUrl?: string
  referenceImage?: File
  referenceImages?: readonly File[]
  onUseImage?: UseAgentImage
  /** Opens the template settings layer for this template id. */
  templateId?: string
  /** Restores a saved template result into the template dialog. */
  templateRestore?: TemplateHistoryEntry
}

export interface AgentImageConnection {
  token: string
  agents: Record<ImageAgent, boolean> | null
}

interface AgentImageLauncher {
  openGenerator: (options?: AgentImageGeneratorOptions) => void
}

interface AgentImageSession {
  provider: ImageAgent
  setProvider: (provider: ImageAgent) => void
  connection: AgentImageConnection
  setConnection: Dispatch<SetStateAction<AgentImageConnection>>
}

export const AgentImageLauncherContext = createContext<AgentImageLauncher | null>(null)
export const AgentImageSessionContext = createContext<AgentImageSession | null>(null)

export function useAgentImageGenerator() {
  const value = useContext(AgentImageLauncherContext)
  if (!value) throw new Error('Image generation requires AgentImageProvider.')
  return value
}

export function useAgentImageSession() {
  const value = useContext(AgentImageSessionContext)
  if (!value) throw new Error('Image generation requires AgentImageProvider.')
  return value
}
