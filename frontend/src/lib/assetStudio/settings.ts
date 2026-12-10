import type { StudioKind } from './types'

/** What a run asks for besides the chosen entries. */
export interface StudioSettings {
  /** Theme and palette applied to everything in the run, e.g. "dark fantasy, rusted iron". */
  theme: string
  /** Colour behind sprites and dark effects, removed afterwards. */
  background: string
  backgroundName: string
  /** Weapon orientation, object viewpoint or effect direction: one of VIEWS[kind]. */
  view: string
  /** Weapons keep their sizes relative to each other instead of each filling its cell. */
  relative: boolean
  /** Send the layout guide as Reference 1. */
  guide: boolean
}

/**
 * The colour behind sprites and dark effects until the user picks another: as typed, as a hex value and by name.
 * Magenta is rare in weapons, plants and potions, unlike green or blue.
 */
export const DEFAULT_BACKGROUND = { input: '#FF00FF', hex: '#ff00ff', name: 'magenta' } as const

/** Weapon orientation, object viewpoint and effect direction; the first is the default. */
export const VIEWS: Readonly<Record<StudioKind, readonly string[]>> = {
  weapon: ['icon', 'upright', 'flat'], object: ['topdown', 'side'], effect: ['left', 'right'],
}

/** Output size choices in pixels: the cell for weapons and effects, one tile for objects. */
export const UNITS: Readonly<Record<StudioKind, readonly number[]>> = {
  weapon: [32, 48, 64, 96, 128], object: [16, 24, 32, 48, 64], effect: [64, 96, 128, 192],
}
export const DEFAULT_UNIT: Readonly<Record<StudioKind, number>> = { weapon: 64, object: 32, effect: 128 }

/** Batch size choices: cells per sheet for weapons and objects, effects per sheet for effects. */
export const BATCH_SIZES: Readonly<Record<StudioKind, readonly number[]>> = {
  weapon: [4, 9, 16, 25], object: [4, 9, 16, 25], effect: [1, 2, 3, 4],
}
export const DEFAULT_BATCH: Readonly<Record<StudioKind, number>> = { weapon: 9, object: 9, effect: 2 }

/** Where a sprite sits in its cell: weapons and effects are centred, objects stand on the bottom edge. */
export const ANCHOR: Readonly<Record<StudioKind, 'center' | 'bottom'>> = { weapon: 'center', object: 'bottom', effect: 'center' }
