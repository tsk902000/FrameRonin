import { catalogEntry } from '../assetStudio/catalog'
import { MAX_ENTRY_FRAMES, type StudioKind } from '../assetStudio/types'
import { CATALOG_BY_ID } from '../customActions/catalog'
import { MAX_LAYERS, VIEWS, WRAP_MODES, type ViewSize, type WrapMode } from '../parallax/types'
import type { GridSlot } from '../perfectDirections'
import { ASSET_RECIPES_BY_ID, type AssetRecipe } from './assetRecipes'
import { BACKGROUND_RECIPES_BY_ID, recipeLayers, type BackgroundRecipe } from './backgroundRecipes'
import { SAMPLE_RECIPES_BY_ID, type CharacterRecipe } from './recipes'
import { TURNAROUND_RECIPES_BY_ID, recipeSlots, type TurnaroundRecipe } from './turnaroundRecipes'

/** The Sample Library's index, written by scripts/generate-samples.mjs to public/samples/manifest.json. */
export const SAMPLE_FORMAT = 'spritebook-sample-library'
export const SAMPLE_PROVIDERS = ['codex', 'antigravity', 'claude'] as const
export type SampleProvider = typeof SAMPLE_PROVIDERS[number]

export interface SampleRow { id: string; frames: number }

/** What Character Studio's clean-up found in one generated sheet. */
export interface SheetNotes {
  /** Actions the model did not draw. */
  missing: string[]
  /** Actions drawn with fewer frames than asked. */
  short: { id: string; found: number; expected: number }[]
  /** Side-view actions drawn facing right and turned to face left. */
  mirrored: string[]
  /** The image's proportions differ from the grid's. */
  aspect: boolean
}

export interface SampleImage { prompt: string; provider: SampleProvider; image: string }

/** One generated image of a sample: what was sent, what came back, and which rows of the sample it holds. */
export interface DrawnSheet {
  /** The prompt that made this image, which may be older than the one the studio writes now. */
  prompt: string
  provider: SampleProvider
  /** Actions or entries on this sheet. */
  rows: string[]
  guide: string
  raw: string
  width: number
  height: number
}

export interface SampleSheet extends DrawnSheet { notes: SheetNotes }

/** A character drawn by Character Studio's prompts. */
export interface CharacterSample {
  id: string
  kind: 'character'
  /** ISO 8601 time the sample was last built. */
  generatedAt: string
  cell: number
  fps: number
  /** One atlas row per action, one cell per frame. */
  rows: SampleRow[]
  atlas: string
  reference: SampleImage
  sheets: SampleSheet[]
}

/** What an asset studio's clean-up found in one generated sheet. */
export interface AssetSheetNotes {
  /** Cells the model left empty, as entry and frame (from 0). */
  missing: { id: string; frame: number }[]
  /** The image's proportions differ from the grid's. */
  aspect: boolean
  /** Effects only: the screen was not black, so the glow may look washed out. */
  screen: boolean
}

export interface AssetSampleSheet extends DrawnSheet { notes: AssetSheetNotes }

/** An entry's place in the sample's sheet: `at` is the cell of its first frame, counted left to right, top to bottom. */
export interface AssetSampleRow extends SampleRow { at: number }

/** Weapons, objects or effects drawn by their studio's prompts: one sheet of square cells holding every entry. */
export interface AssetSample {
  id: string
  kind: StudioKind
  /** ISO 8601 time the sample was last built. */
  generatedAt: string
  cell: number
  /** Cells per line of the sheet. */
  columns: number
  fps: number
  rows: AssetSampleRow[]
  sheet: string
  sheets: AssetSampleSheet[]
}

/** What Background Studio's clean-up found in the generated sheet, as the ids of the recipe's layers. */
export interface BackgroundSheetNotes {
  /** Layers the model left empty. */
  empty: string[]
  /** Cut-out layers that came back without a see-through part. */
  solid: string[]
}

export interface BackgroundSampleSheet extends DrawnSheet { notes: BackgroundSheetNotes }

/** One layer of a background sample as it repeats, no taller than the view. */
export interface BackgroundSampleLayer {
  /** The layer's id in the recipe. */
  id: string
  image: string
  width: number
  height: number
  /** How its two ends were made to meet: `overlap` means they did not meet as drawn. */
  wrap: WrapMode
}

/** A scrolling background drawn by Background Studio's prompt: one image per layer, back to front. */
export interface BackgroundSample {
  id: string
  kind: 'background'
  /** ISO 8601 time the sample was last built. */
  generatedAt: string
  /** The game view the layers were cut for. */
  view: ViewSize
  layers: BackgroundSampleLayer[]
  /** Every layer in one picture, as the view shows them before the camera moves. */
  flat: string
  /** The one sheet every layer was drawn on. */
  sheets: BackgroundSampleSheet[]
}

/** A character seen from every side, drawn by Character Turnaround's finished style: one grid, one cell per direction. */
export interface TurnaroundSample {
  id: string
  kind: 'turnaround'
  /** ISO 8601 time the sample was last built. */
  generatedAt: string
  /** Every direction cut out, each in its square cell, three to a row: the picture the studio gives. */
  grid: string
  /** The grid again, lighter, for the page to show. */
  preview: string
  /** The one sheet every direction was drawn on. */
  sheets: DrawnSheet[]
}

export type SampleEntry = CharacterSample | AssetSample | BackgroundSample | TurnaroundSample

const MAX_SAMPLES = 500
const MAX_SHEETS = 32
const MAX_ROWS = 64
const MAX_PROMPT = 12_000
const MAX_SIDE = 16_384
const MAX_CELL = 256
const MAX_COLUMNS = 64
const MAX_FPS = 30
const MAX_TIME = 40
const FILE_NAME = /^[a-z0-9][a-z0-9.-]{0,63}\.(?:png|webp)$/
/** The time as the generator writes it (Date.toISOString), which is also what a `datetime` attribute takes. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/

type Json = Record<string, unknown>
/** Reads the id of an action or entry; null when it is not one. */
type ReadId = (value: unknown) => string | null

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function whole(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : null
}

function time(value: unknown): string | null {
  const stamp = text(value, MAX_TIME)
  return stamp && ISO_TIME.test(stamp) && !Number.isNaN(Date.parse(stamp)) ? stamp : null
}

/** A file in the sample's own folder: no scheme, no other folder, a known image type. */
function imagePath(value: unknown, id: string): string | null {
  if (typeof value !== 'string' || !value.startsWith(`${id}/`)) return null
  const name = value.slice(id.length + 1)
  return FILE_NAME.test(name) && !name.includes('..') ? value : null
}

function provider(value: unknown): SampleProvider | null {
  return SAMPLE_PROVIDERS.find(name => name === value) ?? null
}

function actionId(value: unknown): string | null {
  return typeof value === 'string' && CATALOG_BY_ID.has(value) ? value : null
}

/** Every item read, or null when the list is missing, too long or holds an item that cannot be read. */
function list<T>(value: unknown, max: number, read: (item: unknown, index: number) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > max) return null
  const items: T[] = []
  for (const [index, item] of value.entries()) {
    const parsed = read(item, index)
    if (parsed === null) return null
    items.push(parsed)
  }
  return items
}

function readShort(value: unknown): SheetNotes['short'][number] | null {
  if (!isRecord(value)) return null
  const id = actionId(value.id), found = whole(value.found, 0, MAX_ROWS), expected = whole(value.expected, 1, MAX_ROWS)
  return id && found !== null && expected !== null ? { id, found, expected } : null
}

/** Notes are a courtesy: one that cannot be read is left out instead of dropping the sample. */
function readNotes(value: unknown): SheetNotes {
  const notes = isRecord(value) ? value : {}
  return {
    missing: list(notes.missing, MAX_ROWS, actionId) ?? [],
    short: list(notes.short, MAX_ROWS, readShort) ?? [],
    mirrored: list(notes.mirrored, MAX_ROWS, actionId) ?? [],
    aspect: notes.aspect === true,
  }
}

function readAssetNotes(value: unknown, entryId: ReadId): AssetSheetNotes {
  const notes = isRecord(value) ? value : {}
  const missing = list(notes.missing, MAX_ROWS * MAX_ENTRY_FRAMES, item => {
    if (!isRecord(item)) return null
    const id = entryId(item.id), frame = whole(item.frame, 0, MAX_ENTRY_FRAMES - 1)
    return id && frame !== null ? { id, frame } : null
  })
  return { missing: missing ?? [], aspect: notes.aspect === true, screen: notes.screen === true }
}

function readDrawnSheet(value: unknown, id: string, rowId: ReadId): (DrawnSheet & { notes: unknown }) | null {
  if (!isRecord(value)) return null
  const prompt = text(value.prompt, MAX_PROMPT), by = provider(value.provider), rows = list(value.rows, MAX_ROWS, rowId)
  const guide = imagePath(value.guide, id), raw = imagePath(value.raw, id)
  const width = whole(value.width, 1, MAX_SIDE), height = whole(value.height, 1, MAX_SIDE)
  if (!prompt || !by || !rows?.length || !guide || !raw || !width || !height) return null
  return { prompt, provider: by, rows, guide, raw, width, height, notes: value.notes }
}

function readRow(value: unknown, rowId: ReadId, maxFrames: number): SampleRow | null {
  if (!isRecord(value)) return null
  const id = rowId(value.id), frames = whole(value.frames, 1, maxFrames)
  return id && frames ? { id, frames } : null
}

function readReference(value: unknown, id: string): SampleImage | null {
  if (!isRecord(value)) return null
  const prompt = text(value.prompt, MAX_PROMPT), by = provider(value.provider), image = imagePath(value.image, id)
  return prompt && by && image ? { prompt, provider: by, image } : null
}

/**
 * The sample must show its recipe as the recipe stands now: the same actions or entries in the same order, each on
 * exactly one sheet. A sample drawn before its recipe changed is left out, and the recipe lists as not drawn.
 */
function matchesRecipe(wanted: readonly string[], rows: readonly SampleRow[], sheets: readonly DrawnSheet[]): boolean {
  const drawn = sheets.flatMap(sheet => sheet.rows)
  return rows.map(row => row.id).join() === wanted.join() && drawn.length === wanted.length && wanted.every(id => drawn.includes(id))
}

function readCharacter(value: Json, recipe: CharacterRecipe): CharacterSample | null {
  if (value.kind !== 'character') return null
  const { id } = recipe
  const generatedAt = time(value.generatedAt)
  const cell = whole(value.cell, 8, MAX_CELL), fps = whole(value.fps, 1, MAX_FPS)
  const rows = list(value.rows, MAX_ROWS, row => readRow(row, actionId, MAX_ROWS))
  const sheets = list(value.sheets, MAX_SHEETS, item => {
    const sheet = readDrawnSheet(item, id, actionId)
    return sheet && { ...sheet, notes: readNotes(sheet.notes) }
  })
  const atlas = imagePath(value.atlas, id), reference = readReference(value.reference, id)
  if (!generatedAt || !cell || !fps || !rows || !sheets || !atlas || !reference || !matchesRecipe(recipe.actions, rows, sheets)) return null
  return { id, kind: 'character', generatedAt, cell, fps, rows, atlas, reference, sheets }
}

function readAssetRow(value: unknown, entryId: ReadId): AssetSampleRow | null {
  const row = readRow(value, entryId, MAX_ENTRY_FRAMES)
  const at = isRecord(value) ? whole(value.at, 0, MAX_ROWS * MAX_ENTRY_FRAMES) : null
  return row && at !== null ? { ...row, at } : null
}

/** The frames of one entry lie on one line of the sheet and no two entries share a cell, which is how the page plays them. */
function fitsSheet(rows: readonly AssetSampleRow[], columns: number): boolean {
  const cells = rows.flatMap(row => Array.from({ length: row.frames }, (_, frame) => row.at + frame))
  return rows.every(row => row.at % columns + row.frames <= columns) && new Set(cells).size === cells.length
}

function readAsset(value: Json, recipe: AssetRecipe): AssetSample | null {
  const { id, kind } = recipe
  if (value.kind !== kind) return null
  const entryId: ReadId = item => typeof item === 'string' && catalogEntry(kind, item) ? item : null
  const generatedAt = time(value.generatedAt)
  const cell = whole(value.cell, 8, MAX_CELL), columns = whole(value.columns, 1, MAX_COLUMNS), fps = whole(value.fps, 1, MAX_FPS)
  const rows = list(value.rows, MAX_ROWS, row => readAssetRow(row, entryId))
  const sheets = list(value.sheets, MAX_SHEETS, item => {
    const sheet = readDrawnSheet(item, id, entryId)
    return sheet && { ...sheet, notes: readAssetNotes(sheet.notes, entryId) }
  })
  const sheet = imagePath(value.sheet, id)
  if (!generatedAt || !cell || !columns || !fps || !rows || !sheets || !sheet || !matchesRecipe(recipe.entries, rows, sheets)) return null
  if (!fitsSheet(rows, columns)) return null
  return { id, kind, generatedAt, cell, columns, fps, rows, sheet, sheets }
}

/** One of the views the studio offers, which is what a sample's layers can have been cut for. */
function readView(value: unknown): ViewSize | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  return VIEWS.find(view => view[0] === value[0] && view[1] === value[1]) ?? null
}

function readLayer(value: unknown, id: string, layerId: string, viewHeight: number): BackgroundSampleLayer | null {
  if (!isRecord(value) || value.id !== layerId) return null
  const image = imagePath(value.image, id), width = whole(value.width, 1, MAX_SIDE), height = whole(value.height, 1, viewHeight)
  const wrap = WRAP_MODES.find(mode => mode === value.wrap)
  return image && width && height && wrap ? { id: layerId, image, width, height, wrap } : null
}

function readBackgroundNotes(value: unknown, layerId: ReadId): BackgroundSheetNotes {
  const notes = isRecord(value) ? value : {}
  return { empty: list(notes.empty, MAX_LAYERS, layerId) ?? [], solid: list(notes.solid, MAX_LAYERS, layerId) ?? [] }
}

/**
 * A background sample must show its recipe's layers as they stand now: one image each, back to front, all drawn on
 * its one sheet. A sample drawn before its recipe changed is left out, and the recipe lists as not drawn.
 */
function readBackground(value: Json, recipe: BackgroundRecipe): BackgroundSample | null {
  if (value.kind !== 'background') return null
  const { id } = recipe
  const wanted = recipeLayers(recipe, 'en').map(layer => layer.id)
  const layerId: ReadId = item => typeof item === 'string' && wanted.includes(item) ? item : null
  const generatedAt = time(value.generatedAt), view = readView(value.view), flat = imagePath(value.flat, id)
  if (!generatedAt || !view || !flat) return null
  const layers = list(value.layers, wanted.length, (item, index) => readLayer(item, id, wanted[index]!, view[1]))
  const sheets = list(value.sheets, 1, item => {
    const sheet = readDrawnSheet(item, id, layerId)
    return sheet && { ...sheet, notes: readBackgroundNotes(sheet.notes, layerId) }
  })
  if (!layers || layers.length !== wanted.length || !sheets || sheets[0]?.rows.join() !== wanted.join()) return null
  return { id, kind: 'background', generatedAt, view, layers, flat, sheets }
}

/** A sheet as drawn, without the notes of a clean-up that reports nothing. */
function plainSheet({ prompt, provider, rows, guide, raw, width, height }: DrawnSheet): DrawnSheet {
  return { prompt, provider, rows, guide, raw, width, height }
}

/**
 * A turnaround sample must show its recipe as it stands now: every direction it asks for, in the grid's order, all
 * drawn on its one sheet. A sample drawn before its recipe changed is left out, and the recipe lists as not drawn.
 */
function readTurnaround(value: Json, recipe: TurnaroundRecipe): TurnaroundSample | null {
  if (value.kind !== 'turnaround') return null
  const { id } = recipe
  const wanted = recipeSlots(recipe).filter((slot): slot is GridSlot => slot !== null)
  const slotId: ReadId = item => wanted.find(slot => slot === item) ?? null
  const generatedAt = time(value.generatedAt), grid = imagePath(value.grid, id), preview = imagePath(value.preview, id)
  if (!generatedAt || !grid || !preview) return null
  const sheets = list(value.sheets, 1, item => {
    const sheet = readDrawnSheet(item, id, slotId)
    return sheet && plainSheet(sheet)
  })
  if (!sheets || sheets[0]?.rows.join() !== wanted.join()) return null
  return { id, kind: 'turnaround', generatedAt, grid, preview, sheets }
}

function readEntry(value: unknown): SampleEntry | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  const turnaround = TURNAROUND_RECIPES_BY_ID.get(value.id)
  if (turnaround) return readTurnaround(value, turnaround)
  const character = SAMPLE_RECIPES_BY_ID.get(value.id)
  if (character) return readCharacter(value, character)
  const asset = ASSET_RECIPES_BY_ID.get(value.id)
  if (asset) return readAsset(value, asset)
  const background = BACKGROUND_RECIPES_BY_ID.get(value.id)
  return background ? readBackground(value, background) : null
}

/** The readable samples of a manifest, one per recipe. Anything malformed, unknown or pointing outside its folder is left out. */
export function parseManifest(value: unknown): SampleEntry[] {
  if (!isRecord(value) || value.format !== SAMPLE_FORMAT || value.version !== 1 || !Array.isArray(value.samples)) return []
  const seen = new Set<string>()
  const entries: SampleEntry[] = []
  for (const item of value.samples.slice(0, MAX_SAMPLES)) {
    const entry = readEntry(item)
    if (!entry || seen.has(entry.id)) continue
    seen.add(entry.id)
    entries.push(entry)
  }
  return entries
}

/** URL of a file listed in the manifest. */
export function sampleUrl(path: string): string {
  return `${import.meta.env.BASE_URL}samples/${path}`
}

/**
 * The drawn samples. A build without a manifest (nothing drawn yet) gives an empty list: the file is missing, or the
 * server answers a missing file with the app's page. Any other failure (the network, a server error, a manifest that
 * is not JSON) is thrown, so the page can say the list could not be loaded instead of showing nothing drawn.
 */
export async function loadManifest(signal?: AbortSignal): Promise<SampleEntry[]> {
  const response = await fetch(sampleUrl('manifest.json'), { signal, cache: 'no-cache' })
  if (response.status === 404 || response.headers.get('content-type')?.includes('text/html')) return []
  if (!response.ok) throw new Error(`Sample manifest: HTTP ${response.status}`)
  return parseManifest(await response.json())
}
