// Turns live simulation state into LLM batch inputs and dialogue context.
import { describeContext } from './context'
import type { FanDialogueContext } from './dialogue'
import type { FanLlmNpcInput, FanLlmWorldInput } from './llm'
import { distance, retrieveMemories, type FanNpcState } from './npcState'
import type { FanWorldSim } from './sim'
import { inspectNpc } from './snapshot'

/** Active NPCs nearest the player that were not asked within the cooldown. */
export function pickBatch(sim: FanWorldSim, size: number, cooldownMs: number, askedAt: ReadonlyMap<string, number>): FanNpcState[] {
  const player = sim.env.player
  return sim.npcs
    .filter(npc => npc.status === 'active' && !npc.engaged && sim.now - (askedAt.get(npc.profile.id) ?? -Infinity) >= cooldownMs)
    .sort((a, b) => distance(a, player) - distance(b, player))
    .slice(0, size)
}

export function llmNpcInput(sim: FanWorldSim, npc: FanNpcState): FanLlmNpcInput {
  const { menu, seen } = sim.menuFor(npc)
  const threats = seen.monsters.map(m => ({ x: m.monster.wx, z: m.monster.wz, boss: m.info.boss }))
  const context = describeContext(sim.env, {
    pos: { x: npc.x, z: npc.z }, camp: sim.camp, clockMinutes: sim.clockMinutes, threats,
    treeCount: seen.trees.length, herbCount: seen.herbs.length, outsideZone: !!sim.br && !seen.inZone,
  }, sim.text)
  return {
    id: npc.profile.id,
    name: npc.profile.name,
    role: npc.profile.roleLabel,
    faction: npc.profile.faction,
    level: npc.level,
    hp: `${Math.round(npc.hp)}/${npc.maxHp}`,
    mood: sim.text.moods[npc.mood],
    area: context.areaLabel,
    safety: context.safetyLabel,
    carrying: { wood: npc.wood, herbs: npc.herbs, coins: npc.coins, medkits: npc.medkits },
    threats: context.threats,
    memories: retrieveMemories(npc, sim.now, 3).map(memory => memory.text),
    menu: menu.map(option => ({ id: option.id, label: option.label, risk: option.risk })),
  }
}

export function llmWorldInput(sim: FanWorldSim): FanLlmWorldInput {
  const context = describeContext(sim.env, {
    pos: sim.env.player, camp: sim.camp, clockMinutes: sim.clockMinutes, threats: [], treeCount: 0, herbCount: 0, outsideZone: false,
  }, sim.text)
  return { clock: context.clock, timeOfDay: context.timeLabel, weather: context.weather, battleRoyale: !!sim.br }
}

export function dialogueContext(sim: FanWorldSim, npc: FanNpcState): FanDialogueContext {
  const view = inspectNpc(sim, npc)
  const p = npc.profile
  return {
    npc: {
      name: p.name, roleLabel: p.roleLabel, faction: p.faction, background: p.background, level: npc.level,
      hp: Math.round(npc.hp), maxHp: npc.maxHp, mood: view.mood, action: npc.lastDecision?.label ?? '', canTrade: p.canTrade,
      questGiver: p.questGiver, quest: p.quest, skills: p.skills, lines: p.lines, wood: npc.wood, herbs: npc.herbs, coins: npc.coins,
    },
    world: view.context,
    townWood: sim.townStock.wood,
    playerName: sim.text.playerName,
  }
}
