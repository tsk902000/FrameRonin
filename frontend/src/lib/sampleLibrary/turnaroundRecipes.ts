import type { Lang } from '../../i18n/locales'
import { planPasses, type GridSlot } from '../perfectDirections'

/**
 * Sample Library recipes for Character Turnaround's finished style: the character that was typed and how many
 * directions were asked for, so the library can show the request next to the grid it produced.
 * `scripts/generate-samples.mjs` runs them through the studio's own prompt, pose guide and cut-out. Ids share one
 * namespace with the other recipes (each names a folder).
 */
export interface TurnaroundRecipe {
  id: string
  kind: 'turnaround'
  names: Record<Lang, string>
  /** The character as typed into the studio's finished style. */
  description: string
  /** Eight directions, or the four straight ones. */
  count: 4 | 8
}

export const TURNAROUND_RECIPES: readonly TurnaroundRecipe[] = [
  {
    // The same character as the Character Studio sample `bard-eight-directions`, so the two studios can be compared.
    id: 'turnaround-bard', kind: 'turnaround', count: 8,
    names: { en: 'Bard · eight directions', zh: '吟游诗人 · 八方向', ja: '吟遊詩人・8 方向' },
    description: 'a wandering bard with a wide-brimmed plum hat with a white plume, a teal coat with brass buttons, a lute slung across the back and tall brown boots',
  },
  {
    id: 'turnaround-knight', kind: 'turnaround', count: 8,
    names: { en: 'Knight · eight directions', zh: '骑士 · 八方向', ja: '騎士・8 方向' },
    description: 'a young knight in polished steel plate armour with a blue tabard, a red plume on the helmet and a round shield on the back',
  },
  {
    // Dressed in green on the studio's green screen: what the cut-out leaves of a character in the screen's colour.
    id: 'turnaround-elf-ranger', kind: 'turnaround', count: 8,
    names: { en: 'Elf ranger · eight directions', zh: '精灵游侠 · 八方向', ja: 'エルフのレンジャー・8 方向' },
    description: 'an elf ranger in a forest-green hooded cloak and a green tunic, with a green feathered cap, a wooden longbow on the back and brown leather boots',
  },
  {
    id: 'turnaround-baker-four', kind: 'turnaround', count: 4,
    names: { en: 'Baker · four directions', zh: '面包师 · 四方向', ja: 'パン職人・4 方向' },
    description: 'a village baker with a white apron over a brick-red shirt, rolled sleeves, a flat brown cap and a wooden rolling pin tucked in the belt',
  },
]

export const TURNAROUND_RECIPES_BY_ID: ReadonlyMap<string, TurnaroundRecipe> = new Map(TURNAROUND_RECIPES.map(recipe => [recipe.id, recipe]))

/** The grid a recipe is drawn on, in reading order: the direction each cell holds, or null where none is asked for. */
export function recipeSlots(recipe: TurnaroundRecipe): readonly (GridSlot | null)[] {
  return planPasses(recipe.count, false, true)[0]!.slots
}
