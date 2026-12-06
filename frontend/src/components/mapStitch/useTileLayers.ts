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
  /** Use a hand-made image as one layer of a tile (fitted to the overall size). The mask cannot be uploaded. */
  uploadLayer: (key: TileKey, layer: Exclude<DerivedLayer, 'mask'>, file: File) => Promise<void>
  /** Remove one layer of a tile, together with the layers built from it. */
  unloadLayer: (key: TileKey, layer: DerivedLayer) => void
}

const OBJECT_CHAIN: readonly DerivedLayer[] = ['black', 'white', 'object', 'mask']
/** Layers computed from a layer; they go stale when it changes. */
const DEPENDENTS: Readonly<Record<DerivedLayer, readonly DerivedLayer[]>> = {
  surface: [], black: ['object', 'mask'], white: ['object', 'mask'], object: ['mask'], mask: [],
}

type TileLayerSet = Partial<Record<DerivedLayer, LoadedImage>>

/** Where a build reads finished layers from and writes new ones to. */
interface LayerSlot {
  get: (layer: DerivedLayer) => LoadedImage | undefined
  put: (layer: DerivedLayer, image: LoadedImage) => void
}

function revokeLayers(layers: TileLayerSet | undefined, keep: ReadonlySet<string> = new Set()): void {
  Object.values(layers ?? {}).forEach(image => image && !keep.has(image.url) && URL.revokeObjectURL(image.url))
}

/** Scratch slot for a rebuild: object-chain layers go to `scratch`, every other layer is read from the tile. */
function scratchSlot(scratch: TileLayerSet, live: () => TileLayerSet | undefined): LayerSlot {
  return {
    get: layer => (OBJECT_CHAIN.includes(layer) ? scratch[layer] : live()?.[layer]),
    put: (layer, image) => { scratch[layer] = image },
  }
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

  const liveSlot = useCallback((key: TileKey): LayerSlot => ({
    get: layer => layersRef.current[key]?.[layer],
    put: (layer, image) => store(key, layer, image),
  }), [store])

  const agentLayer = useCallback(async (key: TileKey, layer: 'black' | 'white' | 'surface', reference: LoadedImage, overall: LoadedImage, slot: LayerSlot, signal: AbortSignal) => {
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
    slot.put(layer, image)
    return image
  }, [])

  const ensureLayer = useCallback(async (key: TileKey, layer: DerivedLayer, signal: AbortSignal, slot: LayerSlot = liveSlot(key)): Promise<LoadedImage> => {
    const existing = slot.get(layer)
    if (existing) return existing
    const overall = sourceRef.current.overallFor(key)
    if (!overall) throw new Error(settingsRef.current.copy.missingOverall)
    if (layer === 'black' || layer === 'surface') return agentLayer(key, layer, overall, overall, slot, signal)
    if (layer === 'white') return agentLayer(key, 'white', await ensureLayer(key, 'black', signal, slot), overall, slot, signal)
    const name = `${layer}_${key.replace(',', '_')}.png`
    // The black/white pair only supplies the cut-out shape; the object pixels come from the overall tile.
    const file = layer === 'object'
      ? await objectLayerFromPair((await ensureLayer(key, 'black', signal, slot)).file, (await ensureLayer(key, 'white', signal, slot)).file, name, overall.file)
      : await maskLayerFrom(overall.file, (await ensureLayer(key, 'object', signal, slot)).file, name)
    signal.throwIfAborted()
    const image = await loadImageFile(file)
    slot.put(layer, image)
    return image
  }, [agentLayer, liveSlot])

  /** Run `work` for each tile in turn with shared status, stop and abort handling. Resolves to the tiles finished. */
  const runBatch = useCallback(async (layer: DerivedLayer, targets: readonly TileKey[], work: (key: TileKey, signal: AbortSignal) => Promise<unknown>): Promise<number> => {
    const copy = settingsRef.current.copy
    const label = copy.layer[layer]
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
        await work(key, controller.signal)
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
    return done
  }, [])

  const generate = useCallback(async (layer: DerivedLayer, keys?: readonly TileKey[]) => {
    if (controllerRef.current) return
    // A batch mask build is local only: it covers tiles whose object layer already exists.
    const candidates = keys ?? sourceRef.current.filledKeys().filter(key => layer !== 'mask' || layersRef.current[key]?.object)
    const targets = candidates.filter(key => sourceRef.current.overallFor(key) && !layersRef.current[key]?.[layer])
    if (!targets.length) {
      setStatus(settingsRef.current.copy.nothingToDo)
      return
    }
    await runBatch(layer, targets, (key, signal) => ensureLayer(key, layer, signal))
  }, [ensureLayer, runBatch])

  /**
   * Rebuild the black, white and object layers (and the mask, when the tile had one) into scratch images. They
   * replace the old layers only once the whole chain succeeded. A failure keeps the old layers; when the overall
   * image was replaced meanwhile, the rebuilt layers belong to the old image and are dropped.
   */
  const regenerateObjects = useCallback(async (key: TileKey) => {
    if (controllerRef.current) return
    const overall = sourceRef.current.overallFor(key)
    if (!overall) {
      setStatus(settingsRef.current.copy.missingOverall)
      return
    }
    const hadMask = Boolean(layersRef.current[key]?.mask)
    const scratch: TileLayerSet = {}
    const slot = scratchSlot(scratch, () => layersRef.current[key])
    const done = await runBatch('object', [key], async (target, signal) => {
      await ensureLayer(target, 'object', signal, slot)
      if (hadMask) await ensureLayer(target, 'mask', signal, slot)
    })
    if (done !== 1 || sourceRef.current.overallFor(key)?.url !== overall.url) {
      revokeLayers(scratch)
      return
    }
    const kept = Object.fromEntries(Object.entries(layersRef.current[key] ?? {}).filter(([layer]) => !OBJECT_CHAIN.includes(layer as DerivedLayer)))
    setTileLayers(key, { ...kept, ...scratch })
  }, [ensureLayer, runBatch, setTileLayers])

  const stop = useCallback(() => {
    stopRef.current = true
    setStopping(true)
  }, [])

  /** The tile's layers without `removed` and the layers built from them. */
  const withoutLayers = useCallback((key: TileKey, removed: readonly DerivedLayer[]): TileLayerSet => {
    const dropped = new Set(removed.flatMap(layer => [layer, ...DEPENDENTS[layer]]))
    return Object.fromEntries(Object.entries(layersRef.current[key] ?? {}).filter(([layer]) => !dropped.has(layer as DerivedLayer)))
  }, [])

  const uploadLayer = useCallback(async (key: TileKey, layer: Exclude<DerivedLayer, 'mask'>, file: File) => {
    const overall = sourceRef.current.overallFor(key)
    if (!overall) throw new Error(settingsRef.current.copy.missingOverall)
    const name = `${layer}_${key.replace(',', '_')}.png`
    const image = await loadImageFile(await fitImageFile(file, overall.width, overall.height, name))
    setTileLayers(key, { ...withoutLayers(key, [layer]), [layer]: image })
  }, [setTileLayers, withoutLayers])

  const unloadLayer = useCallback((key: TileKey, layer: DerivedLayer) => {
    setTileLayers(key, withoutLayers(key, [layer]))
  }, [setTileLayers, withoutLayers])

  return { layers, status, running, stopping, busyKey, generate, regenerateObjects, stop, replaceAll, setTileLayers, uploadLayer, unloadLayer }
}
