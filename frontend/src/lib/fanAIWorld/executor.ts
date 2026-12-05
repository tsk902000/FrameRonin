// Carries out an NPC's chosen action: walking to its target (with simple obstacle
// detours), timed work on arrival and the effects when the work completes.
import { zoneRadius } from './battleRoyale'
import { fill } from './copy'
import { insideTown } from './context'
import { distance, FAN_HP_PER_LEVEL, remember, say, xpToNext, type FanActiveAction, type FanNpcState } from './npcState'
import type { FanWorldView } from './perception'
import { FAN_PLAYER_ID, type FanActionOption, type FanActionType, type FanDecisionSource, type FanEvent, type FanMonster, type FanPoint } from './types'

export const WALK_SPEED = 26
export const RUN_SPEED = 44
const STUCK_DETOUR = 0.9
const STUCK_ABORT = 2.6
const ATTACK_RANGE = 16
const ATTACK_COOLDOWN_MS = 900
const MEDKIT_HEAL = 50
/** During a battle royale, roaming destinations stay within this share of the zone radius. */
const ZONE_MARGIN = 0.7
const RUSH_SPREAD = 60

export const ACTION_EMOJI: Record<FanActionType, string> = {
  wander: '🚶', hold: '…', patrol: '👀', gather_wood: '🪓', deliver_wood: '📦', gather_herbs: '🌿', hail: '👋',
  trade: '🤝', pact: '🤝', follow_ally: '👣', attack_monster: '⚔️', attack_boss: '🔥', flee: '😱', rest_village: '💤',
  level_up: '⭐', br_rush_center: '🏃', br_skirt_inside: '👀', br_seek_medkit: '🩹', br_use_medkit: '💊',
  br_attack_rival: '🗡️', talk_player: '💬', trade_player: '💰', move_landmark: '🧭', approach_npc: '👣', inspect_object: '🔍',
  kite: '↩️', flank: '↪️', protect_ally: '🛡️',
}
const QUIET: ReadonlySet<FanActionType> = new Set(['wander', 'hold', 'patrol', 'br_skirt_inside', 'approach_npc'])
const RUNNING: ReadonlySet<FanActionType> = new Set(['flee', 'br_rush_center', 'attack_boss', 'br_seek_medkit', 'br_attack_rival', 'protect_ally', 'kite'])
const WORK_SECONDS: Partial<Record<FanActionType, number>> = {
  gather_wood: 2.5, gather_herbs: 2, deliver_wood: 0.8, rest_village: 4, level_up: 2, hail: 1.2, trade: 1.5, pact: 1,
  br_seek_medkit: 3, br_use_medkit: 3, br_skirt_inside: 2, talk_player: 0.6, trade_player: 0.6, move_landmark: 0.5, inspect_object: 1.5,
}
const ARRIVE: Partial<Record<FanActionType, number>> = {
  hail: 22, trade: 20, pact: 20, follow_ally: 30, gather_wood: 14, gather_herbs: 12, br_seek_medkit: 10,
  talk_player: 28, trade_player: 28, approach_npc: 40, move_landmark: 30, inspect_object: 34,
}
/** Melee options that hit a monster once in range. */
const MONSTER_ATTACKS: ReadonlySet<FanActionType> = new Set(['attack_monster', 'attack_boss', 'protect_ally', 'flank'])
const KITE_DISTANCE = 70

/** Side effects the executor needs from the sim. */
export interface FanExecHost extends FanWorldView {
  rng: () => number
  findNpc(id: string): FanNpcState | null
  findMonster(id: string): FanMonster | null
  damageMonster(monster: FanMonster, amount: number, attacker: FanNpcState): void
  removeSpot(kind: 'tree' | 'herb', key: string): void
  depositWood(amount: number): number
  takeMedkit(id: string): boolean
  event(kind: FanEvent['kind'], text: string, npcIds: string[]): void
  /** Battle-royale melee: `target` null means the player. */
  damageRival(target: FanNpcState | null, amount: number, attacker: FanNpcState): void
  /** The NPC has walked up to the player and offers to talk or trade. */
  makeOffer(npc: FanNpcState, kind: 'talk' | 'trade'): void
}

export function walkablePointNear(host: Pick<FanExecHost, 'rng' | 'env'>, centre: FanPoint, minR: number, maxR: number): FanPoint | null {
  for (let i = 0; i < 16; i++) {
    const a = host.rng() * Math.PI * 2
    const r = minR + host.rng() * (maxR - minR)
    const p = { x: centre.x + Math.cos(a) * r, z: centre.z + Math.sin(a) * r }
    if (host.env.isWalkable(p.x, p.z)) return p
  }
  return null
}

function townSpot(host: FanExecHost): FanPoint {
  const t = host.env.town
  return walkablePointNear(host, t, 0, Math.min(t.halfX, t.halfZ) * 0.6) ?? { x: t.x, z: t.z }
}

function fleeSpot(host: FanExecHost, npc: FanNpcState, threat: FanPoint): FanPoint {
  const dx = npc.x - threat.x
  const dz = npc.z - threat.z
  const d = Math.hypot(dx, dz) || 1
  const away = { x: npc.x + (dx / d) * 140, z: npc.z + (dz / d) * 140 }
  return walkablePointNear(host, away, 0, 50) ?? away
}

/** How far from the zone centre a roaming NPC may aim right now, or null outside a match. */
function zoneReach(host: FanExecHost): number | null {
  return host.br ? zoneRadius(host.br, host.now) * ZONE_MARGIN : null
}

/** Moves `p` toward the zone centre until it lies within the safe reach (direction kept). */
function pullIntoZone(host: FanExecHost, p: FanPoint): FanPoint {
  const reach = zoneReach(host)
  const centre = host.br?.center
  if (reach === null || !centre) return p
  const d = distance(p, centre)
  if (d <= reach) return p
  const k = reach / d
  return { x: centre.x + (p.x - centre.x) * k, z: centre.z + (p.z - centre.z) * k }
}

/** Keeps a roaming point that is already safe; otherwise picks a walkable one inside the zone. */
function roamInZone(host: FanExecHost, p: FanPoint | null): FanPoint | null {
  const reach = zoneReach(host)
  const centre = host.br?.center
  if (reach === null || !centre || (p && distance(p, centre) <= reach)) return p
  return walkablePointNear(host, centre, 0, reach) ?? { ...centre }
}

/** A walkable point KITE_DISTANCE away from the monster, on the NPC's side. */
function kiteSpot(host: FanExecHost, npc: FanNpcState, threat: FanPoint): FanPoint {
  const dx = npc.x - threat.x
  const dz = npc.z - threat.z
  const d = Math.hypot(dx, dz) || 1
  const spot = { x: threat.x + (dx / d) * KITE_DISTANCE, z: threat.z + (dz / d) * KITE_DISTANCE }
  return walkablePointNear(host, spot, 0, 20) ?? spot
}

function skirtSpot(host: FanExecHost, npc: FanNpcState): FanPoint | null {
  const br = host.br
  if (!br) return null
  const r = zoneRadius(br, host.now) * ZONE_MARGIN
  const d = distance(npc, br.center) || 1
  return { x: br.center.x + ((npc.x - br.center.x) / d) * r, z: br.center.z + ((npc.z - br.center.z) / d) * r }
}

function rushSpot(host: FanExecHost): FanPoint | null {
  const br = host.br
  if (!br) return null
  return walkablePointNear(host, br.center, 0, Math.min(RUSH_SPREAD, zoneRadius(br, host.now) * ZONE_MARGIN)) ?? { ...br.center }
}

function initialDest(host: FanExecHost, npc: FanNpcState, option: FanActionOption): FanPoint | null {
  const wild = npc.profile.home === 'wild'
  switch (option.type) {
    case 'wander': return roamInZone(host, walkablePointNear(host, wild ? npc : npc.home, 20, wild ? 110 : 60))
    case 'patrol': return roamInZone(host, walkablePointNear(host, npc.home, 10, 70))
    case 'deliver_wood': case 'rest_village': return townSpot(host)
    case 'flee': return option.target ? pullIntoZone(host, fleeSpot(host, npc, option.target)) : null
    case 'br_rush_center': return rushSpot(host)
    case 'br_skirt_inside': return skirtSpot(host, npc)
    case 'kite': return option.target ? pullIntoZone(host, kiteSpot(host, npc, option.target)) : null
    case 'move_landmark': case 'inspect_object':
      return option.target ? walkablePointNear(host, option.target, 10, 40) ?? option.target : null
    case 'hold': case 'level_up': case 'br_use_medkit': return null
    default: return option.target
  }
}

function deadline(type: FanActionType, now: number, work: number): number {
  if (type === 'deliver_wood' || type === 'rest_village') return now + 45_000
  if (type === 'follow_ally') return now + 8_000
  if (type === 'hold') return now + work * 1000 + 100
  return now + 18_000 + work * 1000
}

/** Starts `option` and records why it was chosen. */
export function startAction(host: FanExecHost, npc: FanNpcState, option: FanActionOption, source: FanDecisionSource, reason: string, line: string): void {
  const work = option.type === 'hold' ? 3 + host.rng() * 3 : WORK_SECONDS[option.type] ?? 0
  const dest = initialDest(host, npc, option)
  npc.action = { option, startedAt: host.now, until: deadline(option.type, host.now, work), workLeft: work, arrived: dest === null, dest, detour: null }
  npc.stuck = 0
  npc.lastDecision = { t: host.now, source, optionId: option.id, label: option.label, reason, line }
  if (line) say(npc, line, host.now, 4200)
  else if (!QUIET.has(option.type)) say(npc, ACTION_EMOJI[option.type], host.now)
  if (!QUIET.has(option.type)) remember(npc, host.now, 'decision', fill(host.text.memories.decided, { label: option.label }), 0.3)
}

function finish(host: FanExecHost, npc: FanNpcState): void {
  npc.action = null
  npc.moving = false
  npc.nextThinkAt = host.now + 200 + host.rng() * 500
}

function tryStep(host: FanExecHost, npc: FanNpcState, nx: number, nz: number): boolean {
  const walkable = (x: number, z: number) => host.env.isWalkable(x, z)
  if (walkable(nx, nz)) { npc.x = nx; npc.z = nz; return true }
  if (walkable(nx, npc.z)) { npc.x = nx; return true }
  if (walkable(npc.x, nz)) { npc.z = nz; return true }
  return false
}

/** Moves one step toward the destination; returns false when the NPC gave up. */
function walk(host: FanExecHost, npc: FanNpcState, action: FanActiveAction, dt: number): boolean {
  const goal = action.detour ?? action.dest
  if (!goal) return true
  const dx = goal.x - npc.x
  const dz = goal.z - npc.z
  const d = Math.hypot(dx, dz)
  if (action.detour && d < 8) { action.detour = null; return true }
  const step = Math.min(d, (RUNNING.has(action.option.type) ? RUN_SPEED : WALK_SPEED) * dt)
  const ox = npc.x
  const oz = npc.z
  const moved = d > 0.01 && tryStep(host, npc, npc.x + (dx / d) * step, npc.z + (dz / d) * step)
  npc.vx = dt > 0 ? (npc.x - ox) / dt : 0
  npc.vz = dt > 0 ? (npc.z - oz) / dt : 0
  npc.moving = moved && step > 0.01
  npc.stuck = moved ? Math.max(0, npc.stuck - dt) : npc.stuck + dt
  if (npc.stuck > STUCK_ABORT) return false
  if (npc.stuck > STUCK_DETOUR && !action.detour) {
    const side = host.rng() < 0.5 ? 1 : -1
    const n = d || 1
    action.detour = walkablePointNear(host, { x: npc.x - (dz / n) * 50 * side, z: npc.z + (dx / n) * 50 * side }, 0, 24)
  }
  return true
}

/** Where a battle-royale rival is now, or null when it can no longer be attacked. */
function rivalPosition(host: FanExecHost, targetId: string): FanPoint | null {
  const br = host.br
  if (!br || br.over) return null
  if (targetId === FAN_PLAYER_ID) return br.player.status === 'alive' && !br.player.feigning ? { ...host.env.player } : null
  const other = host.findNpc(targetId)
  return other && other.status === 'active' ? { x: other.x, z: other.z } : null
}

function trackTarget(host: FanExecHost, action: FanActiveAction): boolean {
  const { type, targetId } = action.option
  if (!targetId) return true
  if (type === 'hail' || type === 'trade' || type === 'pact' || type === 'follow_ally' || type === 'approach_npc') {
    const other = host.findNpc(targetId)
    if (!other || other.status !== 'active') return false
    action.dest = { x: other.x, z: other.z }
  } else if (type === 'attack_monster' || type === 'attack_boss' || type === 'protect_ally') {
    const monster = host.findMonster(targetId)
    if (!monster) return false
    action.dest = { x: monster.wx, z: monster.wz }
  } else if (type === 'flank' || type === 'kite') {
    return !!host.findMonster(targetId)
  } else if (type === 'talk_player' || type === 'trade_player') {
    if (host.br) return false
    action.dest = { ...host.env.player }
  } else if (type === 'br_attack_rival') {
    const at = rivalPosition(host, targetId)
    if (!at) return false
    action.dest = at
  }
  return true
}

function hasArrived(host: FanExecHost, npc: FanNpcState, action: FanActiveAction): boolean {
  if (!action.dest) return true
  const type = action.option.type
  const toTown = type === 'deliver_wood' || type === 'rest_village' || (type === 'move_landmark' && action.option.targetId === 'town')
  if (toTown && insideTown(host.env, npc, 0)) return true
  return distance(npc, action.dest) <= (ARRIVE[type] ?? 10)
}

function strike(host: FanExecHost, npc: FanNpcState, action: FanActiveAction): void {
  const id = action.option.targetId ?? ''
  const monster = host.findMonster(id)
  if (!monster) { finish(host, npc); return }
  if (Math.hypot(monster.wx - npc.x, monster.wz - npc.z) > ATTACK_RANGE) {
    action.dest = { x: monster.wx, z: monster.wz }
    action.arrived = false
    return
  }
  if (host.now - npc.lastAttackAt < ATTACK_COOLDOWN_MS) return
  npc.lastAttackAt = host.now
  host.damageMonster(monster, 5 + npc.level * 2 + (npc.bossGear ? 6 : 0), npc)
  if (!host.findMonster(id)) finish(host, npc)
}

/** Battle-royale melee on another NPC or the player. */
function strikeRival(host: FanExecHost, npc: FanNpcState, action: FanActiveAction): void {
  const id = action.option.targetId ?? ''
  const at = rivalPosition(host, id)
  if (!at) { finish(host, npc); return }
  if (distance(npc, at) > ATTACK_RANGE) { action.dest = at; action.arrived = false; return }
  if (host.now - npc.lastAttackAt < ATTACK_COOLDOWN_MS) return
  npc.lastAttackAt = host.now
  host.damageRival(id === FAN_PLAYER_ID ? null : host.findNpc(id), 6 + npc.level * 2 + (npc.bossGear ? 4 : 0), npc)
  if (!rivalPosition(host, id)) finish(host, npc)
}

/** Advances the current action by `dt` seconds. */
export function stepAction(host: FanExecHost, npc: FanNpcState, dt: number): void {
  const action = npc.action
  if (!action) return
  if (host.now > action.until || !trackTarget(host, action)) { finish(host, npc); return }
  if (!action.arrived) {
    if (!walk(host, npc, action, dt)) { finish(host, npc); return }
    action.arrived = hasArrived(host, npc, action)
    if (!action.arrived) return
  }
  npc.moving = false
  const type = action.option.type
  if (MONSTER_ATTACKS.has(type)) { strike(host, npc, action); return }
  if (type === 'br_attack_rival') { strikeRival(host, npc, action); return }
  if (type === 'follow_ally') return
  action.workLeft -= dt
  if (action.workLeft > 0) return
  // Finish first, so completing may start a follow-up action (waiting for the player after an offer).
  finish(host, npc)
  complete(host, npc, action.option)
}

/** Goods for coins in whichever direction the two packs allow. */
export function swapGoods(a: FanNpcState, b: FanNpcState): void {
  const sell = (from: FanNpcState, to: FanNpcState): boolean => {
    if (to.coins < 2) return false
    if (from.wood > 0) { from.wood--; to.wood++ } else if (from.herbs > 0) { from.herbs--; to.herbs++ } else return false
    from.coins += 2
    to.coins -= 2
    return true
  }
  if (!sell(a, b)) sell(b, a)
}

function completeSocial(host: FanExecHost, npc: FanNpcState, option: FanActionOption): void {
  const other = option.targetId ? host.findNpc(option.targetId) : null
  if (!other) return
  const t = host.text
  const now = host.now
  const pair = [npc.profile.id, other.profile.id]
  npc.lastSocialAt = now
  other.lastSocialAt = now
  npc.partners = { ...npc.partners, [other.profile.id]: now }
  other.partners = { ...other.partners, [npc.profile.id]: now }
  say(other, option.type === 'hail' ? '👋' : '🤝', now)
  const both = (kind: 'conversation' | 'trade' | 'experience', template: string, importance: number) => {
    remember(npc, now, kind, fill(template, { name: other.profile.name }), importance)
    remember(other, now, kind, fill(template, { name: npc.profile.name }), importance)
  }
  if (option.type === 'hail') both('conversation', t.memories.talked, 0.35)
  else if (option.type === 'trade') {
    swapGoods(npc, other)
    npc.xp += 4
    other.xp += 4
    both('trade', t.memories.traded, 0.5)
    host.event('trade', fill(t.events.trade, { a: npc.profile.name, b: other.profile.name }), pair)
  } else if (option.type === 'pact' && !npc.allyId && !other.allyId) {
    npc.allyId = other.profile.id
    other.allyId = npc.profile.id
    both('experience', t.memories.pact, 0.7)
    host.event('pact', fill(t.events.pact, { a: npc.profile.name, b: other.profile.name }), pair)
  }
}

function completeLevel(host: FanExecHost, npc: FanNpcState): void {
  const need = xpToNext(npc.level)
  if (npc.xp < need) return
  npc.xp -= need
  npc.level += 1
  npc.maxHp += FAN_HP_PER_LEVEL
  npc.hp = npc.maxHp
  npc.lastLevelAt = host.now
  say(npc, `⭐ Lv.${npc.level}`, host.now, 3200)
  remember(npc, host.now, 'experience', fill(host.text.memories.leveled, { n: npc.level }), 0.8)
  host.event('level', fill(host.text.events.level, { name: npc.profile.name, n: npc.level }), [npc.profile.id])
}

function completeDelivery(host: FanExecHost, npc: FanNpcState): void {
  if (npc.wood <= 0) return
  const amount = npc.wood
  const stock = host.depositWood(amount)
  npc.coins += amount * 2
  npc.xp += amount * 3
  npc.wood = 0
  remember(npc, host.now, 'experience', host.text.memories.delivered, 0.4)
  host.event('deliver', fill(host.text.events.deliver, { name: npc.profile.name, n: amount, stock }), [npc.profile.id])
}

function complete(host: FanExecHost, npc: FanNpcState, option: FanActionOption): void {
  const t = host.text
  const now = host.now
  switch (option.type) {
    case 'gather_wood':
      npc.wood += 1
      npc.xp += 2
      if (option.targetId) host.removeSpot('tree', option.targetId)
      remember(npc, now, 'experience', t.memories.chopped, 0.2)
      return
    case 'gather_herbs':
      npc.herbs += 1
      npc.xp += 2
      if (option.targetId) host.removeSpot('herb', option.targetId)
      remember(npc, now, 'experience', t.memories.herbs, 0.2)
      return
    case 'deliver_wood': completeDelivery(host, npc); return
    case 'rest_village':
      npc.hp = npc.maxHp
      remember(npc, now, 'experience', t.memories.healed, 0.3)
      return
    case 'level_up': completeLevel(host, npc); return
    case 'hail': case 'trade': case 'pact': completeSocial(host, npc, option); return
    case 'br_seek_medkit':
      if (option.targetId && host.takeMedkit(option.targetId)) npc.medkits += 1
      return
    case 'br_use_medkit':
      if (npc.medkits <= 0) return
      npc.medkits -= 1
      npc.hp = Math.min(npc.maxHp, npc.hp + MEDKIT_HEAL)
      say(npc, '💊', now)
      return
    case 'talk_player': case 'trade_player': host.makeOffer(npc, option.type === 'talk_player' ? 'talk' : 'trade'); return
    case 'move_landmark': case 'inspect_object': completeVisit(host, npc, option); return
    default:
  }
}

function completeVisit(host: FanExecHost, npc: FanNpcState, option: FanActionOption): void {
  const key = option.targetId ?? ''
  const kind = key.split(':')[0]
  const place = kind === 'town' || kind === 'camp' || kind === 'hut' ? host.text.places[kind] : option.label
  if (option.type === 'move_landmark') {
    remember(npc, host.now, 'observation', fill(host.text.memories.reached, { target: place }), 0.25)
    return
  }
  npc.partners = { ...npc.partners, [key]: host.now }
  npc.xp += 1
  remember(npc, host.now, 'observation', fill(host.text.memories.inspected, { target: place }), 0.35)
}
