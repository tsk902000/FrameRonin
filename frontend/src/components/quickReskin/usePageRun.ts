import { useCallback, useRef, useState } from 'react'
import type { ReskinRun } from './useReskinRuns'

export interface PageStatus { run: ReskinRun; total: number; done: number; next: number }

interface PageRun { run: ReskinRun; files: (File | undefined)[] }

export interface PageCollector {
  pageStatus: PageStatus | null
  /** Start collecting a multi-page run; a single-page run clears any collection. */
  begin: (run: ReskinRun) => void
  /** Record one received page; returns every page once the run is complete, otherwise null. */
  add: (index: number, file: File, run: ReskinRun) => File[] | null
  reset: () => void
}

/** Collects the generated pages of a multi-page run until every page has arrived. */
export function usePageRun(): PageCollector {
  const [pageRun, setPageRun] = useState<PageRun | null>(null)
  const pages = useRef<PageRun | null>(null)
  const update = useCallback((next: PageRun | null) => {
    pages.current = next
    setPageRun(next)
  }, [])

  const begin = useCallback((run: ReskinRun) => {
    update(run.prepared.pages.length > 1 ? { run, files: run.prepared.pages.map(() => undefined) } : null)
  }, [update])

  const add = useCallback((index: number, file: File, run: ReskinRun) => {
    const previous = pages.current?.run.id === run.id ? pages.current.files : []
    const files = run.prepared.pages.map((_, i) => i === index ? file : previous[i])
    update({ run, files })
    return files.every((page): page is File => page !== undefined) ? files : null
  }, [update])

  const reset = useCallback(() => update(null), [update])

  const pageStatus = pageRun ? {
    run: pageRun.run, total: pageRun.files.length,
    done: pageRun.files.filter(Boolean).length, next: pageRun.files.findIndex(file => !file),
  } : null
  return { pageStatus, begin, add, reset }
}
