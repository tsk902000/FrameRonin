// Builds the fanAIworld NPC roster from the original built-in roles and from the
// user's local NPC library (spritebook-npc/1 records).
import type { NpcEntry } from '../npcLibrary'
import { FAN_FACTIONS, FAN_HAIR_COLOURS, FAN_NAMES, FAN_ROLES, FAN_SKIN_TONES, type FanRoleDef } from './rosterData'
import type { FanLang, FanLook, FanNpcProfile, FanTemperament } from './types'

export const FAN_ROSTER_MIN = 4
export const FAN_ROSTER_MAX = 60

/** Small deterministic PRNG (mulberry32) so a seed always gives the same world. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length) % list.length]
const jitter = (rng: () => number, value: number): number => Math.min(1, Math.max(0, value + (rng() - 0.5) * 0.3))

function lookFor(role: Pick<FanRoleDef, 'palette' | 'accessory'>, rng: () => number): FanLook {
  return {
    skin: pick(rng, FAN_SKIN_TONES),
    hair: pick(rng, FAN_HAIR_COLOURS),
    top: role.palette.top,
    bottom: role.palette.bottom,
    accent: role.palette.accent,
    accessory: role.accessory,
    hairStyle: Math.floor(rng() * 3) as 0 | 1 | 2,
  }
}

function temperamentFor(base: FanTemperament, rng: () => number): FanTemperament {
  return { bravery: jitter(rng, base.bravery), sociability: jitter(rng, base.sociability), diligence: jitter(rng, base.diligence), greed: jitter(rng, base.greed) }
}

function profileFromRole(role: FanRoleDef, index: number, name: string, lang: FanLang, rng: () => number): FanNpcProfile {
  const faction = pick(rng, FAN_FACTIONS)[lang]
  return {
    id: `fan-${index + 1}-${role.id}`,
    name,
    role: role.id,
    roleLabel: role.label[lang],
    faction,
    background: role.background[lang].replace('{faction}', faction),
    home: role.home,
    canTalk: true,
    canTrade: role.canTrade,
    questGiver: role.questGiver,
    quest: role.quest ? { title: role.quest.title[lang], objective: role.quest.objective[lang] } : null,
    skills: role.skills.map(skill => skill[lang]),
    tags: [role.home, role.id],
    temperament: temperamentFor(role.temperament, rng),
    sprite: { kind: 'procedural', look: lookFor(role, rng) },
    lines: [],
  }
}

/** Unique names: a shuffled pool, numbered once it runs out. */
function namePool(lang: FanLang, size: number, rng: () => number): string[] {
  const names = [...FAN_NAMES[lang]]
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[names[i], names[j]] = [names[j], names[i]]
  }
  return Array.from({ length: size }, (_, i) => names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ''))
}

/**
 * The original built-in roster. The first NPCs are the camp keeper and the bard,
 * who stay near the starting camp; every role appears once before any repeats.
 */
export function buildBuiltinRoster(lang: FanLang, count: number, seed: number): FanNpcProfile[] {
  const size = Math.max(FAN_ROSTER_MIN, Math.min(FAN_ROSTER_MAX, Math.floor(count)))
  const rng = seededRandom(seed)
  const names = namePool(lang, size, rng)
  return names.map((name, index) => {
    const role = index < FAN_ROLES.length ? FAN_ROLES[index] : pick(rng, FAN_ROLES.slice(2))
    return profileFromRole(role, index, name, lang, rng)
  })
}

const LIBRARY_ROLE: Record<NpcEntry['gameplay']['role'], string> = {
  merchant: 'peddler', talker: 'scholar', party: 'guard', enemy: 'hunter', player: 'bard',
}

/** Turns a validated NPC library entry into a roster profile that draws its own sprite. */
export function profileFromLibrary(entry: NpcEntry, lang: FanLang, index: number): FanNpcProfile {
  const role = FAN_ROLES.find(item => item.id === LIBRARY_ROLE[entry.gameplay.role]) ?? FAN_ROLES[1]
  const rng = seededRandom(hashString(entry.id))
  const base = profileFromRole(role, index, entry.id, lang, rng)
  const description = entry.meta.description.trim()
  return {
    ...base,
    id: `lib-${entry.id}`,
    name: entry.meta.displayName.trim().slice(0, 40) || entry.id,
    background: description ? description.slice(0, 240) : base.background,
    canTrade: entry.gameplay.role === 'merchant' || base.canTrade,
    temperament: entry.gameplay.role === 'enemy' ? { ...base.temperament, bravery: 0.95 } : base.temperament,
    tags: [...entry.meta.tags.slice(0, 6), 'library'],
    sprite: { kind: 'library', npcId: entry.id, look: base.sprite.look },
    lines: entry.dialogue.lines.map(line => line.trim()).filter(Boolean).slice(0, 12),
  }
}

/** Camp NPCs, then library NPCs, then the rest of the built-ins, cut to `count`. */
export function mergeRoster(library: readonly FanNpcProfile[], builtin: readonly FanNpcProfile[], count: number): FanNpcProfile[] {
  const size = Math.max(FAN_ROSTER_MIN, Math.min(FAN_ROSTER_MAX, Math.floor(count)))
  const camp = builtin.filter(npc => npc.home === 'camp')
  const rest = builtin.filter(npc => npc.home !== 'camp')
  return [...camp, ...library, ...rest].slice(0, size)
}
