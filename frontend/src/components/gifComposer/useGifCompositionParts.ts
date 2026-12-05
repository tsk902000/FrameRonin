import { useCallback, useEffect, useRef, useState } from 'react'
import { App } from 'antd'
import {
  composeGif, defaultSettings, fitBounds, layerPixels, MAX_LAYERS, MAX_TOTAL_PIXELS, newLayer,
  type ComposerLayer, type ComposerSettings, type LayerSourceKind,
} from '../../lib/gifComposer/model'
import { readLayerSource } from '../../lib/gifComposer/sources'
import { loadComposition, saveComposition, type ImportOptions, type SavedComposition } from '../../lib/gifComposer/store'
import { errorText, type GifComposerCopy } from './gifComposerCopy'

/** Focused hooks behind useGifComposition: shared state, GIF output, persistence, import and layer edits. */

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

/** Layers (top first), selection, settings, import options, current frame and the busy flag. */
export function useCompositionStore() {
  const [layers, setLayers] = useState<ComposerLayer[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [settings, setSettings] = useState<ComposerSettings>(defaultSettings)
  const [options, setOptions] = useState<ImportOptions>(DEFAULT_OPTIONS)
  const [frameState, setFrame] = useState(0)
  const [busy, setBusy] = useState<ComposerBusy | null>(null)
  /** Set once the user changes or saves the composition, so a late restore cannot overwrite their work. */
  const touched = useRef(false)
  return { layers, setLayers, selectedId, setSelectedId, settings, setSettings, options, setOptions, frameState, setFrame, busy, setBusy, touched }
}

export type CompositionStore = ReturnType<typeof useCompositionStore>

/** The composed GIF, its object URL, export progress and the last error. */
export function useGifOutput(store: CompositionStore, copy: GifComposerCopy) {
  const { message } = App.useApp()
  const { busy, setBusy } = store
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<ComposedGif | null>(null)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  const resultUrl = useRef<string | null>(null)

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

  const compose = useCallback(async (layers: ComposerLayer[], settings: ComposerSettings) => {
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
  }, [busy, clearResult, fail, setBusy])

  const cancel = useCallback(() => abort.current?.abort(), [])
  return { progress, result, error, clearResult, fail, compose, cancel }
}

export type GifOutput = ReturnType<typeof useGifOutput>

/**
 * Restores the saved composition once on mount and saves on demand. Saving is refused while the
 * restore is pending or with no layers, so an empty or half-loaded state never replaces saved work.
 */
export function useCompositionPersistence(store: CompositionStore, copy: GifComposerCopy) {
  const { message } = App.useApp()
  const { layers, selectedId, settings, options, busy, setBusy, touched, setLayers, setSelectedId, setSettings, setOptions } = store
  const [restore, setRestore] = useState<RestoreStatus>('pending')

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
  }, [setLayers, setOptions, setSelectedId, setSettings, touched])

  const canSave = layers.length > 0 && restore !== 'pending'
  const save = useCallback(async () => {
    if (busy || !canSave) return
    touched.current = true
    setBusy('save')
    try {
      const state: SavedComposition = { layers, selectedId, settings, options }
      await saveComposition(state)
      message.success(copy.saved)
    } catch {
      message.error(copy.saveFailed)
    } finally {
      setBusy(null)
    }
  }, [busy, canSave, copy, layers, message, options, selectedId, setBusy, settings, touched])

  return { restore, canSave, save }
}

/** Reads dropped files into new layers on top of the stack, within the layer and pixel budgets. */
export function useLayerImport(store: CompositionStore, output: GifOutput) {
  const { layers, options, busy, setBusy, setLayers, setSelectedId, setSettings, setFrame, touched } = store
  const { clearResult, fail } = output
  return useCallback(async (files: File[], kindOverride?: LayerSourceKind) => {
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
  }, [busy, clearResult, fail, layers, options, setBusy, setFrame, setLayers, setSelectedId, setSettings, touched])
}

/** Layer and canvas edits; each one drops the stale composed GIF. */
export function useLayerEdits(store: CompositionStore, output: GifOutput) {
  const { layers, selectedId, setLayers, setSelectedId, setSettings, setFrame } = store
  const { clearResult } = output

  const patchLayer = useCallback((id: string, patch: Partial<ComposerLayer>) => {
    clearResult()
    setLayers(current => current.map(layer => (layer.id === id ? { ...layer, ...patch } : layer)))
  }, [clearResult, setLayers])

  const moveLayer = useCallback((index: number, delta: number) => {
    clearResult()
    setLayers(current => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }, [clearResult, setLayers])

  const removeLayer = useCallback((id: string) => {
    clearResult()
    const rest = layers.filter(layer => layer.id !== id)
    setLayers(rest)
    if (selectedId === id) setSelectedId(rest[0]?.id ?? '')
  }, [clearResult, layers, selectedId, setLayers, setSelectedId])

  const updateSettings = useCallback((patch: Partial<ComposerSettings>) => {
    clearResult()
    setSettings(current => ({ ...current, ...patch }))
  }, [clearResult, setSettings])

  const fitCanvas = useCallback(() => {
    const bounds = fitBounds(layers)
    if (!bounds) return
    updateSettings({ width: bounds.width, height: bounds.height })
    setLayers(current => current.map(layer => ({ ...layer, x: layer.x + bounds.dx, y: layer.y + bounds.dy })))
  }, [layers, setLayers, updateSettings])

  const clearAll = useCallback(() => {
    clearResult()
    setLayers([])
    setSelectedId('')
    setFrame(0)
  }, [clearResult, setFrame, setLayers, setSelectedId])

  return { patchLayer, moveLayer, removeLayer, updateSettings, fitCanvas, clearAll }
}
