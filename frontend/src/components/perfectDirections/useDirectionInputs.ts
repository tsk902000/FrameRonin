import { useCallback, useEffect, useRef, useState } from 'react'
import {
  alignViews, DEFAULT_COMPLEX, requiredViews, viewSizeValid, VIEWS_LIMIT_BYTES,
  type AlignedViews, type ComplexSettings, type ComplexView, type PreviewCell,
} from '../../lib/perfectDirectionsComplex'
import { SOURCE_LIMIT_BYTES } from '../../lib/perfectDirections'
import { readDirectionSource, type DirectionSource } from '../../lib/perfectDirectionsSource'
import { IMAGE_TYPES, loadCanvas } from '../../lib/spriteCanvas'
import type { PerfectCopy } from './copy'

/** Largest weapon image accepted (pixels); the agent bridge resizes references anyway. */
const WEAPON_MAX_PIXELS = 16_000_000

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

export interface WeaponImageState {
  image: File | null
  /** Validates and keeps a weapon image (PNG, JPEG or WebP, up to 10 MB), or clears it with null. */
  choose: (file: File | null) => Promise<void>
}

/** The optional weapon reference image of the attached-weapon option. */
export function useWeaponImage(readError: string, setError: (message: string) => void): WeaponImageState {
  const [image, setImage] = useState<File | null>(null)
  const choose = useCallback(async (file: File | null) => {
    setError('')
    if (!file) { setImage(null); return }
    try {
      if (!IMAGE_TYPES.includes(file.type) || !file.size || file.size > SOURCE_LIMIT_BYTES) throw new Error('invalid-weapon')
      await loadCanvas(file, SOURCE_LIMIT_BYTES, WEAPON_MAX_PIXELS)
      setImage(file)
    } catch { setError(readError) }
  }, [readError, setError])
  return { image, choose }
}

export interface ComplexViewsState {
  settings: ComplexSettings
  changeSettings: (next: ComplexSettings) => void
  views: Partial<Record<ComplexView, File>>
  preview: AlignedViews | null
  setPreview: (preview: AlignedViews | null) => void
  upload: (view: ComplexView, file: File) => Promise<void>
  /** Aligns the uploaded views, on cells of a fixed side when `cell.side` is set. */
  align: (cell?: PreviewCell) => Promise<AlignedViews>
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

  async function align(cell?: PreviewCell): Promise<AlignedViews> {
    const needed = requiredViews(settings.side)
    const canvases = Object.fromEntries(await Promise.all(needed.map(async view => [view, await loadCanvas(views[view]!)] as const)))
    return alignViews(canvases, settings, cell)
  }

  return { settings, views, preview, setPreview, upload, align, changeSettings: next => { setSettings(next); setPreview(null) } }
}
