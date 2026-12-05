// Turns the Wuxia roster (hero, companion, rival, merchant) into NPC library records for the Godot export:
// a chosen library NPC or the built-in placeholder, with the roster's name, lines and role parameters applied.
import { newNpcEntry, npcSlug, NPC_ID_PATTERN, resolveClip, type NpcEntry, type NpcGameplay } from './npcLibrary'
import type { NpcRecord } from './npcLibraryArchive'
import { PLACEHOLDER_DIRECTIONS, placeholderSheet } from './wuxiaPlaceholderArt'
import { SLOT_ROLES, type WuxiaActor, type WuxiaLang, type WuxiaSlot } from './wuxiaProject'

export interface RosterRecord { slot: WuxiaSlot; record: NpcRecord; placeholder: boolean }

const VOICES: Readonly<Record<WuxiaLang, string>> = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP' }

/** NPC record for a slot's built-in placeholder figure. */
export function placeholderRecord(slot: WuxiaSlot, displayName: string): NpcRecord {
  const sheet = placeholderSheet(slot)
  const npc = newNpcEntry({ id: slot, displayName, role: SLOT_ROLES[slot], sheet: { width: sheet.width, height: sheet.height }, clips: sheet.clips, directions: PLACEHOLDER_DIRECTIONS,
    meta: { style: 'pixel', category: 'wuxia-placeholder', description: 'FrameRonin built-in placeholder figure.' } })
  return { npc, pack: 'wuxia-dream', sprite: new Blob([sheet.png as BlobPart], { type: 'image/png' }), savedAt: 0 }
}

/** Unique export id per slot, so one library NPC can fill two slots with different roles. */
function exportId(slot: WuxiaSlot, base: NpcEntry, placeholder: boolean): string {
  if (placeholder) return slot
  const id = `${slot}-${npcSlug(base.id) || 'npc'}`.slice(0, 64).replace(/-+$/, '')
  return NPC_ID_PATTERN.test(id) ? id : slot
}

/** The slot's role parameters, with the rival's attack clip moved to a clip the sprite actually has. */
function fittedGameplay(actor: WuxiaActor, base: NpcEntry): NpcGameplay {
  const g = actor.gameplay
  if (g.role !== 'enemy') return g
  if (Object.hasOwn(base.clips, resolveClip(base, g.attackClip))) return g
  const attack = Object.hasOwn(base.clips, resolveClip(base, 'attack')) ? 'attack' : Object.keys(base.clips)[0] ?? 'idle'
  return { ...g, attackClip: attack }
}

/** One record per slot, in roster order. Missing library NPCs fall back to the placeholder figure. */
export function rosterRecords(roster: readonly WuxiaActor[], library: readonly NpcRecord[], lang: WuxiaLang): RosterRecord[] {
  return roster.map(actor => {
    const found = actor.source === 'library' ? library.find(record => record.npc.id === actor.npcId) : undefined
    const base = found ?? placeholderRecord(actor.slot, actor.name)
    const placeholder = !found
    const npc: NpcEntry = {
      ...base.npc,
      id: exportId(actor.slot, base.npc, placeholder),
      meta: { ...base.npc.meta, displayName: actor.name },
      gameplay: fittedGameplay(actor, base.npc),
      dialogue: { lines: actor.lines, voiceLang: base.npc.dialogue.voiceLang || VOICES[lang] },
    }
    return { slot: actor.slot, record: { ...base, npc }, placeholder }
  })
}
