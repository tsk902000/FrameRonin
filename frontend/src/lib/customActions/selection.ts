import { CATALOG, CATALOG_BY_ID, CATALOG_VERSION, clampFrames } from './catalog'
import { MAX_SELECTED } from './jobs'

export interface SelectedAction { id: string; frames: number }
export interface FavoriteSelection { id: string; name: string; choices: SelectedAction[]; createdAt: number }
export interface ParsedSelection { choices: SelectedAction[]; missing: number; dropped: number }

export const FAVORITES_KEY = 'frameronin-custom-action-favorites'
export const MAX_FAVORITES = 50
export const MAX_FAVORITE_NAME = 60
export const MAX_IMPORT_BYTES = 256 * 1024
export const SELECTION_FORMAT = 'frameronin-custom-action-selection'

export type SelectionErrorCode = 'tooLarge' | 'invalid' | 'empty' | 'full' | 'name'

export class SelectionError extends Error {
  readonly code: SelectionErrorCode
  constructor(code: SelectionErrorCode) {
    super(code)
    this.code = code
  }
}

const ORDER = new Map(CATALOG.map((action, index) => [action.id, index]))

function knownChoices(choices: readonly SelectedAction[]): SelectedAction[] {
  const seen = new Set<string>()
  return choices
    .filter(choice => CATALOG_BY_ID.has(choice.id) && !seen.has(choice.id) && !!seen.add(choice.id))
    .map(choice => ({ id: choice.id, frames: clampFrames(choice.frames) }))
    .sort((a, b) => (ORDER.get(a.id) ?? 0) - (ORDER.get(b.id) ?? 0))
}

/**
 * Deduplicates, drops unknown IDs, clamps frame counts, sorts by catalogue order and keeps at most
 * MAX_SELECTED actions, so imports and stored favourites obey the same limit as the catalogue.
 */
export function normalizeSelection(choices: readonly SelectedAction[]): SelectedAction[] {
  return knownChoices(choices).slice(0, MAX_SELECTED)
}

export function toggleAction(choices: readonly SelectedAction[], id: string): SelectedAction[] {
  const action = CATALOG_BY_ID.get(id)
  if (!action) return [...choices]
  return choices.some(choice => choice.id === id)
    ? choices.filter(choice => choice.id !== id)
    : normalizeSelection([...choices, { id, frames: action.frames }])
}

/** Appends the listed actions that are not chosen yet, with their default frame counts, up to the task limit. */
export function addActions(choices: readonly SelectedAction[], ids: readonly string[]): { choices: SelectedAction[]; dropped: number } {
  const missing = ids.filter(id => CATALOG_BY_ID.has(id) && !choices.some(choice => choice.id === id))
  const room = Math.max(0, MAX_SELECTED - choices.length)
  const added = missing.slice(0, room).map(id => ({ id, frames: CATALOG_BY_ID.get(id)!.frames }))
  return { choices: [...choices, ...added], dropped: missing.length - added.length }
}

export function setActionFrames(choices: readonly SelectedAction[], id: string, frames: number): SelectedAction[] {
  return choices.map(choice => choice.id === id ? { ...choice, frames: clampFrames(frames) } : choice)
}

function readChoices(value: unknown): SelectedAction[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null
  const choices: SelectedAction[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || typeof (item as { id?: unknown }).id !== 'string') return null
    const { id, frames } = item as { id: string; frames?: unknown }
    choices.push({ id, frames: typeof frames === 'number' ? frames : CATALOG_BY_ID.get(id)?.frames ?? 1 })
  }
  return choices
}

function readFavorite(value: unknown): FavoriteSelection | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const choices = readChoices(item.choices)
  if (typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.length > MAX_FAVORITE_NAME ||
    typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt) || !choices) return null
  return { id: item.id, name: item.name, createdAt: item.createdAt, choices: normalizeSelection(choices) }
}

export function loadFavorites(): FavoriteSelection[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.slice(0, MAX_FAVORITES).map(readFavorite).filter((item): item is FavoriteSelection => item !== null)
  } catch {
    return []
  }
}

/** Returns false when browser storage is unavailable so the UI can suggest a JSON backup. */
export function saveFavorites(favorites: readonly FavoriteSelection[]): boolean {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites))
    return true
  } catch {
    return false
  }
}

export function addFavorite(favorites: readonly FavoriteSelection[], name: string, choices: readonly SelectedAction[]): FavoriteSelection[] {
  const trimmed = name.trim()
  if (!trimmed || trimmed.length > MAX_FAVORITE_NAME) throw new SelectionError('name')
  if (!choices.length) throw new SelectionError('empty')
  if (favorites.length >= MAX_FAVORITES) throw new SelectionError('full')
  const entry: FavoriteSelection = { id: crypto.randomUUID(), name: trimmed, choices: normalizeSelection(choices), createdAt: Date.now() }
  return [entry, ...favorites]
}

export function exportSelection(choices: readonly SelectedAction[]): string {
  const normalized = normalizeSelection(choices).map(choice => ({ ...choice, label: CATALOG_BY_ID.get(choice.id)?.names.en ?? choice.id }))
  return JSON.stringify({ format: SELECTION_FORMAT, version: 1, catalogVersion: CATALOG_VERSION, choices: normalized }, null, 2)
}

/**
 * Validates an exported selection. Unknown IDs are skipped and counted, and actions beyond
 * MAX_SELECTED (in catalogue order) are dropped and counted, so the UI can warn about both.
 */
export function parseSelection(text: string): ParsedSelection {
  if (new Blob([text]).size > MAX_IMPORT_BYTES) throw new SelectionError('tooLarge')
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new SelectionError('invalid') }
  const record = data && typeof data === 'object' ? data as Record<string, unknown> : null
  const choices = record?.format === SELECTION_FORMAT && record.version === 1 ? readChoices(record.choices) : null
  if (!choices) throw new SelectionError('invalid')
  const unique = new Set(choices.map(choice => choice.id))
  const known = knownChoices(choices)
  if (!known.length) throw new SelectionError('empty')
  return { choices: known.slice(0, MAX_SELECTED), missing: unique.size - known.length, dropped: Math.max(0, known.length - MAX_SELECTED) }
}
