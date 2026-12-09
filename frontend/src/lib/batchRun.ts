/**
 * State of one studio's generation run: the sheets being generated and the result built from them. A store lives
 * at module level, so jobs queued in the app-wide job runner keep landing in it after the studio page is closed,
 * and a result assembled meanwhile waits until the user comes back.
 */
export type BatchStatus = 'pending' | 'running' | 'done' | 'failed'

export interface BatchState {
  status: BatchStatus
  /** The generated or imported image. */
  raw?: File
  /** The cleaned sheet made from it. */
  file?: File
  error?: string
}

export interface BatchSnapshot<S extends BatchState, R> {
  states: Readonly<Record<string, S>>
  /** Job runner ids of queued sheets, by entry key. */
  jobIds: Readonly<Record<string, string>>
  /** Assembled result that the page has not opened yet. */
  result: R | null
  error: string
  /** Why the remaining sheets were held back (a provider quota), until the next run. */
  paused: string
}

export interface BatchStore<S extends BatchState, R> {
  subscribe(listener: () => void): () => void
  snapshot(): BatchSnapshot<S, R>
  update(key: string, state: S): void
  remember(ids: Readonly<Record<string, string>>): void
  /** Forgets every sheet; a result that is waiting stays. */
  reset(): void
  /** Records why the remaining sheets were held back; `''` clears it when a new run starts. */
  pause(reason: string): void
  /** Stores the assembled result for the page to open. */
  finish(result: R): void
  fail(error: string): void
  /** Hands the waiting result to the page (once). */
  takeResult(): R | null
}

export function createBatchStore<S extends BatchState, R>(): BatchStore<S, R> {
  let current: BatchSnapshot<S, R> = { states: {}, jobIds: {}, result: null, error: '', paused: '' }
  const listeners = new Set<() => void>()
  const commit = (patch: Partial<BatchSnapshot<S, R>>) => {
    current = { ...current, ...patch }
    for (const listener of listeners) listener()
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    snapshot: () => current,
    update: (key, state) => commit({ states: { ...current.states, [key]: state } }),
    remember: ids => commit({ jobIds: { ...current.jobIds, ...ids } }),
    reset: () => commit({ states: {}, jobIds: {}, error: '', paused: '' }),
    pause: reason => { if (current.paused !== reason) commit({ paused: reason }) },
    finish: result => commit({ result, error: '' }),
    fail: error => commit({ error }),
    takeResult() {
      const result = current.result
      if (result) commit({ result: null })
      return result
    },
  }
}
