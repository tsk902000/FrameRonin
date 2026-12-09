import type { Lang } from '../../i18n/locales'
import { cleanName } from '../customActions/result'
import { catalogEntry, slugOf } from './catalog'
import { MAX_ENTRY_FRAMES, MAX_TILES, type AssetEntry, type StudioKind, type WeaponSize } from './types'

/** One chosen thing: a catalogue entry by id, or an entry the user described. */
export interface Chosen { id: string; frames: number; custom?: AssetEntry }

/** A chosen entry with everything a run needs. Results keep it, so they survive catalogue changes. */
export interface StudioRow {
  id: string
  category: string
  names: Record<Lang, string>
  slug: string
  prompt: string
  frames: number
  loop: boolean
  /** The frames are separate designs of the same thing instead of steps in time. */
  designs: boolean
  size?: WeaponSize
  tiles?: readonly [width: number, height: number]
  dark?: boolean
}

export const MAX_CHOSEN: Readonly<Record<StudioKind, number>> = { weapon: 120, object: 120, effect: 48 }
export const MAX_DESIGNS = 6
export const MIN_EFFECT_FRAMES = 2
export const MAX_CUSTOM_NAME = 60
export const MAX_CUSTOM_PROMPT = 300
export const CUSTOM_CATEGORY = 'custom'
const DEFAULT_EFFECT_FRAMES = 6

/**
 * What the number beside a chosen entry counts: animation frames (effects), separate designs (still sprites), or
 * nothing the user can change (objects whose frames are fixed states such as closed and open).
 */
export type FrameMode = 'frames' | 'designs' | 'fixed'

export function frameMode(kind: StudioKind, entry: AssetEntry): FrameMode {
  return kind === 'effect' ? 'frames' : entry.frames > 1 ? 'fixed' : 'designs'
}

export function clampFrames(kind: StudioKind, entry: AssetEntry, frames: number): number {
  const mode = frameMode(kind, entry)
  if (mode === 'fixed') return entry.frames
  const [min, max] = mode === 'frames' ? [MIN_EFFECT_FRAMES, MAX_ENTRY_FRAMES] : [1, MAX_DESIGNS]
  return Math.max(min, Math.min(max, Math.round(Number.isFinite(frames) ? frames : entry.frames)))
}

export function entryOf(kind: StudioKind, choice: Chosen): AssetEntry | undefined {
  return choice.custom ?? catalogEntry(kind, choice.id)
}

/** The chosen entries as run rows, in the order they were picked, with export names made unique. */
export function resolveRows(kind: StudioKind, choices: readonly Chosen[]): StudioRow[] {
  const used = new Set<string>()
  return choices.flatMap(choice => {
    const entry = entryOf(kind, choice)
    if (!entry) return []
    let slug = entry.slug
    for (let n = 2; used.has(slug); n++) slug = `${entry.slug}_${n}`
    used.add(slug)
    const frames = clampFrames(kind, entry, choice.frames)
    return [{
      id: entry.id, category: entry.category, names: entry.names, slug, prompt: entry.prompt, frames, loop: entry.loop,
      designs: frameMode(kind, entry) === 'designs' && frames > 1, size: entry.size, tiles: entry.tiles, dark: entry.dark,
    }]
  })
}

export function toggleChoice(kind: StudioKind, choices: readonly Chosen[], id: string): Chosen[] {
  if (choices.some(choice => choice.id === id)) return choices.filter(choice => choice.id !== id)
  const entry = catalogEntry(kind, id)
  return entry && choices.length < MAX_CHOSEN[kind] ? [...choices, { id, frames: entry.frames }] : [...choices]
}

/** Appends the listed catalogue entries that are not chosen yet, up to the studio's limit. */
export function addChoices(kind: StudioKind, choices: readonly Chosen[], ids: readonly string[]): { choices: Chosen[]; dropped: number } {
  const missing = ids.filter(id => catalogEntry(kind, id) && !choices.some(choice => choice.id === id))
  const added = missing.slice(0, Math.max(0, MAX_CHOSEN[kind] - choices.length))
  return { choices: [...choices, ...added.map(id => ({ id, frames: catalogEntry(kind, id)!.frames }))], dropped: missing.length - added.length }
}

export function setChoiceFrames(kind: StudioKind, choices: readonly Chosen[], id: string, frames: number): Chosen[] {
  return choices.map(choice => {
    const entry = choice.id === id ? entryOf(kind, choice) : undefined
    return entry ? { ...choice, frames: clampFrames(kind, entry, frames) } : choice
  })
}

export interface CustomOptions {
  size?: WeaponSize
  /** Map object sprite size in tiles; leave out for an item icon. */
  tiles?: readonly [number, number]
  frames?: number
  loop?: boolean
  dark?: boolean
}

/** An entry the user described; null when the name is empty. The same name is shown in every language. */
export function customEntry(kind: StudioKind, name: string, prompt: string, options: CustomOptions = {}): AssetEntry | null {
  const label = cleanName(name, MAX_CUSTOM_NAME)
  if (!label) return null
  const id = `c-${crypto.randomUUID().slice(0, 8)}`
  const tile = (value: number) => Math.max(1, Math.min(MAX_TILES, Math.round(value)))
  const base = {
    id, category: CUSTOM_CATEGORY, names: { en: label, zh: label, ja: label }, slug: slugOf(label) || `custom_${id.slice(2)}`,
    prompt: cleanName(prompt, MAX_CUSTOM_PROMPT) || label,
  }
  if (kind === 'weapon') return { ...base, frames: 1, loop: false, size: options.size ?? 2 }
  if (kind === 'object') return { ...base, frames: 1, loop: false, tiles: options.tiles ? [tile(options.tiles[0]), tile(options.tiles[1])] : undefined }
  const frames = Math.max(MIN_EFFECT_FRAMES, Math.min(MAX_ENTRY_FRAMES, Math.round(options.frames ?? DEFAULT_EFFECT_FRAMES)))
  return { ...base, frames, loop: !!options.loop, dark: !!options.dark }
}

/** Adds a custom entry; null when the studio's limit is reached. */
export function addCustom(kind: StudioKind, choices: readonly Chosen[], entry: AssetEntry): Chosen[] | null {
  return choices.length < MAX_CHOSEN[kind] ? [...choices, { id: entry.id, frames: entry.frames, custom: entry }] : null
}
