import { planBatches, type BatchPlan } from '../assetStudio/plan'
import { batchPrompt } from '../assetStudio/prompt'
import { addChoices, resolveRows, type Chosen, type StudioRow } from '../assetStudio/selection'
import { DEFAULT_BACKGROUND, DEFAULT_BATCH, DEFAULT_UNIT, VIEWS, type StudioSettings } from '../assetStudio/settings'
import { CATALOG_BY_ID, carriedWeapon } from '../customActions/catalog'
import { jobPrompt, planJobs, type AtlasRow, type GenerationSettings, type JobPlan } from '../customActions/jobs'
import { referencePrompt } from '../customActions/reference'
import type { Lang } from '../../i18n/locales'
import { parallaxPrompt, type ParallaxSettings } from '../parallax/prompt'
import { sceneScreen } from '../parallax/scenes'
import { DEFAULT_VIEW, type LayerSpec, type ViewSize } from '../parallax/types'
import { DEFAULT_DIRECTION_OPTIONS, directionPrompt, planPasses, type DirectionOptions, type DirectionPass } from '../perfectDirections'
import type { AssetRecipe } from './assetRecipes'
import { recipeLayers, type BackgroundRecipe } from './backgroundRecipes'
import type { CharacterRecipe } from './recipes'
import type { TurnaroundRecipe } from './turnaroundRecipes'

/** Character Studio's defaults, so a sample shows what the studio gives without touching a setting. */
export const SAMPLE_STUDIO = { background: '#00ff00', backgroundName: 'green', cell: 96, fps: 8, rowsPerJob: 2 } as const

export interface RecipePlan {
  rows: AtlasRow[]
  /** One generated sheet each, as Character Studio would batch the actions. */
  plans: JobPlan[]
  settings: GenerationSettings
  /** Prompt of the three-view appearance reference, drawn first. */
  referencePrompt: string
  /** Prompt of each action sheet, in `plans` order. */
  prompts: string[]
}

/** Plans a recipe exactly as Character Studio would: the same batches, settings and prompts. */
export function planRecipe(recipe: CharacterRecipe): RecipePlan {
  const rows = recipe.actions.map(id => {
    const action = CATALOG_BY_ID.get(id)
    if (!action) throw new Error(`Sample recipe ${recipe.id} names an unknown action ${id}.`)
    return { id, frames: action.frames }
  })
  const settings: GenerationSettings = {
    description: recipe.description, background: SAMPLE_STUDIO.background, backgroundName: SAMPLE_STUDIO.backgroundName,
    weaponMode: false, caster: !!recipe.caster, carried: carriedWeapon(recipe.actions),
  }
  const plans = planJobs(rows, SAMPLE_STUDIO.rowsPerJob, false)
  return {
    rows, plans, settings,
    referencePrompt: referencePrompt(recipe.description, settings.background, settings.backgroundName, !!recipe.caster),
    prompts: plans.map(plan => jobPrompt(plan, settings, true)),
  }
}

export interface AssetRecipePlan {
  /** The entries as the studio holds them once they are picked from its catalogue. */
  choices: Chosen[]
  rows: StudioRow[]
  /** One generated sheet each, as the studio would batch the entries. */
  plans: BatchPlan[]
  settings: StudioSettings
  /** Output size in pixels: the cell for weapons and effects, one tile for objects. */
  unit: number
  batchSize: number
  /** Prompt of each sheet, in `plans` order. */
  prompts: string[]
}

/** The view a recipe is drawn in: its own, or the studio's default. */
export function recipeView(recipe: AssetRecipe): string {
  return recipe.view ?? VIEWS[recipe.kind][0]!
}

/**
 * Plans a weapon, object or effect recipe exactly as its studio would with every other setting left alone: the same
 * entries, sheets, layout guide and prompts.
 */
export function planAssetRecipe(recipe: AssetRecipe): AssetRecipePlan {
  const { kind } = recipe
  const view = recipeView(recipe)
  if (!VIEWS[kind].includes(view)) throw new Error(`Sample recipe ${recipe.id} names an unknown view ${view}.`)
  const { choices } = addChoices(kind, [], recipe.entries)
  const unknown = recipe.entries.filter(id => !choices.some(choice => choice.id === id))
  if (unknown.length) throw new Error(`Sample recipe ${recipe.id} names unknown entries: ${unknown.join(', ')}.`)
  const rows = resolveRows(kind, choices)
  const settings: StudioSettings = {
    theme: recipe.theme, background: DEFAULT_BACKGROUND.hex, backgroundName: DEFAULT_BACKGROUND.name, view,
    relative: kind === 'weapon' && !!recipe.relative, guide: true,
  }
  const batchSize = DEFAULT_BATCH[kind]
  const plans = planBatches(kind, rows, batchSize)
  return { choices, rows, plans, settings, unit: DEFAULT_UNIT[kind], batchSize, prompts: plans.map(plan => batchPrompt(kind, plan, settings, false)) }
}

export interface BackgroundRecipePlan {
  /** The scene's layers back to front, with the optional ones where the studio puts them. */
  layers: LayerSpec[]
  settings: ParallaxSettings
  /** The game view every layer is cut for. */
  view: ViewSize
  /** Prompt of the one sheet that holds every layer. */
  prompt: string
}

/**
 * Plans a background recipe exactly as Background Studio would with every other setting left alone: the same layers,
 * layout guide, view and prompt. The layers are named in `lang`; the prompt is the same in every language.
 */
export function planBackgroundRecipe(recipe: BackgroundRecipe, lang: Lang = 'en'): BackgroundRecipePlan {
  const layers = recipeLayers(recipe, lang)
  // Picking the scene in the studio brings its screen colour, so the sample is drawn on that one.
  const screen = sceneScreen(recipe.scene)
  const settings: ParallaxSettings = { theme: recipe.theme, background: screen.hex, backgroundName: screen.name, guide: true }
  return { layers, settings, view: DEFAULT_VIEW, prompt: parallaxPrompt(layers, settings, false) }
}

export interface TurnaroundRecipePlan {
  /** What the studio holds once finished style is ticked, the character typed and the direction count chosen. */
  options: DirectionOptions
  /** The one request the studio makes: its grid and the direction each cell holds. */
  pass: DirectionPass
  prompt: string
}

/**
 * Plans a turnaround recipe exactly as Character Turnaround's finished style would with every other setting left
 * alone: one request, the same grid, and the prompt that calls the mannequin guide (the only image sent) reference 1.
 */
export function planTurnaroundRecipe(recipe: TurnaroundRecipe): TurnaroundRecipePlan {
  const options: DirectionOptions = { ...DEFAULT_DIRECTION_OPTIONS, finishedStyle: true, characterPrompt: recipe.description, count: recipe.count }
  const pass = planPasses(options.count, false, true)[0]!
  return { options, pass, prompt: directionPrompt({ options, pass, hasReference: false, guideReference: 1 }) }
}
