// LLM brain scheduling for fanAIworld: settings persisted without secrets, one
// batched request per interval through the local model bridge, strict menu
// validation with rule fallback, and the decision/dialogue HUD log.
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { llmNpcInput, llmWorldInput, pickBatch } from '../../lib/fanAIWorld/bridge'
import {
  applyUrlOverrides, buildDecisionPrompt, DEFAULT_LLM_SETTINGS, FAN_MODEL_PATTERN, parseDecisionReply, sanitizeLlmSettings,
  type FanLlmParse, type FanLlmSettings,
} from '../../lib/fanAIWorld/llm'
import type { FanWorldSim } from '../../lib/fanAIWorld/sim'
import type { FanLang } from '../../lib/fanAIWorld/types'
import { canConnect, studioRequest, studioSettings, type StudioCredentials } from '../../lib/modelStudio'
import type { FanWorldController } from './fanWorldController'
import type { FanUiCopy } from './fanWorldUiCopy'

const STORAGE_KEY = 'frameronin_fanaiworld_llm'
const HUD_LIMIT = 100
const TICK_MS = 500

export interface FanHudEntry { id: number; kind: 'decision' | 'fallback' | 'dialogue'; npc: string; text: string; detail: string }

function loadSettings(): FanLlmSettings {
  let stored: FanLlmSettings = DEFAULT_LLM_SETTINGS
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw && raw.length < 4096) stored = sanitizeLlmSettings(JSON.parse(raw))
  } catch {
    stored = DEFAULT_LLM_SETTINGS
  }
  return applyUrlOverrides(stored, typeof location === 'undefined' ? '' : location.search)
}

export function useFanLlmSettings(): [FanLlmSettings, (next: FanLlmSettings) => void] {
  const [settings, setSettings] = useState(loadSettings)
  const update = useCallback((next: FanLlmSettings) => {
    const clean = sanitizeLlmSettings(next)
    setSettings(clean)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    } catch {
      // Storage can be unavailable (private mode); the settings still apply for this session.
    }
  }, [])
  return [settings, update]
}

export function llmReady(settings: FanLlmSettings, credentials: StudioCredentials): boolean {
  return settings.enabled && FAN_MODEL_PATTERN.test(settings.model) && canConnect(credentials, settings.provider)
}

/** Sends one chat request through the local bridge with a timeout; returns the reply text. */
export async function askModel(settings: FanLlmSettings, credentials: StudioCredentials, messages: { role: 'user' | 'assistant'; text: string }[]): Promise<string> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), settings.timeoutMs)
  try {
    const response = await studioRequest('chat', credentials, {
      provider: settings.provider, model: settings.model, temperature: settings.temperature,
      ...studioSettings(credentials, settings.provider), messages,
    }, settings.provider, controller.signal)
    const body: unknown = await response.json()
    const text = body && typeof body === 'object' ? (body as { text?: unknown }).text : undefined
    if (typeof text !== 'string' || !text.trim()) throw new Error('The model returned no text.')
    return text
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`Timed out after ${settings.timeoutMs} ms.`)
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

export interface FanLlmState {
  pending: boolean
  lastError: string
  hud: FanHudEntry[]
  clearHud: () => void
  log: (entry: Omit<FanHudEntry, 'id'>) => void
  runNow: () => void
}

type HudLog = FanLlmState['log']

/** The newest-first decision/dialogue log shown in the AI brain tab. */
function useHudLog(): [FanHudEntry[], HudLog, () => void] {
  const [hud, setHud] = useState<FanHudEntry[]>([])
  const seq = useRef(0)
  const log = useCallback<HudLog>(entry => {
    seq.current += 1
    const id = seq.current
    setHud(list => [{ ...entry, id }, ...list].slice(0, HUD_LIMIT))
  }, [])
  const clear = useCallback(() => setHud([]), [])
  return [hud, log, clear]
}

/** Applies the validated decisions, falls back to the rule brain for every problem and logs each outcome. */
function applyReply(sim: FanWorldSim, parsed: FanLlmParse, copy: FanUiCopy, log: HudLog): void {
  const nameOf = (npcId: string) => sim.findNpc(npcId)?.profile.name ?? npcId
  for (const decision of parsed.decisions) {
    const result = sim.applyExternalDecision(decision.npcId, decision.optionId, decision.reason, decision.line, copy.fallbackInvalid)
    if (result.status !== 'skipped') log({ kind: result.status === 'applied' ? 'decision' : 'fallback', npc: nameOf(decision.npcId), text: result.option.label, detail: decision.reason })
  }
  for (const problem of parsed.problems) {
    const reason = problem.problem === 'invalid-option' ? copy.fallbackInvalid : copy.fallbackMissing
    const result = sim.applyExternalDecision(problem.npcId, '', '', '', reason)
    if (result.status !== 'skipped') log({ kind: 'fallback', npc: nameOf(problem.npcId), text: result.option.label, detail: reason })
  }
}

/** Checks every TICK_MS and runs a batch once the configured interval has passed since the last one. */
function useBatchTimer(settings: FanLlmSettings, credentials: StudioCredentials, lastBatchAt: MutableRefObject<number>, runBatch: () => Promise<void>): void {
  useEffect(() => {
    if (!settings.batch || !llmReady(settings, credentials)) return
    const timer = window.setInterval(() => {
      if (performance.now() - lastBatchAt.current >= settings.intervalMs) void runBatch()
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [settings, credentials, lastBatchAt, runBatch])
}

export function useFanWorldLlm(controller: FanWorldController, settings: FanLlmSettings, credentials: StudioCredentials, lang: FanLang, copy: FanUiCopy): FanLlmState {
  const [pending, setPending] = useState(false)
  const [lastError, setLastError] = useState('')
  const [hud, log, clearHud] = useHudLog()
  const inFlight = useRef(false)
  const lastBatchAt = useRef(-Infinity)
  const askedAt = useRef(new Map<string, number>())

  const runBatch = useCallback(async () => {
    if (inFlight.current || !controller.isRunning || !llmReady(settings, credentials)) return
    const sim = controller.sim
    const npcs = pickBatch(sim, settings.batchSize, settings.npcCooldownMs, askedAt.current)
    lastBatchAt.current = performance.now()
    if (!npcs.length) return
    const inputs = npcs.map(npc => llmNpcInput(sim, npc))
    inputs.forEach(input => askedAt.current.set(input.id, sim.now))
    inFlight.current = true
    setPending(true)
    try {
      const reply = await askModel(settings, credentials, [{ role: 'user', text: buildDecisionPrompt(inputs, llmWorldInput(sim), lang) }])
      applyReply(sim, parseDecisionReply(reply, inputs), copy, log)
      setLastError('')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setLastError(message)
      log({ kind: 'fallback', npc: '', text: copy.fallbackError, detail: message })
    } finally {
      inFlight.current = false
      setPending(false)
      controller.publish()
    }
  }, [controller, settings, credentials, lang, copy, log])

  useBatchTimer(settings, credentials, lastBatchAt, runBatch)

  return { pending, lastError, hud, log, clearHud, runNow: () => { void runBatch() } }
}
