// The fanAIworld NPC simulation: spawns the roster around the town, camp and
// wilderness, runs each NPC's rule brain and executor, monster pressure, the
// battle-royale match and the shared event log. Deterministic for a given seed.
import { buildMenu, chooseRuleOption } from './actions'
import {
  createBattleRoyale, insideZone, poisonDps, settleWinner, spawnMedkits, stepPlayerBr, zonePhase, type FanBattleRoyale,
} from './battleRoyale'
import { stepMonsterPressure, type FanCombatHost, type FanPlayerBite } from './combat'
import { fill, type FanGameText } from './copy'
import { clockLabel, FAN_MINUTES_PER_SECOND, FAN_START_MINUTES } from './context'
import { startAction, stepAction, walkablePointNear } from './executor'
import { createNpcState, distance, remember, say, type FanNpcState } from './npcState'
import { perceive, type FanMonsterInfo, type FanOffer, type FanPerception } from './perception'
import { hashString, seededRandom } from './roster'
import type { FanActionOption, FanEvent, FanKiller, FanMonster, FanMood, FanNpcProfile, FanPoint, FanWorldEnv } from './types'

const EVENT_LIMIT = 150
const DOWN_MS = 12_000
const REGROW_MS = 90_000
const BOSS_SHARE = 0.15
const MONSTER_HP = 30
const BOSS_HP = 90
const INTERRUPT_CHECK_MS = 1000
const CAMP_REST_S = 12
const THINK_LATER = Number.MAX_SAFE_INTEGER
/** How long an NPC waits beside the player after offering to talk or trade. */
const OFFER_MS = 10_000
const RIVAL_KILL_XP = 15

export type FanExternalResult =
  | { status: 'applied'; option: FanActionOption }
  | { status: 'fallback'; option: FanActionOption }
  | { status: 'skipped' }

const EMPTY_ENV: FanWorldEnv = {
  now: 0, dt: 0, tileWorld: 16, player: { x: 0, z: 0 }, monsters: [], town: { x: 0, z: 0, halfX: 1, halfZ: 1 }, huts: [], weather: 'snow',
  isWalkable: () => false, hasTree: () => false, terrainAt: () => 'land', defeatMonster: () => {},
}

export class FanWorldSim implements FanCombatHost {
  env: FanWorldEnv = EMPTY_ENV
  now = 0
  text: FanGameText
  camp: FanPoint = { x: 0, z: 0 }
  npcs: FanNpcState[] = []
  br: FanBattleRoyale | null = null
  events: FanEvent[] = []
  townStock = { wood: 0, herbs: 0 }
  clockMinutes = FAN_START_MINUTES
  holdG = false
  /** An NPC that walked up to the player and waits to talk or trade. */
  offer: FanOffer | null = null
  rng: () => number
  private roster: FanNpcProfile[] = []
  private spawned = false
  private lastTown: FanPoint | null = null
  private monsterData = new WeakMap<FanMonster, FanMonsterInfo>()
  private bites = new WeakMap<FanMonster, number>()
  private monsterSeq = 0
  private gone = new Map<string, number>()
  private eventSeq = 0
  private nextInterruptAt = 0
  /** Damage NPC rivals dealt to the player this frame (battle royale). */
  private rivalHits = 0
  private lootSeq = 0

  constructor(seed: number, text: FanGameText) {
    this.rng = seededRandom(seed)
    this.text = text
  }

  /** A roster with the same ids (e.g. after a language switch) updates profiles in place. */
  setRoster(roster: readonly FanNpcProfile[]): void {
    const same = this.spawned && roster.length === this.npcs.length && roster.every((profile, i) => profile.id === this.npcs[i].profile.id)
    this.roster = [...roster]
    if (same) {
      this.npcs.forEach((npc, i) => { npc.profile = roster[i] })
      return
    }
    this.respawn()
  }

  /** Places the whole roster again on the next frame and ends any match. */
  respawn(): void {
    this.spawned = false
    this.br = null
  }

  /** Advances the world by one frame of the host scene. */
  step(env: FanWorldEnv): void {
    this.env = env
    this.now = env.now
    if (!this.spawned) this.spawn()
    else if (this.townMoved()) this.relocate()
    this.clockMinutes += env.dt * FAN_MINUTES_PER_SECOND
    const interrupts = this.now >= this.nextInterruptAt
    if (interrupts) this.nextInterruptAt = this.now + INTERRUPT_CHECK_MS
    if (this.offer && (this.offer.until <= this.now || this.findNpc(this.offer.npcId)?.status !== 'active')) this.offer = null
    for (const npc of this.npcs) this.stepNpc(npc, env.dt, interrupts)
    const player = this.br && !this.br.over && this.br.player.status === 'alive' && !this.br.player.feigning ? env.player : null
    const bite = mergeBites(stepMonsterPressure(this, player), this.rivalHits)
    this.rivalHits = 0
    if (this.br) this.stepBattle(bite)
  }

  /** Battle-royale melee: `target` null is the player, whose damage is applied with this frame's bites. */
  damageRival(target: FanNpcState | null, amount: number, attacker: FanNpcState): void {
    if (!this.br || this.br.over) return
    if (!target) { this.rivalHits += amount; return }
    if (target.status !== 'active') return
    target.hp = Math.max(0, target.hp - amount)
    target.lastHitBy = 'rival'
    say(target, '💢', this.now, 900)
    remember(target, this.now, 'danger', fill(this.text.memories.struck, { name: attacker.profile.name }), 0.7)
    if (target.hp <= 0) {
      attacker.kills += 1
      attacker.xp += RIVAL_KILL_XP
      this.knockOut(target, 'rival', attacker.profile.name)
    } else if (target.hp < target.maxHp * 0.5) target.nextThinkAt = this.now
  }

  /** The NPC stands beside the player for a while, offering to talk or trade (F starts the conversation). */
  makeOffer(npc: FanNpcState, kind: 'talk' | 'trade'): void {
    if (this.br) return
    npc.lastOfferAt = this.now
    this.offer = { npcId: npc.profile.id, kind, until: this.now + OFFER_MS }
    say(npc, this.text.approachLines[kind], this.now, 4200)
    remember(npc, this.now, 'conversation', this.text.approachLines[kind], 0.4)
    this.event('offer', fill(kind === 'talk' ? this.text.events.offerTalk : this.text.events.offerTrade, { name: npc.profile.name }), [npc.profile.id])
    const hold = buildMenu(this, npc, perceive(this, npc), this.rng).find(option => option.type === 'hold')
    if (!hold) return
    startAction(this, npc, hold, 'rule', this.text.ruleReasons.hold, '')
    if (npc.action) Object.assign(npc.action, { workLeft: OFFER_MS / 1000, until: this.now + OFFER_MS + 100 })
    // Wait beside the player for the whole offer instead of rethinking a moment later.
    npc.nextThinkAt = THINK_LATER
  }

  clearOffer(): void {
    this.offer = null
  }

  private townMoved(): boolean {
    const t = this.lastTown
    return !t || Math.abs(t.x - this.env.town.x) > 1 || Math.abs(t.z - this.env.town.z) > 1
  }

  private spawnPoint(npc: Pick<FanNpcProfile, 'home'>): FanPoint {
    const town = this.env.town
    if (npc.home === 'camp') return walkablePointNear(this, this.camp, 24, 64) ?? { ...this.camp }
    if (npc.home === 'town') return walkablePointNear(this, town, 0, Math.min(town.halfX, town.halfZ) * 0.8) ?? { x: town.x, z: town.z }
    return walkablePointNear(this, town, 180, 700) ?? walkablePointNear(this, this.camp, 60, 300) ?? { ...this.camp }
  }

  private spawn(): void {
    this.camp = { x: this.env.player.x, z: this.env.player.z }
    this.lastTown = { x: this.env.town.x, z: this.env.town.z }
    this.npcs = this.roster.map(profile => createNpcState(profile, this.spawnPoint(profile), this.now, this.rng))
    for (const npc of this.npcs) if (npc.profile.home === 'camp') this.restAtCamp(npc)
    this.spawned = true
  }

  /** Camp NPCs start by resting around the fire, so the player meets them at the start. */
  private restAtCamp(npc: FanNpcState): void {
    const hold = buildMenu(this, npc, perceive(this, npc), this.rng).find(option => option.type === 'hold')
    if (!hold) return
    startAction(this, npc, hold, 'rule', this.text.ruleReasons.hold, '')
    if (npc.action) Object.assign(npc.action, { workLeft: CAMP_REST_S, until: this.now + CAMP_REST_S * 1000 + 100 })
    npc.nextThinkAt = THINK_LATER
  }

  /** The map or town moved (random map, new town site): move everyone with it. */
  private relocate(): void {
    this.lastTown = { x: this.env.town.x, z: this.env.town.z }
    this.camp = { x: this.env.player.x, z: this.env.player.z }
    this.br = null
    for (const npc of this.npcs) {
      const at = this.spawnPoint(npc.profile)
      Object.assign(npc, { x: at.x, z: at.z, home: at, action: null, allyId: null, status: 'active', hp: npc.maxHp, nextThinkAt: this.now })
      if (npc.profile.home === 'camp') this.restAtCamp(npc)
    }
  }

  private stepNpc(npc: FanNpcState, dt: number, interrupts: boolean): void {
    npc.animT += dt
    if (npc.bubble && npc.bubble.until <= this.now) npc.bubble = null
    if (npc.status === 'down' && this.now >= npc.downUntil) this.revive(npc)
    if (npc.status !== 'active') return
    if (npc.engaged) {
      npc.moving = false
      npc.vx = this.env.player.x - npc.x
      npc.vz = 0
      return
    }
    if (!npc.action || (interrupts && this.needsInterrupt(npc))) this.think(npc)
    stepAction(this, npc, dt)
  }

  private needsInterrupt(npc: FanNpcState): boolean {
    const type = npc.action?.option.type
    if (this.now >= npc.nextThinkAt) return type !== 'flee' && type !== 'rest_village' && type !== 'br_use_medkit'
    return !!this.br && type !== 'br_rush_center' && !insideZone(this.br, npc, this.now)
  }

  private think(npc: FanNpcState): void {
    const seen = perceive(this, npc)
    const option = chooseRuleOption(buildMenu(this, npc, seen, this.rng))
    npc.mood = moodFor(npc, seen, this.now)
    startAction(this, npc, option, 'rule', this.text.ruleReasons[option.type], '')
    npc.nextThinkAt = THINK_LATER
    const threat = seen.monsters[0]
    if (threat && threat.dist < 120) {
      const target = threat.info.boss ? this.text.targets.boss : this.text.targets.monster
      remember(npc, this.now, 'observation', fill(this.text.memories.sawThreat, { target }), threat.info.boss ? 0.6 : 0.4)
    }
  }

  /** The legal menu an NPC has right now, scored without consuming the world's random stream. */
  menuFor(npc: FanNpcState): { menu: FanActionOption[]; seen: FanPerception } {
    const seen = perceive(this, npc)
    return { menu: buildMenu(this, npc, seen, seededRandom(hashString(npc.profile.id) ^ Math.floor(this.now / 1000))), seen }
  }

  /**
   * Applies a decision from the LLM brain. It must name an option in the NPC's
   * current menu; anything else falls back to the rule choice.
   */
  applyExternalDecision(npcId: string, optionId: string, reason: string, line: string, fallbackReason: string): FanExternalResult {
    const npc = this.findNpc(npcId)
    if (!npc || npc.status !== 'active' || npc.engaged) return { status: 'skipped' }
    const seen = perceive(this, npc)
    const menu = buildMenu(this, npc, seen, this.rng)
    const chosen = menu.find(option => option.id === optionId)
    npc.mood = moodFor(npc, seen, this.now)
    const option = chosen ?? chooseRuleOption(menu)
    startAction(this, npc, option, chosen ? 'llm' : 'fallback', chosen ? reason : fallbackReason, chosen ? line : '')
    npc.nextThinkAt = THINK_LATER
    return { status: chosen ? 'applied' : 'fallback', option }
  }

  findNpc(id: string): FanNpcState | null {
    return this.npcs.find(npc => npc.profile.id === id) ?? null
  }

  nearestNpc(from: FanPoint, maxDist = Infinity): FanNpcState | null {
    let best: FanNpcState | null = null
    let bestD = maxDist
    for (const npc of this.npcs) {
      if (npc.status !== 'active') continue
      const d = distance(npc, from)
      if (d <= bestD) { best = npc; bestD = d }
    }
    return best
  }

  setEngaged(id: string | null): void {
    for (const npc of this.npcs) {
      const engaged = npc.profile.id === id && npc.status === 'active'
      if (engaged && !npc.engaged) { npc.action = null; npc.moving = false }
      if (!engaged && npc.engaged) npc.nextThinkAt = this.now
      npc.engaged = engaged
    }
  }

  monsterInfo(monster: FanMonster): FanMonsterInfo {
    const known = this.monsterData.get(monster)
    if (known) return known
    const boss = this.rng() < BOSS_SHARE
    const info = { id: `m${++this.monsterSeq}`, boss, hp: boss ? BOSS_HP : MONSTER_HP, maxHp: boss ? BOSS_HP : MONSTER_HP }
    this.monsterData.set(monster, info)
    return info
  }

  /** Boss flag for drawing, without assigning ids to monsters no NPC has met. */
  isBoss(monster: FanMonster): boolean {
    return this.monsterData.get(monster)?.boss ?? false
  }

  findMonster(id: string): FanMonster | null {
    return this.env.monsters.find(monster => this.monsterData.get(monster)?.id === id) ?? null
  }

  damageMonster(monster: FanMonster, amount: number, attacker: FanNpcState): void {
    const info = this.monsterInfo(monster)
    info.hp -= amount
    if (info.hp > 0) return
    // The host may respawn the same object elsewhere; it comes back as a new, unseen monster.
    this.monsterData.delete(monster)
    this.bites.delete(monster)
    this.env.defeatMonster(monster)
    attacker.kills += 1
    attacker.xp += info.boss ? 40 : 12
    attacker.coins += info.boss ? 10 : 3
    const target = info.boss ? this.text.targets.boss : this.text.targets.monster
    this.event('kill', fill(this.text.events.kill, { name: attacker.profile.name, target }), [attacker.profile.id])
    if (info.boss && !attacker.bossGear) {
      attacker.bossGear = true
      this.event('gear', fill(this.text.events.gear, { name: attacker.profile.name }), [attacker.profile.id])
    }
  }

  lastBiteAt(monster: FanMonster): number { return this.bites.get(monster) ?? -Infinity }
  markBite(monster: FanMonster): void { this.bites.set(monster, this.now) }
  isTreeGone(tix: number, tiz: number): boolean { return (this.gone.get(`tree:${tix},${tiz}`) ?? 0) > this.now }
  isHerbGone(tix: number, tiz: number): boolean { return (this.gone.get(`herb:${tix},${tiz}`) ?? 0) > this.now }

  removeSpot(kind: 'tree' | 'herb', key: string): void {
    if (this.gone.size > 4000) this.gone = new Map([...this.gone].filter(([, until]) => until > this.now))
    this.gone.set(`${kind}:${key}`, this.now + REGROW_MS)
  }

  depositWood(amount: number): number {
    this.townStock = { ...this.townStock, wood: this.townStock.wood + amount }
    return this.townStock.wood
  }

  takeMedkit(id: string): boolean {
    if (!this.br || !this.br.medkits.some(kit => kit.id === id)) return false
    this.br.medkits = this.br.medkits.filter(kit => kit.id !== id)
    return true
  }

  event(kind: FanEvent['kind'], text: string, npcIds: string[]): void {
    const entry = { id: ++this.eventSeq, t: this.now, clock: clockLabel(this.clockMinutes), kind, text, npcIds }
    this.events = [...this.events, entry].slice(-EVENT_LIMIT)
  }

  /** `by` names the rival who landed the final blow. */
  knockOut(npc: FanNpcState, killer: FanKiller, by?: string): void {
    npc.action = null
    npc.moving = false
    npc.allyId = null
    for (const other of this.npcs) if (other.allyId === npc.profile.id) other.allyId = null
    if (this.br) { this.eliminate(npc, killer, by); return }
    npc.status = 'down'
    npc.downUntil = this.now + DOWN_MS
    this.event('down', fill(this.text.events.down, { name: npc.profile.name, killer: this.text.killers[killer] }), [npc.profile.id])
  }

  private revive(npc: FanNpcState): void {
    const at = walkablePointNear(this, this.env.town, 0, 60) ?? { x: this.env.town.x, z: this.env.town.z }
    Object.assign(npc, { status: 'active', x: at.x, z: at.z, hp: Math.ceil(npc.maxHp * 0.6), nextThinkAt: this.now })
  }

  private eliminate(npc: FanNpcState, killer: FanKiller, by?: string): void {
    if (!this.br || npc.status === 'eliminated') return
    npc.status = 'eliminated'
    this.br.eliminations = [...this.br.eliminations, { t: this.now, name: npc.profile.name, killer, ...(by ? { by } : {}) }]
    // The fallen leave a medkit where they dropped.
    this.br.medkits = [...this.br.medkits, { id: `loot-${++this.lootSeq}`, x: npc.x, z: npc.z, from: npc.profile.name }]
    const alive = this.npcs.filter(other => other.status === 'active').length
    this.event('eliminated', fill(this.text.events.eliminated, { name: npc.profile.name, killer: by ?? this.text.killers[killer], n: alive }), [npc.profile.id])
  }

  /** In the endgame allies part ways: every remaining pact ends once. */
  private splitPacts(): void {
    for (const npc of this.npcs) {
      const ally = npc.allyId ? this.findNpc(npc.allyId) : null
      if (!ally) continue
      npc.allyId = null
      ally.allyId = null
      this.event('pact', fill(this.text.events.pactSplit, { a: npc.profile.name, b: ally.profile.name }), [npc.profile.id, ally.profile.id])
    }
  }

  startBattleRoyale(): void {
    const center = { x: this.env.player.x, z: this.env.player.z }
    const br = createBattleRoyale(center, this.now)
    this.br = br
    this.offer = null
    for (const npc of this.npcs) {
      const at = walkablePointNear(this, center, 40, br.startRadius * 0.8) ?? walkablePointNear(this, center, 0, 120) ?? center
      // The drop point is home for the match, so home-bound wandering starts inside the zone.
      Object.assign(npc, { x: at.x, z: at.z, home: { ...at }, status: 'active', hp: npc.maxHp, action: null, allyId: null, medkits: 0, engaged: false, nextThinkAt: this.now })
    }
    spawnMedkits(br, this.now, this.rng, (x, z) => this.env.isWalkable(x, z))
    this.event('battle', fill(this.text.events.brStart, { n: this.npcs.length }), [])
  }

  /** Ends the match: the fallen come back in town and everyone gets a home in their own area again. */
  stopBattleRoyale(): void {
    this.br = null
    for (const npc of this.npcs) {
      if (npc.status !== 'active') this.revive(npc)
      npc.home = this.spawnPoint(npc.profile)
    }
  }

  toggleFeign(): void {
    const br = this.br
    if (br && !br.over && br.player.status === 'alive') br.player.feigning = !br.player.feigning
  }

  isPlayerFrozen(): boolean {
    const br = this.br
    return !!br && !br.over && (br.player.status === 'eliminated' || br.player.feigning)
  }

  private stepBattle(bite: FanPlayerBite | null): void {
    const br = this.br
    if (!br) return
    spawnMedkits(br, this.now, this.rng, (x, z) => this.env.isWalkable(x, z))
    if (br.over) return
    if (zonePhase(br, this.now) !== 'open') this.splitPacts()
    const dps = poisonDps(br, this.now)
    for (const npc of this.npcs) {
      if (npc.status !== 'active' || insideZone(br, npc, this.now)) continue
      npc.hp = Math.max(0, npc.hp - dps * this.env.dt)
      if (npc.hp <= 0) this.knockOut(npc, 'poison')
    }
    const result = stepPlayerBr(br, { now: this.now, dt: this.env.dt, pos: this.env.player, holdG: this.holdG, bite }, dps)
    if (result === 'eliminated') this.event('battle', fill(this.text.events.brPlayerOut, { killer: this.text.killers[br.player.killer ?? 'poison'] }), [])
    const alive = this.npcs.filter(npc => npc.status === 'active').map(npc => npc.profile.name)
    const winner = settleWinner(br, alive, this.text.playerName)
    if (winner) this.event('battle', fill(this.text.events.brWinner, { name: winner }), [])
  }
}

/** Monster bites and rival melee on the player in one frame; the larger share names the killer. */
function mergeBites(bite: FanPlayerBite | null, rivalDamage: number): FanPlayerBite | null {
  if (rivalDamage <= 0) return bite
  if (!bite) return { damage: rivalDamage, killer: 'rival' }
  return { damage: bite.damage + rivalDamage, killer: rivalDamage >= bite.damage ? 'rival' : bite.killer }
}

export function moodFor(npc: FanNpcState, seen: FanPerception, now: number): FanMood {
  const ratio = npc.hp / Math.max(1, npc.maxHp)
  const threat = seen.monsters[0]?.dist ?? Infinity
  if (threat < 60 && ratio < 0.5) return 'afraid'
  if (ratio < 0.4) return 'tired'
  if (threat < 120) return 'wary'
  if (npc.lastLevelAt > 0 && now - npc.lastLevelAt < 20_000) return 'proud'
  if (npc.profile.temperament.sociability > 0.7 && now - npc.lastSocialAt < 20_000) return 'cheerful'
  if (npc.wood > 0 || npc.herbs > 0) return 'focused'
  return 'calm'
}
