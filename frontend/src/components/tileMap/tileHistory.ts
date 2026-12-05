import type { TileLayer } from '../../lib/tileLayers'

export const TILE_HISTORY_LIMIT = 100

export interface TileHistory {
  past: TileLayer[][]
  present: TileLayer[]
  future: TileLayer[][]
  /** Layers at the start of the current pointer stroke; the whole stroke becomes one undo step. */
  strokeBase?: TileLayer[]
}

export type TileHistoryAction =
  | { type: 'apply'; update: (layers: TileLayer[]) => TileLayer[] }
  | { type: 'begin' }
  | { type: 'end' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; layers: TileLayer[] }

export function initialTileHistory(layers: TileLayer[]): TileHistory {
  return { past: [], present: layers, future: [] }
}

function remember(state: TileHistory, previous: TileLayer[]): Pick<TileHistory, 'past' | 'future'> {
  return { past: [...state.past, previous].slice(-TILE_HISTORY_LIMIT), future: [] }
}

export function tileHistoryReducer(state: TileHistory, action: TileHistoryAction): TileHistory {
  switch (action.type) {
    case 'apply': {
      const next = action.update(state.present)
      if (next === state.present) return state
      if (state.strokeBase) return { ...state, present: next }
      return { ...state, ...remember(state, state.present), present: next }
    }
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
      if (!previous) return state
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future] }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next) return state
      return { past: [...state.past, state.present], present: next, future: rest }
    }
    case 'reset':
      return initialTileHistory(action.layers)
  }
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
