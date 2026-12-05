// Monster pressure on NPCs and the battle-royale player: nearby monsters chase a
// target, bite on contact, and take damage when an NPC attacks them.
import { fill } from './copy'
import type { FanExecHost } from './executor'
import { remember, say, type FanNpcState } from './npcState'
import type { FanKiller, FanMonster, FanPoint } from './types'

const CHASE_RANGE = 70
const PROVOKE_RANGE = 40
const BITE_RANGE = 16
const BITE_COOLDOWN_MS = 1300
const BITE_DAMAGE = 4
const BOSS_BITE_DAMAGE = 9
const CHASE_SPEED = 12
const BOSS_CHASE_SPEED = 9

export interface FanCombatHost extends FanExecHost {
  readonly npcs: readonly FanNpcState[]
  lastBiteAt(monster: FanMonster): number
  markBite(monster: FanMonster): void
  knockOut(npc: FanNpcState, killer: FanKiller, by?: string): void
}

export interface FanPlayerBite { damage: number; killer: FanKiller }

type Target = { kind: 'npc'; npc: FanNpcState; dist: number } | { kind: 'player'; dist: number }

function pickTarget(host: FanCombatHost, monster: FanMonster, id: string, player: FanPoint | null): Target | null {
  let best: Target | null = null
  for (const npc of host.npcs) {
    if (npc.status !== 'active') continue
    const dist = Math.hypot(monster.wx - npc.x, monster.wz - npc.z)
    const provoked = npc.action?.option.targetId === id
    if (dist > CHASE_RANGE || (!provoked && dist > PROVOKE_RANGE)) continue
    if (!best || dist < best.dist) best = { kind: 'npc', npc, dist }
  }
  if (player) {
    const dist = Math.hypot(monster.wx - player.x, monster.wz - player.z)
    if (dist <= CHASE_RANGE && (!best || dist < best.dist)) best = { kind: 'player', dist }
  }
  return best
}

function biteNpc(host: FanCombatHost, npc: FanNpcState, damage: number, killer: FanKiller): void {
  npc.hp = Math.max(0, npc.hp - damage)
  npc.lastHitBy = killer
  say(npc, '💢', host.now, 900)
  const target = killer === 'boss' ? host.text.targets.boss : host.text.targets.monster
  remember(npc, host.now, 'danger', fill(host.text.memories.bitten, { target }), 0.6)
  if (npc.hp <= 0) { host.knockOut(npc, killer); return }
  const fighting = npc.action?.option.type === 'attack_monster' || npc.action?.option.type === 'attack_boss'
  if (!fighting && npc.hp < npc.maxHp * 0.5) npc.nextThinkAt = host.now
}

/**
 * Steers monsters toward the nearest provoking NPC (or the exposed player) and
 * applies bites. Returns the bite the player took this frame, if any.
 */
export function stepMonsterPressure(host: FanCombatHost, exposedPlayer: FanPoint | null): FanPlayerBite | null {
  let playerDamage = 0
  let playerKiller: FanKiller = 'monster'
  for (const monster of host.env.monsters) {
    const info = host.monsterInfo(monster)
    const target = pickTarget(host, monster, info.id, exposedPlayer)
    if (!target) continue
    const tx = target.kind === 'npc' ? target.npc.x : exposedPlayer?.x ?? monster.wx
    const tz = target.kind === 'npc' ? target.npc.z : exposedPlayer?.z ?? monster.wz
    const d = Math.max(0.001, target.dist)
    const speed = info.boss ? BOSS_CHASE_SPEED : CHASE_SPEED
    monster.vx = ((tx - monster.wx) / d) * speed
    monster.vz = ((tz - monster.wz) / d) * speed
    monster.repathIn = Math.max(monster.repathIn, 0.5)
    if (target.dist > BITE_RANGE || host.now - host.lastBiteAt(monster) < BITE_COOLDOWN_MS) continue
    host.markBite(monster)
    const damage = info.boss ? BOSS_BITE_DAMAGE : BITE_DAMAGE
    const killer: FanKiller = info.boss ? 'boss' : 'monster'
    if (target.kind === 'npc') biteNpc(host, target.npc, damage, killer)
    else {
      playerDamage += damage
      playerKiller = killer
    }
  }
  return playerDamage > 0 ? { damage: playerDamage, killer: playerKiller } : null
}
