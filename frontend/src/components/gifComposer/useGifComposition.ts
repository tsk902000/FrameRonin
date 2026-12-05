import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { App } from 'antd'
import {
  composeGif, compositionDuration, defaultSettings, exportTimeline, fitBounds, layerPixels, MAX_LAYERS, MAX_TOTAL_PIXELS, newLayer,
  type ComposerLayer, type ComposerSettings, type ExportTimeline, type LayerSourceKind,
} from '../../lib/gifComposer/model'
import { readLayerSource } from '../../lib/gifComposer/sources'
import { loadComposition, saveComposition, type ImportOptions } from '../../lib/gifComposer/store'
import { errorText, type GifComposerCopy } from './gifComposerCopy'

export type ComposerBusy = 'import' | 'export' | 'save'
export type RestoreStatus = 'pending' | 'restored' | 'failed' | 'none'

export interface ComposedGif {
  url: string
  size: number
}

export const DEFAULT_OPTIONS: ImportOptions = { kind: 'gif', fps: 10, cols: 4, rows: 1, count: 4 }

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `layer-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function useTimeline(layers: ComposerLayer[], settings: ComposerSettings) {
  const duration = compositionDuration(layers, settings)
  return useMemo((): { timeline: ExportTimeline | null; error: unknown } => {
    try {
      return { timeline: exportTimeline(duration, settings.fps), error: null }
    } catch (error) {
      return { timeline: null, error }
    }
  }, [duration, settings.fps])
}

/** State and actions of the GIF composer; layers are ordered top (index 0) to bottom. */
export function useGifComposition(copy: GifComposerCopy) {
  const { message } = App.useApp()
  const [layers, setLayers] = useState<ComposerLayer[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [settings, setSettings] = useState<ComposerSettings>(defaultSettings)
  const [options, setOptions] = useState<ImportOptions>(DEFAULT_OPTIONS)
  const [frameState, setFrame] = useState(0)
  const [busy, setBusy] = useState<ComposerBusy | null>(null)
  const [progress, setProgress] = useState(0)
  const [restore, setRestore] = useState<RestoreStatus>('pending')
  const [result, setResult] = useState<ComposedGif | null>(null)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  const resultUrl = useRef<string | null>(null)
  const touched = useRef(false)
  const duration = compositionDuration(layers, settings)
  const { timeline, error: timelineError } = useTimeline(layers, settings)
  const frame = Math.min(frameState, Math.max(0, (timeline?.times.length ?? 1) - 1))

  useEffect(() => {
    let cancelled = false
    loadComposition({ settings: defaultSettings(), options: DEFAULT_OPTIONS })
      .then(saved => {
        if (cancelled) return
        if (!saved || !saved.layers.length || touched.current) {
          setRestore('none')
          return
        }
        setLayers(saved.layers)
        setSelectedId(saved.layers.some(layer => layer.id === saved.selectedId) ? saved.selectedId : saved.layers[0].id)
        setSettings(saved.settings)
        setOptions(saved.options)
        setRestore('restored')
      })
      .catch(() => { if (!cancelled) setRestore('failed') })
    return () => { cancelled = true }
  }, [])

  useEffect(() => () => {
    abort.current?.abort()
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current)
  }, [])

  const clearResult = useCallback(() => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current)
    resultUrl.current = null
    setResult(null)
    setError('')
  }, [])

  const fail = useCallback((reason: unknown) => {
    const text = errorText(copy, reason)
    setError(text)
    message.error(text)
  }, [copy, message])

  const addFiles = useCallback(async (files: File[], kindOverride?: LayerSourceKind) => {
    const kind = kindOverride ?? options.kind
    if (!files.length || busy) return
    const groups = kind === 'gif' ? files.map(file => [file]) : [files]
    if (layers.length + groups.length > MAX_LAYERS) {
      fail(new Error('LAYER_LIMIT'))
      return
    }
    touched.current = true
    clearResult()
    setBusy('import')
    try {
      let budget = MAX_TOTAL_PIXELS - layers.reduce((sum, layer) => sum + layerPixels(layer), 0)
      const added: ComposerLayer[] = []
      for (const group of groups) {
        const source = await readLayerSource({ kind, files: group, fps: options.fps, sheet: { cols: options.cols, rows: options.rows, count: options.count }, budget })
        budget -= source.pixels
        added.push(newLayer(newId(), source.name, kind, source.frames))
      }
      const ordered = [...added].reverse()
      if (!layers.length) setSettings(current => ({ ...current, width: added[0].width, height: added[0].height }))
      setLayers(current => [...ordered, ...current])
      setSelectedId(ordered[0].id)
      setFrame(0)
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(null)
    }
  }, [busy, clearResult, fail, layers, options])

  const patchLayer = useCallback((id: string, patch: Partial<ComposerLayer>) => {
    clearResult()
    setLayers(current => current.map(layer => (layer.id === id ? { ...layer, ...patch } : layer)))
  }, [clearResult])

  const moveLayer = useCallback((index: number, delta: number) => {
    clearResult()
    setLayers(current => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }, [clearResult])

  const removeLayer = useCallback((id: string) => {
    clearResult()
    const rest = layers.filter(layer => layer.id !== id)
    setLayers(rest)
    if (selectedId === id) setSelectedId(rest[0]?.id ?? '')
  }, [clearResult, layers, selectedId])

  const updateSettings = useCallback((patch: Partial<ComposerSettings>) => {
    clearResult()
    setSettings(current => ({ ...current, ...patch }))
  }, [clearResult])

  const fitCanvas = useCallback(() => {
    const bounds = fitBounds(layers)
    if (!bounds) return
    updateSettings({ width: bounds.width, height: bounds.height })
    setLayers(current => current.map(layer => ({ ...layer, x: layer.x + bounds.dx, y: layer.y + bounds.dy })))
  }, [layers, updateSettings])

  const clearAll = useCallback(() => {
    clearResult()
    setLayers([])
    setSelectedId('')
    setFrame(0)
  }, [clearResult])

  const compose = useCallback(async () => {
    if (busy) return
    clearResult()
    const controller = new AbortController()
    abort.current = controller
    setBusy('export')
    setProgress(0)
    try {
      const blob = await composeGif(layers, settings, { signal: controller.signal, onProgress: setProgress })
      resultUrl.current = URL.createObjectURL(blob)
      setResult({ url: resultUrl.current, size: blob.size })
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason)
    } finally {
      abort.current = null
      setBusy(null)
    }
  }, [busy, clearResult, fail, layers, settings])

  const save = useCallback(async () => {
    if (busy) return
    setBusy('save')
    try {
      await saveComposition({ layers, selectedId, settings, options })
      message.success(copy.saved)
    } catch {
      message.error(copy.saveFailed)
    } finally {
      setBusy(null)
    }
  }, [busy, copy, layers, message, options, selectedId, settings])

  const cancel = useCallback(() => abort.current?.abort(), [])

  return {
    layers, selectedId, setSelectedId, settings, options, setOptions, frame, setFrame, busy, progress, restore, result, error,
    duration, timeline, timelineError, addFiles, patchLayer, moveLayer, removeLayer, updateSettings, fitCanvas, clearAll,
    compose, save, cancel,
  }
}

export type GifComposition = ReturnType<typeof useGifComposition>
