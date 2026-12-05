import { expect, test } from '@playwright/test'
import { buildMenu, chooseRuleOption } from '../../src/lib/fanAIWorld/actions'
import {
  BR_CLOSED_AT_S, BR_START_RADIUS, createBattleRoyale, insideZone, settleWinner, stepPlayerBr, zoneRadius,
} from '../../src/lib/fanAIWorld/battleRoyale'
import { llmNpcInput, pickBatch } from '../../src/lib/fanAIWorld/bridge'
import { FAN_GAME_TEXT } from '../../src/lib/fanAIWorld/copy'
import {
  buildChatMessages, buildPersonaPrompt, classifyIntent, fallbackReply, FAN_HISTORY_TURNS, type FanChatTurn, type FanDialogueContext,
} from '../../src/lib/fanAIWorld/dialogue'
import { startAction } from '../../src/lib/fanAIWorld/executor'
import {
  applyUrlOverrides, buildDecisionPrompt, cleanText, DEFAULT_LLM_SETTINGS, parseDecisionReply, sanitizeLlmSettings, type FanLlmNpcInput,
} from '../../src/lib/fanAIWorld/llm'
import { xpToNext } from '../../src/lib/fanAIWorld/npcState'
import { perceive } from '../../src/lib/fanAIWorld/perception'
import { buildBuiltinRoster, profileFromLibrary } from '../../src/lib/fanAIWorld/roster'
import { FAN_ROLES } from '../../src/lib/fanAIWorld/rosterData'
import { FanWorldSim } from '../../src/lib/fanAIWorld/sim'
import { snapshotWorld } from '../../src/lib/fanAIWorld/snapshot'
import type { FanMonster, FanNpcProfile, FanWorldEnv } from '../../src/lib/fanAIWorld/types'
import { defaultGameplay, gridClips, newNpcEntry } from '../../src/lib/npcLibrary'

const text = FAN_GAME_TEXT.en
const DT = 1 / 30

/** A flat test world: land everywhere east of x=-3000, trees on a hash grid, a town to the north. */
function world(monsters: FanMonster[] = []): FanWorldEnv & { now: number } {
  const env = {
    now: 1000, dt: DT, tileWorld: 16, player: { x: 0, z: 0 }, monsters,
    town: { x: 0, z: -400, halfX: 120, halfZ: 90 }, huts: [{ x: 900, z: 0 }], weather: 'snow' as const,
    isWalkable: (x: number) => x > -3000,
    hasTree: (tix: number, tiz: number) => (tix * 7 + tiz * 3) % 5 === 0,
    terrainAt: (x: number) => (x > -3000 ? 'land' as const : 'water' as const),
    defeatMonster: (m: FanMonster) => { env.monsters = env.monsters.filter(item => item !== m) },
  }
  return env
}

function run(sim: FanWorldSim, env: FanWorldEnv & { now: number }, frames: number, dt = DT): void {
  env.dt = dt
  for (let i = 0; i < frames; i++) {
    env.now += dt * 1000
    sim.step(env)
  }
}

function roleProfile(roleId: string, index = 0): FanNpcProfile {
  const all = buildBuiltinRoster('en', 12, 7)
  const found = all.find(p => p.role === roleId) ?? all[index]
  return { ...found, id: `${found.id}-t${index}` }
}

const monster = (wx: number, wz: number): FanMonster => ({ wx, wz, vx: 0, vz: 0, repathIn: 5 })

test('builds an original, deterministic roster with every role and camp NPCs first', () => {
  const a = buildBuiltinRoster('en', 20, 42)
  const b = buildBuiltinRoster('en', 20, 42)
  expect(a.map(p => p.name)).toEqual(b.map(p => p.name))
  expect(new Set(a.map(p => p.name)).size).toBe(20)
  expect(new Set(a.map(p => p.id)).size).toBe(20)
  expect(a.slice(0, FAN_ROLES.length).map(p => p.role)).toEqual(FAN_ROLES.map(r => r.id))
  expect(a.slice(0, 2).every(p => p.home === 'camp')).toBe(true)
  expect(a.every(p => p.id.startsWith('fan-') && p.sprite.kind === 'procedural')).toBe(true)
  expect(a.filter(p => p.questGiver).every(p => p.quest?.title && p.quest.objective)).toBe(true)
  expect(buildBuiltinRoster('zh', 100, 1)).toHaveLength(60)
  expect(buildBuiltinRoster('ja', 1, 1)).toHaveLength(4)
})

test('turns NPC library entries into roster profiles that keep their sprite and lines', () => {
  const entry = newNpcEntry({ id: 'tea-seller', displayName: 'Tea Seller', role: 'merchant', sheet: { width: 64, height: 32 },
    clips: gridClips(64, 32, 2, ['walk'], 6), meta: { description: 'Sells tea by the old bridge.', tags: ['tea'] } })
  const profile = profileFromLibrary({ ...entry, dialogue: { lines: ['Warm tea, two coins!'], voiceLang: '' } }, 'en', 3)
  expect(profile).toMatchObject({ id: 'lib-tea-seller', name: 'Tea Seller', canTrade: true, background: 'Sells tea by the old bridge.', lines: ['Warm tea, two coins!'] })
  expect(profile.sprite).toMatchObject({ kind: 'library', npcId: 'tea-seller' })
  expect(defaultGameplay('merchant').role).toBe('merchant')
})

test('simulates deterministically for the same seed and only takes legal actions', () => {
  const roster = buildBuiltinRoster('en', 14, 9)
  const runOnce = () => {
    const env = world([monster(60, 40), monster(-120, -80)])
    const sim = new FanWorldSim(123, text)
    sim.setRoster(roster)
    run(sim, env, 300)
    return sim.npcs.map(npc => [npc.profile.id, Math.round(npc.x), Math.round(npc.z), npc.action?.option.id ?? '', npc.wood])
  }
  expect(runOnce()).toEqual(runOnce())
  const env = world()
  const sim = new FanWorldSim(5, text)
  sim.setRoster(roster)
  run(sim, env, 1)
  for (const npc of sim.npcs) {
    expect(npc.lastDecision?.source).toBe('rule')
    const menu = buildMenu(sim, npc, perceive(sim, npc), () => 0.5)
    expect(menu.map(o => o.type)).toEqual(expect.arrayContaining(['wander', 'hold']))
  }
  const camp = sim.npcs.filter(npc => npc.profile.home === 'camp')
  expect(camp.every(npc => Math.hypot(npc.x, npc.z) < 80)).toBe(true)
})

test('menus offer gathering, delivery, level-up, flee and attack options when they apply', () => {
  const env = world([monster(30, 20)])
  const sim = new FanWorldSim(11, text)
  sim.setRoster([roleProfile('woodcutter')])
  run(sim, env, 1)
  const npc = sim.npcs[0]
  Object.assign(npc, { x: 0, z: 0, wood: 2, xp: xpToNext(1), hp: 20 })
  const menu = buildMenu(sim, npc, perceive(sim, npc), () => 0)
  const types = menu.map(o => o.type)
  expect(types).toEqual(expect.arrayContaining(['gather_wood', 'deliver_wood', 'level_up', 'flee', 'rest_village']))
  expect(types).not.toContain('attack_monster')
  expect(menu.find(o => o.type === 'gather_wood')?.id).toMatch(/^gather_wood@-?\d+,-?\d+$/)
  expect(chooseRuleOption(menu).type).toBe('flee')
  npc.hp = npc.maxHp
  const brave = buildMenu(sim, npc, perceive(sim, npc), () => 0)
  expect(brave.find(o => o.type === 'attack_monster' || o.type === 'attack_boss')?.targetId).toMatch(/^m\d+$/)
})

test('workers chop, deliver wood to town and level up, writing events', () => {
  const env = world()
  const sim = new FanWorldSim(3, text)
  sim.setRoster([roleProfile('woodcutter')])
  run(sim, env, 1)
  const npc = sim.npcs[0]
  Object.assign(npc, { x: 0, z: 0 })
  const chop = buildMenu(sim, npc, perceive(sim, npc), () => 0).find(o => o.type === 'gather_wood')!
  startAction(sim, npc, chop, 'rule', 'test', '')
  run(sim, env, 200)
  expect(npc.wood).toBeGreaterThanOrEqual(1)
  const [tix, tiz] = chop.targetId!.split(',').map(Number)
  expect(sim.isTreeGone(tix, tiz)).toBe(true)
  Object.assign(npc, { wood: 3, action: null })
  const deliver = buildMenu(sim, npc, perceive(sim, npc), () => 0).find(o => o.type === 'deliver_wood')!
  startAction(sim, npc, deliver, 'rule', 'test', '')
  run(sim, env, 900)
  expect(sim.townStock.wood).toBeGreaterThanOrEqual(3)
  expect(sim.events.some(e => e.kind === 'deliver' && e.text.includes(npc.profile.name))).toBe(true)
  Object.assign(npc, { xp: 100, action: null })
  const level = buildMenu(sim, npc, perceive(sim, npc), () => 0).find(o => o.type === 'level_up')!
  startAction(sim, npc, level, 'rule', 'test', '')
  run(sim, env, 90)
  expect(npc.level).toBe(2)
  expect(npc.maxHp).toBe(70)
  expect(sim.events.some(e => e.kind === 'level' && e.text === `${npc.profile.name} reached Lv.2.`)).toBe(true)
})

test('NPCs fight monsters, bosses drop gear and LLM decisions are validated against the menu', () => {
  const target = monster(20, 0)
  const env = world([target])
  const sim = new FanWorldSim(17, text)
  sim.setRoster([roleProfile('guard')])
  run(sim, env, 1)
  const npc = sim.npcs[0]
  Object.assign(npc, { x: 0, z: 0, level: 6, hp: 200, maxHp: 200 })
  const info = sim.monsterInfo(target)
  Object.assign(info, { boss: true, hp: 30 })
  const result = sim.applyExternalDecision(npc.profile.id, `attack_boss@${info.id}`, 'Glory awaits', 'For the town!', 'bad')
  expect(result.status).toBe('applied')
  expect(npc.lastDecision).toMatchObject({ source: 'llm', reason: 'Glory awaits', line: 'For the town!' })
  run(sim, env, 120)
  expect(env.monsters).not.toContain(target)
  expect(npc.bossGear).toBe(true)
  expect(sim.events.map(e => e.kind)).toEqual(expect.arrayContaining(['kill', 'gear']))
  const fallback = sim.applyExternalDecision(npc.profile.id, 'teleport@moon', 'x', 'y', 'Not on the menu')
  expect(fallback.status).toBe('fallback')
  expect(npc.lastDecision).toMatchObject({ source: 'fallback', reason: 'Not on the menu', line: '' })
})

test('parses batched LLM replies strictly and builds a prompt with every legal menu', () => {
  const env = world([monster(40, 0)])
  const sim = new FanWorldSim(2, text)
  sim.setRoster(buildBuiltinRoster('en', 6, 4))
  run(sim, env, 1)
  const batch = pickBatch(sim, 3, 0, new Map())
  expect(batch).toHaveLength(3)
  const inputs: FanLlmNpcInput[] = batch.map(npc => llmNpcInput(sim, npc))
  const prompt = buildDecisionPrompt(inputs, { clock: '08:00', timeOfDay: 'day', weather: 'snow', battleRoyale: false }, 'ja')
  const json = JSON.parse(prompt.slice(prompt.indexOf('INPUT:') + 6))
  expect(json.npcs.map((n: FanLlmNpcInput) => n.id)).toEqual(inputs.map(i => i.id))
  expect(json.npcs[0].menu.length).toBeGreaterThan(1)
  expect(prompt).toContain('Japanese')
  const [a, b, c] = inputs
  const reply = '```json\n' + JSON.stringify({ decisions: [
    { npcId: a.id, optionId: a.menu[0].id, reason: 'go\u0007 now', line: 'x'.repeat(200) },
    { npcId: b.id, optionId: 'made-up' },
  ] }) + '\n```'
  const parsed = parseDecisionReply(reply, [a, b, c])
  expect(parsed.error).toBeNull()
  expect(parsed.decisions).toEqual([{ npcId: a.id, optionId: a.menu[0].id, reason: 'go  now', line: 'x'.repeat(80) }])
  expect(parsed.problems).toEqual([{ npcId: b.id, problem: 'invalid-option' }, { npcId: c.id, problem: 'missing' }])
  const ordered = parseDecisionReply(JSON.stringify({ decisions: [{ optionId: a.menu[1].id }] }), [a])
  expect(ordered.decisions[0].optionId).toBe(a.menu[1].id)
  expect(parseDecisionReply('I think they should wander.', [a]).error).toBe('not-json')
  expect(parseDecisionReply('{"choice":1}', [a]).error).toBe('no-decisions')
  expect(cleanText('a\u0000b\nc', 10)).toBe('a b c')
})

test('sanitises LLM settings, applies URL overrides and never stores credentials', () => {
  const clean = sanitizeLlmSettings({ enabled: 'yes', provider: 'openai', model: 'bad model!', temperature: 9, timeoutMs: 1, batchSize: 50, apiKey: 'secret' })
  expect(clean).toEqual({ ...DEFAULT_LLM_SETTINGS, temperature: 2, timeoutMs: 5000, batchSize: 8 })
  expect(Object.keys(clean)).not.toContain('apiKey')
  const url = applyUrlOverrides(DEFAULT_LLM_SETTINGS, '?fanai_llm=1&fanai_provider=qwen&fanai_model=qwen3-vl-plus&fanai_temp=0.2&fanai_batch=2&fanai_interval=9000')
  expect(url).toMatchObject({ enabled: true, provider: 'qwen', model: 'qwen3-vl-plus', temperature: 0.2, batchSize: 2, intervalMs: 9000 })
})

test('answers dialogue with world context and rule-based replies in three languages', () => {
  expect(classifyIntent('Any quests for me?')).toBe('quest')
  expect(classifyIntent('你这里能交易什么？')).toBe('trade')
  expect(classifyIntent('このあたりは危険？')).toBe('area')
  expect(classifyIntent('さようなら')).toBe('bye')
  expect(classifyIntent('The weather is odd.')).toBe('chat')
  const ctx: FanDialogueContext = {
    npc: { name: 'Mara', roleLabel: 'Innkeeper', faction: 'Frostmere Watch', background: 'Runs the inn.', level: 2, hp: 50, maxHp: 70, mood: 'calm',
      action: 'Hold position', canTrade: false, questGiver: true, quest: { title: 'Hearth wood', objective: 'Deliver 4 wood.' }, skills: ['Brewing'],
      lines: [], wood: 1, herbs: 0, coins: 5 },
    world: { area: 'town', areaLabel: 'Town', weather: 'light snow', timeOfDay: 'dusk', timeLabel: 'dusk', clock: '17:30', safety: 'caution',
      safetyLabel: 'caution', landmarks: ['Town (0 m north)'], resources: [], threats: ['a monster (12 m east)'] },
    townWood: 9, playerName: 'Traveler',
  }
  expect(fallbackReply('quest', ctx, 'en')).toContain('"Hearth wood". Deliver 4 wood.')
  expect(fallbackReply('trade', ctx, 'en')).toContain('I am no trader')
  expect(fallbackReply('area', ctx, 'en')).toContain('a monster (12 m east)')
  expect(fallbackReply('greet', ctx, 'zh')).toContain('Mara')
  expect(fallbackReply('bye', ctx, 'ja')).toContain('a monster (12 m east)')
  const persona = buildPersonaPrompt(ctx, 'en')
  for (const part of ['Mara', 'Innkeeper', 'Town', 'light snow', 'dusk', 'a monster (12 m east)', 'Hearth wood', 'Can trade: no', 'English']) {
    expect(persona).toContain(part)
  }
})

test('long chats still open with the player and carry the persona in the first user message', () => {
  const turns: FanChatTurn[] = []
  for (let i = 1; i <= 12; i++) turns.push({ speaker: 'player', text: `p${i}` }, { speaker: 'npc', text: `n${i}` })
  turns.push({ speaker: 'player', text: 'p13' })
  const messages = buildChatMessages(turns, 'PERSONA', 'Traveler')
  expect(messages[0]).toEqual({ role: 'user', text: 'PERSONA\n\nTraveler: p4' })
  expect(messages).toHaveLength(FAN_HISTORY_TURNS - 1)
  expect(messages.at(-1)).toEqual({ role: 'user', text: 'p13' })
  expect(messages.every((m, i) => m.role === (i % 2 === 0 ? 'user' : 'assistant'))).toBe(true)
  expect(messages.slice(1).some(m => m.text.includes('PERSONA'))).toBe(false)
  expect(buildChatMessages([{ speaker: 'player', text: 'hi' }], 'P', 'T')).toEqual([{ role: 'user', text: 'P\n\nT: hi' }])
})

test('battle royale shrinks the zone, poisons, heals with held G, feigns and names a winner', () => {
  const br = createBattleRoyale({ x: 0, z: 0 }, 0)
  expect(zoneRadius(br, 10_000)).toBe(BR_START_RADIUS)
  expect(zoneRadius(br, 70_000)).toBeCloseTo(BR_START_RADIUS * 0.66)
  expect(zoneRadius(br, 275_000)).toBeCloseTo(BR_START_RADIUS * 0.07)
  expect(zoneRadius(br, BR_CLOSED_AT_S * 1000)).toBe(0)
  expect(zoneRadius(br, 900_000)).toBe(0)
  expect(insideZone(br, { x: 500, z: 0 }, 0)).toBe(true)
  expect(insideZone(br, { x: 500, z: 0 }, 90_000)).toBe(false)
  expect(insideZone(br, { x: 0, z: 0 }, 300_000)).toBe(true)
  expect(insideZone(br, { x: 0, z: 0 }, BR_CLOSED_AT_S * 1000)).toBe(false)
  br.player.hp = 40
  br.medkits = [{ id: 'kit-1', x: 10, z: 0 }]
  const hold = (seconds: number, bite: { damage: number; killer: 'monster' } | null = null) => {
    let last = null
    for (let t = 0; t < seconds; t += 0.1) last = stepPlayerBr(br, { now: 1000, dt: 0.1, pos: { x: 0, z: 0 }, holdG: true, bite }, 5) ?? last
    return last
  }
  hold(1.5)
  expect(br.player.hold).toMatchObject({ kind: 'pickup' })
  stepPlayerBr(br, { now: 1000, dt: 0.1, pos: { x: 0, z: 0 }, holdG: true, bite: { damage: 4, killer: 'monster' } }, 5)
  expect(br.player.hold).toBeNull()
  expect(hold(3.2)).toBe('picked')
  expect(br.player.medkits).toBe(1)
  expect(hold(3.2)).toBe('healed')
  expect(br.player.hp).toBe(86)
  br.medkits = [{ id: 'kit-2', x: 600, z: 0 }]
  br.player.hp = 30
  expect(stepPlayerBr(br, { now: 90_000, dt: 0.1, pos: { x: 600, z: 0 }, holdG: true, bite: null }, 5)).toBe('instant')
  expect(br.player.hp).toBeCloseTo(79.5)
  br.player.feigning = true
  stepPlayerBr(br, { now: 1000, dt: 0.1, pos: { x: 0, z: 0 }, holdG: false, bite: { damage: 50, killer: 'boss' } }, 5)
  expect(br.player.hp).toBeCloseTo(79.5)
  expect(settleWinner(br, ['Ada'], 'Traveler')).toBeNull()
  expect(settleWinner(br, [], 'Traveler')).toBe('Traveler')
  expect(br.over).toBe(true)
})

test('the sim eliminates NPCs by poison, freezes a feigning player and reports the winner', () => {
  const env = world()
  const sim = new FanWorldSim(8, text)
  sim.setRoster(buildBuiltinRoster('en', 4, 2))
  run(sim, env, 1)
  sim.startBattleRoyale()
  expect(sim.events.at(-1)?.text).toBe('Battle royale started with 4 NPCs.')
  expect(sim.br?.medkits.length).toBeGreaterThan(0)
  sim.toggleFeign()
  expect(sim.isPlayerFrozen()).toBe(true)
  sim.toggleFeign()
  const [victim, ...rest] = sim.npcs
  Object.assign(victim, { x: 5000, z: 0, hp: 0.1, action: null })
  run(sim, env, 3)
  expect(victim.status).toBe('eliminated')
  expect(sim.events.some(e => e.kind === 'eliminated' && e.text === `${victim.profile.name} was eliminated by the zone. NPCs alive: 3.`)).toBe(true)
  for (const npc of rest) Object.assign(npc, { x: 5000, z: 0, hp: 0.1, action: null })
  run(sim, env, 3)
  expect(sim.br?.winner).toBe('Traveler')
  const snap = snapshotWorld(sim, null)
  expect(snap.br).toMatchObject({ over: true, winner: 'Traveler', alive: 0 })
  expect(snap.br?.eliminations.map(e => e.killer)).toEqual(['poison', 'poison', 'poison', 'poison'])
})

test('a full battle royale match ends with a winner without any scripted HP or position edits', () => {
  for (const seed of [1, 2, 3]) {
    const env = world()
    const sim = new FanWorldSim(seed, text)
    sim.setRoster(buildBuiltinRoster('en', 18, seed))
    run(sim, env, 1)
    sim.startBattleRoyale()
    // The player walks far out of the zone and falls to the poison; the NPCs play the match out alone.
    env.player = { x: 2500, z: 0 }
    const names = sim.npcs.map(npc => npc.profile.name)
    for (let s = 0; s < BR_CLOSED_AT_S + 60 && !sim.br?.over; s++) run(sim, env, 10, 0.1)
    const br = sim.br!
    expect(br.over).toBe(true)
    expect(br.player.status).toBe('eliminated')
    expect(names).toContain(br.winner)
    expect(sim.npcs.filter(npc => npc.status === 'active').length).toBeLessThanOrEqual(1)
    expect(sim.events.at(-1)?.text).toBe(`Match over. Winner: ${br.winner}.`)
    expect(snapshotWorld(sim, null).br).toMatchObject({ over: true, winner: br.winner })
  }
})

test('during a battle royale wandering, patrol and flight stay inside the safe zone', () => {
  const env = world()
  const sim = new FanWorldSim(6, text)
  sim.setRoster(buildBuiltinRoster('en', 18, 6))
  run(sim, env, 1)
  sim.startBattleRoyale()
  expect(sim.npcs.every(npc => npc.home.x === npc.x && npc.home.z === npc.z)).toBe(true)
  const br = sim.br!
  sim.now = br.startedAt + 210_000
  const reach = zoneRadius(br, sim.now) * 0.7
  const wild = sim.npcs.find(npc => npc.profile.home === 'wild')!
  const town = sim.npcs.find(npc => npc.profile.home === 'town')!
  Object.assign(wild, { x: 100, z: 0 })
  Object.assign(town, { x: 0, z: 100, home: { x: 2000, z: 0 } })
  const option = (type: 'wander' | 'patrol' | 'flee', target: { x: number; z: number } | null = null) => ({
    id: type, type, label: type, targetId: null, target, risk: 'low' as const, score: 0,
  })
  for (let i = 0; i < 20; i++) {
    for (const [npc, type] of [[wild, 'wander'], [town, 'wander'], [town, 'patrol']] as const) {
      startAction(sim, npc, option(type), 'rule', 'test', '')
      expect(Math.hypot(npc.action!.dest!.x, npc.action!.dest!.z)).toBeLessThanOrEqual(reach + 1e-6)
    }
  }
  startAction(sim, wild, option('flee', { x: 0, z: 0 }), 'rule', 'test', '')
  const fled = wild.action!.dest!
  expect(Math.hypot(fled.x, fled.z)).toBeCloseTo(reach)
  expect(fled.x).toBeGreaterThan(0)
  sim.stopBattleRoyale()
  expect(Math.hypot(town.home.x - env.town.x, town.home.z - env.town.z)).toBeLessThan(Math.min(env.town.halfX, env.town.halfZ))
})

test('the inspector snapshot exposes context, scored menu, memories and events', () => {
  const env = world([monster(30, 30)])
  const sim = new FanWorldSim(21, text)
  sim.setRoster(buildBuiltinRoster('en', 6, 3))
  run(sim, env, 60)
  const snap = snapshotWorld(sim, null)
  const n = snap.nearest!
  expect(n.name).toBe(snap.npcs[0].name)
  expect(n.context.weather).toBe('light snow')
  expect(n.context.landmarks[0]).toMatch(/^Town \(\d+ m (north|south|east|west)\)$/)
  expect(n.menu.length).toBeGreaterThan(1)
  expect([...n.menu].sort((a, b) => b.score - a.score)).toEqual(n.menu)
  expect(n.lastDecision?.source).toBe('rule')
  expect(snap.clock).toMatch(/^\d\d:\d\d$/)
})

test('a language switch renames NPCs in place while a new roster respawns them', () => {
  const env = world()
  const sim = new FanWorldSim(4, text)
  sim.setRoster(buildBuiltinRoster('en', 6, 3))
  run(sim, env, 90)
  const before = sim.npcs.map(npc => [npc.x, npc.z])
  const first = sim.npcs[0]
  sim.setRoster(buildBuiltinRoster('zh', 6, 3))
  run(sim, env, 1)
  expect(sim.npcs[0]).toBe(first)
  expect(first.profile.roleLabel).toBe('营地看守')
  expect(sim.npcs.map(npc => [npc.x, npc.z]).every(([x, z], i) => Math.hypot(x - before[i][0], z - before[i][1]) < 5)).toBe(true)
  sim.setRoster(buildBuiltinRoster('zh', 7, 3))
  run(sim, env, 1)
  expect(sim.npcs).toHaveLength(7)
  expect(sim.npcs[0]).not.toBe(first)
})
