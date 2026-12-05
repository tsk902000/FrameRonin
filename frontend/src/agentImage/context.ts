import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { ImageAgent } from '../api'

export class AgentImageImportError extends Error {}

export type UseAgentImage = (file: File) => void | boolean | Promise<void | boolean>

export interface AgentImageGeneratorOptions {
  batch?: { count: number; onImage: (file: File) => Promise<void> }
  initialPrompt?: string
  title?: string
  geminiUrl?: string
  referenceImage?: File
  referenceImages?: readonly File[]
  onUseImage?: UseAgentImage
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
