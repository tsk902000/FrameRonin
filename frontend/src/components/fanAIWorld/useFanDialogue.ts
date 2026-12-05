// Player dialogue state for fanAIworld: start with F, quick prompts or free text,
// model replies through the local bridge and rule-based replies otherwise.
import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { dialogueContext } from '../../lib/fanAIWorld/bridge'
import { fill } from '../../lib/fanAIWorld/copy'
import {
  buildChatMessages, buildPersonaPrompt, classifyIntent, fallbackReply, type FanIntent, type FanQuickPrompt,
} from '../../lib/fanAIWorld/dialogue'
import type { FanLlmSettings } from '../../lib/fanAIWorld/llm'
import { remember, say as sayBubble } from '../../lib/fanAIWorld/npcState'
import type { FanLang } from '../../lib/fanAIWorld/types'
import type { StudioCredentials } from '../../lib/modelStudio'
import type { FanWorldController } from './fanWorldController'
import type { FanUiCopy } from './fanWorldUiCopy'
import { askModel, llmReady, type FanLlmState } from './useFanWorldLlm'

export const MAX_PLAYER_LINE = 400
const MAX_REPLY = 1200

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

type PushLine = (line: Omit<FanDialogueLine, 'id'>) => void

/** Stable handle on the transcript: the lines stay readable synchronously while a reply is built. */
interface Transcript {
  current: MutableRefObject<FanDialogueLine[]>
  seq: MutableRefObject<number>
  push: PushLine
  reset: () => void
}

function useTranscript(): [FanDialogueLine[], Transcript] {
  const [lines, setLines] = useState<FanDialogueLine[]>([])
  const seq = useRef(0)
  const current = useRef<FanDialogueLine[]>([])
  const transcript = useMemo<Transcript>(() => ({
    current,
    seq,
    push: line => {
      seq.current += 1
      current.current = [...current.current, { ...line, id: seq.current }]
      setLines(current.current)
    },
    reset: () => {
      current.current = []
      setLines([])
    },
  }), [])
  return [lines, transcript]
}

interface ReplyDeps {
  controller: FanWorldController
  settings: FanLlmSettings
  credentials: StudioCredentials
  lang: FanLang
  transcript: Transcript
  /** The NPC the player is talking with now; a late reply for anyone else is dropped. */
  active: MutableRefObject<string | null>
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  log: FanLlmState['log']
}

/** Records what the player said and answers it: through the model when enabled, by rule otherwise or on failure. */
async function replyTo(deps: ReplyDeps, npcId: string, said: string, intent: FanIntent): Promise<void> {
  const { controller, settings, credentials, lang, transcript, active } = deps
  const sim = controller.sim
  const npc = sim.findNpc(npcId)
  if (!npc) return
  const ctx = dialogueContext(sim, npc)
  remember(npc, sim.now, 'conversation', fill(sim.text.memories.player, { text: Array.from(said).slice(0, 60).join('') }), 0.55)
  transcript.push({ speaker: 'player', text: said, source: null })
  const ruleText = () => fallbackReply(intent, ctx, lang, said, transcript.seq.current)
  if (!settings.dialogue || !llmReady(settings, credentials)) {
    transcript.push({ speaker: 'npc', text: ruleText(), source: 'rule' })
    sayBubble(npc, '💬', sim.now)
    return
  }
  deps.setBusy(true)
  deps.setError('')
  try {
    const messages = buildChatMessages(transcript.current.current, buildPersonaPrompt(ctx, lang), ctx.playerName)
    const text = (await askModel(settings, credentials, messages)).trim().slice(0, MAX_REPLY)
    if (active.current !== npcId) return
    transcript.push({ speaker: 'npc', text, source: 'model' })
    deps.log({ kind: 'dialogue', npc: npc.profile.name, text, detail: said })
  } catch (e) {
    if (active.current !== npcId) return
    deps.setError(e instanceof Error ? e.message : String(e))
    transcript.push({ speaker: 'npc', text: ruleText(), source: 'rule' })
  } finally {
    deps.setBusy(false)
    sayBubble(npc, '💬', sim.now)
  }
}

export function useFanDialogue(controller: FanWorldController, settings: FanLlmSettings, credentials: StudioCredentials, lang: FanLang, copy: FanUiCopy, llm: Pick<FanLlmState, 'log'>): FanDialogueState {
  const [partnerId, setPartnerId] = useState<string | null>(null)
  const [partnerName, setPartnerName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<string | null>(null)
  const [lines, transcript] = useTranscript()
  const { log } = llm

  const reply = useCallback((npcId: string, said: string, intent: FanIntent) => replyTo(
    { controller, settings, credentials, lang, transcript, active, setBusy, setError, log }, npcId, said, intent,
  ), [controller, settings, credentials, lang, transcript, log])

  const start = useCallback((npcId: string) => {
    const npc = controller.sim.findNpc(npcId)
    if (!npc) return
    active.current = npcId
    transcript.reset()
    setError('')
    setPartnerId(npcId)
    setPartnerName(npc.profile.name)
    controller.setFocus(npcId)
    void reply(npcId, copy.promptGreet, 'greet')
  }, [controller, copy, reply, transcript])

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
