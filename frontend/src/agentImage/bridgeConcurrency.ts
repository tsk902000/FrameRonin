import { useEffect, useState } from 'react'
import { getImageAgentConcurrency, ImageAgentHttpError } from '../api'
import { BUSY_STATUSES, MAX_BUSY_RETRIES, busyBackoff } from './jobs'

/**
 * Helpers for tools that send several generations to the local bridge at once. The bridge runs at most its
 * configured limit (SPRITEBOOK_IMAGE_AGENT_CONCURRENCY) and answers 409 when full; such "nothing ran" answers
 * are retried, every other failure is reported, because retrying it would spend agent quota again.
 */

/** True for bridge answers that mean the request never started (busy or timed out while waiting). */
export function isNothingRanError(error: unknown): boolean {
  return error instanceof ImageAgentHttpError && BUSY_STATUSES.includes(error.status)
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    let timer = 0
    const onAbort = () => { window.clearTimeout(timer); reject(signal.reason) }
    timer = window.setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Runs `attempt`, retrying with backoff while the bridge answers that nothing ran. Other failures are thrown. */
export async function retryWhileBusy<T>(attempt: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await attempt()
    } catch (error) {
      if (!isNothingRanError(error) || tries >= MAX_BUSY_RETRIES || signal.aborted) throw error
      await pause(busyBackoff(tries), signal)
    }
  }
}

/**
 * Runs `run` for every index with at most `limit` running at once. After the first failure, or once
 * `shouldStop` returns true, no new index starts; a failure is rethrown when the running ones have finished.
 */
export async function runDrawPool(indices: readonly number[], limit: number, run: (index: number) => Promise<void>,
  shouldStop: () => boolean): Promise<void> {
  const queue = [...indices]
  const outcome: { failed: boolean; error: unknown } = { failed: false, error: undefined }
  const worker = async () => {
    for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
      if (outcome.failed || shouldStop()) return
      try {
        await run(index)
      } catch (error) {
        if (!outcome.failed) Object.assign(outcome, { failed: true, error })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, queue.length)) }, worker))
  if (outcome.failed) throw outcome.error
}

/** The bridge's generation limit for this token once connected, or null while unknown. Older bridges report 1. */
export function useBridgeConcurrency(token: string, connected: boolean): number | null {
  const key = connected ? token.trim() : ''
  const [known, setKnown] = useState<{ key: string; limit: number } | null>(null)
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    void getImageAgentConcurrency(key, controller.signal).then(limit => {
      if (!controller.signal.aborted) setKnown({ key, limit })
    })
    return () => controller.abort()
  }, [key])
  return known && known.key === key ? known.limit : null
}
