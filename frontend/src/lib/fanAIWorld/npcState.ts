// Runtime state of one fanAIworld NPC plus small helpers shared by the brain and executor.
import type {
  FanActionOption, FanDecision, FanKiller, FanMemory, FanMemoryKind, FanMood, FanNpcProfile, FanNpcStatus, FanPoint,
} from './types'

export const FAN_MEMORY_LIMIT = 30
export const FAN_BASE_HP = 60
export const FAN_HP_PER_LEVEL = 10

export interface FanActiveAction {
  option: FanActionOption
  startedAt: number
  /** Give up after this time (ms) if the action has not finished. */
  until: number
  /** Seconds of work left once the NPC has arrived (chopping, healing, training...). */
  workLeft: number
  arrived: boolean
  dest: FanPoint | null
  /** Temporary waypoint used to step around an obstacle. */
  detour: FanPoint | null
}

export interface FanNpcState {
  profile: FanNpcProfile
  x: number
  z: number
  vx: number
  vz: number
  moving: boolean
  animT: number
  hp: number
  maxHp: number
  level: number
  xp: number
  coins: number
  wood: number
  herbs: number
  medkits: number
  bossGear: boolean
  kills: number
  allyId: string | null
  home: FanPoint
  status: FanNpcStatus
  downUntil: number
  mood: FanMood
  action: FanActiveAction | null
  lastDecision: FanDecision | null
  memories: FanMemory[]
  bubble: { text: string; until: number } | null
  engaged: boolean
  stuck: number
  lastAttackAt: number
  lastSocialAt: number
  lastLevelAt: number
  nextThinkAt: number
  lastHitBy: FanKiller | null
  partners: Record<string, number>
  /** When this NPC last walked up to the player with an offer. */
  lastOfferAt: number
}

export function xpToNext(level: number): number {
  return 20 * level
}

export function createNpcState(profile: FanNpcProfile, at: FanPoint, now: number, rng: () => number): FanNpcState {
  return {
    profile, x: at.x, z: at.z, vx: 0, vz: 0, moving: false, animT: rng() * 2,
    hp: FAN_BASE_HP, maxHp: FAN_BASE_HP, level: 1, xp: Math.floor(rng() * 8), coins: 3 + Math.floor(rng() * 6),
    wood: 0, herbs: 0, medkits: 0, bossGear: false, kills: 0, allyId: null, home: { ...at },
    status: 'active', downUntil: 0, mood: 'calm', action: null, lastDecision: null, memories: [], bubble: null,
    engaged: false, stuck: 0, lastAttackAt: 0, lastSocialAt: now, lastLevelAt: 0,
    nextThinkAt: now + 300 + rng() * 1500, lastHitBy: null, partners: {}, lastOfferAt: -Infinity,
  }
}

export function remember(npc: FanNpcState, now: number, kind: FanMemoryKind, text: string, importance: number): void {
  const last = npc.memories[npc.memories.length - 1]
  if (last && last.text === text && now - last.t < 15_000) return
  npc.memories = [...npc.memories, { t: now, kind, text, importance }].slice(-FAN_MEMORY_LIMIT)
}

/** Memories ranked by importance and recency (the inspector's "retrieved memories"). */
export function retrieveMemories(npc: Pick<FanNpcState, 'memories'>, now: number, count = 5): FanMemory[] {
  const score = (m: FanMemory) => m.importance * 0.6 + Math.exp(-(now - m.t) / 120_000) * 0.4
  return [...npc.memories].sort((a, b) => score(b) - score(a)).slice(0, count)
}

export function say(npc: FanNpcState, text: string, now: number, ms = 2600): void {
  npc.bubble = { text: text.slice(0, 48), until: now + ms }
}

export const distance = (a: FanPoint, b: FanPoint): number => Math.hypot(a.x - b.x, a.z - b.z)
