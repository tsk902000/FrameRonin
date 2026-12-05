import JSZip from 'jszip'

/** Live progress for a bounded parallel batch. */
export interface BatchProgress {
  completed: number
  failed: number
  total: number
  workers: number
}

export interface PoolOutcome<T> {
  index: number
  value?: T
  error?: string
}

const MAX_WORKERS = 4

/** Task slots for processing-only batches: the CPU count capped at four, never below one. */
export function defaultWorkerCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.max(1, Math.min(MAX_WORKERS, cores))
}

/** Runs every item with at most `concurrency` tasks in flight; a failed item is recorded instead of aborting the batch. */
export async function runPool<I, T>(
  items: readonly I[],
  concurrency: number,
  worker: (item: I, index: number) => Promise<T>,
  onProgress?: (progress: BatchProgress) => void,
  signal?: AbortSignal,
): Promise<PoolOutcome<T>[]> {
  const workers = Math.max(1, Math.min(Math.round(concurrency), items.length || 1))
  const outcomes: PoolOutcome<T>[] = new Array(items.length)
  let next = 0
  let completed = 0
  let failed = 0
  const report = () => onProgress?.({ completed, failed, total: items.length, workers })
  report()
  const lane = async () => {
    while (next < items.length) {
      signal?.throwIfAborted()
      const index = next++
      try {
        outcomes[index] = { index, value: await worker(items[index]!, index) }
      } catch (error) {
        signal?.throwIfAborted()
        failed++
        outcomes[index] = { index, error: error instanceof Error ? error.message : String(error) }
      }
      completed++
      report()
    }
  }
  await Promise.all(Array.from({ length: workers }, lane))
  return outcomes
}

/** Unique archive names: repeated names get " (2)", " (3)" before the extension. */
export function uniqueNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return names.map(name => {
    const safe = name.replace(/[\\/:*?"<>|]+/g, '_').replace(/^\.+/, '') || 'image.png'
    const count = (seen.get(safe) ?? 0) + 1
    seen.set(safe, count)
    if (count === 1) return safe
    const dot = safe.lastIndexOf('.')
    return dot > 0 ? `${safe.slice(0, dot)} (${count})${safe.slice(dot)}` : `${safe} (${count})`
  })
}

/** Bundles result object URLs into one ZIP blob. */
export async function zipResultUrls(results: readonly { name: string; url: string }[]): Promise<Blob> {
  const zip = new JSZip()
  const names = uniqueNames(results.map(result => result.name))
  for (let i = 0; i < results.length; i++) {
    const blob = await (await fetch(results[i]!.url)).blob()
    zip.file(names[i]!, blob)
  }
  return zip.generateAsync({ type: 'blob' })
}
