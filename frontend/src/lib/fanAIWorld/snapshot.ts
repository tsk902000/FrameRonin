// Plain, immutable views of the simulation for React: the roster list, the
// runtime inspector for the nearest NPC, the event log and battle-royale status.
import { insideZone, zoneRadius } from './battleRoyale'
import { clockLabel, describeContext, type FanContext } from './context'
import { fill } from './copy'
import { distance, retrieveMemories, xpToNext, type FanNpcState } from './npcState'
import type { FanWorldSim } from './sim'
import type { FanActionOption, FanDecision, FanEvent, FanKiller, FanMemory, FanNpcStatus } from './types'

export interface FanNpcSummary {
  id: string
  name: string
  roleLabel: string
  faction: string
  level: number
  hp: number
  maxHp: number
  status: FanNpcStatus
  action: string
  distance: number
  library: boolean
  canTrade: boolean
  questGiver: boolean
}

export interface FanInspection {
  id: string
  name: string
  roleLabel: string
  faction: string
  background: string
  level: number
  xp: number
  xpNext: number
  hp: number
  maxHp: number
  coins: number
  wood: number
  herbs: number
  bossGear: boolean
  ally: string | null
  action: string
  mood: string
  playerDistance: number
  focus: string
  lastDecision: FanDecision | null
  context: FanContext
  menu: FanActionOption[]
  memories: FanMemory[]
  events: FanEvent[]
}

export interface FanBrSnapshot {
  radius: number
  hp: number
  maxHp: number
  status: 'alive' | 'eliminated'
  feigning: boolean
  medkits: number
  hold: { kind: 'pickup' | 'use'; progress: number } | null
  alive: number
  eliminations: { name: string; killer: FanKiller; by?: string }[]
  winner: string | null
  over: boolean
  outside: boolean
}

/** An NPC waiting beside the player to talk or trade. */
export interface FanOfferSnapshot { npcId: string; name: string; kind: 'talk' | 'trade'; text: string }

export interface FanWorldSnapshot {
  offer: FanOfferSnapshot | null
  clock: string
  townWood: number
  npcs: FanNpcSummary[]
  nearest: FanInspection | null
  events: FanEvent[]
  br: FanBrSnapshot | null
}

function actionLabel(npc: FanNpcState, talking: string): string {
  if (npc.engaged) return talking
  return npc.action?.option.label ?? npc.lastDecision?.label ?? ''
}

function focusOf(sim: FanWorldSim, npc: FanNpcState): string {
  const option = npc.action?.option
  if (!option?.targetId) return option?.label ?? ''
  const other = sim.findNpc(option.targetId)
  return other ? other.profile.name : option.label
}

export function inspectNpc(sim: FanWorldSim, npc: FanNpcState): FanInspection {
  const { menu, seen } = sim.menuFor(npc)
  const threats = seen.monsters.map(m => ({ x: m.monster.wx, z: m.monster.wz, boss: m.info.boss }))
  const input = {
    pos: { x: npc.x, z: npc.z }, camp: sim.camp, clockMinutes: sim.clockMinutes, threats,
    treeCount: seen.trees.length, herbCount: seen.herbs.length, outsideZone: !!sim.br && !seen.inZone,
  }
  const ally = npc.allyId ? sim.findNpc(npc.allyId)?.profile.name ?? null : null
  return {
    id: npc.profile.id, name: npc.profile.name, roleLabel: npc.profile.roleLabel, faction: npc.profile.faction, background: npc.profile.background,
    level: npc.level, xp: npc.xp, xpNext: xpToNext(npc.level), hp: Math.round(npc.hp), maxHp: npc.maxHp,
    coins: npc.coins, wood: npc.wood, herbs: npc.herbs, bossGear: npc.bossGear, ally,
    action: actionLabel(npc, sim.text.talking), mood: sim.text.moods[npc.mood], playerDistance: Math.round(distance(npc, sim.env.player)),
    focus: focusOf(sim, npc), lastDecision: npc.lastDecision, context: describeContext(sim.env, input, sim.text), menu,
    memories: retrieveMemories(npc, sim.now),
    events: sim.events.filter(event => event.npcIds.includes(npc.profile.id)).slice(-6).reverse(),
  }
}

function brSnapshot(sim: FanWorldSim): FanBrSnapshot | null {
  const br = sim.br
  if (!br) return null
  const radius = zoneRadius(br, sim.now)
  const p = br.player
  return {
    radius: Math.round(radius), hp: Math.round(p.hp), maxHp: p.maxHp, status: p.status, feigning: p.feigning, medkits: p.medkits,
    hold: p.hold ? { kind: p.hold.kind, progress: p.hold.progress } : null,
    alive: sim.npcs.filter(npc => npc.status === 'active').length,
    eliminations: br.eliminations.slice(-8).reverse().map(({ name, killer, by }) => ({ name, killer, ...(by ? { by } : {}) })),
    winner: br.winner,
    over: br.over,
    outside: !insideZone(br, sim.env.player, sim.now),
  }
}

function summarise(npc: FanNpcState, player: { x: number; z: number }, talking: string): FanNpcSummary {
  return {
    id: npc.profile.id, name: npc.profile.name, roleLabel: npc.profile.roleLabel, faction: npc.profile.faction,
    level: npc.level, hp: Math.round(npc.hp), maxHp: npc.maxHp, status: npc.status, action: actionLabel(npc, talking),
    distance: Math.round(distance(npc, player)), library: npc.profile.sprite.kind === 'library',
    canTrade: npc.profile.canTrade, questGiver: npc.profile.questGiver,
  }
}

function offerSnapshot(sim: FanWorldSim): FanOfferSnapshot | null {
  const offer = sim.offer
  const npc = offer ? sim.findNpc(offer.npcId) : null
  if (!offer || !npc || npc.status !== 'active' || offer.until <= sim.now) return null
  const template = offer.kind === 'talk' ? sim.text.events.offerTalk : sim.text.events.offerTrade
  return { npcId: offer.npcId, name: npc.profile.name, kind: offer.kind, text: fill(template, { name: npc.profile.name }) }
}

/** `focusId` pins the inspector to one NPC (the dialogue partner); otherwise the nearest. */
export function snapshotWorld(sim: FanWorldSim, focusId: string | null): FanWorldSnapshot {
  const player = sim.env.player
  const focused = focusId ? sim.findNpc(focusId) : null
  const target = focused?.status === 'active' ? focused : sim.nearestNpc(player)
  return {
    offer: offerSnapshot(sim),
    clock: clockLabel(sim.clockMinutes),
    townWood: sim.townStock.wood,
    npcs: sim.npcs.map(npc => summarise(npc, player, sim.text.talking)).sort((a, b) => a.distance - b.distance),
    nearest: target ? inspectNpc(sim, target) : null,
    events: sim.events.slice(-40).reverse(),
    br: brSnapshot(sim),
  }
}
