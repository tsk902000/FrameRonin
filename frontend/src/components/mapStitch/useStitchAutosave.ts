import { useCallback, useEffect, useRef, useState } from 'react'
import { message } from 'antd'
import type JSZip from 'jszip'
import { mapProjectZip, type RegionMap } from '../../lib/mapRegionLayers'
import {
  cacheArchive,
  clearStitchCache,
  planStitchCache,
  readStitchCache,
  rememberRestoredFiles,
  stitchCacheInfo,
  writeStitchCache,
  type StitchCacheInfo,
} from '../../lib/mapStitchCache'
import type { StitchModel } from '../../lib/mapStitchExport'
import type { StitchSnapshot } from '../../lib/mapStitchState'
import type { MapView } from '../../lib/mapView'
import { fill, type MapStitchCopy } from './copy'

export type AutosaveStatus = 'idle' | 'restoring' | 'saving' | 'saved' | 'paused' | 'error'

/** Quiet time after the last change before the project is cached. */
const SAVE_DELAY_MS = 1200
const ENABLED_KEY = 'spritebook.mapStitch2.cacheEnabled'

export interface RestoredStitch { snapshot: StitchSnapshot; layerCopy: RegionMap | null }

export interface StitchAutosaveOptions {
  /** True in Map Stitch 2.0; 1.0 neither caches nor restores. */
  active: boolean
  model: StitchModel | null
  view: MapView
  /** Editor settings stored with the map (pan, zoom, overlap, layer prompts…). */
  extras: Record<string, unknown>
  layerCopy: RegionMap | null
  /**
   * Replace the project with a cached state; throws when the state is invalid. Applies nothing and resolves to null
   * when `canApply` turns false while the files are read (the user opened another map, or the editor closed).
   */
  restore: (state: unknown, zip: JSZip, canApply: () => boolean) => Promise<RestoredStitch | null>
  copy: MapStitchCopy
}

export interface StitchAutosave {
  status: AutosaveStatus
  error: string
  info: StitchCacheInfo | null
  enabled: boolean
  setEnabled: (on: boolean) => void
  clearing: boolean
  clear: () => Promise<void>
  /** Drop the cached map because the workspace was emptied on purpose. */
  forget: () => Promise<void>
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== 'false'
  } catch {
    return true
  }
}

function writeEnabled(on: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, String(on))
  } catch {
    // The switch still works for this visit without storage.
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
}

export function cacheTime(savedAt: number): string {
  return new Date(savedAt).toLocaleTimeString()
}

/** Keeps the latest Map Stitch 2.0 project in IndexedDB and restores it when the editor opens empty. */
export function useStitchAutosave(options: StitchAutosaveOptions): StitchAutosave {
  const [status, setStatus] = useState<AutosaveStatus>('idle')
  const [error, setError] = useState('')
  const [info, setInfo] = useState<StitchCacheInfo | null>(null)
  const [enabled, setEnabledState] = useState(readEnabled)
  const [clearing, setClearing] = useState(false)
  const latest = useRef(options)
  const enabledRef = useRef(enabled)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const timer = useRef<number | null>(null)
  const restoring = useRef(false)
  const restoreTried = useRef(false)
  const regionZip = useRef<{ map: RegionMap; blob: Blob } | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    latest.current = options
    enabledRef.current = enabled
  })
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  /** Cache operations run one after another, so a clear never races a save. */
  const enqueue = useCallback((op: () => Promise<void>) => {
    const next = chain.current.then(op, op)
    chain.current = next.catch(() => undefined)
    return next
  }, [])

  const fail = useCallback((reason: unknown) => {
    const text = errorText(reason)
    setError(text)
    setStatus('error')
    if (!isQuotaError(reason)) return
    enabledRef.current = false
    setEnabledState(false)
    writeEnabled(false)
    message.error(fill(latest.current.copy.cacheFull, { error: text }))
  }, [])

  const regionBlob = useCallback(async (map: RegionMap | null): Promise<Blob | null> => {
    if (!map) return null
    if (regionZip.current?.map === map) return regionZip.current.blob
    const blob = await (await mapProjectZip(map)).generateAsync({ type: 'blob', mimeType: 'application/zip' })
    regionZip.current = { map, blob }
    return blob
  }, [])

  // An empty workspace is never saved: it may only mean a restore has not rendered yet. Emptying the cache
  // with the workspace is the explicit `forget` below. `force` writes a change made just before leaving 2.0.
  const save = useCallback((force = false) => enqueue(async () => {
    const { active, model, view, extras, layerCopy } = latest.current
    if ((!active && !force) || !enabledRef.current || restoring.current || !model) return
    try {
      setStatus('saving')
      const plan = planStitchCache({ ...model, view }, extras, await regionBlob(layerCopy))
      setInfo(await writeStitchCache(plan))
      setStatus('saved')
    } catch (reason) {
      fail(reason)
    }
  }), [enqueue, fail, regionBlob])

  /** "Clear all images": the emptied workspace replaces the cached map, unless caching is paused. */
  const forget = useCallback(async () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    if (!latest.current.active || !enabledRef.current) return
    await enqueue(async () => {
      try {
        await clearStitchCache()
        setInfo(null)
        setStatus('idle')
      } catch (reason) {
        fail(reason)
      }
    })
  }, [enqueue, fail])

  /** A broken cache stays as it is (caching pauses for this visit), so one failed restore never overwrites it. */
  const restoreFailed = useCallback((reason: unknown) => {
    fail(reason)
    enabledRef.current = false
    setEnabledState(false)
    message.error(fill(latest.current.copy.cacheRestoreFailed, { error: errorText(reason) }))
  }, [fail])

  const restore = useCallback(() => enqueue(async () => {
    restoring.current = true
    setStatus('restoring')
    // A map opened meanwhile wins (it replaces the cache on its next save), and a closed editor applies nothing.
    const canApply = () => mounted.current && !latest.current.model
    try {
      const entry = await readStitchCache()
      const restored = entry && canApply() ? await latest.current.restore(entry.state, cacheArchive(entry), canApply) : null
      if (!entry || !restored) {
        setInfo(entry ? { savedAt: entry.savedAt, bytes: entry.bytes, files: entry.files.size } : null)
        setStatus(entry ? 'saved' : 'idle')
        return
      }
      const region = entry.regionPath ? entry.files.get(entry.regionPath) ?? null : null
      rememberRestoredFiles(entry.state, restored.snapshot, region, entry.regionPath)
      if (restored.layerCopy && region) regionZip.current = { map: restored.layerCopy, blob: region }
      setInfo({ savedAt: entry.savedAt, bytes: entry.bytes, files: entry.files.size })
      setStatus('saved')
      message.success(fill(latest.current.copy.cacheRestored, { time: cacheTime(entry.savedAt) }))
    } catch (reason) {
      restoreFailed(reason)
    } finally {
      restoring.current = false
    }
  }), [enqueue, restoreFailed])

  // Opening 2.0 (or switching to it) restores the cached map once, when caching is on and nothing is loaded.
  useEffect(() => {
    if (!options.active || restoreTried.current) return
    restoreTried.current = true
    if (enabled && !latest.current.model) {
      void restore()
      return
    }
    if (!enabled) setStatus('paused')
    void enqueue(async () => {
      try {
        setInfo(await stitchCacheInfo())
      } catch (reason) {
        fail(reason)
      }
    })
  }, [options.active, enabled, restore, enqueue, fail])

  const flush = useCallback(() => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
    void save(true)
  }, [save])

  const extrasKey = JSON.stringify(options.extras)
  useEffect(() => {
    if (!options.active || !enabled || restoring.current) return
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      void save()
    }, SAVE_DELAY_MS)
  }, [options.active, enabled, options.model, options.view, extrasKey, options.layerCopy, save])

  // Leaving 2.0, the editor or the page (or hiding the tab) writes the pending change straight away.
  useEffect(() => {
    if (!options.active) flush()
  }, [options.active, flush])
  useEffect(() => () => flush(), [flush])
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [flush])

  const setEnabled = useCallback((on: boolean) => {
    enabledRef.current = on
    setEnabledState(on)
    writeEnabled(on)
    setStatus(on ? 'idle' : 'paused')
  }, [])

  const clear = useCallback(async () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    setEnabled(false)
    setClearing(true)
    try {
      await enqueue(clearStitchCache)
      setInfo(null)
      setStatus('paused')
      message.success(latest.current.copy.cacheCleared)
    } catch (reason) {
      fail(reason)
    } finally {
      setClearing(false)
    }
  }, [enqueue, fail, setEnabled])

  return { status, error, info, enabled, setEnabled, clearing, clear, forget }
}
