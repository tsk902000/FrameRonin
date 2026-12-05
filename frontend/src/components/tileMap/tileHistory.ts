import type { TileLayer } from '../../lib/tileLayers'
import type { TileDoc } from './tileDoc'

export const TILE_HISTORY_LIMIT = 100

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

function remember(state: TileHistory, previous: TileDoc): Pick<TileHistory, 'past' | 'future'> {
  return { past: [...state.past, previous].slice(-TILE_HISTORY_LIMIT), future: [] }
}

function commit(state: TileHistory, next: TileDoc): TileHistory {
  if (next === state.present) return state
  if (state.strokeBase) return { ...state, present: next }
  return { ...state, ...remember(state, state.present), present: next }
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
      return { ...state, ...remember(state, base), strokeBase: undefined }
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
