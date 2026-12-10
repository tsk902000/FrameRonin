import type { Lang } from '../../i18n/locales'
import { DEFAULT_BACKGROUND, DEFAULT_BATCH, DEFAULT_UNIT, VIEWS } from '../../lib/assetStudio/settings'
import type { StudioKind } from '../../lib/assetStudio/types'
import { CATALOG_BY_ID } from '../../lib/customActions/catalog'
import { compressReference, parseBackground } from '../../lib/customActions/reference'
import type { SelectedAction } from '../../lib/customActions/selection'
import { DEFAULT_BACKGROUND as SCENE_BACKGROUND } from '../../lib/parallax/prompt'
import { ROLES, SCENES, sceneLayers, sceneScreen } from '../../lib/parallax/scenes'
import { DEFAULT_VIEW, VIEWS as GAME_VIEWS, type LayerSpec } from '../../lib/parallax/types'
import { ASSET_RECIPES, type AssetRecipe } from '../../lib/sampleLibrary/assetRecipes'
import { BACKGROUND_RECIPES, recipeLayers, type BackgroundRecipe } from '../../lib/sampleLibrary/backgroundRecipes'
import { sampleUrl, type CharacterSample } from '../../lib/sampleLibrary/manifest'
import { SAMPLE_STUDIO, planAssetRecipe, planTurnaroundRecipe, recipeView } from '../../lib/sampleLibrary/prompts'
import { SAMPLE_RECIPES, type CharacterRecipe } from '../../lib/sampleLibrary/recipes'
import type { SampleItem, SampleKind } from '../../lib/sampleLibrary/view'
import { handDirectionOptions } from '../perfectDirections/useDirectionOptions'
import { peekRunDraft, setRunDraft } from '../useRunDraft'

const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

/** Draft keys with the value every sample gives them. */
type Settings = Readonly<Record<string, unknown>>

/** What Character Studio was set to when the samples were drawn, clean-up included. */
const CHARACTER_SETTINGS: Settings = {
  cell: SAMPLE_STUDIO.cell, rowsPerJob: SAMPLE_STUDIO.rowsPerJob, perAction: false, maxPlusOne: false, weaponMode: false, carryWeapon: true,
  keyBackground: true, aiCutout: false,
}

/** The asset samples are drawn at their studio's defaults. */
function assetSettings(kind: StudioKind): Settings {
  return { [`${kind}:unit`]: DEFAULT_UNIT[kind], [`${kind}:batch`]: DEFAULT_BATCH[kind], [`${kind}:guide`]: true }
}

/** Background samples are drawn for the studio's default view, with its layout guide on. */
const BACKGROUND_SETTINGS: Settings = { 'background:view': GAME_VIEWS.indexOf(DEFAULT_VIEW), 'background:guide': true }

/** Stands for a name the user emptied. No layer starts without a name, so this is never mistaken for an untouched one. */
const NO_LABEL = '\u0000'

/**
 * The name a user gave a layer, or '' while it still has the name its part of the scene starts with. That name
 * follows the language the layers were made in, so it counts as untouched in every language.
 */
function ownLabel(layer: Partial<LayerSpec> | null): string {
  const label = typeof layer?.label === 'string' ? layer.label.trim() : ''
  if (!label) return NO_LABEL
  // A second layer of one part is numbered, as in `clouds-2`.
  const role = typeof layer?.id === 'string' ? layer.id.replace(/-\d+$/, '') : ''
  const names: readonly string[] = Object.hasOwn(ROLES, role) ? Object.values(ROLES[role as keyof typeof ROLES].names) : []
  return names.includes(label) ? '' : label
}

/**
 * What the layers a studio holds are: what each asks the model for, how it moves and any name the user gave it,
 * whatever was stored under the draft. Renaming a layer changes nothing that is drawn, but it is the user's work.
 */
function layersKey(value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value.map(item => {
    const layer = item as Partial<LayerSpec> | null
    return [layer?.id, layer?.kind, layer?.prompt, layer?.rise, layer?.speed, layer?.drift, ownLabel(layer)].join('|')
  }).join('\n')
}

/** Background Studio starts with its first scene: that scene's layers and screen colour. */
const START_SCENE = SCENES[0]!.id
const START_LAYERS = layersKey(sceneLayers(START_SCENE, 'en'))

/** The references the hand-off loaded. Any other file a studio holds is one the user chose. */
const sampleReferences = new WeakSet<File>()

/** The sample's appearance reference as the file Character Studio would hold after drawing it. */
async function referenceFile(entry: CharacterSample): Promise<File> {
  const response = await fetch(sampleUrl(entry.reference.image))
  if (!response.ok) throw new Error(`Reference image: HTTP ${response.status}`)
  const blob = await response.blob()
  const reference = await compressReference(new File([blob], `${entry.id}-reference.${EXTENSIONS[blob.type] ?? 'webp'}`, { type: blob.type }))
  sampleReferences.add(reference)
  return reference
}

/** True when a studio holds a setting the samples are not drawn with. One never set is the studio's default, which they are. */
function settingsDiffer(settings: Settings): boolean {
  return Object.entries(settings).some(([key, value]) => {
    const held = peekRunDraft(key)
    return held !== undefined && held !== value
  })
}

/** Backgrounds are compared as colours: the studios hold what was typed, in either case or by name. */
function backgroundDiffers(key: string, hex: string): boolean {
  const held = peekRunDraft(key)
  return held !== undefined && (typeof held !== 'string' || parseBackground(held)?.hex !== hex)
}

/** What a studio holds as chosen, one `id×frames` key each, whatever was stored under the draft. */
function chosenKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(item => {
    const choice = item as { id?: unknown; frames?: unknown; custom?: unknown } | null
    // An entry the user described is never a sample's.
    return choice?.custom ? 'custom' : `${String(choice?.id)}×${String(choice?.frames)}`
  })
}

function keysOf(choices: readonly { id: string; frames: number }[]): string {
  return choices.map(choice => `${choice.id}×${choice.frames}`).join()
}

function characterChoices(recipe: CharacterRecipe): SelectedAction[] {
  return recipe.actions.flatMap(id => {
    const action = CATALOG_BY_ID.get(id)
    return action ? [{ id, frames: action.frames }] : []
  })
}

function characterStudioHoldsOwn(): boolean {
  if (settingsDiffer(CHARACTER_SETTINGS) || backgroundDiffers('background', SAMPLE_STUDIO.background)) return true
  const description = peekRunDraft('description'), reference = peekRunDraft('reference'), caster = peekRunDraft('caster')
  const written = typeof description === 'string' ? description.trim() : ''
  const picked = chosenKeys(peekRunDraft('choices'))
  const recipe = SAMPLE_RECIPES.find(item => item.description === written)
  if (!recipe) return written !== '' || picked.length > 0 || reference instanceof File
  return picked.join() !== keysOf(characterChoices(recipe)) || (caster !== undefined && caster !== !!recipe.caster)
    || (reference instanceof File && !sampleReferences.has(reference))
}

function assetStudioHoldsOwn(kind: StudioKind): boolean {
  // The asset hand-off loads no file, so a style reference the studio holds is one the user chose.
  if (peekRunDraft(`${kind}:reference`) instanceof File) return true
  if (settingsDiffer(assetSettings(kind)) || backgroundDiffers(`${kind}:background`, DEFAULT_BACKGROUND.hex)) return true
  const theme = peekRunDraft(`${kind}:theme`), view = peekRunDraft(`${kind}:view`)
  const written = typeof theme === 'string' ? theme.trim() : ''
  const picked = chosenKeys(peekRunDraft(`${kind}:choices`))
  if (!written && !picked.length) return false
  const shownView = typeof view === 'string' ? view : VIEWS[kind][0]
  const scaled = peekRunDraft(`${kind}:relative`) === true
  return !ASSET_RECIPES.some(recipe => recipe.kind === kind && recipe.theme === written && recipeView(recipe) === shownView
    && !!recipe.relative === scaled && keysOf(planAssetRecipe(recipe).choices) === picked.join())
}

function backgroundStudioHoldsOwn(): boolean {
  // The background hand-off loads no file, so a style reference the studio holds is one the user chose.
  if (peekRunDraft('background:reference') instanceof File) return true
  if (settingsDiffer(BACKGROUND_SETTINGS)) return true
  const theme = peekRunDraft('background:theme'), name = peekRunDraft('background:name'), layers = peekRunDraft('background:layers')
  // A setup comes with its scene's screen colour; any other colour on it was chosen by the user. A colour never set
  // shows as the studio's first one, and text that is no colour matches no scene.
  const typed = peekRunDraft('background:background')
  const screen = typed === undefined ? SCENE_BACKGROUND.hex : typeof typed === 'string' ? parseBackground(typed)?.hex : undefined
  const onScreenOf = (scene: string): boolean => sceneScreen(scene).hex === screen
  const written = typeof theme === 'string' ? theme.trim() : '', named = typeof name === 'string' ? name.trim() : ''
  // A studio that was never opened holds nothing; once opened it holds its first scene, in the language it was opened in.
  const held = layers === undefined ? START_LAYERS : layersKey(layers)
  if (!written && !named && held === START_LAYERS) return !onScreenOf(START_SCENE)
  return !BACKGROUND_RECIPES.some(recipe => recipe.theme === written && (!named || Object.values(recipe.names).includes(named))
    && layersKey(recipeLayers(recipe, 'en')) === held && onScreenOf(recipe.scene))
}

/**
 * True when the studio a sample belongs to holds a setup the user made: text, choices, layers, a reference or settings
 * that are not exactly a sample's. Loading a sample would replace them, so the page asks first. A sample's own setup
 * is not asked about, so trying one sample after another stays one click.
 */
export function studioHoldsOwnSetup(kind: SampleKind): boolean {
  if (kind === 'character') return characterStudioHoldsOwn()
  // Character Turnaround keeps no setup between visits, so it never holds one of the user's to replace.
  if (kind === 'turnaround') return false
  return kind === 'background' ? backgroundStudioHoldsOwn() : assetStudioHoldsOwn(kind)
}

function applySettings(settings: Settings): void {
  for (const [key, value] of Object.entries(settings)) setRunDraft(key, value)
}

/** Character Studio's run drafts: the keys CustomActions and CustomActionsGenerate read. */
async function loadCharacter(recipe: CharacterRecipe, entry?: CharacterSample): Promise<boolean> {
  // A reference that cannot be fetched is reported by the caller; the rest of the setup is still worth handing over.
  const reference = entry ? await referenceFile(entry).catch(() => null) : undefined
  setRunDraft('description', recipe.description)
  setRunDraft('choices', characterChoices(recipe))
  setRunDraft('caster', !!recipe.caster)
  setRunDraft('reference', reference ?? undefined)
  setRunDraft('background', SAMPLE_STUDIO.background)
  applySettings(CHARACTER_SETTINGS)
  return reference !== null
}

/** An asset studio's run drafts: the keys AssetStudio and AssetStudioSetup read, each under the studio's kind. */
function loadAssets(recipe: AssetRecipe): void {
  const { kind } = recipe
  const plan = planAssetRecipe(recipe)
  setRunDraft(`${kind}:choices`, plan.choices)
  setRunDraft(`${kind}:theme`, recipe.theme)
  setRunDraft(`${kind}:view`, plan.settings.view)
  setRunDraft(`${kind}:relative`, plan.settings.relative)
  setRunDraft(`${kind}:reference`, undefined)
  setRunDraft(`${kind}:background`, DEFAULT_BACKGROUND.input)
  applySettings(assetSettings(kind))
}

/**
 * Background Studio's run drafts: the keys ParallaxSetup and its layer editor read. The background and its layers
 * are named in the page's language, as the studio names them.
 */
function loadBackground(recipe: BackgroundRecipe, lang: Lang): void {
  setRunDraft('background:layers', recipeLayers(recipe, lang))
  // The scene list follows, so "Use this scene" gives the sample's own scene and not the one chosen before.
  setRunDraft('background:scene', recipe.scene)
  setRunDraft('background:name', recipe.names[lang])
  setRunDraft('background:theme', recipe.theme)
  setRunDraft('background:reference', undefined)
  setRunDraft('background:background', sceneScreen(recipe.scene).input)
  applySettings(BACKGROUND_SETTINGS)
}

/**
 * Loads a sample's setup into its studio's run drafts, so the studio opens ready to draw the same thing with the same
 * sheets; `lang` is the language the page is shown in. Returns false when a character has a reference that could not
 * be handed over; everything else is handed over either way. Throws when the sample's recipe cannot be planned.
 */
export async function loadIntoStudio(item: SampleItem, lang: Lang): Promise<boolean> {
  if (item.kind === 'character') return loadCharacter(item.recipe, item.entry)
  // Character Turnaround takes its options for the one opening that follows: finished style, the character and the direction count.
  if (item.kind === 'turnaround') handDirectionOptions(planTurnaroundRecipe(item.recipe).options)
  else if (item.kind === 'background') loadBackground(item.recipe, lang)
  else loadAssets(item.recipe)
  return true
}
