import { expect, test } from '@playwright/test'
import { BR_TRUCE_MS } from '../../src/lib/fanAIWorld/battleRoyale'
import { FAN_GAME_TEXT } from '../../src/lib/fanAIWorld/copy'
import { startAction } from '../../src/lib/fanAIWorld/executor'
import { buildBuiltinRoster } from '../../src/lib/fanAIWorld/roster'
import { FanWorldSim } from '../../src/lib/fanAIWorld/sim'
import { snapshotWorld } from '../../src/lib/fanAIWorld/snapshot'
import type { FanActionOption, FanActionType, FanMonster, FanWorldEnv } from '../../src/lib/fanAIWorld/types'

const text = FAN_GAME_TEXT.en
const DT = 1 / 30

function world(monsters: FanMonster[] = []): FanWorldEnv & { now: number } {
  const env = {
    now: 1000, dt: DT, tileWorld: 16, player: { x: 0, z: 0 }, monsters,
    town: { x: 0, z: -400, halfX: 120, halfZ: 90 }, huts: [{ x: 900, z: 0 }], weather: 'snow' as const,
    isWalkable: (x: number) => x > -3000,
    hasTree: () => false,
    terrainAt: (x: number) => (x > -3000 ? 'land' as const : 'water' as const),
    defeatMonster: (m: FanMonster) => { env.monsters = env.monsters.filter(item => item !== m) },
  }
  return env
}

function run(sim: FanWorldSim, env: FanWorldEnv & { now: number }, frames: number): void {
  for (let i = 0; i < frames; i++) {
    env.now += DT * 1000
    sim.step(env)
  }
}

function setup(seed = 5, count = 4) {
  const env = world()
  const sim = new FanWorldSim(seed, text)
  sim.setRoster(buildBuiltinRoster('en', count, seed))
  run(sim, env, 1)
  return { env, sim }
}

const ofType = (menu: readonly FanActionOption[], type: FanActionType) => menu.filter(option => option.type === type)

test('battle royale melee waits out the opening truce, then targets nearby NPCs and the player', () => {
  const { env, sim } = setup()
  sim.startBattleRoyale()
  const br = sim.br!
  const [a, b, c] = sim.npcs
  Object.assign(a, { x: 0, z: 0 })
  Object.assign(b, { x: 40, z: 0 })
  Object.assign(c, { x: -40, z: 0 })
  env.player = { x: 20, z: 30 }
  sim.env = env
  expect(ofType(sim.menuFor(a).menu, 'br_attack_rival')).toHaveLength(0)

  sim.now = br.startedAt + BR_TRUCE_MS + 1
  const open = ofType(sim.menuFor(a).menu, 'br_attack_rival').map(option => option.id)
  expect(open).toEqual(expect.arrayContaining([`br_attack_rival@${b.profile.id}`, `br_attack_rival@${c.profile.id}`, 'br_attack_rival@player']))

  // Late in the match the stronger of two equally close rivals is preferred.
  env.player = { x: 2000, z: 0 }
  Object.assign(b, { level: 5 })
  Object.assign(c, { level: 1 })
  sim.now = br.startedAt + 200_000
  const late = ofType(sim.menuFor(a).menu, 'br_attack_rival')
  expect(late[0].id).toBe(`br_attack_rival@${b.profile.id}`)

  // Once the zone is tiny the closest rival wins even against a stronger one further away.
  Object.assign(b, { x: 120, z: 0 })
  Object.assign(c, { x: 20, z: 0 })
  sim.now = br.startedAt + 300_000
  expect(ofType(sim.menuFor(a).menu, 'br_attack_rival')[0].id).toBe(`br_attack_rival@${c.profile.id}`)
})

test('an NPC can eliminate a rival in melee, which drops loot where it fell', () => {
  const { env, sim } = setup(7)
  sim.startBattleRoyale()
  env.now = sim.br!.startedAt + BR_TRUCE_MS + 500
  run(sim, env, 1)
  const [a, b] = sim.npcs
  Object.assign(a, { x: 0, z: 0, hp: a.maxHp })
  Object.assign(b, { x: 8, z: 0, hp: 3, action: null })
  env.player = { x: 0, z: 30 }
  const option = ofType(sim.menuFor(a).menu, 'br_attack_rival').find(item => item.targetId === b.profile.id)!
  startAction(sim, a, option, 'rule', 'test', '')
  for (let i = 0; i < 60 && b.status === 'active'; i++) run(sim, env, 1)
  expect(b.status).toBe('eliminated')
  const br = sim.br!
  expect(br.eliminations.at(-1)).toMatchObject({ name: b.profile.name, killer: 'rival', by: a.profile.name })
  expect(br.medkits.some(kit => kit.from === b.profile.name && Math.abs(kit.x - b.x) < 1)).toBe(true)
  expect(sim.events.some(event => event.text.startsWith(`${b.profile.name} was eliminated by ${a.profile.name}.`))).toBe(true)
  expect(snapshotWorld(sim, null).br?.eliminations[0]).toMatchObject({ killer: 'rival', by: a.profile.name })
})

test('NPC melee hurts and can eliminate the player, and late-match pacts dissolve', () => {
  const { env, sim } = setup(9)
  sim.startBattleRoyale()
  env.now = sim.br!.startedAt + BR_TRUCE_MS + 500
  run(sim, env, 1)
  const [a, b, c] = sim.npcs
  Object.assign(a, { x: 0, z: 0 })
  env.player = { x: 6, z: 0 }
  const option = ofType(sim.menuFor(a).menu, 'br_attack_rival').find(item => item.targetId === 'player')!
  startAction(sim, a, option, 'rule', 'test', '')
  for (let i = 0; i < 60 && sim.br!.player.hp === 100; i++) run(sim, env, 1)
  expect(sim.br!.player.hp).toBeLessThan(100)
  sim.br!.player.hp = 1
  for (let i = 0; i < 60 && sim.br!.player.status === 'alive'; i++) run(sim, env, 1)
  expect(sim.br!.player).toMatchObject({ status: 'eliminated', killer: 'rival' })
  expect(sim.events.some(event => event.text === 'You were eliminated by a rival.')).toBe(true)

  Object.assign(b, { allyId: c.profile.id })
  Object.assign(c, { allyId: b.profile.id })
  env.now = sim.br!.startedAt + 200_000
  run(sim, env, 1)
  expect([b.allyId, c.allyId]).toEqual([null, null])
  expect(sim.events.some(event => event.text === `${b.profile.name} and ${c.profile.name} split up under zone pressure.`
    || event.text === `${c.profile.name} and ${b.profile.name} split up under zone pressure.`)).toBe(true)
  expect(ofType(sim.menuFor(b).menu, 'pact')).toHaveLength(0)
})

test('an NPC walks up to the player to talk, waits and shows an offer', () => {
  const { env, sim } = setup(11, 8)
  const npc = sim.npcs.find(item => item.profile.canTalk)!
  for (const other of sim.npcs) if (other !== npc) Object.assign(other, { x: 2500, z: 2500, action: null })
  Object.assign(npc, { x: 120, z: 0, action: null })
  env.player = { x: 0, z: 0 }
  sim.env = env
  const talk = ofType(sim.menuFor(npc).menu, 'talk_player')[0]
  expect(talk).toMatchObject({ targetId: 'player', label: 'Go and talk to the traveler' })
  startAction(sim, npc, talk, 'rule', 'test', '')
  for (let i = 0; i < 400 && !sim.offer; i++) run(sim, env, 1)
  expect(sim.offer).toMatchObject({ npcId: npc.profile.id, kind: 'talk' })
  expect(Math.hypot(npc.x, npc.z)).toBeLessThan(40)
  expect(npc.action?.option.type).toBe('hold')
  expect(npc.bubble?.text).toBe('Traveler, got a moment?')
  expect(sim.events.at(-1)).toMatchObject({ kind: 'offer', text: `${npc.profile.name} walked over to talk (press F).` })
  expect(snapshotWorld(sim, null).offer).toMatchObject({ npcId: npc.profile.id, kind: 'talk' })
  // The NPC keeps waiting beside the player while the offer stands.
  const at = { x: npc.x, z: npc.z }
  run(sim, env, 90)
  expect(npc.action?.option.type).toBe('hold')
  expect(Math.hypot(npc.x - at.x, npc.z - at.z)).toBeLessThan(1)
  const other = sim.npcs.find(item => item !== npc && item.profile.canTalk)!
  Object.assign(other, { x: 100, z: 0 })
  expect(ofType(sim.menuFor(other).menu, 'talk_player')).toHaveLength(0)
  env.now += 11_000
  run(sim, env, 1)
  expect(snapshotWorld(sim, null).offer).toBeNull()
})

test('NPCs head for perceived landmarks, inspect the monster hut and approach other NPCs', () => {
  const { env, sim } = setup(13)
  const [a, b] = sim.npcs
  for (const other of sim.npcs.slice(2)) Object.assign(other, { x: -2500, z: 2500 })
  Object.assign(a, { x: 700, z: 0, action: null })
  Object.assign(b, { x: 620, z: 0, action: null })
  env.player = { x: 2600, z: 0 }
  sim.env = env
  const menu = sim.menuFor(a).menu
  expect(ofType(menu, 'move_landmark').map(option => option.label)).toContain('Head to the monster hut')
  expect(ofType(menu, 'inspect_object')[0]).toMatchObject({ label: 'Inspect the monster hut', risk: 'medium' })
  expect(ofType(menu, 'approach_npc')[0]).toMatchObject({ targetId: b.profile.id })

  Object.assign(a, { x: 300, z: 0 })
  const toCamp = ofType(sim.menuFor(a).menu, 'move_landmark').find(option => option.targetId === 'camp')!
  startAction(sim, a, toCamp, 'rule', 'test', '')
  for (let i = 0; i < 600 && !a.memories.some(m => m.text === 'Reached the starting camp'); i++) run(sim, env, 1)
  expect(a.memories.some(m => m.text === 'Reached the starting camp')).toBe(true)
})

test('allies flank a monster their partner fights, protect a hurt ally and kite when hurt', () => {
  const m: FanMonster = { wx: 30, wz: 0, vx: 0, vz: 0, repathIn: 5 }
  const env = world([m])
  const sim = new FanWorldSim(15, text)
  sim.setRoster(buildBuiltinRoster('en', 4, 15))
  run(sim, env, 1)
  const [a, b] = sim.npcs
  for (const other of sim.npcs.slice(2)) Object.assign(other, { x: -2500, z: 2500 })
  Object.assign(a, { x: 0, z: 0, allyId: b.profile.id, hp: a.maxHp })
  Object.assign(b, { x: 40, z: 0, allyId: a.profile.id })
  m.wx = 30
  m.wz = 0
  const info = sim.monsterInfo(m)
  info.boss = false
  startAction(sim, b, { id: `attack_monster@${info.id}`, type: 'attack_monster', label: 'attack', targetId: info.id, target: { x: 30, z: 0 }, risk: 'medium', score: 1 }, 'rule', 'test', '')
  expect(ofType(sim.menuFor(a).menu, 'flank')[0]).toMatchObject({ targetId: info.id, label: 'Flank a monster' })
  b.hp = b.maxHp * 0.4
  expect(ofType(sim.menuFor(a).menu, 'protect_ally')[0]).toMatchObject({ targetId: info.id, label: `Protect ally ${b.profile.name}` })
  a.hp = a.maxHp * 0.5
  const kite = ofType(sim.menuFor(a).menu, 'kite')[0]
  expect(kite).toMatchObject({ targetId: info.id, label: 'Kite a monster' })
  startAction(sim, a, kite, 'rule', 'test', '')
  expect(Math.hypot(a.action!.dest!.x - m.wx, a.action!.dest!.z - m.wz)).toBeGreaterThan(50)
})
