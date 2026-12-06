import type { BrowserImageModel, BrowserKeys } from './browserImage'
import type { RechargeConfig, RechargeModel } from './rechargeClient'
import { createContext, useContext, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { ImageAgent } from '../api'
import type { ImageJobRunner } from './jobRunner'
import type { ImageJob, ImageJobRequest } from './jobs'
import type { TemplateHistoryEntry } from './templateHistory'

export class AgentImageImportError extends Error {}

export type UseAgentImage = (file: File) => void | boolean | Promise<void | boolean>

/** Request text for one draw, plus the description it was built from when it differs per draw. */
export interface AgentImageDrawRequest {
  prompt: string
  description?: string
}

/** Which draw of a batch produced an image, and the exact request text sent for it. */
export interface AgentImageDraw extends AgentImageDrawRequest {
  index: number
  source: 'agent' | 'browser' | 'recharge' | 'import'
  provider?: ImageAgent | BrowserImageModel | RechargeModel
}

/** How one background job of a batch delivers its image and what the dock offers afterwards. */
export type BackgroundDelivery = Pick<ImageJobRequest, 'onImage' | 'workflow' | 'templateId'>

export interface AgentImageBatch {
  count: number
  onImage: (file: File, draw?: AgentImageDraw) => Promise<void>
  /** Optional per-draw request, e.g. a new random character for every draw. */
  promptForDraw?: (index: number) => AgentImageDrawRequest
  /** Also offers region repaint; a repainted image is shown as a preview to download or stash, outside the batch. */
  repaint?: boolean
  /**
   * Runs draws at once, up to the local bridge's generation limit. `onImage` must then accept results in any
   * order (each carries its draw index); draws that fail are not repeated on the next run.
   */
  parallel?: boolean
  /**
   * Per-job delivery for "Run in background": replaces `onImage` for that job so it keeps working after the
   * dialog unmounts (e.g. saving to template history) and may add one-click processing to the dock card.
   */
  background?: (draw: AgentImageDraw) => BackgroundDelivery
}

export interface AgentImageGeneratorOptions {
  batch?: AgentImageBatch
  initialPrompt?: string
  title?: string
  geminiUrl?: string
  referenceImage?: File
  referenceImages?: readonly File[]
  onUseImage?: UseAgentImage
  /**
   * Offers "Run in background". Only set this when `onUseImage` / `batch.onImage` can still deliver after the
   * dialog closes and the calling tool unmounts (e.g. through a module-level sink), and throws when it cannot.
   */
  background?: boolean
  /** Opens the template settings layer for this template id. */
  templateId?: string
  /** Restores a saved template result into the template dialog. */
  templateRestore?: TemplateHistoryEntry
  /** Character image preset in the template dialog (e.g. the front and back views for 续战八). */
  templateRole?: File
  /** Replaces an open dialog that is not busy instead of keeping it. */
  replace?: boolean
}

export interface AgentImageConnection {
  token: string
  agents: Record<ImageAgent, boolean> | null
}

interface AgentImageLauncher {
  /** Opens the generator; returns false when another dialog stays open (busy, or `replace` not set). */
  openGenerator: (options?: AgentImageGeneratorOptions) => boolean
}

interface AgentImageSession {
  browserKeys: BrowserKeys
  setBrowserKeys: Dispatch<SetStateAction<BrowserKeys>>
  model: BrowserImageModel
  setModel: (model: BrowserImageModel) => void
  provider: ImageAgent
  setProvider: (provider: ImageAgent) => void
  connection: AgentImageConnection
  setConnection: Dispatch<SetStateAction<AgentImageConnection>>
  recharge: RechargeConfig
  setRecharge: Dispatch<SetStateAction<RechargeConfig>>
  openApiSettings: () => void
}

export const AgentImageLauncherContext = createContext<AgentImageLauncher | null>(null)
export const AgentImageSessionContext = createContext<AgentImageSession | null>(null)
export const AgentImageJobsContext = createContext<ImageJobRunner | null>(null)

/** The app-wide background job queue and its current jobs. */
export function useAgentImageJobs(): { runner: ImageJobRunner; jobs: readonly ImageJob[] } {
  const runner = useContext(AgentImageJobsContext)
  if (!runner) throw new Error('Image generation requires AgentImageProvider.')
  const jobs = useSyncExternalStore(runner.subscribe, runner.snapshot)
  return { runner, jobs }
}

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
