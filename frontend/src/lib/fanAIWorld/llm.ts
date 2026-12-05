// Optional LLM brain for fanAIworld NPCs: settings (no secrets), the batched
// decision prompt, and strict validation of replies against each legal menu.
import type { FanLang, FanRisk } from './types'

export type FanLlmProvider = 'ollama' | 'qwen' | 'grsai'

export interface FanLlmSettings {
  enabled: boolean
  /** Decide for the NPCs nearest the player on a fixed interval, in one request. */
  batch: boolean
  /** Dialogue replies come from the model instead of the rule templates. */
  dialogue: boolean
  provider: FanLlmProvider
  model: string
  temperature: number
  timeoutMs: number
  batchSize: number
  intervalMs: number
  /** Minimum time before the same NPC is asked again. */
  npcCooldownMs: number
}

export const FAN_LLM_LIMITS = {
  temperature: [0, 2], timeoutMs: [5_000, 180_000], batchSize: [1, 8], intervalMs: [5_000, 600_000], npcCooldownMs: [0, 600_000],
} as const

export const DEFAULT_LLM_SETTINGS: FanLlmSettings = {
  enabled: false, batch: true, dialogue: true, provider: 'ollama', model: 'gemma3', temperature: 0.7,
  timeoutMs: 45_000, batchSize: 4, intervalMs: 60_000, npcCooldownMs: 30_000,
}

export const FAN_MODEL_PATTERN = /^[a-zA-Z0-9_./:-]{1,128}$/
const PROVIDERS: readonly FanLlmProvider[] = ['ollama', 'qwen', 'grsai']
const MAX_REPLY = 64 * 1024
const MAX_REASON = 120
const MAX_LINE = 80

const clamp = (value: unknown, [min, max]: readonly [number, number], fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

/** Accepts anything (stored JSON, URL values) and returns valid settings. */
export function sanitizeLlmSettings(value: unknown): FanLlmSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const d = DEFAULT_LLM_SETTINGS
  const bool = (key: keyof FanLlmSettings, fallback: boolean) => (typeof v[key] === 'boolean' ? (v[key] as boolean) : fallback)
  return {
    enabled: bool('enabled', d.enabled),
    batch: bool('batch', d.batch),
    dialogue: bool('dialogue', d.dialogue),
    provider: PROVIDERS.includes(v.provider as FanLlmProvider) ? (v.provider as FanLlmProvider) : d.provider,
    model: typeof v.model === 'string' && FAN_MODEL_PATTERN.test(v.model) ? v.model : d.model,
    temperature: Math.round(clamp(v.temperature, FAN_LLM_LIMITS.temperature, d.temperature) * 100) / 100,
    timeoutMs: Math.round(clamp(v.timeoutMs, FAN_LLM_LIMITS.timeoutMs, d.timeoutMs)),
    batchSize: Math.round(clamp(v.batchSize, FAN_LLM_LIMITS.batchSize, d.batchSize)),
    intervalMs: Math.round(clamp(v.intervalMs, FAN_LLM_LIMITS.intervalMs, d.intervalMs)),
    npcCooldownMs: Math.round(clamp(v.npcCooldownMs, FAN_LLM_LIMITS.npcCooldownMs, d.npcCooldownMs)),
  }
}

/** URL parameters override stored settings: fanai_llm, fanai_provider, fanai_model, fanai_temp, fanai_timeout, fanai_batch, fanai_interval, fanai_dialogue. */
export function applyUrlOverrides(settings: FanLlmSettings, search: string): FanLlmSettings {
  const params = new URLSearchParams(search)
  const flag = (name: string) => (params.has(name) ? params.get(name) === '1' || params.get(name) === 'true' : undefined)
  const num = (name: string) => (params.has(name) ? Number(params.get(name)) : undefined)
  const next: Record<string, unknown> = { ...settings }
  const set = (key: keyof FanLlmSettings, value: unknown) => { if (value !== undefined && value !== null) next[key] = value }
  set('enabled', flag('fanai_llm'))
  set('dialogue', flag('fanai_dialogue'))
  set('provider', params.get('fanai_provider') ?? undefined)
  set('model', params.get('fanai_model') ?? undefined)
  set('temperature', num('fanai_temp'))
  set('timeoutMs', num('fanai_timeout'))
  set('batchSize', num('fanai_batch'))
  set('intervalMs', num('fanai_interval'))
  return sanitizeLlmSettings(next)
}

export interface FanLlmMenuItem { id: string; label: string; risk: FanRisk }

export interface FanLlmNpcInput {
  id: string
  name: string
  role: string
  faction: string
  level: number
  hp: string
  mood: string
  area: string
  safety: string
  carrying: { wood: number; herbs: number; coins: number; medkits: number }
  threats: string[]
  memories: string[]
  menu: FanLlmMenuItem[]
}

export interface FanLlmWorldInput { clock: string; timeOfDay: string; weather: string; battleRoyale: boolean }

const LANGUAGE: Record<FanLang, string> = { zh: 'Simplified Chinese', en: 'English', ja: 'Japanese' }

/** One request deciding for every NPC in the batch; the JSON input follows the INPUT marker. */
export function buildDecisionPrompt(npcs: readonly FanLlmNpcInput[], world: FanLlmWorldInput, lang: FanLang): string {
  return [
    'You direct the non-player characters of a small open-world sandbox game.',
    'For every NPC in INPUT.npcs, pick exactly one entry from that NPC\'s own "menu" and copy its "id" unchanged into "optionId".',
    'Only ids listed in that NPC\'s menu are valid. Do not invent actions, targets, coordinates or ids.',
    'Consider HP, mood, threats, the area and recent memories. Stay in character for the role and faction.',
    'Reply with a single JSON object and nothing else (no markdown):',
    '{"decisions":[{"npcId":"<id>","optionId":"<menu id>","reason":"<short motive>","line":"<optional short spoken line or empty>"}]}',
    `Return one decision per NPC in the same order as INPUT.npcs. Write "reason" (max ${MAX_REASON} characters) and "line" (max ${MAX_LINE} characters, may be empty) in ${LANGUAGE[lang]}.`,
    '',
    'INPUT:',
    JSON.stringify({ world, npcs }),
  ].join('\n')
}

/** Pulls the first JSON object out of a reply that may be wrapped in prose or code fences. */
export function extractJsonObject(text: string): unknown {
  if (text.length > MAX_REPLY) return null
  const unfenced = text.replace(/```(?:json)?/gi, '')
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(unfenced.slice(start, end + 1))
  } catch {
    return null
  }
}

const isControl = (char: string): boolean => {
  const code = char.charCodeAt(0)
  return code < 32 || code === 127
}

/** Strips control characters, trims and caps the length (in code points). */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const visible = Array.from(value).map(char => (isControl(char) ? ' ' : char)).join('').trim()
  return Array.from(visible).slice(0, max).join('')
}

export interface FanLlmDecision { npcId: string; optionId: string; reason: string; line: string }
export interface FanLlmProblem { npcId: string; problem: 'missing' | 'invalid-option' }
export interface FanLlmParse { decisions: FanLlmDecision[]; problems: FanLlmProblem[]; error: 'not-json' | 'no-decisions' | null }

function candidateFor(list: readonly unknown[], npc: FanLlmNpcInput, index: number): Record<string, unknown> | null {
  const objects = list.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
  const byId = objects.find(item => item.npcId === npc.id)
  if (byId) return byId
  const ordered = list[index]
  return ordered && typeof ordered === 'object' && !('npcId' in ordered) ? (ordered as Record<string, unknown>) : null
}

const allMissing = (batch: readonly FanLlmNpcInput[]): FanLlmProblem[] => batch.map(npc => ({ npcId: npc.id, problem: 'missing' }))

/**
 * Validates a batched reply. A decision counts only when its optionId is in that
 * NPC's menu; everything else is reported so the caller can fall back to the rules.
 */
export function parseDecisionReply(text: string, batch: readonly FanLlmNpcInput[]): FanLlmParse {
  const json = extractJsonObject(text)
  if (!json || typeof json !== 'object') return { decisions: [], problems: allMissing(batch), error: 'not-json' }
  const list = (json as { decisions?: unknown }).decisions
  if (!Array.isArray(list)) return { decisions: [], problems: allMissing(batch), error: 'no-decisions' }
  const decisions: FanLlmDecision[] = []
  const problems: FanLlmProblem[] = []
  batch.forEach((npc, index) => {
    const item = candidateFor(list, npc, index)
    if (!item) { problems.push({ npcId: npc.id, problem: 'missing' }); return }
    const optionId = typeof item.optionId === 'string' ? item.optionId : ''
    if (!npc.menu.some(option => option.id === optionId)) { problems.push({ npcId: npc.id, problem: 'invalid-option' }); return }
    decisions.push({ npcId: npc.id, optionId, reason: cleanText(item.reason, MAX_REASON), line: cleanText(item.line, MAX_LINE) })
  })
  return { decisions, problems, error: null }
}
