// The legal action menu for one NPC and the rule brain's scores. The LLM brain
// may only pick an id from this menu; the rule brain picks the best score.
import { zoneRadius } from './battleRoyale'
import { fill } from './copy'
import { distance, xpToNext, type FanNpcState } from './npcState'
import type { FanPerception, FanWorldView } from './perception'
import { FAN_ROLES } from './rosterData'
import type { FanActionOption, FanActionType, FanPoint, FanRisk } from './types'

const PARTNER_COOLDOWN_MS = 60_000
const FLEE_RANGE = 90
const MAX_CARRY = 4
const JITTER = 0.12

interface Builder {
  view: FanWorldView
  npc: FanNpcState
  seen: FanPerception
  bias: Partial<Record<FanActionType, number>>
  rng: () => number
  out: FanActionOption[]
}

interface OptionExtra { id?: string; target?: FanPoint | null; targetId?: string | null; label?: string; risk?: FanRisk }

function add(b: Builder, type: FanActionType, score: number, extra: OptionExtra = {}): void {
  const label = extra.label ?? b.view.text.actions[type]
  b.out.push({
    id: extra.id ?? type, type, label, targetId: extra.targetId ?? null, target: extra.target ?? null,
    risk: extra.risk ?? 'low', score: Math.round((score + (b.bias[type] ?? 0) + b.rng() * JITTER) * 1000) / 1000,
  })
}

const hpRatio = (npc: FanNpcState): number => npc.hp / Math.max(1, npc.maxHp)

function addBasics(b: Builder): void {
  const { npc } = b
  const homeBound = npc.profile.home !== 'wild'
  add(b, 'wander', homeBound ? 0.12 : 0.28)
  add(b, 'hold', 0.12 + (homeBound ? 0.1 : 0))
  if (homeBound && !b.view.br) add(b, 'patrol', 0.3)
  if (xpToNext(npc.level) <= npc.xp) add(b, 'level_up', 1.0, { label: fill(b.view.text.actions.level_up, { n: npc.level + 1 }) })
  const ratio = hpRatio(npc)
  if (ratio < 0.75 && !b.view.br) add(b, 'rest_village', (1 - ratio) * 1.15, { target: b.view.env.town })
}

function addGathering(b: Builder): void {
  const { npc, seen, view } = b
  const t = view.text
  const diligence = npc.profile.temperament.diligence
  if (npc.wood < MAX_CARRY) {
    for (const tree of seen.trees) {
      add(b, 'gather_wood', ((MAX_CARRY - npc.wood) / MAX_CARRY) * 0.5 * (0.5 + diligence) - tree.dist / 900,
        { id: `gather_wood@${tree.key}`, target: tree, targetId: tree.key, label: fill(t.actions.gather_wood, { target: t.targets.tree }) })
    }
  }
  if (npc.wood > 0) {
    add(b, 'deliver_wood', npc.wood >= 3 ? 0.9 : (npc.wood / MAX_CARRY) * 0.5 + diligence * 0.15,
      { target: view.env.town, label: fill(t.actions.deliver_wood, { n: npc.wood }) })
  }
  const herb = seen.herbs[0]
  if (herb && npc.herbs < MAX_CARRY) {
    add(b, 'gather_herbs', ((MAX_CARRY - npc.herbs) / MAX_CARRY) * 0.35 + (hpRatio(npc) < 0.6 ? 0.15 : 0) - herb.dist / 900,
      { id: `gather_herbs@${herb.key}`, target: herb, targetId: herb.key, label: fill(t.actions.gather_herbs, { target: t.targets.herbs }) })
  }
}

function addSocial(b: Builder): void {
  const { npc, seen, view } = b
  const t = view.text
  const social = npc.profile.temperament.sociability
  const lonely = Math.min(1, (view.now - npc.lastSocialAt) / 30_000)
  for (const { npc: other, dist } of seen.npcs.slice(0, 2)) {
    const target = { x: other.x, z: other.z }
    const near = -dist / 1200
    const id = other.profile.id
    add(b, 'hail', social * 0.45 * lonely + near, { id: `hail@${id}`, target, targetId: id, label: fill(t.actions.hail, { target: other.profile.name }) })
    const fresh = view.now - (npc.partners[id] ?? -Infinity) > PARTNER_COOLDOWN_MS
    const goods = npc.wood + npc.herbs > 0 || npc.coins >= 2
    if (!view.br && fresh && goods && (npc.profile.canTrade || other.profile.canTrade)) {
      add(b, 'trade', npc.profile.temperament.greed * 0.4 + 0.2 + near, { id: `trade@${id}`, target, targetId: id, label: fill(t.actions.trade, { target: other.profile.name }) })
    }
    if (!npc.allyId && !other.allyId && social > 0.35 && fresh) {
      const threatened = seen.monsters.some(m => m.dist < 140) ? 0.15 : 0
      add(b, 'pact', social * 0.3 + threatened + near, { id: `pact@${id}`, target, targetId: id, label: fill(t.actions.pact, { target: other.profile.name }) })
    }
  }
  const ally = npc.allyId ? view.npcs.find(other => other.profile.id === npc.allyId && other.status === 'active') : undefined
  if (ally && distance(npc, ally) > 40) {
    add(b, 'follow_ally', 0.45, { id: `follow_ally@${ally.profile.id}`, target: { x: ally.x, z: ally.z }, targetId: ally.profile.id, label: fill(t.actions.follow_ally, { target: ally.profile.name }) })
  }
}

function addCombat(b: Builder): void {
  const { npc, seen, view } = b
  const t = view.text
  const ratio = hpRatio(npc)
  const bravery = npc.profile.temperament.bravery
  const threat = seen.monsters.find(m => m.dist < FLEE_RANGE)
  if (threat) add(b, 'flee', (1 - ratio) * 1.4 + (1 - bravery) * 0.35, { target: { x: threat.monster.wx, z: threat.monster.wz } })
  if (ratio <= 0.3) return
  for (const m of seen.monsters.filter(item => !item.info.boss).slice(0, 2)) {
    add(b, 'attack_monster', bravery * 0.7 * ratio + npc.level * 0.03 - m.dist / 500,
      { id: `attack_monster@${m.info.id}`, target: { x: m.monster.wx, z: m.monster.wz }, targetId: m.info.id, risk: 'medium', label: fill(t.actions.attack_monster, { target: t.targets.monster }) })
  }
  const boss = seen.monsters.find(m => m.info.boss)
  if (boss && ratio > 0.6) {
    add(b, 'attack_boss', bravery * 0.6 * ratio + npc.level * 0.06 + (npc.bossGear ? 0.1 : 0) - 0.25 - boss.dist / 500,
      { id: `attack_boss@${boss.info.id}`, target: { x: boss.monster.wx, z: boss.monster.wz }, targetId: boss.info.id, risk: 'high', label: fill(t.actions.attack_boss, { target: t.targets.boss }) })
  }
}

function addBattleRoyale(b: Builder): void {
  const { npc, seen, view } = b
  const br = view.br
  if (!br) return
  const t = view.text
  const radius = zoneRadius(br, view.now)
  const ratio = hpRatio(npc)
  if (!seen.inZone || seen.zoneCentreDist > radius * 0.85) {
    add(b, 'br_rush_center', seen.inZone ? 0.55 : 1.6 + (seen.zoneCentreDist - radius) / 400, { target: br.center, risk: seen.inZone ? 'low' : 'medium' })
  } else {
    add(b, 'br_skirt_inside', 0.3)
  }
  const kit = seen.medkits[0]
  if (kit) {
    add(b, 'br_seek_medkit', (1 - ratio) * 0.9 + (npc.medkits === 0 ? 0.3 : 0) - kit.dist / 700,
      { id: `br_seek_medkit@${kit.id}`, target: { x: kit.x, z: kit.z }, targetId: kit.id, label: fill(t.actions.br_seek_medkit, { target: t.targets.medkit }) })
  }
  if (npc.medkits > 0 && ratio < 1) add(b, 'br_use_medkit', ratio < 0.55 ? 1.3 : 0.2)
}

/** Every action this NPC may take right now, each with its rule score, best first. */
export function buildMenu(view: FanWorldView, npc: FanNpcState, seen: FanPerception, rng: () => number): FanActionOption[] {
  const bias = FAN_ROLES.find(role => role.id === npc.profile.role)?.bias ?? {}
  const b: Builder = { view, npc, seen, bias, rng, out: [] }
  addBasics(b)
  if (!view.br) addGathering(b)
  addSocial(b)
  addCombat(b)
  addBattleRoyale(b)
  return b.out.sort((x, y) => y.score - x.score)
}

/** The rule brain: the highest-scoring legal option. */
export function chooseRuleOption(menu: readonly FanActionOption[]): FanActionOption {
  return menu.reduce((best, option) => (option.score > best.score ? option : best), menu[0])
}
