import { t, type Lang } from '../../i18n/locales'
import { catalogEntry } from '../assetStudio/catalog'
import { ASSET_COPY } from '../assetStudio/copy'
import { DEFAULT_FPS, DESIGN_FPS } from '../assetStudio/results'
import { STUDIO_KINDS, type AssetEntry, type StudioKind } from '../assetStudio/types'
import { CATALOG_BY_ID, viewOf, type CatalogAction } from '../customActions/catalog'
import { CUSTOM_COPY, fill } from '../customActions/copy'
import type { MotionKind } from '../customActions/motions'
import type { GuideView } from '../customActions/poses'
import { PARALLAX_COPY } from '../parallax/copy'
import { SCENES } from '../parallax/scenes'
import { inFront, type LayerSpec } from '../parallax/types'
import { DEFAULT_PACE } from '../parallax/view'
import type { DirectionName, GridSlot } from '../perfectDirections'
import { ASSET_RECIPES, type AssetRecipe } from './assetRecipes'
import { BACKGROUND_RECIPES, recipeLayers, type BackgroundRecipe } from './backgroundRecipes'
import { SAMPLE_COPY, type SampleCopy } from './copy'
import type {
  AssetSample, AssetSheetNotes, BackgroundSample, BackgroundSampleLayer, BackgroundSheetNotes, CharacterSample, DrawnSheet, SampleEntry, SheetNotes,
  TurnaroundSample,
} from './manifest'
import { planAssetRecipe, planBackgroundRecipe, planRecipe, planTurnaroundRecipe } from './prompts'
import { SAMPLE_RECIPES, type CharacterRecipe } from './recipes'
import { TURNAROUND_RECIPES, recipeSlots, type TurnaroundRecipe } from './turnaroundRecipes'

export const DIRECTIONS = ['down', 'left', 'up', 'diagonal'] as const
export type Direction = typeof DIRECTIONS[number]

/** What a sample shows: a character in motion, a character seen from every side, the output of one of the asset studios, or a scrolling background. */
export const SAMPLE_KINDS = ['character', 'turnaround', ...STUDIO_KINDS, 'background'] as const
export type SampleKind = typeof SAMPLE_KINDS[number]

/** A recipe and, once the generator has drawn it, its sample. */
export interface CharacterItem { kind: 'character'; recipe: CharacterRecipe; entry?: CharacterSample }
export interface AssetItem { kind: StudioKind; recipe: AssetRecipe; entry?: AssetSample }
export interface BackgroundItem { kind: 'background'; recipe: BackgroundRecipe; entry?: BackgroundSample }
export interface TurnaroundItem { kind: 'turnaround'; recipe: TurnaroundRecipe; entry?: TurnaroundSample }
export type SampleItem = CharacterItem | TurnaroundItem | AssetItem | BackgroundItem

/** The copy key that names each kind in the studio filter. */
export const KIND_LABELS = {
  character: 'characters', turnaround: 'turnarounds', weapon: 'weapons', object: 'objects', effect: 'effects', background: 'backgrounds',
} as const satisfies Record<SampleKind, keyof SampleCopy>

/** Longest side, in screen pixels, that one cell of an asset sample is shown at. */
const SHOWN_CELL = 128

export function studioTitle(kind: SampleKind, lang: Lang): string {
  if (kind === 'character') return CUSTOM_COPY[lang].title
  if (kind === 'turnaround') return t(lang, 'sequenceTurnaroundTitle')
  return kind === 'background' ? PARALLAX_COPY[lang].title : ASSET_COPY[lang].kinds[kind].title
}

/** A recipe's place in the library, from 1: characters and their turnarounds first, then weapons, objects, effects and backgrounds. */
export function sampleNumber(id: string): number {
  return [...SAMPLE_RECIPES, ...TURNAROUND_RECIPES, ...ASSET_RECIPES, ...BACKGROUND_RECIPES].findIndex(recipe => recipe.id === id) + 1
}

function actionsOf(ids: readonly string[]): CatalogAction[] {
  return ids.flatMap(id => CATALOG_BY_ID.get(id) ?? [])
}

export function directionOf(action: CatalogAction): Direction {
  return action.facingText ? 'diagonal' : action.facing
}

export const DIRECTION_ARROWS: Record<Direction, string> = { down: '↓', left: '←', up: '↑', diagonal: '↙' }

/** A three-quarter row turned away from the viewer points up-left; every other row takes the arrow of its direction. */
export function arrowOf(action: CatalogAction): string {
  return action.view === 'upLeft' ? '↖' : DIRECTION_ARROWS[directionOf(action)]
}

/** The eight ways a character can face, read row by row as a three-by-three wheel whose middle is left out. */
export const COMPASS_POINTS = ['upLeft', 'up', 'upRight', 'left', 'right', 'downLeft', 'down', 'downRight'] as const
export type CompassPoint = typeof COMPASS_POINTS[number]
export const POINT_ARROWS: Record<CompassPoint, string> = { upLeft: '↖', up: '↑', upRight: '↗', left: '←', right: '→', downLeft: '↙', down: '↓', downRight: '↘' }

/** The drawn view each point plays: a right-hand point borrows its left-hand twin's row and turns it over, as a game does. */
const POINT_VIEWS: Record<CompassPoint, { view: GuideView; mirror: boolean }> = {
  upLeft: { view: 'upLeft', mirror: false }, up: { view: 'up', mirror: false }, upRight: { view: 'upLeft', mirror: true },
  left: { view: 'left', mirror: false }, right: { view: 'left', mirror: true },
  downLeft: { view: 'downLeft', mirror: false }, down: { view: 'down', mirror: false }, downRight: { view: 'downLeft', mirror: true },
}

/** One point of a wheel: the atlas row that plays there, turned over for a right-hand direction. */
export interface CompassCell { point: CompassPoint; row: number; mirror: boolean }
/** One motion facing all eight ways. */
export interface Compass { motion: MotionKind; cells: CompassCell[] }

/**
 * The motions a sample holds from all five drawn views (toward the viewer, away, the left profile and the two
 * three-quarter views between them), each as a wheel of eight directions. A motion missing a view makes no wheel.
 * The catalogue draws a motion once in each view, so a wheel never has two rows to choose between.
 */
export function compasses(rows: readonly { id: string }[]): Compass[] {
  const drawn = new Map<MotionKind, Map<GuideView, number>>()
  rows.forEach((row, index) => {
    const action = CATALOG_BY_ID.get(row.id)
    if (!action) return
    drawn.set(action.motion, new Map(drawn.get(action.motion)).set(viewOf(action), index))
  })
  return [...drawn].flatMap(([motion, views]) => {
    const cells = COMPASS_POINTS.flatMap(point => {
      const row = views.get(POINT_VIEWS[point].view)
      return row === undefined ? [] : [{ point, row, mirror: POINT_VIEWS[point].mirror }]
    })
    return cells.length === COMPASS_POINTS.length ? [{ motion, cells }] : []
  })
}

/** The directions a recipe shows, in display order. */
export function recipeDirections(recipe: CharacterRecipe): Direction[] {
  const found = new Set(actionsOf(recipe.actions).map(directionOf))
  return DIRECTIONS.filter(direction => found.has(direction))
}

/** The compass point each view of a turnaround faces on screen: its back views face up, its front views down. */
const SLOT_POINTS: Record<DirectionName, CompassPoint> = {
  backLeft: 'upLeft', back: 'up', backRight: 'upRight', left: 'left', right: 'right', frontLeft: 'downLeft', front: 'down', frontRight: 'downRight',
}
/** The direction filter's name for each point; a side view counts as left whichever way it faces, as a character's does. */
const POINT_DIRECTIONS: Record<CompassPoint, Direction> = {
  upLeft: 'diagonal', up: 'up', upRight: 'diagonal', left: 'left', right: 'left', downLeft: 'diagonal', down: 'down', downRight: 'diagonal',
}

/** The directions a sample shows, in display order. Only characters and their turnarounds face one. */
export function itemDirections(item: SampleItem): Direction[] {
  if (item.kind === 'character') return recipeDirections(item.recipe)
  if (item.kind !== 'turnaround') return []
  const found = new Set(recipeSlots(item.recipe).flatMap(slot => slot && slot !== 'center' ? [POINT_DIRECTIONS[SLOT_POINTS[slot]]] : []))
  return DIRECTIONS.filter(direction => found.has(direction))
}

/** Every recipe with its sample: drawn ones first, each group in library order. */
export function sampleItems(entries: readonly SampleEntry[]): SampleItem[] {
  const characters = new Map<string, CharacterSample>(), turnarounds = new Map<string, TurnaroundSample>()
  const assets = new Map<string, AssetSample>(), backgrounds = new Map<string, BackgroundSample>()
  for (const entry of entries) {
    if (entry.kind === 'character') characters.set(entry.id, entry)
    else if (entry.kind === 'turnaround') turnarounds.set(entry.id, entry)
    else if (entry.kind === 'background') backgrounds.set(entry.id, entry)
    else assets.set(entry.id, entry)
  }
  const items: SampleItem[] = [
    ...SAMPLE_RECIPES.map(recipe => ({ kind: recipe.kind, recipe, entry: characters.get(recipe.id) })),
    ...TURNAROUND_RECIPES.map(recipe => ({ kind: recipe.kind, recipe, entry: turnarounds.get(recipe.id) })),
    ...ASSET_RECIPES.map(recipe => ({ kind: recipe.kind, recipe, entry: assets.get(recipe.id) })),
    ...BACKGROUND_RECIPES.map(recipe => ({ kind: recipe.kind, recipe, entry: backgrounds.get(recipe.id) })),
  ]
  return [...items.filter(item => item.entry), ...items.filter(item => !item.entry)]
}

function entriesOf(recipe: AssetRecipe): AssetEntry[] {
  return recipe.entries.flatMap(id => catalogEntry(recipe.kind, id) ?? [])
}

/** The scene a background recipe starts from, as the studio's scene list names it. */
export function sceneName(recipe: BackgroundRecipe, lang: Lang): string {
  return SCENES.find(scene => scene.id === recipe.scene)?.names[lang] ?? recipe.scene
}

/** What a recipe asks for, and the id, names and description of each action, entry or layer. */
function requestParts(item: SampleItem): string[] {
  if (item.kind === 'character') {
    return [item.recipe.description, ...actionsOf(item.recipe.actions).flatMap(action => [action.id, ...Object.values(action.names), action.prompt])]
  }
  if (item.kind === 'turnaround') {
    // Directions are named in the page's language, so their names in every language are searched.
    const names = Object.values(SAMPLE_COPY).flatMap(copy => turnCells(item.recipe, copy).flatMap(cell => cell ? [cell.label] : []))
    return [item.recipe.description, ...new Set(names)]
  }
  if (item.kind === 'background') {
    const scene = SCENES.find(candidate => candidate.id === item.recipe.scene)
    // Layers are named in the page's language, so their names in every language are searched; the rest is the same in each.
    const layers = (Object.keys(item.recipe.names) as Lang[]).flatMap(lang => recipeLayers(item.recipe, lang).flatMap(layer => [layer.id, layer.label, layer.prompt]))
    return [item.recipe.theme, item.recipe.scene, ...Object.values(scene?.names ?? {}), ...new Set(layers)]
  }
  return [item.recipe.theme, ...entriesOf(item.recipe).flatMap(entry => [entry.id, ...Object.values(entry.names), entry.prompt])]
}

/** Text a search runs over: the recipe's names and everything it asks for. */
function searchText(item: SampleItem): string {
  return [item.recipe.id, ...Object.values(item.recipe.names), ...requestParts(item)].join('\n').toLowerCase()
}

/** Directions belong to characters and their turnarounds, so choosing one leaves only those that show it. */
export function filterItems(items: readonly SampleItem[], kind: SampleKind | 'all', direction: Direction | 'all', query: string): SampleItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(item => {
    if (kind !== 'all' && item.kind !== kind) return false
    if (direction !== 'all' && !itemDirections(item).includes(direction)) return false
    const text = searchText(item)
    return words.every(word => text.includes(word))
  })
}

function actionName(id: string, lang: Lang): string {
  return CATALOG_BY_ID.get(id)?.names[lang] ?? id
}

function entryName(kind: StudioKind, id: string, lang: Lang): string {
  return catalogEntry(kind, id)?.names[lang] ?? id
}

/** What the clean-up found in one sheet, one sentence each; empty when every frame was found as asked. */
function noteLines(notes: SheetNotes, copy: SampleCopy, lang: Lang): string[] {
  return [
    ...notes.missing.map(id => fill(copy.noteMissing, { name: actionName(id, lang) })),
    ...notes.short.map(item => fill(copy.noteShort, { name: actionName(item.id, lang), found: item.found, expected: item.expected })),
    ...notes.mirrored.map(id => fill(copy.noteMirrored, { name: actionName(id, lang) })),
    ...(notes.aspect ? [copy.noteAspect] : []),
  ]
}

/** What an asset studio's clean-up found in one sheet, one sentence each; empty when every cell held a drawing. */
function assetNoteLines(kind: StudioKind, notes: AssetSheetNotes, copy: SampleCopy, lang: Lang): string[] {
  return [
    ...notes.missing.map(item => {
      const name = entryName(kind, item.id, lang)
      return (catalogEntry(kind, item.id)?.frames ?? 1) > 1 ? fill(copy.noteFrameEmpty, { name, n: item.frame + 1 }) : fill(copy.noteCellEmpty, { name })
    }),
    ...(notes.aspect ? [copy.noteAspect] : []),
    ...(notes.screen ? [copy.noteScreen] : []),
  ]
}

/** The whole-number scale an asset sample is shown at, so small sprites can be read and pixels stay square. */
export function displayScale(cell: number): number {
  return Math.max(1, Math.floor(SHOWN_CELL / cell))
}

/** One entry of an asset sample as the page shows it. */
export interface EntryFigure {
  id: string
  name: string
  /** What kind of thing it is, and its frames when it has more than one. */
  meta: string
  frames: number
  /** Cell of its first frame in the sample's sheet; absent until the sample is drawn. */
  at?: number
  /** Seconds one pass through its frames takes. */
  duration: number
  /** Glowing effects are shown on a dark ground; everything else, dark effects included, on a light one. */
  ground: 'light' | 'dark'
}

function entryMeta(kind: StudioKind, entry: AssetEntry, frames: number, copy: SampleCopy, lang: Lang): string {
  if (kind === 'effect') return `${frames} · ${entry.loop ? CUSTOM_COPY[lang].loop : CUSTOM_COPY[lang].once}`
  const what = kind === 'weapon' ? ASSET_COPY[lang].categories[entry.category] ?? entry.category
    : entry.tiles ? fill(copy.tiles, { w: entry.tiles[0], h: entry.tiles[1] }) : copy.itemIcon
  return frames > 1 ? `${what} · ${frames}` : what
}

/** The entries of an asset recipe in recipe order, placed in the sheet once the sample is drawn. */
export function entryFigures(item: AssetItem, copy: SampleCopy, lang: Lang): EntryFigure[] {
  const { kind, recipe, entry: sample } = item
  const fps = sample?.fps ?? DEFAULT_FPS[kind]
  return entriesOf(recipe).map(entry => {
    const row = sample?.rows.find(candidate => candidate.id === entry.id)
    const frames = row?.frames ?? entry.frames
    // Frames that are states of one object (a closed and an open chest) are stepped through slowly, like designs.
    const pace = kind === 'effect' || entry.loop ? fps : DESIGN_FPS
    return {
      id: entry.id, name: entry.names[lang], meta: entryMeta(kind, entry, frames, copy, lang), frames, at: row?.at,
      duration: frames / pace, ground: kind === 'effect' && !entry.dark ? 'dark' : 'light',
    }
  })
}

/** One generated sheet as the prompts panel shows it. */
export interface PromptSheet {
  key: string
  title: string
  /** The prompt that drew it, or the prompt the studio would send when nothing is drawn. */
  prompt: string
  /** For a drawn sheet, the studio's prompt today: null when the studio no longer puts these rows on one sheet. */
  current?: string | null
  /** The guide that was sent and the image that came back. */
  shot?: DrawnSheet
  /** What the clean-up found; empty when it found everything. */
  notes?: string[]
}

export interface SamplePrompts {
  /** Characters only: the appearance reference drawn first, with today's wording once it is drawn. */
  reference?: { prompt: string; current?: string }
  sheets: PromptSheet[]
}

interface PlannedSheet { rows: string[]; prompt: string }

function promptSheets<N>(
  planned: readonly PlannedSheet[], drawn: readonly (DrawnSheet & { notes: N })[] | undefined, name: (id: string) => string, copy: SampleCopy,
  notes: (found: N) => string[],
): PromptSheet[] {
  const title = (rows: readonly string[], index: number) => fill(copy.sheet, { n: index + 1, actions: rows.map(name).join(', ') })
  if (!drawn) return planned.map((sheet, index) => ({ key: sheet.rows.join(), title: title(sheet.rows, index), prompt: sheet.prompt }))
  return drawn.map((sheet, index) => ({
    key: sheet.rows.join(), title: title(sheet.rows, index), prompt: sheet.prompt, shot: sheet, notes: notes(sheet.notes),
    current: planned.find(item => item.rows.join() === sheet.rows.join())?.prompt ?? null,
  }))
}

/** The prompts behind a character: as they were sent once it is drawn, otherwise as the studio would send them. */
export function characterPrompts(item: CharacterItem, copy: SampleCopy, lang: Lang): SamplePrompts {
  const plan = planRecipe(item.recipe)
  const planned = plan.plans.map((job, index) => ({ rows: job.rows.map(row => row.id), prompt: plan.prompts[index]! }))
  return {
    reference: item.entry ? { prompt: item.entry.reference.prompt, current: plan.referencePrompt } : { prompt: plan.referencePrompt },
    sheets: promptSheets(planned, item.entry?.sheets, id => actionName(id, lang), copy, found => noteLines(found, copy, lang)),
  }
}

/** The prompts behind a set of weapons, objects or effects. */
export function assetPrompts(item: AssetItem, copy: SampleCopy, lang: Lang): SamplePrompts {
  const plan = planAssetRecipe(item.recipe)
  const planned = plan.plans.map((batch, index) => ({ rows: batch.rows.map(row => row.id), prompt: plan.prompts[index]! }))
  return {
    sheets: promptSheets(planned, item.entry?.sheets, id => entryName(item.kind, id, lang), copy, found => assetNoteLines(item.kind, found, copy, lang)),
  }
}

/** One layer of a background sample as the page shows it. */
export interface LayerFigure {
  id: string
  name: string
  /** How the layer fills its strip and how it moves. */
  meta: string
  /** The layer's image, once the sample is drawn. */
  drawn?: BackgroundSampleLayer
  /** Seconds one repeat of the layer takes to pass at the preview's camera speed; 0 when it stands still or is not drawn. */
  duration: number
  /** A layer that drifts ahead of the camera slides to the right instead of the left. */
  reverse: boolean
}

function layerMeta(layer: LayerSpec, lang: Lang): string {
  const copy = PARALLAX_COPY[lang]
  return [
    copy.kinds[layer.kind], `${copy.speed} ${layer.speed}`, ...(layer.drift ? [`${copy.drift} ${layer.drift}`] : []), ...(inFront(layer.speed) ? [copy.inFront] : []),
  ].join(' · ')
}

/**
 * How a layer `width` view pixels wide scrolls at the pace Background Studio's preview starts with: the seconds one
 * repeat takes, 0 when the layer keeps up with the camera and so stands still, and whether it slides to the right.
 */
export function layerScroll(width: number, speed: number, drift: number): Pick<LayerFigure, 'duration' | 'reverse'> {
  // View pixels the layer slides to the left each second, as the studio's preview moves it (see layerShift).
  const pace = DEFAULT_PACE * speed - drift
  return { duration: pace ? Math.round(width / Math.abs(pace) * 1000) / 1000 : 0, reverse: pace < 0 }
}

/** The layers of a background recipe back to front, each with its image once the sample is drawn. */
export function layerFigures(item: BackgroundItem, lang: Lang): LayerFigure[] {
  return recipeLayers(item.recipe, lang).map(layer => {
    const drawn = item.entry?.layers.find(candidate => candidate.id === layer.id)
    const scroll = drawn ? layerScroll(drawn.width, layer.speed, layer.drift) : { duration: 0, reverse: false }
    return { id: layer.id, name: layer.label, meta: layerMeta(layer, lang), drawn, ...scroll }
  })
}

/** The prompt behind a background, with what the clean-up found in its sheet and which layers it had to join. */
export function backgroundPrompts(item: BackgroundItem, copy: SampleCopy, lang: Lang): SamplePrompts {
  const plan = planBackgroundRecipe(item.recipe, lang)
  const name = (id: string) => plan.layers.find(layer => layer.id === id)?.label ?? id
  const joined = item.entry?.layers.filter(layer => layer.wrap === 'overlap') ?? []
  const notes = (found: BackgroundSheetNotes) => [
    ...found.empty.map(id => fill(copy.noteLayerEmpty, { name: name(id) })),
    ...found.solid.map(id => fill(copy.noteLayerSolid, { name: name(id) })),
    ...joined.map(layer => fill(copy.noteLayerJoined, { name: name(layer.id) })),
  ]
  return { sheets: promptSheets([{ rows: plan.layers.map(layer => layer.id), prompt: plan.prompt }], item.entry?.sheets, name, copy, notes) }
}

/** One cell of a turnaround's grid as the page shows it. */
export interface TurnCell {
  slot: GridSlot
  /** The way the view faces, named as the library names a character's directions. */
  label: string
  /** Empty for the three-quarter view in the middle, which faces no compass point. */
  arrow: string
}

/** A turnaround's grid in reading order, three cells to a row; null where the recipe asks for no view. */
export function turnCells(recipe: TurnaroundRecipe, copy: SampleCopy): (TurnCell | null)[] {
  return recipeSlots(recipe).map(slot => {
    if (!slot) return null
    return slot === 'center' ? { slot, label: copy.threeQuarter, arrow: '' } : { slot, label: copy.points[SLOT_POINTS[slot]], arrow: POINT_ARROWS[SLOT_POINTS[slot]] }
  })
}

/** The prompt behind a turnaround. Its cut-out has nothing to report: a sheet with an empty direction is never kept. */
export function turnaroundPrompts(item: TurnaroundItem, copy: SampleCopy): SamplePrompts {
  const plan = planTurnaroundRecipe(item.recipe)
  const names = new Map<string, string>(turnCells(item.recipe, copy).flatMap(cell => cell ? [[cell.slot, cell.label] as const] : []))
  const rows = plan.pass.slots.flatMap(slot => slot ?? [])
  const drawn = item.entry?.sheets.map(sheet => ({ ...sheet, notes: null }))
  return { sheets: promptSheets([{ rows, prompt: plan.prompt }], drawn, id => names.get(id) ?? id, copy, () => []) }
}

/** The prompts behind any sample, as its studio wrote them. */
export function samplePrompts(item: SampleItem, copy: SampleCopy, lang: Lang): SamplePrompts {
  if (item.kind === 'character') return characterPrompts(item, copy, lang)
  if (item.kind === 'turnaround') return turnaroundPrompts(item, copy)
  return item.kind === 'background' ? backgroundPrompts(item, copy, lang) : assetPrompts(item, copy, lang)
}
