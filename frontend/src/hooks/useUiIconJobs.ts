import { useEffect, useRef, useState } from 'react'
import { analyzeImage, matteCorners, matteWithLocalAi, type AnalyzedImage } from '../lib/uiIconAlpha'
import type { UiIconMode } from '../lib/uiIconStudio'

export type UiIconJobStatus = 'generating' | 'loading' | 'done' | 'error'
export type UiIconMatte = 'corners' | 'ai'

export interface UiIconResult extends AnalyzedImage {
  url: string
}

/** One generation in this page session. `raw` keeps the agent output so a failed read can be retried without regenerating. */
export interface UiIconJob {
  id: string
  mode: UiIconMode
  prompt: string
  status: UiIconJobStatus
  raw?: Blob
  image?: UiIconResult
  original?: UiIconResult
  matte?: UiIconMatte
  error?: string
}

export interface UiIconJobs {
  jobs: readonly UiIconJob[]
  start: (mode: UiIconMode, prompt: string, status: 'generating' | 'loading') => string
  load: (id: string, raw: Blob) => Promise<void>
  fail: (id: string, error: unknown) => void
  matte: (job: UiIconJob, kind: UiIconMatte, tolerance: number) => Promise<void>
  restore: (job: UiIconJob) => void
}

/** Session-only job list. Object URLs are owned here and revoked when the page unmounts. */
export function useUiIconJobs(describeError: (error: unknown) => string): UiIconJobs {
  const [jobs, setJobs] = useState<UiIconJob[]>([])
  const urls = useRef(new Set<string>())
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const owned = urls.current
    return () => {
      mounted.current = false
      owned.forEach(url => URL.revokeObjectURL(url))
      owned.clear()
    }
  }, [])

  function patch(id: string, update: Partial<UiIconJob>) {
    if (!mounted.current) return
    setJobs(list => list.map(job => job.id === id ? { ...job, ...update } : job))
  }

  function publish(image: AnalyzedImage): UiIconResult | null {
    if (!mounted.current) return null
    const url = URL.createObjectURL(image.blob)
    urls.current.add(url)
    return { ...image, url }
  }

  function start(mode: UiIconMode, prompt: string, status: 'generating' | 'loading') {
    const id = crypto.randomUUID()
    setJobs(list => [{ id, mode, prompt, status }, ...list])
    return id
  }

  async function load(id: string, raw: Blob) {
    patch(id, { raw, status: 'loading', error: undefined })
    try {
      const image = publish(await analyzeImage(raw))
      if (image) patch(id, { image, original: undefined, matte: undefined, status: 'done' })
    } catch (error) {
      patch(id, { status: 'error', error: describeError(error) })
    }
  }

  function fail(id: string, error: unknown) {
    patch(id, { status: 'error', error: describeError(error) })
  }

  async function matte(job: UiIconJob, kind: UiIconMatte, tolerance: number) {
    const base = job.original ?? job.image
    if (!base) return
    const result = kind === 'corners' ? await matteCorners(base.blob, tolerance) : await matteWithLocalAi(base.blob)
    const image = publish(result)
    if (image) patch(job.id, { image, original: base, matte: kind })
  }

  function restore(job: UiIconJob) {
    if (job.original) patch(job.id, { image: job.original, original: undefined, matte: undefined })
  }

  return { jobs, start, load, fail, matte, restore }
}
