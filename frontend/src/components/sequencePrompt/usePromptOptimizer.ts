import { useEffect, useRef, useState } from 'react'
import type { Lang } from '../../i18n/locales'
import { useAgentImageSession } from '../../agentImage/context'
import { canConnect, studioModels, studioRequest, studioSettings, useStudioCredentials, type StudioCredentials, type StudioService } from '../../lib/modelStudio'
import { expandModularPrompt, isModularPrompt } from '../../lib/sequenceModularPrompt'
import { optimizerInstruction, readOptimizedReply, type OptimizeMode, type OptimizeResult } from '../../lib/sequencePromptOptimizer'
import { OPTIMIZER_COPY, type OptimizerCopy } from './optimizerCopy'

/** Provider, model and the before-generate flag. Keys and tokens are never stored. */
export interface OptimizerRoute {
  provider: StudioService
  model: string
  beforeGenerate: boolean
}

export const OPTIMIZER_ROUTE_KEY = 'spritebook-sequence-optimizer'
const MODEL_ID = /^[a-zA-Z0-9_./:-]{1,128}$/
const PROVIDERS: readonly StudioService[] = ['ollama', 'qwen', 'grsai']
const DEFAULT_ROUTE: OptimizerRoute = { provider: 'ollama', model: studioModels.ollama, beforeGenerate: false }
const TEMPERATURE = 0.3

function loadRoute(): OptimizerRoute {
  try {
    const raw = localStorage.getItem(OPTIMIZER_ROUTE_KEY)
    if (!raw || raw.length > 1024) return DEFAULT_ROUTE
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return DEFAULT_ROUTE
    const { provider, model, beforeGenerate } = value as Record<string, unknown>
    const known = PROVIDERS.find(entry => entry === provider)
    return {
      provider: known ?? DEFAULT_ROUTE.provider,
      model: typeof model === 'string' && MODEL_ID.test(model) ? model : known ? studioModels[known] : DEFAULT_ROUTE.model,
      beforeGenerate: beforeGenerate === true,
    }
  } catch {
    return DEFAULT_ROUTE
  }
}

function saveRoute({ provider, model, beforeGenerate }: OptimizerRoute): void {
  try {
    // Only these three fields are ever written, whatever else the object carries.
    localStorage.setItem(OPTIMIZER_ROUTE_KEY, JSON.stringify({ provider, model, beforeGenerate }))
  } catch {
    // Storage can be unavailable (private mode); the route still applies for this session.
  }
}

/** Why the optimiser cannot run, or '' when the route is ready. */
export function blockedReason(credentials: StudioCredentials, route: OptimizerRoute, copy: OptimizerCopy): string {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return copy.notLocal
  if (!credentials.token.trim()) return copy.noToken
  if (!MODEL_ID.test(route.model)) return copy.noModel
  return canConnect(credentials, route.provider) ? '' : copy.noKey
}

function failureText(result: Extract<OptimizeResult, { ok: false }>, copy: OptimizerCopy): string {
  if (result.reason === 'tokens') return copy.tokens + result.missing.join(', ')
  return copy[result.reason]
}

export interface PromptOptimizerOptions {
  description: string
  setDescription: (text: string) => void
  pixel: boolean
  frames: number
  character: string
  lang: Lang
}

export interface PromptOptimizer {
  route: OptimizerRoute
  setRoute: (route: OptimizerRoute) => void
  credentials: StudioCredentials
  setCredentials: (credentials: StudioCredentials) => void
  /** Explanation shown while no text model is usable; '' when ready. */
  blocked: string
  busy: boolean
  error: string
  notice: string
  canRestore: boolean
  optimize: (mode: OptimizeMode) => void
  stop: () => void
  restore: () => void
  /** Text to generate with: optimised once when enabled, null when optimisation failed or was stopped. */
  beforeGenerate: (text: string) => Promise<string | null>
}

export function usePromptOptimizer({ description, setDescription, pixel, frames, character, lang }: PromptOptimizerOptions): PromptOptimizer {
  const { connection } = useAgentImageSession()
  const [stored, setCredentials] = useStudioCredentials()
  const credentials = stored.token.trim() ? stored : { ...stored, token: connection.token }
  const [route, setRouteState] = useState(loadRoute)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [original, setOriginal] = useState<string | null>(null)
  const active = useRef<AbortController | null>(null)
  const lastOptimized = useRef('')
  useEffect(() => () => active.current?.abort(), [])
  const copy = OPTIMIZER_COPY[lang]
  const blocked = blockedReason(credentials, route, copy)

  async function ask(text: string, mode: OptimizeMode, signal: AbortSignal): Promise<OptimizeResult> {
    const message = { role: 'user' as const, text: optimizerInstruction(text, { mode, pixel, frames, character }) }
    const response = await studioRequest('chat', credentials, {
      provider: route.provider, model: route.model, temperature: TEMPERATURE,
      ...studioSettings(credentials, route.provider), messages: [message],
    }, route.provider, signal)
    const body: unknown = await response.json()
    const reply = body && typeof body === 'object' ? (body as { text?: unknown }).text : undefined
    return readOptimizedReply(typeof reply === 'string' ? reply : '', text, mode)
  }

  async function run(text: string, mode: OptimizeMode): Promise<string | null> {
    if (active.current || blocked || !expandModularPrompt(text).trim()) return null
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await ask(text, mode, controller.signal)
      if (controller.signal.aborted) return null
      if (!result.ok) {
        setError(failureText(result, copy))
        return null
      }
      lastOptimized.current = result.text
      setOriginal(text)
      setDescription(result.text)
      setNotice(copy.done)
      return result.text
    } catch (cause) {
      if (!controller.signal.aborted) setError(copy.failed + (cause instanceof Error ? cause.message : String(cause)))
      return null
    } finally {
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return {
    route, credentials, setCredentials, blocked, busy, error, notice, canRestore: original !== null,
    setRoute: next => { setRouteState(next); saveRoute(next) },
    optimize: mode => { void run(description, mode) },
    stop: () => {
      active.current?.abort()
      active.current = null
      setBusy(false)
      setNotice(copy.stopped)
    },
    restore: () => {
      if (original === null) return
      setDescription(original)
      setOriginal(null)
      lastOptimized.current = ''
      setError('')
      setNotice(copy.restored)
    },
    beforeGenerate: async text => {
      if (!route.beforeGenerate || blocked || text === lastOptimized.current) return text
      return run(text, isModularPrompt(text) ? 'modular' : 'free')
    },
  }
}
