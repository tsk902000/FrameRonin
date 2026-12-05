import { useCallback, useState } from 'react'

/** Undo/redo history (past, present, future) capped at HISTORY_LIMIT entries. */
export const HISTORY_LIMIT = 50

type State<T> = { past: T[]; present: T; future: T[] }
type Update<T> = T | ((current: T) => T)

export type HistoryApi<T> = {
  present: T
  canUndo: boolean
  canRedo: boolean
  /** Records a new state (clears redo). */
  commit: (next: Update<T>) => void
  /** Replaces the present without a history entry (for drags in progress). */
  replace: (next: Update<T>) => void
  /** Records `before` as the undo target of the current present (ends a drag). */
  checkpoint: (before: T) => void
  undo: () => void
  redo: () => void
}

function resolve<T>(next: Update<T>, current: T): T {
  return typeof next === 'function' ? (next as (current: T) => T)(current) : next
}

export function useHistory<T extends object>(initial: T): HistoryApi<T> {
  const [state, setState] = useState<State<T>>({ past: [], present: initial, future: [] })
  const commit = useCallback((next: Update<T>) => setState(s => {
    const value = resolve(next, s.present)
    return value === s.present ? s : { past: [...s.past, s.present].slice(-HISTORY_LIMIT), present: value, future: [] }
  }), [])
  const replace = useCallback((next: Update<T>) => setState(s => ({ ...s, present: resolve(next, s.present) })), [])
  const checkpoint = useCallback((before: T) => setState(s => before === s.present ? s : { past: [...s.past, before].slice(-HISTORY_LIMIT), present: s.present, future: [] }), [])
  const undo = useCallback(() => setState(s => s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s), [])
  const redo = useCallback(() => setState(s => s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s), [])
  return { present: state.present, canUndo: state.past.length > 0, canRedo: state.future.length > 0, commit, replace, checkpoint, undo, redo }
}
