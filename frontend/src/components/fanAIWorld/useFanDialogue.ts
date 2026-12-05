// Player dialogue state for fanAIworld: start with F, quick prompts or free text,
// model replies through the local bridge and rule-based replies otherwise.
import { useCallback, useRef, useState } from 'react'
import { dialogueContext } from '../../lib/fanAIWorld/bridge'
import { fill } from '../../lib/fanAIWorld/copy'
import { buildPersonaPrompt, classifyIntent, fallbackReply, type FanIntent, type FanQuickPrompt } from '../../lib/fanAIWorld/dialogue'
import type { FanLlmSettings } from '../../lib/fanAIWorld/llm'
import { remember, say as sayBubble } from '../../lib/fanAIWorld/npcState'
import type { FanLang } from '../../lib/fanAIWorld/types'
import type { StudioCredentials } from '../../lib/modelStudio'
import type { FanWorldController } from './fanWorldController'
import type { FanUiCopy } from './fanWorldUiCopy'
import { askModel, llmReady, type FanLlmState } from './useFanWorldLlm'

export const MAX_PLAYER_LINE = 400
const HISTORY_TURNS = 20

export interface FanDialogueLine { id: number; speaker: 'player' | 'npc'; text: string; source: 'rule' | 'model' | null }

export interface FanDialogueState {
  partnerId: string | null
  partnerName: string
  lines: FanDialogueLine[]
  busy: boolean
  error: string
  start: (npcId: string) => void
  ask: (intent: FanQuickPrompt) => void
  send: (text: string) => void
  close: () => void
}

const PROMPT_KEY: Record<FanQuickPrompt, keyof FanUiCopy> = {
  greet: 'promptGreet', area: 'promptArea', quest: 'promptQuest', trade: 'promptTrade', bye: 'promptBye',
}

export function useFanDialogue(controller: FanWorldController, settings: FanLlmSettings, credentials: StudioCredentials, lang: FanLang, copy: FanUiCopy, llm: Pick<FanLlmState, 'log'>): FanDialogueState {
  const [partnerId, setPartnerId] = useState<string | null>(null)
  const [partnerName, setPartnerName] = useState('')
  const [lines, setLines] = useState<FanDialogueLine[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const transcript = useRef<FanDialogueLine[]>([])
  const active = useRef<string | null>(null)
  const { log } = llm

  const push = useCallback((line: Omit<FanDialogueLine, 'id'>) => {
    seq.current += 1
    transcript.current = [...transcript.current, { ...line, id: seq.current }]
    setLines(transcript.current)
  }, [])

  const reply = useCallback(async (npcId: string, said: string, intent: FanIntent) => {
    const sim = controller.sim
    const npc = sim.findNpc(npcId)
    if (!npc) return
    const ctx = dialogueContext(sim, npc)
    remember(npc, sim.now, 'conversation', fill(sim.text.memories.player, { text: Array.from(said).slice(0, 60).join('') }), 0.55)
    push({ speaker: 'player', text: said, source: null })
    const ruleText = () => fallbackReply(intent, ctx, lang, said, seq.current)
    if (!settings.dialogue || !llmReady(settings, credentials)) {
      push({ speaker: 'npc', text: ruleText(), source: 'rule' })
      sayBubble(npc, '💬', sim.now)
      return
    }
    setBusy(true)
    setError('')
    try {
      const history = transcript.current.slice(-HISTORY_TURNS).map(line => ({ role: line.speaker === 'player' ? 'user' as const : 'assistant' as const, text: line.text }))
      const persona = buildPersonaPrompt(ctx, lang)
      const messages = history.map((message, index) => (index === 0 ? { ...message, text: `${persona}\n\n${ctx.playerName}: ${message.text}` } : message))
      const text = (await askModel(settings, credentials, messages)).trim().slice(0, 1200)
      if (active.current !== npcId) return
      push({ speaker: 'npc', text, source: 'model' })
      log({ kind: 'dialogue', npc: npc.profile.name, text, detail: said })
    } catch (e) {
      if (active.current !== npcId) return
      setError(e instanceof Error ? e.message : String(e))
      push({ speaker: 'npc', text: ruleText(), source: 'rule' })
    } finally {
      setBusy(false)
      sayBubble(npc, '💬', sim.now)
    }
  }, [controller, settings, credentials, lang, push, log])

  const start = useCallback((npcId: string) => {
    const npc = controller.sim.findNpc(npcId)
    if (!npc) return
    active.current = npcId
    transcript.current = []
    setLines([])
    setError('')
    setPartnerId(npcId)
    setPartnerName(npc.profile.name)
    controller.setFocus(npcId)
    void reply(npcId, copy.promptGreet, 'greet')
  }, [controller, copy, reply])

  const close = useCallback(() => {
    active.current = null
    setPartnerId(null)
    setBusy(false)
    controller.setFocus(null)
  }, [controller])

  const ask = useCallback((intent: FanQuickPrompt) => {
    if (active.current && !busy) void reply(active.current, String(copy[PROMPT_KEY[intent]]), intent)
  }, [busy, copy, reply])

  const send = useCallback((text: string) => {
    const said = text.trim().slice(0, MAX_PLAYER_LINE)
    if (active.current && said && !busy) void reply(active.current, said, classifyIntent(said))
  }, [busy, reply])

  return { partnerId, partnerName, lines, busy, error, start, ask, send, close }
}
