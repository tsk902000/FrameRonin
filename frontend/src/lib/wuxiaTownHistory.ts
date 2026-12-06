// Undo and redo steps of Wuxia Dream's per-building town edits, kept in this browser beside the project draft so undo
// still works after a reload, a trip to another tool or another workbench step. A stored history belongs to one town
// recipe and one current set of edits; a history for another seed, recipe or edit state is dropped when read.
import { readOverrides, type BuildingOverrides, type BuildingRecipe } from './buildingGenerator'

export const TOWN_HISTORY_KEY = 'frameronin.wuxiaDream.townHistory'
/**
 * Stored history text limit, kept small beside the multi-megabyte draft; the oldest undo steps and the farthest redo
 * steps are dropped first to fit it.
 */
export const MAX_TOWN_HISTORY_CHARS = 64 * 1024
const FORMAT = 'frameronin-wuxia-town-history'

export interface TownHistory { past: BuildingOverrides[]; future: BuildingOverrides[] }

/** JSON with object keys sorted at every level, so equal values give equal text whatever order their keys were set in. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/**
 * Text to store for `history` of the town `recipe` whose edits are now `present`: at most `limit` steps each way and
 * MAX_TOWN_HISTORY_CHARS in all. Null when there is nothing to keep.
 */
export function townHistoryJson(recipe: BuildingRecipe, present: BuildingOverrides, history: TownHistory, limit: number): string | null {
  let past = history.past.slice(-limit), future = history.future.slice(0, limit)
  const head = { format: FORMAT, version: 1, recipe: canonicalJson(recipe), present: canonicalJson(present) }
  while (past.length || future.length) {
    const text = JSON.stringify({ ...head, past, future })
    if (text.length <= MAX_TOWN_HISTORY_CHARS) return text
    if (past.length >= future.length) past = past.slice(1)
    else future = future.slice(0, -1)
  }
  return null
}

function readSteps(value: unknown, limit: number): BuildingOverrides[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error('Invalid town history')
  return value.map(step => {
    if (!step || typeof step !== 'object' || Array.isArray(step)) throw new Error('Invalid town history')
    return readOverrides(step)
  })
}

/**
 * The stored history when it belongs to this recipe and these current edits, with every step validated like a saved
 * layout; an empty history for anything else (missing, malformed, too long or from another town).
 */
export function readTownHistory(text: string | null, recipe: BuildingRecipe, present: BuildingOverrides, limit: number): TownHistory {
  const empty: TownHistory = { past: [], future: [] }
  if (!text || text.length > MAX_TOWN_HISTORY_CHARS) return empty
  try {
    const raw: unknown = JSON.parse(text)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty
    const doc = raw as Record<string, unknown>
    if (doc.format !== FORMAT || doc.version !== 1 || doc.recipe !== canonicalJson(recipe) || doc.present !== canonicalJson(present)) return empty
    return { past: readSteps(doc.past, limit), future: readSteps(doc.future, limit) }
  } catch { return empty }
}
