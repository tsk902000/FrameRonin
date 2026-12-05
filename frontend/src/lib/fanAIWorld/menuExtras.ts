// Further legal actions: walking up to the player to talk or trade, heading for a
// perceived landmark, approaching or inspecting things, tactical monster combat
// (kite, flank, protect an ally) and battle-royale melee between participants.
import { truceOver, zonePhase } from './battleRoyale'
import { fill } from './copy'
import { add, hpRatio, type Builder } from './menuBuilder'
import { distance, type FanNpcState } from './npcState'
import { NPC_SIGHT } from './perception'
import { FAN_PLAYER_ID } from './types'

/** An NPC walks up to the player at most this often. */
export const OFFER_COOLDOWN_MS = 90_000
const SPOT_COOLDOWN_MS = 120_000
const INSPECT_RANGE = 300
const RIVAL_RANGE = 140
const KITE_HP = 0.6
const KITE_RANGE = 45
const ALLY_THREAT_RANGE = 60

/** Talk or trade offers to the player when the NPC allows it and the player is in sight. */
export function addPlayerOptions(b: Builder): void {
  const { npc, seen, view } = b
  if (view.br || seen.playerDist > NPC_SIGHT || view.offer) return
  if (view.now - npc.lastOfferAt < OFFER_COOLDOWN_MS) return
  const t = npc.profile.temperament
  const near = -seen.playerDist / 800
  const target = { x: view.env.player.x, z: view.env.player.z }
  if (npc.profile.canTalk) {
    add(b, 'talk_player', t.sociability * 0.35 + (npc.profile.questGiver ? 0.2 : 0) + 0.05 + near, { target, targetId: FAN_PLAYER_ID })
  }
  if (npc.profile.canTrade && npc.wood + npc.herbs > 0) {
    add(b, 'trade_player', t.greed * 0.3 + 0.1 + near, { target, targetId: FAN_PLAYER_ID })
  }
}

/** Perceived landmarks as movement goals, the monster hut as something to inspect, and approaching an NPC. */
export function addPlaces(b: Builder): void {
  const { npc, seen, view } = b
  if (view.br) return
  const t = view.text
  const curiosity = 1 - npc.profile.temperament.diligence
  for (const place of seen.landmarks.filter(item => item.dist > 60).slice(0, 2)) {
    add(b, 'move_landmark', 0.1 + curiosity * 0.1 - place.dist / 2500,
      { id: `move_landmark@${place.key}`, target: { x: place.x, z: place.z }, targetId: place.key, label: fill(t.actions.move_landmark, { target: t.places[place.kind] }) })
  }
  const hut = seen.landmarks.find(item => item.kind === 'hut' && item.dist <= INSPECT_RANGE)
  if (hut && view.now - (npc.partners[hut.key] ?? -Infinity) > SPOT_COOLDOWN_MS) {
    add(b, 'inspect_object', npc.profile.temperament.bravery * 0.2 + 0.05 - hut.dist / 1500,
      { id: `inspect_object@${hut.key}`, target: { x: hut.x, z: hut.z }, targetId: hut.key, label: fill(t.actions.inspect_object, { target: t.places.hut }), risk: 'medium' })
  }
  const other = seen.npcs[0]
  if (other && other.dist > 40) {
    add(b, 'approach_npc', npc.profile.temperament.sociability * 0.15 + 0.03 - other.dist / 1500,
      { id: `approach_npc@${other.npc.profile.id}`, target: { x: other.npc.x, z: other.npc.z }, targetId: other.npc.profile.id, label: fill(t.actions.approach_npc, { target: other.npc.profile.name }) })
  }
}

function activeAlly(b: Builder): FanNpcState | undefined {
  const id = b.npc.allyId
  return id ? b.view.npcs.find(other => other.profile.id === id && other.status === 'active') : undefined
}

/** Kite a monster when hurt, flank one an ally is fighting, or cover an ally a monster is on. */
export function addTactics(b: Builder): void {
  const { npc, seen, view } = b
  const t = view.text
  const ratio = hpRatio(npc)
  const bravery = npc.profile.temperament.bravery
  const close = seen.monsters.find(m => !m.info.boss && m.dist < KITE_RANGE)
  if (close && ratio > 0.3 && ratio < KITE_HP) {
    add(b, 'kite', (1 - ratio) * 0.5 + bravery * 0.2, { id: `kite@${close.info.id}`, target: { x: close.monster.wx, z: close.monster.wz }, targetId: close.info.id,
      label: fill(t.actions.kite, { target: t.targets.monster }), risk: 'medium' })
  }
  const ally = activeAlly(b)
  if (!ally || ratio <= 0.3) return
  const allyTarget = ally.action && (ally.action.option.type === 'attack_monster' || ally.action.option.type === 'attack_boss') ? ally.action.option.targetId : null
  const fought = allyTarget ? seen.monsters.find(m => m.info.id === allyTarget) : undefined
  if (fought) {
    const away = Math.hypot(fought.monster.wx - ally.x, fought.monster.wz - ally.z) || 1
    const side = { x: fought.monster.wx + ((fought.monster.wx - ally.x) / away) * 14, z: fought.monster.wz + ((fought.monster.wz - ally.z) / away) * 14 }
    add(b, 'flank', bravery * 0.6 * ratio + 0.15 - fought.dist / 500, { id: `flank@${fought.info.id}`, target: side, targetId: fought.info.id,
      label: fill(t.actions.flank, { target: fought.info.boss ? t.targets.boss : t.targets.monster }), risk: fought.info.boss ? 'high' : 'medium' })
  }
  const threat = seen.monsters.find(m => Math.hypot(m.monster.wx - ally.x, m.monster.wz - ally.z) < ALLY_THREAT_RANGE)
  if (threat && hpRatio(ally) < 0.7) {
    add(b, 'protect_ally', bravery * 0.5 + (1 - hpRatio(ally)) * 0.5 - threat.dist / 600, { id: `protect_ally@${threat.info.id}`,
      target: { x: threat.monster.wx, z: threat.monster.wz }, targetId: threat.info.id, label: fill(t.actions.protect_ally, { target: ally.profile.name }), risk: 'medium' })
  }
}

interface Rival { id: string; name: string; level: number; x: number; z: number; dist: number }

function rivalsInReach(b: Builder, phase: 'open' | 'late' | 'final'): Rival[] {
  const { npc, seen, view } = b
  const rivals: Rival[] = seen.npcs
    .filter(item => item.dist <= RIVAL_RANGE && (phase !== 'open' || item.npc.profile.id !== npc.allyId))
    .map(item => ({ id: item.npc.profile.id, name: item.npc.profile.name, level: item.npc.level, x: item.npc.x, z: item.npc.z, dist: item.dist }))
  const player = view.br?.player
  if (player && player.status === 'alive' && !player.feigning) {
    const dist = distance(npc, view.env.player)
    if (dist <= RIVAL_RANGE) rivals.push({ id: FAN_PLAYER_ID, name: view.text.playerName, level: npc.level, x: view.env.player.x, z: view.env.player.z, dist })
  }
  return rivals
}

/**
 * Battle-royale melee against nearby participants (NPCs and the player), never during the opening truce.
 * Late in the match stronger rivals score higher; once the zone is tiny the closest one does.
 */
export function addRivals(b: Builder): void {
  const { npc, view } = b
  const br = view.br
  if (!br || br.over || !truceOver(br, view.now)) return
  const ratio = hpRatio(npc)
  if (ratio <= 0.3) return
  const phase = zonePhase(br, view.now)
  const bravery = npc.profile.temperament.bravery
  for (const rival of rivalsInReach(b, phase)) {
    let score = bravery * 0.45 + ratio * 0.35 - (rival.dist / RIVAL_RANGE) * 0.4 - 0.1
    if (phase !== 'open') score += 0.35 + (rival.level - npc.level) * 0.08
    if (phase === 'final') score += (1 - rival.dist / RIVAL_RANGE) * 0.6
    add(b, 'br_attack_rival', score, { id: `br_attack_rival@${rival.id}`, target: { x: rival.x, z: rival.z }, targetId: rival.id, risk: 'high',
      label: fill(view.text.actions.br_attack_rival, { target: rival.name }) })
  }
}
