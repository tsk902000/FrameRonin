/** Undo / redo stacks of immutable snapshots. */
export interface History<T> {
  past: T[]
  future: T[]
}

export const HISTORY_LIMIT = 40

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [] }
}

/** Records `previous` before a change; clears the redo stack. */
export function record<T>(history: History<T>, previous: T, limit = HISTORY_LIMIT): History<T> {
  const past = [...history.past, previous]
  return { past: past.length > limit ? past.slice(past.length - limit) : past, future: [] }
}

export function undo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  if (!history.past.length) return null
  const value = history.past[history.past.length - 1]!
  return { history: { past: history.past.slice(0, -1), future: [current, ...history.future] }, value }
}

export function redo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  if (!history.future.length) return null
  const [value, ...future] = history.future
  return { history: { past: [...history.past, current], future }, value: value! }
}
