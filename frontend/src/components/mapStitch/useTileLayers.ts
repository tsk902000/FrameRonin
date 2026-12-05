import { useCallback, useEffect, useRef, useState } from 'react'
import { generateAgentImage, type ImageAgent } from '../../api'
import { loadImageFile, type LoadedImage, type TileKey } from '../../lib/mapStitchCore'
import {
  agentLayerPrompt,
  fitImageFile,
  maskLayerFrom,
  objectLayerFromPair,
  type DerivedLayer,
  type LayerPromptSettings,
  type TileLayerImages,
} from '../../lib/mapTileLayers'
import type { MapView } from '../../lib/mapView'
import { fill, type MapStitchCopy } from './copy'

export interface TileLayerSource {
  /** Overall image of a tile (main image for the centre). */
  overallFor: (key: TileKey) => LoadedImage | null
  /** Keys of every tile that currently has an overall image, in draw order. */
  filledKeys: () => TileKey[]
}

export interface TileLayerSettings {
  provider: ImageAgent
  token: string
  view: MapView
  prompts: LayerPromptSettings
  copy: MapStitchCopy
}

export interface TileLayerPipeline {
  layers: TileLayerImages
  status: string
  running: boolean
  stopping: boolean
  busyKey: TileKey | null
  generate: (layer: DerivedLayer, keys?: readonly TileKey[]) => Promise<void>
  regenerateObjects: (key: TileKey) => Promise<void>
  stop: () => void
  replaceAll: (next: TileLayerImages) => void
  setTileLayers: (key: TileKey, next: Partial<Record<DerivedLayer, LoadedImage>> | undefined) => void
}

const OBJECT_CHAIN: readonly DerivedLayer[] = ['black', 'white', 'object', 'mask']

function revokeLayers(layers: Partial<Record<DerivedLayer, LoadedImage>> | undefined, keep: ReadonlySet<string> = new Set()): void {
  Object.values(layers ?? {}).forEach(image => image && !keep.has(image.url) && URL.revokeObjectURL(image.url))
}

export function useTileLayers(source: TileLayerSource, settings: TileLayerSettings): TileLayerPipeline {
  const [layers, setLayers] = useState<TileLayerImages>({})
  const [status, setStatus] = useState('')
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [busyKey, setBusyKey] = useState<TileKey | null>(null)
  const layersRef = useRef<TileLayerImages>({})
  const controllerRef = useRef<AbortController | null>(null)
  const stopRef = useRef(false)
  const sourceRef = useRef(source)
  const settingsRef = useRef(settings)
  useEffect(() => {
    sourceRef.current = source
    settingsRef.current = settings
  })
  useEffect(() => () => {
    controllerRef.current?.abort()
    Object.values(layersRef.current).forEach(tileLayers => revokeLayers(tileLayers))
  }, [])

  const commit = useCallback((next: TileLayerImages) => {
    layersRef.current = next
    setLayers(next)
  }, [])

  const store = useCallback((key: TileKey, layer: DerivedLayer, image: LoadedImage) => {
    const current = layersRef.current[key] ?? {}
    const previous = current[layer]
    if (previous && previous.url !== image.url) URL.revokeObjectURL(previous.url)
    commit({ ...layersRef.current, [key]: { ...current, [layer]: image } })
  }, [commit])

  const setTileLayers = useCallback((key: TileKey, next: Partial<Record<DerivedLayer, LoadedImage>> | undefined) => {
    const keep = new Set(Object.values(next ?? {}).flatMap(image => (image ? [image.url] : [])))
    revokeLayers(layersRef.current[key], keep)
    const out = { ...layersRef.current }
    if (next && Object.keys(next).length) out[key] = next
    else delete out[key]
    commit(out)
  }, [commit])

  const replaceAll = useCallback((next: TileLayerImages) => {
    const keep = new Set(Object.values(next).flatMap(tileLayers => Object.values(tileLayers ?? {}).flatMap(image => (image ? [image.url] : []))))
    Object.values(layersRef.current).forEach(tileLayers => revokeLayers(tileLayers, keep))
    commit(next)
  }, [commit])

  const agentLayer = useCallback(async (key: TileKey, layer: 'black' | 'white' | 'surface', reference: LoadedImage, overall: LoadedImage, signal: AbortSignal) => {
    const { provider, token, prompts, view } = settingsRef.current
    const blob = await generateAgentImage(provider, agentLayerPrompt(layer, prompts, view), token.trim(), signal, [reference.file])
    signal.throwIfAborted()
    const name = `${layer}_${key.replace(',', '_')}.png`
    const fitted = await fitImageFile(new File([blob], name, { type: 'image/png' }), overall.width, overall.height, name)
    const image = await loadImageFile(fitted)
    if (signal.aborted) {
      URL.revokeObjectURL(image.url)
      signal.throwIfAborted()
    }
    store(key, layer, image)
    return image
  }, [store])

  const ensureLayer = useCallback(async (key: TileKey, layer: DerivedLayer, signal: AbortSignal): Promise<LoadedImage> => {
    const existing = layersRef.current[key]?.[layer]
    if (existing) return existing
    const overall = sourceRef.current.overallFor(key)
    if (!overall) throw new Error(settingsRef.current.copy.missingOverall)
    if (layer === 'black' || layer === 'surface') return agentLayer(key, layer, overall, overall, signal)
    if (layer === 'white') return agentLayer(key, 'white', await ensureLayer(key, 'black', signal), overall, signal)
    const name = `${layer}_${key.replace(',', '_')}.png`
    const file = layer === 'object'
      ? await objectLayerFromPair((await ensureLayer(key, 'black', signal)).file, (await ensureLayer(key, 'white', signal)).file, name)
      : await maskLayerFrom(overall.file, (await ensureLayer(key, 'object', signal)).file, name)
    signal.throwIfAborted()
    const image = await loadImageFile(file)
    store(key, layer, image)
    return image
  }, [agentLayer, store])

  const generate = useCallback(async (layer: DerivedLayer, keys?: readonly TileKey[]) => {
    if (controllerRef.current) return
    const copy = settingsRef.current.copy
    // A batch mask build is local only: it covers tiles whose object layer already exists.
    const candidates = keys ?? sourceRef.current.filledKeys().filter(key => layer !== 'mask' || layersRef.current[key]?.object)
    const targets = candidates.filter(key => sourceRef.current.overallFor(key) && !layersRef.current[key]?.[layer])
    const label = copy.layer[layer]
    if (!targets.length) {
      setStatus(copy.nothingToDo)
      return
    }
    const controller = new AbortController()
    controllerRef.current = controller
    stopRef.current = false
    setRunning(true)
    setStopping(false)
    let done = 0
    let current = ''
    try {
      for (const key of targets) {
        if (stopRef.current) break
        current = key
        setBusyKey(key)
        setStatus(fill(copy.layerStatus, { layer: label, n: done + 1, total: targets.length, key }))
        await ensureLayer(key, layer, controller.signal)
        done++
      }
      setStatus(stopRef.current ? fill(copy.layerStopped, { n: done }) : fill(copy.layerDone, { layer: label, n: done }))
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      setStatus(controller.signal.aborted ? fill(copy.layerStopped, { n: done }) : fill(copy.layerFailed, { layer: label, key: current, error: text }))
    } finally {
      controllerRef.current = null
      setBusyKey(null)
      setRunning(false)
      setStopping(false)
    }
  }, [ensureLayer])

  const regenerateObjects = useCallback(async (key: TileKey) => {
    if (controllerRef.current) return
    const current = layersRef.current[key] ?? {}
    const kept = Object.fromEntries(Object.entries(current).filter(([layer]) => !OBJECT_CHAIN.includes(layer as DerivedLayer)))
    setTileLayers(key, kept)
    await generate('object', [key])
  }, [generate, setTileLayers])

  const stop = useCallback(() => {
    stopRef.current = true
    setStopping(true)
  }, [])

  return { layers, status, running, stopping, busyKey, generate, regenerateObjects, stop, replaceAll, setTileLayers }
}
