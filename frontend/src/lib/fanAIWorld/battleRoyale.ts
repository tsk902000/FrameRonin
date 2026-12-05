// Battle-royale match state for fanAIworld: shrinking safe zone, poison, medkit
// loot (hold G), feign death and the elimination log. NPC damage is applied by the sim.
import type { FanKiller, FanPoint } from './types'

export const BR_START_RADIUS = 560
export const BR_HOLD_SECONDS = 3
export const BR_MEDKIT_HEAL = 50
export const BR_PICKUP_RANGE = 22
export const BR_PLAYER_HP = 100
const BR_INITIAL_MEDKITS = 8
const BR_MEDKIT_INTERVAL_MS = 40_000
const BR_MEDKIT_CAP = 14
/** Nobody attacks another participant in the first ten seconds: everyone spreads out first. */
export const BR_TRUCE_MS = 10_000
/** Below this share of the start radius the endgame begins: pacts dissolve and stronger rivals are hunted. */
export const BR_LATE_ZONE_SHARE = 0.35
/** Below this share the zone is tiny and NPCs go for the closest rival. */
export const BR_FINAL_ZONE_SHARE = 0.1
/**
 * [seconds since start, radius as a share of the start radius]; linear between stages.
 * The last circle holds for 30 s and then closes completely, so every match ends.
 */
export const BR_STAGES: readonly (readonly [number, number])[] = [
  [0, 1], [25, 1], [70, 0.66], [95, 0.66], [140, 0.4], [160, 0.4], [200, 0.2], [220, 0.2], [260, 0.07], [290, 0.07], [320, 0],
]
/** Seconds after the start when the zone has closed and nobody is safe any more. */
export const BR_CLOSED_AT_S = BR_STAGES[BR_STAGES.length - 1][0]

/** `from` names the eliminated NPC whose loot this is. */
export interface FanMedkit { id: string; x: number; z: number; from?: string }
export interface FanBrHold { kind: 'pickup' | 'use'; targetId: string | null; progress: number }

export interface FanBrPlayer {
  hp: number
  maxHp: number
  status: 'alive' | 'eliminated'
  feigning: boolean
  medkits: number
  hold: FanBrHold | null
  killer: FanKiller | null
}

export interface FanBattleRoyale {
  startedAt: number
  center: FanPoint
  startRadius: number
  medkits: FanMedkit[]
  medkitSeq: number
  nextMedkitAt: number
  player: FanBrPlayer
  /** `by` names the participant who landed the final blow when the killer is a rival. */
  eliminations: { t: number; name: string; killer: FanKiller; by?: string }[]
  winner: string | null
  over: boolean
}

export function zoneRadius(br: Pick<FanBattleRoyale, 'startedAt' | 'startRadius'>, now: number): number {
  const s = Math.max(0, (now - br.startedAt) / 1000)
  for (let i = 1; i < BR_STAGES.length; i++) {
    const [t1, r1] = BR_STAGES[i]
    const [t0, r0] = BR_STAGES[i - 1]
    if (s <= t1) return br.startRadius * (r0 + (r1 - r0) * ((s - t0) / Math.max(1e-6, t1 - t0)))
  }
  return br.startRadius * BR_STAGES[BR_STAGES.length - 1][1]
}

export function truceOver(br: Pick<FanBattleRoyale, 'startedAt'>, now: number): boolean {
  return now - br.startedAt >= BR_TRUCE_MS
}

/** 'late' once the zone has shrunk past BR_LATE_ZONE_SHARE, 'final' past BR_FINAL_ZONE_SHARE. */
export function zonePhase(br: Pick<FanBattleRoyale, 'startedAt' | 'startRadius'>, now: number): 'open' | 'late' | 'final' {
  const share = zoneRadius(br, now) / Math.max(1, br.startRadius)
  return share <= BR_FINAL_ZONE_SHARE ? 'final' : share <= BR_LATE_ZONE_SHARE ? 'late' : 'open'
}

/** Poison damage per second outside the zone; it grows with each stage. */
export function poisonDps(br: Pick<FanBattleRoyale, 'startedAt'>, now: number): number {
  const s = (now - br.startedAt) / 1000
  const stage = BR_STAGES.filter(([t]) => s >= t).length
  return 3 + stage * 1.5
}

/** Once the zone has closed nobody is inside, not even someone standing on the centre. */
export function insideZone(br: Pick<FanBattleRoyale, 'startedAt' | 'startRadius' | 'center'>, p: FanPoint, now: number): boolean {
  const radius = zoneRadius(br, now)
  return radius > 0 && Math.hypot(p.x - br.center.x, p.z - br.center.z) <= radius
}

export function createBattleRoyale(center: FanPoint, now: number): FanBattleRoyale {
  return {
    startedAt: now,
    center: { ...center },
    startRadius: BR_START_RADIUS,
    medkits: [],
    medkitSeq: 0,
    nextMedkitAt: now,
    player: { hp: BR_PLAYER_HP, maxHp: BR_PLAYER_HP, status: 'alive', feigning: false, medkits: 0, hold: null, killer: null },
    eliminations: [],
    winner: null,
    over: false,
  }
}

/** Drops medkits at walkable points: a first batch, then two every 40 s up to the cap. */
export function spawnMedkits(br: FanBattleRoyale, now: number, rng: () => number, isWalkable: (x: number, z: number) => boolean): void {
  if (br.over || now < br.nextMedkitAt || br.medkits.length >= BR_MEDKIT_CAP) return
  const count = br.medkitSeq === 0 ? BR_INITIAL_MEDKITS : 2
  const reach = br.medkitSeq === 0 ? br.startRadius * 0.9 : zoneRadius(br, now) * 1.1
  const added: FanMedkit[] = []
  for (let tries = 0; added.length < count && tries < count * 30; tries++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng()) * reach
    const x = br.center.x + Math.cos(a) * r
    const z = br.center.z + Math.sin(a) * r
    if (isWalkable(x, z)) added.push({ id: `kit-${br.medkitSeq + added.length + 1}`, x, z })
  }
  br.medkitSeq += Math.max(1, added.length)
  br.medkits = [...br.medkits, ...added].slice(0, BR_MEDKIT_CAP)
  br.nextMedkitAt = now + BR_MEDKIT_INTERVAL_MS
}

export interface FanBrPlayerInput {
  now: number
  dt: number
  pos: FanPoint
  holdG: boolean
  /** Damage dealt to the player by monsters this frame and who dealt it. */
  bite: { damage: number; killer: FanKiller } | null
}

export type FanBrPlayerEvent = 'picked' | 'healed' | 'instant' | 'eliminated' | null

function nearestKit(br: FanBattleRoyale, pos: FanPoint): FanMedkit | null {
  let best: FanMedkit | null = null
  let bestD = BR_PICKUP_RANGE
  for (const kit of br.medkits) {
    const d = Math.hypot(kit.x - pos.x, kit.z - pos.z)
    if (d <= bestD) { best = kit; bestD = d }
  }
  return best
}

function heal(player: FanBrPlayer): void {
  player.hp = Math.min(player.maxHp, player.hp + BR_MEDKIT_HEAL)
}

function stepHold(br: FanBattleRoyale, input: FanBrPlayerInput, inside: boolean): FanBrPlayerEvent {
  const player = br.player
  const kit = nearestKit(br, input.pos)
  if (kit && !inside) {
    br.medkits = br.medkits.filter(k => k !== kit)
    heal(player)
    player.hold = null
    return 'instant'
  }
  const kind = kit ? 'pickup' : player.medkits > 0 && player.hp < player.maxHp ? 'use' : null
  if (!kind) { player.hold = null; return null }
  const targetId = kit?.id ?? null
  const progress = player.hold && player.hold.kind === kind && player.hold.targetId === targetId ? player.hold.progress + input.dt : input.dt
  if (progress < BR_HOLD_SECONDS) { player.hold = { kind, targetId, progress }; return null }
  player.hold = null
  if (kind === 'pickup' && kit) {
    br.medkits = br.medkits.filter(k => k !== kit)
    player.medkits += 1
    return 'picked'
  }
  player.medkits -= 1
  heal(player)
  return 'healed'
}

/** Applies poison, monster bites and the hold-G loot timer to the player. */
export function stepPlayerBr(br: FanBattleRoyale, input: FanBrPlayerInput, poison: number): FanBrPlayerEvent {
  const player = br.player
  if (br.over || player.status !== 'alive') return null
  const inside = insideZone(br, input.pos, input.now)
  let damage = inside ? 0 : poison * input.dt
  let killer: FanKiller = 'poison'
  if (input.bite && !player.feigning) {
    damage += input.bite.damage
    killer = input.bite.killer
    player.hold = null
  }
  player.hp = Math.max(0, player.hp - damage)
  if (player.hp <= 0) {
    player.status = 'eliminated'
    player.killer = killer
    player.hold = null
    player.feigning = false
    return 'eliminated'
  }
  if (!input.holdG || player.feigning) { player.hold = null; return null }
  if (input.bite) return null
  return stepHold(br, input, inside)
}

/** Ends the match when one side is left; returns the winner's name once. */
export function settleWinner(br: FanBattleRoyale, aliveNpcNames: readonly string[], playerName: string): string | null {
  if (br.over) return null
  const playerAlive = br.player.status === 'alive'
  let winner: string | null = null
  if (playerAlive && aliveNpcNames.length === 0) winner = playerName
  else if (!playerAlive && aliveNpcNames.length === 1) winner = aliveNpcNames[0]
  else if (!playerAlive && aliveNpcNames.length === 0) winner = br.eliminations[br.eliminations.length - 1]?.name ?? playerName
  if (!winner) return null
  br.over = true
  br.winner = winner
  return winner
}
