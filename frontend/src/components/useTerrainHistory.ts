// Undo / redo for the Terrain Editor. Snapshots are immutable Terrain objects: edits copy the arrays they
// change, so keeping earlier states costs only the layers that differ.
import { useReducer } from 'react'
import type { Terrain } from '../lib/terrain'

const HISTORY_LIMIT = 20

/** `series` is the key of the last commit while consecutive commits with that key share one step. */
interface HistoryState { past: Terrain[]; present: Terrain; future: Terrain[]; series?: string }
/** A new terrain, or a pure function of the current one (safe after an await). */
export type TerrainUpdate = Terrain | ((current: Terrain) => Terrain)
type HistoryAction =
  | { type: 'commit'; next: TerrainUpdate; series?: string }
  | { type: 'checkpoint' }
  | { type: 'preview'; terrain: Terrain }
  | { type: 'undo' }
  | { type: 'redo' }

function reduce(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'commit': {
      const present = typeof action.next === 'function' ? action.next(state.present) : action.next
      if (present === state.present) return state
      if (action.series !== undefined && action.series === state.series) return { ...state, present, future: [] }
      return { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present, future: [], series: action.series }
    }
    case 'checkpoint': return { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present: state.present, future: [] }
    case 'preview': return { past: state.past, present: action.terrain, future: state.future }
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
  /**
   * Replaces the terrain as one undoable step (no step when the update returns the same terrain). Consecutive
   * commits with the same `series` key (one colour drag, or typing a number) share a single step.
   */
  commit: (next: TerrainUpdate, series?: string) => void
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
    commit: (next, series) => dispatch({ type: 'commit', next, series }),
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
