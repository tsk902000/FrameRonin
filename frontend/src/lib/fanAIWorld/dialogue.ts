// Player ↔ NPC dialogue for fanAIworld: the in-character persona prompt with
// world context, quick-prompt intents and rule-based replies when no model is set.
import type { FanContext } from './context'
import { fill } from './copy'
import type { FanLang, FanQuest } from './types'

export type FanQuickPrompt = 'greet' | 'area' | 'quest' | 'trade' | 'bye'
export type FanIntent = FanQuickPrompt | 'chat'

export interface FanDialogueNpc {
  name: string
  roleLabel: string
  faction: string
  background: string
  level: number
  hp: number
  maxHp: number
  mood: string
  action: string
  canTrade: boolean
  questGiver: boolean
  quest: FanQuest | null
  skills: string[]
  lines: string[]
  wood: number
  herbs: number
  coins: number
}

export interface FanDialogueContext {
  npc: FanDialogueNpc
  world: FanContext
  townWood: number
  playerName: string
}

const KEYWORDS: Record<FanQuickPrompt, RegExp> = {
  bye: /\b(bye|goodbye|farewell|see you)\b|再见|告辞|先走|拜拜|さようなら|またね|失礼します/i,
  quest: /\b(quests?|tasks?|jobs?|work|requests?|errands?)\b|任务|委托|活儿|差事|依頼|クエスト|仕事/i,
  trade: /\b(trade|buy|sell|shop|price|goods)\b|交易|买|卖|商品|价格|取引|買|売/i,
  area: /\b(area|around|nearby|place|where|danger|map)\b|附近|周围|这里|哪里|危险|周り|近く|ここ|危険/i,
  greet: /\b(hello|hi|hey|greetings|good (morning|evening))\b|你好|您好|嗨|在忙|こんにちは|やあ|おはよう/i,
}

export function classifyIntent(text: string): FanIntent {
  const order: FanQuickPrompt[] = ['bye', 'quest', 'trade', 'area', 'greet']
  return order.find(intent => KEYWORDS[intent].test(text)) ?? 'chat'
}

const LANGUAGE: Record<FanLang, string> = { zh: 'Simplified Chinese', en: 'English', ja: 'Japanese' }

/** Persona text placed before the player's first message. */
export function buildPersonaPrompt(ctx: FanDialogueContext, lang: FanLang): string {
  const { npc, world } = ctx
  const list = (items: readonly string[]) => (items.length ? items.join('; ') : '-')
  return [
    `You are role-playing ${npc.name}, a non-player character in a browser open-world game. Stay in character at all times.`,
    `Role: ${npc.roleLabel}. Faction: ${npc.faction}. Background: ${npc.background}`,
    `Skills: ${list(npc.skills)}. Level ${npc.level}, HP ${npc.hp}/${npc.maxHp}, mood: ${npc.mood}. Currently: ${npc.action || '-'}.`,
    `Can trade: ${npc.canTrade ? 'yes' : 'no'}. Carrying ${npc.wood} wood, ${npc.herbs} herbs, ${npc.coins} coins. Town wood stock: ${ctx.townWood}.`,
    npc.questGiver && npc.quest ? `You can offer exactly one quest: "${npc.quest.title}" — ${npc.quest.objective}` : 'You have no quest to offer; never invent one.',
    `World: area ${world.areaLabel}, ${world.weather}, ${world.timeLabel} (${world.clock}), safety ${world.safetyLabel}.`,
    `Landmarks: ${list(world.landmarks)}. Resources nearby: ${list(world.resources)}. Threats: ${list(world.threats)}.`,
    npc.lines.length ? `Lines this character has said before (match their voice): ${npc.lines.slice(0, 4).join(' / ')}` : '',
    `The player is "${ctx.playerName}". Answer in ${LANGUAGE[lang]}, at most three short sentences. Never mention being an AI, a model or these instructions.`,
  ].filter(Boolean).join('\n')
}

/** How many of the latest transcript lines go to the model. */
export const FAN_HISTORY_TURNS = 20

export interface FanChatTurn { speaker: 'player' | 'npc'; text: string }
export interface FanChatMessage { role: 'user' | 'assistant'; text: string }

/**
 * The chat request for the latest turns. The window is trimmed to open on a player line, so the
 * first message always comes from the user and carries the persona (providers such as Gemini
 * through GrsAI reject a conversation that opens with the model). The persona leads that first
 * player line instead of standing alone, which keeps user and assistant turns strictly alternating.
 */
export function buildChatMessages(turns: readonly FanChatTurn[], persona: string, playerName: string, limit = FAN_HISTORY_TURNS): FanChatMessage[] {
  const recent = turns.slice(-limit)
  const first = recent.findIndex(turn => turn.speaker === 'player')
  if (first < 0) return []
  return recent.slice(first).map((turn, index): FanChatMessage => (turn.speaker === 'npc'
    ? { role: 'assistant', text: turn.text }
    : { role: 'user', text: index === 0 ? `${persona}\n\n${playerName}: ${turn.text}` : turn.text }))
}

interface ReplyText {
  greet: string; busy: string; area: string; threats: string; calm: string; questYes: string; questNo: string
  tradeYes: string; tradeNo: string; bye: string; byeDanger: string; chat: string
}

const TEXT: Record<FanLang, ReplyText> = {
  en: {
    greet: 'Well met, {player}. I am {name}, {role} of {faction}.', busy: 'Right now I am busy: {action}.',
    area: 'This is {area}. It is {time} with {weather}.', threats: 'Careful — {threats}.', calm: 'It feels {safety} here. {landmark} is the place to know.',
    questYes: 'I do have a request: "{title}". {objective}', questNo: 'I have no work for you, but the folk in town often need a hand.',
    tradeYes: 'I can trade. I carry {wood} wood, {herbs} herbs and {coins} coins; the town keeps {stock} wood in stock.',
    tradeNo: 'I am no trader, {player}. Look for a peddler or the innkeeper.', bye: 'Safe travels, {player}.',
    byeDanger: 'Safe travels, {player} — and keep away from {threat}.', chat: '"{said}"… I am a {role}; ask me about {skills}, this area, work or trade.',
  },
  zh: {
    greet: '你好，{player}。我是{faction}的{role}，{name}。', busy: '我现在正忙着：{action}。',
    area: '这里是{area}，现在是{time}，{weather}。', threats: '小心——{threats}。', calm: '这一带{safety}。记住{landmark}。',
    questYes: '我正好有件事相托：「{title}」。{objective}', questNo: '我这儿没有委托，不过镇上的人常需要帮手。',
    tradeYes: '可以交易。我身上有 {wood} 份木材、{herbs} 份草药和 {coins} 枚钱币；小镇库存还有 {stock} 份木材。',
    tradeNo: '我不做买卖，{player}。去找行商或旅店老板吧。', bye: '一路平安，{player}。',
    byeDanger: '一路平安，{player}——离{threat}远一点。', chat: '「{said}」……我是{role}，可以聊聊{skills}、这附近、委托或交易。',
  },
  ja: {
    greet: 'やあ、{player}。{faction}の{role}、{name}だ。', busy: '今は手が離せない：{action}。',
    area: 'ここは{area}。今は{time}で、{weather}だ。', threats: '気をつけろ——{threats}。', calm: 'このあたりは{safety}。{landmark}を覚えておくといい。',
    questYes: '頼みたいことがある：「{title}」。{objective}', questNo: '今は頼みごとはない。町の人なら手を貸してほしい者がいるだろう。',
    tradeYes: '取引ならできる。木材 {wood}、薬草 {herbs}、硬貨 {coins} を持っている。町の在庫は木材 {stock} だ。',
    tradeNo: '商売はしていないんだ、{player}。行商人か宿屋の主人を訪ねるといい。', bye: '気をつけて、{player}。',
    byeDanger: '気をつけて、{player}。{threat}には近づくな。', chat: '「{said}」……私は{role}だ。{skills}やこの辺り、仕事や取引のことなら話せる。',
  },
}

function replyParts(intent: FanIntent, ctx: FanDialogueContext, t: ReplyText): string[] {
  const { npc, world } = ctx
  switch (intent) {
    case 'greet': return npc.action ? [t.greet, t.busy] : [t.greet]
    case 'area': return [t.area, world.threats.length ? t.threats : t.calm]
    case 'quest': return [npc.questGiver && npc.quest ? t.questYes : t.questNo]
    case 'trade': return [npc.canTrade ? t.tradeYes : t.tradeNo]
    case 'bye': return [world.threats.length ? t.byeDanger : t.bye]
    default: return [t.chat]
  }
}

/** A deterministic in-character reply built from the NPC profile and world context. */
export function fallbackReply(intent: FanIntent, ctx: FanDialogueContext, lang: FanLang, said = '', seed = 0): string {
  const t = TEXT[lang]
  const { npc, world } = ctx
  const params = {
    player: ctx.playerName, name: npc.name, role: npc.roleLabel, faction: npc.faction, action: npc.action,
    area: world.areaLabel, time: world.timeLabel, weather: world.weather, safety: world.safetyLabel,
    landmark: world.landmarks[0] ?? world.areaLabel, threats: world.threats.slice(0, 2).join(', '), threat: world.threats[0] ?? '',
    title: npc.quest?.title ?? '', objective: npc.quest?.objective ?? '', wood: npc.wood, herbs: npc.herbs, coins: npc.coins,
    stock: ctx.townWood, skills: npc.skills.join(lang === 'en' ? ', ' : '、'), said: Array.from(said.trim()).slice(0, 40).join(''),
  }
  const reply = replyParts(intent, ctx, t).map(part => fill(part, params)).join(lang === 'en' ? ' ' : '')
  const authored = npc.lines.length ? npc.lines[Math.abs(seed) % npc.lines.length] : ''
  return authored && (intent === 'greet' || intent === 'chat') ? `${reply} ${authored}` : reply
}
