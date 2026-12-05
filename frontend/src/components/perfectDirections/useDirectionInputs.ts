import { useCallback, useEffect, useRef, useState } from 'react'
import {
  alignViews, DEFAULT_COMPLEX, requiredViews, viewSizeValid, VIEWS_LIMIT_BYTES,
  type AlignedViews, type ComplexSettings, type ComplexView,
} from '../../lib/perfectDirectionsComplex'
import { readDirectionSource, type DirectionSource } from '../../lib/perfectDirectionsSource'
import { IMAGE_TYPES, loadCanvas } from '../../lib/spriteCanvas'
import type { PerfectCopy } from './copy'

/** Runs an action while the page is locked and shows its failure. */
export type BusyRun = (action: () => Promise<void>) => Promise<void>

export interface DirectionSourceState {
  source: DirectionSource | null
  select: (file: File) => Promise<void>
  remove: () => void
}

/** The simple-mode source character; a reference handed over from another tool is read once on arrival. */
export function useDirectionSource(initialReference: File | undefined, run: BusyRun, readError: string): DirectionSourceState {
  const [source, setSource] = useState<DirectionSource | null>(null)
  const select = useCallback((file: File) => run(async () => {
    try { setSource(await readDirectionSource(file)) } catch { throw new Error(readError) }
  }), [readError, run])
  const initial = useRef(initialReference)
  useEffect(() => {
    if (initial.current) void select(initial.current)
    initial.current = undefined
  }, [select])
  return { source, select, remove: () => setSource(null) }
}

export interface ComplexViewsState {
  settings: ComplexSettings
  changeSettings: (next: ComplexSettings) => void
  views: Partial<Record<ComplexView, File>>
  preview: AlignedViews | null
  setPreview: (preview: AlignedViews | null) => void
  upload: (view: ComplexView, file: File) => Promise<void>
  align: () => Promise<AlignedViews>
}

/** The existing front, back and side sheets of complex mode, their limits and the local alignment preview. */
export function useComplexViews(copy: PerfectCopy, setError: (message: string) => void): ComplexViewsState {
  const [settings, setSettings] = useState<ComplexSettings>(DEFAULT_COMPLEX)
  const [views, setViews] = useState<Partial<Record<ComplexView, File>>>({})
  const [preview, setPreview] = useState<AlignedViews | null>(null)

  async function upload(view: ComplexView, file: File) {
    setPreview(null)
    setError('')
    try {
      if (!IMAGE_TYPES.includes(file.type)) throw new Error(copy.readError)
      const canvas = await loadCanvas(file, VIEWS_LIMIT_BYTES, 512 * 512)
      const next = { ...views, [view]: file }
      const total = requiredViews(settings.side).reduce((sum, key) => sum + (next[key]?.size ?? 0), 0)
      if (!viewSizeValid(canvas.width, canvas.height) || total > VIEWS_LIMIT_BYTES) throw new Error(copy.limits)
      setViews(next)
    } catch (cause) { setError(cause instanceof Error && cause.message === copy.limits ? copy.limits : copy.readError) }
  }

  async function align(): Promise<AlignedViews> {
    const needed = requiredViews(settings.side)
    const canvases = Object.fromEntries(await Promise.all(needed.map(async view => [view, await loadCanvas(views[view]!)] as const)))
    return alignViews(canvases, settings)
  }

  return { settings, views, preview, setPreview, upload, align, changeSettings: next => { setSettings(next); setPreview(null) } }
}
