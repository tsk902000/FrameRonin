import catalog from '../../../skills/spritebook-local/assets/sequence/motions.json'
import type { Lang } from '../i18n/locales'

export type MotionCategory = 'turn' | 'move' | 'attack' | 'idle'
export type LocalizedText = Readonly<Record<Lang, string>>

export interface SequenceMotionPreset {
  id: string
  token: string
  aliases: readonly string[]
  category: MotionCategory
  duration: string
  frames: number
  direction: boolean
  name: LocalizedText
  prompt: LocalizedText
}

export const MOTION_CATEGORIES: readonly MotionCategory[] = ['turn', 'move', 'attack', 'idle']

function isCategory(value: string): value is MotionCategory {
  return (MOTION_CATEGORIES as readonly string[]).includes(value)
}

/** The catalog is shared with the companion CLI, so a malformed entry fails loudly at start-up. */
function checkedPresets(): SequenceMotionPreset[] {
  return catalog.presets.map((entry) => {
    if (!isCategory(entry.category) || !Number.isInteger(entry.frames) || entry.frames < 2 || entry.frames > 256) {
      throw new Error('Invalid motion preset ' + entry.id)
    }
    return { ...entry, category: entry.category }
  })
}

export const SEQUENCE_MOTION_PRESETS: readonly SequenceMotionPreset[] = checkedPresets()

export function searchMotionPresets(
  category: MotionCategory | 'all',
  query: string,
): SequenceMotionPreset[] {
  const needle = query.trim().toLowerCase()
  return SEQUENCE_MOTION_PRESETS.filter((preset) => {
    if (category !== 'all' && preset.category !== category) return false
    if (!needle) return true
    const haystack = [preset.token, ...preset.aliases, ...Object.values(preset.name), ...Object.values(preset.prompt)]
    return haystack.some((text) => text.toLowerCase().includes(needle))
  })
}

/**
 * Inserts a template while keeping exactly one active template: the previously inserted block is
 * replaced in place, and any text the user typed around it is preserved.
 */
export function insertMotionTemplate(current: string, previous: string, next: string): string {
  if (previous && current.includes(previous)) return current.replace(previous, next)
  const rest = current.trim()
  return rest ? next + '\n' + rest : next
}
