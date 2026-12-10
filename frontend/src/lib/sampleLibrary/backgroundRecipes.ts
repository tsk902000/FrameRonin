import type { Lang } from '../../i18n/locales'
import { SCENES, sceneLayers, withExtraLayer } from '../parallax/scenes'
import type { LayerSpec } from '../parallax/types'

/** The layers Background Studio can add to a scene: drifting clouds behind the far layer, and a foreground in front of everything. */
export const EXTRA_LAYERS = ['clouds', 'front'] as const
export type ExtraLayer = typeof EXTRA_LAYERS[number]

/**
 * Sample Library recipes for Background Studio: the scene that was picked, the optional layers that were switched on
 * and the theme that was typed, so the library can show the request next to the layers it produced.
 * `scripts/generate-samples.mjs` runs them through the studio's own prompt, layout guide and clean-up. Ids share one
 * namespace with the other recipes (each names a folder).
 */
export interface BackgroundRecipe {
  id: string
  kind: 'background'
  names: Record<Lang, string>
  /** One of SCENES: its four layers, back to front. */
  scene: string
  /** Time of day, palette and mood as typed into the studio; empty leaves every layer to its own description. */
  theme: string
  /** Optional layers, in the order they are switched on. */
  extras?: readonly ExtraLayer[]
}

export const BACKGROUND_RECIPES: readonly BackgroundRecipe[] = [
  {
    id: 'backgrounds-forest-morning', kind: 'background',
    names: { en: 'Forest · morning light', zh: '森林 · 晨光', ja: '森・朝の光' },
    scene: 'forest', theme: 'early morning, cool green shade with warm gold light slanting between the trunks',
  },
  {
    id: 'backgrounds-desert-dusk', kind: 'background',
    names: { en: 'Desert · dusk with drifting clouds', zh: '沙漠 · 黄昏与流云', ja: '砂漠・夕暮れと流れる雲' },
    scene: 'desert', theme: 'dusk, an orange and violet sky with long blue shadows on the sand', extras: ['clouds'],
  },
  {
    id: 'backgrounds-city-night', kind: 'background',
    names: { en: 'City at night · no theme', zh: '夜晚都市 · 无主题', ja: '夜の都市・テーマなし' },
    scene: 'city', theme: '',
  },
  {
    id: 'backgrounds-coast-noon', kind: 'background',
    names: { en: 'Coast · noon, six layers', zh: '海岸 · 正午，六个图层', ja: '海岸・正午、6 レイヤー' },
    scene: 'coast', theme: 'bright noon, turquoise water, white surf and sun-bleached sand', extras: ['clouds', 'front'],
  },
]

export const BACKGROUND_RECIPES_BY_ID: ReadonlyMap<string, BackgroundRecipe> = new Map(BACKGROUND_RECIPES.map(recipe => [recipe.id, recipe]))

/**
 * The layers the studio holds once the recipe's scene is picked and its optional layers are switched on, back to
 * front and named in `lang`. Their ids, and what each asks the model for, are the same in every language.
 */
export function recipeLayers(recipe: BackgroundRecipe, lang: Lang): LayerSpec[] {
  if (!SCENES.some(scene => scene.id === recipe.scene)) throw new Error(`Sample recipe ${recipe.id} names an unknown scene ${recipe.scene}.`)
  const extras = recipe.extras ?? []
  const unknown = extras.find(extra => !EXTRA_LAYERS.includes(extra))
  if (unknown) throw new Error(`Sample recipe ${recipe.id} names an unknown layer ${unknown}.`)
  return extras.reduce((layers, extra) => withExtraLayer(layers, extra, lang), sceneLayers(recipe.scene, lang))
}
