import type { Lang } from '../../i18n/locales'

/** The three asset studios. Each has its own catalogue, prompt and clean-up, and shares everything else. */
export const STUDIO_KINDS = ['weapon', 'object', 'effect'] as const
export type StudioKind = typeof STUDIO_KINDS[number]

export const WEAPON_CATEGORIES = ['sword', 'greatsword', 'dagger', 'axe', 'blunt', 'polearm', 'bow', 'thrown', 'magic', 'firearm', 'exotic', 'shield'] as const
export type WeaponCategory = typeof WEAPON_CATEGORIES[number]

export const OBJECT_CATEGORIES = [
  'furniture', 'container', 'potion', 'food', 'treasure', 'tool', 'book', 'light', 'plant', 'tree', 'rock', 'decor', 'structure', 'dungeon',
  'material', 'gear',
] as const
export type ObjectCategory = typeof OBJECT_CATEGORIES[number]

export const EFFECT_CATEGORIES = [
  'slash', 'impact', 'fire', 'ice', 'lightning', 'water', 'wind', 'earth', 'holy', 'dark', 'arcane', 'nature', 'support', 'explosion',
  'projectile', 'ambient',
] as const
export type EffectCategory = typeof EFFECT_CATEGORIES[number]

export const CATEGORIES: Readonly<Record<StudioKind, readonly string[]>> = {
  weapon: WEAPON_CATEGORIES, object: OBJECT_CATEGORIES, effect: EFFECT_CATEGORIES,
}

/** Weapon length class: 1 small (dagger), 2 medium (one-handed sword), 3 large (greatsword), 4 very large (halberd). */
export type WeaponSize = 1 | 2 | 3 | 4

/** One thing a studio can draw. */
export interface AssetEntry {
  id: string
  category: string
  names: Record<Lang, string>
  /** Name used in exports: lowercase ASCII, unique within the studio. */
  slug: string
  /** What the model should draw, in English. */
  prompt: string
  /** Cells the entry fills: 1 for a still sprite, more for states or animation frames. */
  frames: number
  loop: boolean
  /** Weapons only. */
  size?: WeaponSize
  /** Map objects only: sprite width and height in tiles. Objects without it are item icons. */
  tiles?: readonly [width: number, height: number]
  /** Effects only: dark or smoky, so it is generated on a coloured screen instead of black. */
  dark?: boolean
}

/** `id` is `w` + two-digit category number + two-digit item number, e.g. `w0101`. */
export type WeaponRow = readonly [id: string, category: WeaponCategory, size: WeaponSize, en: string, zh: string, ja: string, prompt: string]

/**
 * `id` is `o` + category number + item number. `width` × `height` is the sprite size in tiles for map objects, or
 * 0 × 0 for an item icon. `frames` above 1 holds states (a closed and an open chest) or a short animation.
 */
export type ObjectRow = readonly [
  id: string, category: ObjectCategory, width: number, height: number, en: string, zh: string, ja: string, prompt: string, frames?: number, loop?: 0 | 1,
]

/** `id` is `e` + category number + item number. `dark` marks effects whose body is darker than mid-grey. */
export type EffectRow = readonly [
  id: string, category: EffectCategory, frames: number, loop: 0 | 1, dark: 0 | 1, en: string, zh: string, ja: string, prompt: string,
]

export const MAX_TILES = 4
/** Frames of one entry: effect animations and object states. */
export const MAX_ENTRY_FRAMES = 12
