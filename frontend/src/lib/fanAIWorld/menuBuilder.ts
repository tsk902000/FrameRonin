// Shared plumbing for building an NPC's legal action menu: the builder state and
// the helper that appends one scored option.
import type { FanNpcState } from './npcState'
import type { FanPerception, FanWorldView } from './perception'
import type { FanActionOption, FanActionType, FanPoint, FanRisk } from './types'

const JITTER = 0.12

export interface Builder {
  view: FanWorldView
  npc: FanNpcState
  seen: FanPerception
  bias: Partial<Record<FanActionType, number>>
  rng: () => number
  out: FanActionOption[]
}

export interface OptionExtra { id?: string; target?: FanPoint | null; targetId?: string | null; label?: string; risk?: FanRisk }

export function add(b: Builder, type: FanActionType, score: number, extra: OptionExtra = {}): void {
  const label = extra.label ?? b.view.text.actions[type]
  b.out.push({
    id: extra.id ?? type, type, label, targetId: extra.targetId ?? null, target: extra.target ?? null,
    risk: extra.risk ?? 'low', score: Math.round((score + (b.bias[type] ?? 0) + b.rng() * JITTER) * 1000) / 1000,
  })
}

export const hpRatio = (npc: FanNpcState): number => npc.hp / Math.max(1, npc.maxHp)
