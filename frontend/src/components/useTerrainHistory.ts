// Undo / redo for the Terrain Editor. Snapshots are immutable Terrain objects: edits copy the arrays they
// change, so keeping earlier states costs only the layers that differ.
import { useReducer } from 'react'
import type { Terrain } from '../lib/terrain'

const HISTORY_LIMIT = 20

interface HistoryState { past: Terrain[]; present: Terrain; future: Terrain[] }
/** A new terrain, or a pure function of the current one (safe after an await). */
export type TerrainUpdate = Terrain | ((current: Terrain) => Terrain)
type HistoryAction =
  | { type: 'commit'; next: TerrainUpdate }
  | { type: 'checkpoint' }
  | { type: 'preview'; terrain: Terrain }
  | { type: 'undo' }
  | { type: 'redo' }

function reduce(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'commit': {
      const present = typeof action.next === 'function' ? action.next(state.present) : action.next
      return present === state.present ? state : { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present, future: [] }
    }
    case 'checkpoint': return { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present: state.present, future: [] }
    case 'preview': return { ...state, present: action.terrain }
    case 'undo': return state.past.length
      ? { past: state.past.slice(0, -1), present: state.past[state.past.length - 1], future: [state.present, ...state.future] }
      : state
    case 'redo': return state.future.length
      ? { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) }
      : state
  }
}

export interface TerrainHistory {
  terrain: Terrain
  canUndo: boolean
  canRedo: boolean
  /** Replaces the terrain as one undoable step (no step when the update returns the same terrain). */
  commit: (next: TerrainUpdate) => void
  /** Remembers the current terrain before a brush stroke; the stroke then calls `preview`. */
  checkpoint: () => void
  /** Shows an in-progress stroke without adding history. */
  preview: (terrain: Terrain) => void
  /** Steps back or forward and returns the terrain that becomes current. */
  undo: () => Terrain | undefined
  redo: () => Terrain | undefined
}

export function useTerrainHistory(initial: () => Terrain): TerrainHistory {
  const [state, dispatch] = useReducer(reduce, undefined, (): HistoryState => ({ past: [], present: initial(), future: [] }))
  return {
    terrain: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit: next => dispatch({ type: 'commit', next }),
    checkpoint: () => dispatch({ type: 'checkpoint' }),
    preview: terrain => dispatch({ type: 'preview', terrain }),
    undo: () => {
      const target = state.past[state.past.length - 1]
      dispatch({ type: 'undo' })
      return target
    },
    redo: () => {
      const target = state.future[0]
      dispatch({ type: 'redo' })
      return target
    },
  }
}
