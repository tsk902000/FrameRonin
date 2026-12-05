import { useEffect, useRef, useState } from 'react'
import { generateAgentImage, type ImageAgent } from '../../api'
import { CENTER_KEY, loadImageFile, tileKey, type LoadedImage, type Tile, type TileKey } from '../../lib/mapStitchCore'
import { createTileTemplate, overallFor, type StitchModel } from '../../lib/mapStitchExport'
import { bestReference, isBusyAgentError, pickDispatchable, styleReferenceSheet, tileGenerationPrompt } from '../../lib/mapStitchQueue'
import { findMapStyle, styleSentence } from '../../lib/mapStylePresets'
import { mapViewLabels, type MapView } from '../../lib/mapView'
import type { QueueControls } from './MapQueueModal'

const MAX_TILE_PIXELS = 32 * 1024 * 1024
const BUSY_RETRY_MS = 3000
const BUSY_RETRIES = 100

export const DEFAULT_QUEUE_CONTROLS: QueueControls = {
  mode: 'grid', direction: 'right', columns: 2, rows: 1, positions: [], prompt: '', styleId: '', styleRefs: [], extra: '', concurrency: 1, autoStart: false,
}

interface QueueOptions {
  getModel: () => StitchModel | null
  tiles: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  overlap: { horizontal: number; vertical: number }
  view: MapView
  provider: ImageAgent
  token: string
  onTile: (key: TileKey, tile: Tile, image: LoadedImage) => void
}

export function queueTargets(controls: QueueControls, tiles: Record<TileKey, Tile>, overlap: { horizontal: number; vertical: number }): Tile[] {
  if (controls.mode === 'positions') return controls.positions.flatMap(key => (tiles[key] ? [tiles[key]] : []))
  const horizontal = controls.direction === 'left' || controls.direction === 'right'
  const sign = controls.direction === 'left' || controls.direction === 'top' ? -1 : 1
  const out: Tile[] = []
  for (let row = 0; row < controls.rows; row++) {
    for (let col = 0; col < controls.columns; col++) {
      const step = (row % 2 ? controls.columns - col : col + 1) * sign
      out.push({ x: (horizontal ? step : row) * (1 - overlap.horizontal), y: (horizontal ? row : step) * (1 - overlap.vertical), w: 1, h: 1 })
    }
  }
  return out
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { window.clearTimeout(timer); reject(signal.reason) }, { once: true })
  })
}

interface RunContext {
  model: StitchModel
  layout: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  completed: Set<TileKey>
  inFlight: Map<TileKey, Tile>
  signal: AbortSignal
  styleSheet: File | null
}

export function useStitchQueue(options: QueueOptions) {
  const [controls, setControls] = useState<QueueControls>(DEFAULT_QUEUE_CONTROLS)
  const [status, setStatus] = useState('')
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const runRef = useRef<AbortController | null>(null)
  const stopRef = useRef(false)
  const optionsRef = useRef(options)
  useEffect(() => { optionsRef.current = options })
  useEffect(() => () => runRef.current?.abort(), [])
  useEffect(() => {
    if (!running) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const guardHomeShortcut = (event: KeyboardEvent) => {
      if (event.code === 'KeyB') { event.preventDefault(); event.stopImmediatePropagation() }
    }
    window.addEventListener('keydown', guardHomeShortcut, true)
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving)
      window.removeEventListener('keydown', guardHomeShortcut, true)
    }
  }, [running])

  const targets = queueTargets(controls, options.tiles, options.overlap)
  const pendingCount = targets.filter(tile => !options.uploads[tileKey(tile.x, tile.y)]).length
  const style = findMapStyle(controls.styleId)
  const styleLine = style ? styleSentence(style) : ''

  const promptFor = (model: StitchModel, tile: Tile, referenceKey: TileKey, overlap: boolean, styleSheet: boolean) => tileGenerationPrompt({
    base: controls.prompt, extra: controls.extra, style: styleLine, key: tileKey(tile.x, tile.y), referenceKey,
    camera: mapViewLabels.en[options.view], width: Math.round(model.source.width * tile.w), height: Math.round(model.source.height * tile.h), overlap, styleSheet,
  })

  const model = options.getModel()
  const firstPending = targets.find(tile => !options.uploads[tileKey(tile.x, tile.y)])
  const promptPreview = model && firstPending
    ? promptFor(model, firstPending, bestReference(firstPending, options.tiles, key => overallFor(model, key))?.key ?? CENTER_KEY, true, controls.styleRefs.length > 0)
    : ''

  async function generateWithRetry(prompt: string, refs: File[], signal: AbortSignal): Promise<Blob> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await generateAgentImage(optionsRef.current.provider, prompt, optionsRef.current.token.trim(), signal, refs)
      } catch (error) {
        if (!isBusyAgentError(error) || attempt >= BUSY_RETRIES) throw error
        await sleep(BUSY_RETRY_MS, signal)
      }
    }
  }

  async function generateTile(ctx: RunContext, tile: Tile, label: string): Promise<boolean> {
    const key = tileKey(tile.x, tile.y)
    setStatus(`正在生成 ${label} · ${key}`)
    const { source } = ctx.model
    if (Math.round(source.width * tile.w) * Math.round(source.height * tile.h) > MAX_TILE_PIXELS) throw new Error('图块超过参考图的 32 MP 上限。')
    const overlap = await createTileTemplate(ctx.model, key, MAX_TILE_PIXELS, ctx.layout, ctx.uploads)
    if (stopRef.current) return false
    ctx.signal.throwIfAborted()
    const reference = bestReference(tile, ctx.layout, other => (other === CENTER_KEY ? source : ctx.uploads[other] ?? null)) ?? { key: CENTER_KEY, image: source }
    const refs = [reference.image.file, ...(overlap ? [overlap] : []), ...(ctx.styleSheet ? [ctx.styleSheet] : [])]
    const blob = await generateWithRetry(promptFor(ctx.model, tile, reference.key, Boolean(overlap), Boolean(ctx.styleSheet)), refs, ctx.signal)
    ctx.signal.throwIfAborted()
    const loaded = await loadImageFile(new File([blob], `tile_${key}.png`, { type: 'image/png' }))
    if (ctx.signal.aborted) {
      URL.revokeObjectURL(loaded.url)
      ctx.signal.throwIfAborted()
    }
    ctx.uploads[key] = loaded
    ctx.completed.add(key)
    optionsRef.current.onTile(key, tile, loaded)
    return true
  }

  function prepare(model: StitchModel, signal: AbortSignal, styleSheet: File | null): RunContext {
    const layout = { ...model.tiles }
    for (const tile of targets) {
      const key = tileKey(tile.x, tile.y)
      const existing = layout[key]
      if (existing && (Math.abs(existing.w - tile.w) > 0.0001 || Math.abs(existing.h - tile.h) > 0.0001)) throw new Error('该位置已有不同尺寸的图块，请改用指定位置。')
      layout[key] = tile
    }
    const uploads = { ...model.uploads }
    const completed = new Set([CENTER_KEY, ...Object.keys(uploads).filter(key => uploads[key])])
    return { model, layout, uploads, completed, inFlight: new Map(), signal, styleSheet }
  }

  function nextTiles(ctx: RunContext, pending: readonly Tile[]): Tile[] {
    const free = Math.max(0, controls.concurrency - ctx.inFlight.size)
    const picks = pickDispatchable(pending, { layout: ctx.layout, completed: ctx.completed, inFlight: ctx.inFlight }, free)
    if (picks.length || ctx.inFlight.size) return picks
    // A tile with no finished neighbour (chosen by position) is still generated, from its closest reference.
    const isolated = pending.find(tile => !ctx.completed.has(tileKey(tile.x, tile.y)))
    return isolated ? [isolated] : []
  }

  async function execute(ctx: RunContext, pending: readonly Tile[]): Promise<{ count: number; failure: string | null }> {
    const active = new Set<Promise<void>>()
    let count = 0
    let failure: string | null = null
    for (;;) {
      if (!stopRef.current && !failure && !ctx.signal.aborted) {
        for (const tile of nextTiles(ctx, pending)) {
          const key = tileKey(tile.x, tile.y)
          ctx.inFlight.set(key, tile)
          const task: Promise<void> = generateTile(ctx, tile, `${count + ctx.inFlight.size}/${pending.length}`)
            .then(done => { if (done) count++ })
            .catch(error => { failure ??= ctx.signal.aborted ? null : `位置 ${key} 生成失败，已完成 ${count} 块。 ${String(error)}` })
            .finally(() => { ctx.inFlight.delete(key); active.delete(task) })
          active.add(task)
        }
      }
      if (!active.size) break
      await Promise.race(active)
    }
    return { count, failure }
  }

  async function run(override?: StitchModel) {
    const current = override ?? optionsRef.current.getModel()
    if (!current || runRef.current || !controls.prompt.trim()) return
    const controller = new AbortController()
    runRef.current = controller
    stopRef.current = false
    setStopping(false)
    setRunning(true)
    let count = 0
    try {
      const styleImages = controls.styleRefs.flatMap(key => { const image = overallFor(current, key); return image ? [image] : [] })
      const ctx = prepare(current, controller.signal, await styleReferenceSheet(styleImages))
      const pending = targets.filter(tile => !ctx.uploads[tileKey(tile.x, tile.y)])
      const result = await execute(ctx, pending)
      count = result.count
      if (result.failure) setStatus(result.failure)
      else setStatus(controller.signal.aborted || stopRef.current ? `已停止，已完成 ${count} 块。` : `已完成 ${count} 块。`)
    } catch (error) {
      setStatus(controller.signal.aborted ? `已停止，已完成 ${count} 块。` : String(error))
    } finally {
      runRef.current = null
      setStopping(false)
      setRunning(false)
    }
  }

  function stop() {
    stopRef.current = true
    setStopping(true)
    setStatus('正在停止。已提交的图块将先完成并保存。')
  }

  return { controls, setControls, status, running, stopping, targets, pendingCount, promptPreview, run, stop }
}
