import type { TileLayer } from '../../lib/tileLayers'
import type { TileDoc } from './tileDoc'

export const TILE_HISTORY_LIMIT = 100
/**
 * Decoded source sheets that undo entries may keep alive (4 bytes per pixel). Replacing a large sheet again and
 * again would otherwise hold every old image for up to `TILE_HISTORY_LIMIT` steps: the oldest steps go first.
 */
export const TILE_HISTORY_IMAGE_BUDGET = 512 * 1024 * 1024

/** Undo history of whole editor documents: map cells, layers and tile set edits share one timeline. */
export interface TileHistory {
  past: TileDoc[]
  present: TileDoc
  future: TileDoc[]
  /** Document at the start of the current pointer stroke; the whole stroke becomes one undo step. */
  strokeBase?: TileDoc
}

export type TileHistoryAction =
  | { type: 'apply'; update: (layers: TileLayer[]) => TileLayer[] }
  | { type: 'edit'; update: (doc: TileDoc) => TileDoc }
  | { type: 'begin' }
  | { type: 'end' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; doc: TileDoc }

export function initialTileHistory(doc: TileDoc): TileHistory {
  return { past: [], present: doc, future: [] }
}

type SourceImage = { width: number; height: number }

/** Add the decoded bytes of a document's source sheets not counted yet; returns the new total. */
function countImages(doc: TileDoc, seen: Set<SourceImage>, total: number): number {
  let bytes = total
  for (const source of doc.tileSet?.sources.values() ?? []) {
    if (seen.has(source.bitmap)) continue
    seen.add(source.bitmap)
    bytes += source.bitmap.width * source.bitmap.height * 4
  }
  return bytes
}

/**
 * Undo steps kept behind `present`: at most `TILE_HISTORY_LIMIT`, and only as many (newest first) as keep the
 * distinct source images of the whole history within `TILE_HISTORY_IMAGE_BUDGET`. The present document and the
 * redo steps are always kept.
 */
export function boundedPast(past: readonly TileDoc[], present: TileDoc, future: readonly TileDoc[]): TileDoc[] {
  const recent = past.slice(-TILE_HISTORY_LIMIT)
  const seen = new Set<SourceImage>()
  let bytes = [present, ...future].reduce((sum, doc) => countImages(doc, seen, sum), 0)
  for (let index = recent.length - 1; index >= 0; index--) {
    bytes = countImages(recent[index], seen, bytes)
    if (bytes > TILE_HISTORY_IMAGE_BUDGET) return recent.slice(index + 1)
  }
  return recent
}

function remember(state: TileHistory, previous: TileDoc, present: TileDoc): Pick<TileHistory, 'past' | 'future'> {
  return { past: boundedPast([...state.past, previous], present, []), future: [] }
}

function commit(state: TileHistory, next: TileDoc): TileHistory {
  if (next === state.present) return state
  if (state.strokeBase) return { ...state, present: next }
  return { ...state, ...remember(state, state.present, next), present: next }
}

export function tileHistoryReducer(state: TileHistory, action: TileHistoryAction): TileHistory {
  switch (action.type) {
    case 'apply': {
      const layers = action.update(state.present.layers)
      return layers === state.present.layers ? state : commit(state, { ...state.present, layers })
    }
    case 'edit':
      return commit(state, action.update(state.present))
    case 'begin':
      return { ...state, strokeBase: state.present }
    case 'end': {
      const base = state.strokeBase
      if (!base) return state
      if (base === state.present) return { ...state, strokeBase: undefined }
      return { ...state, ...remember(state, base, state.present), strokeBase: undefined }
    }
    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous || state.strokeBase) return state
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future] }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next || state.strokeBase) return state
      return { past: [...state.past, state.present], present: next, future: rest }
    }
    case 'reset':
      return initialTileHistory(action.doc)
  }
}

/** Every document the history can still return to (for releasing decoded images nothing refers to). */
export function historyDocs(state: TileHistory): TileDoc[] {
  return [...state.past, state.present, ...state.future, ...(state.strokeBase ? [state.strokeBase] : [])]
}

/** Replace one layer's cells, keeping the same array when nothing changed so no history step is recorded. */
export function withLayerCells(layers: TileLayer[], id: string, update: (cells: number[]) => number[]): TileLayer[] {
  let changed = false
  const next = layers.map(layer => {
    if (layer.id !== id) return layer
    const cells = update(layer.cells)
    if (cells === layer.cells) return layer
    changed = true
    return { ...layer, cells }
  })
  return changed ? next : layers
}

export function withLayer(layers: TileLayer[], id: string, patch: Partial<Omit<TileLayer, 'id'>>): TileLayer[] {
  return layers.map(layer => layer.id === id ? { ...layer, ...patch } : layer)
}

export function moveLayer(layers: TileLayer[], id: string, delta: number): TileLayer[] {
  const from = layers.findIndex(layer => layer.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= layers.length) return layers
  const next = [...layers]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}
