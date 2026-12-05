// Directional clip sets for library NPCs: guessing them from clip names such as
// "walk_down", "run_up_left", "行走_朝左" or "attack_ne", and keeping them valid
// when the sheet's clips or the 4/8 direction mode change.
import {
  NPC_DIRECTIONS_4, NPC_DIRECTIONS_8, NPC_STANDARD_CLIPS,
  type NpcDirection, type NpcDirections, type NpcDirectionSet, type NpcStandardClip,
} from './npcLibrary'

const ACTION_WORDS: Record<NpcStandardClip, readonly string[]> = {
  idle: ['idle', 'stand', '待机', '待機', '站立'],
  walk: ['walk', '行走', '步行', '歩'],
  run: ['run', '奔跑', '跑', '走る'],
  attack: ['attack', 'slash', 'strike', '攻击', '攻撃'],
  hit: ['hit', 'hurt', 'damage', '受伤', '受击', '被弾', 'ダメージ'],
}

/** Direction words, diagonals first so "down_left" is not read as "down". Latin words must stand alone. */
const DIRECTION_WORDS: ReadonlyArray<readonly [NpcDirection, readonly string[]]> = [
  ['down_left', ['down_left', 'downleft', 'front_left', 'frontleft', 'southwest', 'sw', '左下', '下左', '左前']],
  ['down_right', ['down_right', 'downright', 'front_right', 'frontright', 'southeast', 'se', '右下', '下右', '右前']],
  ['up_left', ['up_left', 'upleft', 'back_left', 'backleft', 'northwest', 'nw', '左上', '上左', '左后']],
  ['up_right', ['up_right', 'upright', 'back_right', 'backright', 'northeast', 'ne', '右上', '上右', '右后']],
  ['down', ['down', 'front', 'south', 's', '朝下', '向下', '正面', '下向き']],
  ['up', ['up', 'back', 'north', 'n', '朝上', '向上', '背面', '上向き']],
  ['left', ['left', 'west', 'w', '朝左', '向左', '左向き']],
  ['right', ['right', 'east', 'e', '朝右', '向右', '右向き']],
]

const latin = (word: string) => /^[a-z_]+$/.test(word)
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function hasWord(name: string, word: string): boolean {
  if (!latin(word)) return name.includes(word)
  return new RegExp(`(^|[^a-z])${escape(word)}($|[^a-z])`).test(name)
}

/** The gameplay action a clip name plays, or null. */
export function clipAction(name: string): NpcStandardClip | null {
  const lower = name.toLowerCase()
  return NPC_STANDARD_CLIPS.find(action => ACTION_WORDS[action].some(word => hasWord(lower, word))) ?? null
}

/** The screen direction a clip name faces, or null. Camel case such as "walkDownLeft" counts as separate words. */
export function clipDirection(name: string): NpcDirection | null {
  const lower = name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s·.-]+/g, '_')
  return DIRECTION_WORDS.find(([, words]) => words.some(word => hasWord(lower, word)))?.[0] ?? null
}

/**
 * Directional sets read from clip names: every action that has clips for at least two directions. Mode 8 when any
 * diagonal is present. Returns undefined when the names describe no directional set.
 */
export function guessDirections(names: readonly string[]): NpcDirections | undefined {
  const clips: Partial<Record<NpcStandardClip, NpcDirectionSet>> = {}
  for (const name of names) {
    const action = clipAction(name), direction = clipDirection(name)
    if (!action || !direction || clips[action]?.[direction]) continue
    clips[action] = { ...clips[action], [direction]: name }
  }
  const kept = Object.fromEntries(Object.entries(clips).filter(([, set]) => Object.keys(set).length >= 2)) as NpcDirections['clips']
  if (!Object.keys(kept).length) return undefined
  const diagonal = Object.values(kept).some(set => Object.keys(set ?? {}).some(key => key.includes('_')))
  return { mode: diagonal ? 8 : 4, clips: kept }
}

/** Directions a mode uses. */
export function directionsOf(mode: 4 | 8): readonly NpcDirection[] {
  return mode === 8 ? NPC_DIRECTIONS_8 : NPC_DIRECTIONS_4
}

/**
 * The set restricted to a mode and to clips that exist; actions left without any direction are dropped, and the
 * whole value becomes undefined when nothing remains.
 */
export function fitDirections(value: NpcDirections | undefined, mode: 4 | 8, clipNames: readonly string[]): NpcDirections | undefined {
  if (!value) return undefined
  const allowed = directionsOf(mode)
  const clips = Object.fromEntries(Object.entries(value.clips).flatMap(([action, set]) => {
    const kept = Object.fromEntries(Object.entries(set ?? {}).filter(([dir, clip]) => allowed.includes(dir as NpcDirection) && clipNames.includes(clip)))
    return Object.keys(kept).length ? [[action, kept]] : []
  })) as NpcDirections['clips']
  return Object.keys(clips).length ? { mode, clips } : undefined
}

/** One action's clip for one direction set to `clip`, or cleared when `clip` is empty. */
export function withDirectionClip(value: NpcDirections | undefined, mode: 4 | 8, action: NpcStandardClip, direction: NpcDirection, clip: string): NpcDirections | undefined {
  const current = value ?? { mode, clips: {} }
  const set = Object.fromEntries(Object.entries(current.clips[action] ?? {}).filter(([dir]) => dir !== direction))
  const clips = { ...current.clips, [action]: clip ? { ...set, [direction]: clip } : set }
  const kept = Object.fromEntries(Object.entries(clips).filter(([, s]) => Object.keys(s ?? {}).length)) as NpcDirections['clips']
  return Object.keys(kept).length ? { mode, clips: kept } : undefined
}
