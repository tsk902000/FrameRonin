import { useEffect, useRef, useState } from 'react'
import { generateAgentImage, type ImageAgent } from '../../api'
import { guidedTemplate, layoutGuidePrompt, type LayoutGuide } from '../../lib/mapLayoutGuide'
import { CENTER_KEY, formatBytes, loadImageFile, tileKey, type LoadedImage, type Tile, type TileKey } from '../../lib/mapStitchCore'
import { createTileTemplate, overallFor, type StitchModel } from '../../lib/mapStitchExport'
import { DEFAULT_MEMORY_LIMIT_MB } from '../../lib/mapStitchSettings'
import { bestReference, isBusyAgentError, pickDispatchable, ringFrontier, styleReferenceSheet, tileGenerationPrompt } from '../../lib/mapStitchQueue'
import { MAX_STATE_TILES } from '../../lib/mapStitchState'
import { findMapStyle, styleSentence } from '../../lib/mapStylePresets'
import { mapViewLabels, type MapView } from '../../lib/mapView'
import type { QueueControls } from './MapQueueModal'
import { planningCopy, type PlanningCopy } from './planningCopy'
import { useStyleUploads } from './useStyleUploads'

const MAX_TILE_PIXELS = 32 * 1024 * 1024
/** Poll interval while the bridge is busy with work this run did not send (another tab or tool). */
const BUSY_RETRY_MS = 3000
/** Polls allowed while none of this run's own requests is generating: about five minutes. */
const IDLE_BUSY_RETRIES = 100
const BUSY = Symbol('busy')
/** Failed attempts after which a tile is skipped and the run moves on (hosted behaviour). */
export const MAX_TILE_ATTEMPTS = 3
/** Full auto stops adding frames at the size a saved state can hold. */
export const RING_TILE_LIMIT = MAX_STATE_TILES
const MAX_STYLE_IMAGES = 3
const MB = 1024 * 1024

export const DEFAULT_QUEUE_CONTROLS: QueueControls = {
  mode: 'grid', direction: 'right', columns: 2, rows: 1, positions: [], prompt: '', styleId: '', styleRefs: [], styleText: '', extra: '', concurrency: 1,
  autoStart: false, memoryGuard: false, memoryLimitMb: DEFAULT_MEMORY_LIMIT_MB,
}

/** Messages of the run that follow the page language. */
export interface QueueMessages {
  memoryPaused: string
  tileRetry: string
  tilesSkipped: string
}

function fillText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}

/** True when the memory guard is on and decoded image memory is above its limit. */
export function overMemoryLimit(controls: Pick<QueueControls, 'memoryGuard' | 'memoryLimitMb'>, bytes: number): boolean {
  return controls.memoryGuard && bytes > controls.memoryLimitMb * MB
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
  /**
   * Decoded RGBA bytes of the images loaded on the page plus `finished` (tiles this run decoded, which the page may not
   * have rendered yet), each image counted once. Read before each dispatch.
   */
  memoryBytes: (finished: readonly LoadedImage[]) => number
  messages: QueueMessages
  /** Layout guide drawn for a frame, composited into its overlap template. */
  guideFor?: (key: TileKey) => LayoutGuide | null
  /** Full auto added these empty frames to the map. */
  onFrames?: (tiles: Tile[]) => void
  /** Copy for full auto and the style uploads; English when omitted. */
  planning?: PlanningCopy
}

interface PromptExtras { overlap: boolean; styleSheet: boolean; styleOutside: boolean; guide: string }

export function queueTargets(controls: QueueControls, tiles: Record<TileKey, Tile>, overlap: { horizontal: number; vertical: number }, completed?: ReadonlySet<TileKey>): Tile[] {
  if (controls.mode === 'positions') return controls.positions.flatMap(key => (tiles[key] ? [tiles[key]] : []))
  if (controls.mode === 'ring') return ringFrontier({ layout: tiles, completed: completed ?? new Set([CENTER_KEY]), skipped: new Set() }, overlap, RING_TILE_LIMIT).frames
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

interface RunContext {
  model: StitchModel
  view: MapView
  overlap: { horizontal: number; vertical: number }
  layout: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  completed: Set<TileKey>
  inFlight: Map<TileKey, Tile>
  /** Tiles whose request is at the bridge right now (not waiting for a retry). */
  requesting: Set<TileKey>
  /** Tiles waiting to retry; woken when a request of this run finishes, or on Stop. */
  waiters: Set<() => void>
  signal: AbortSignal
  styleSheet: File | null
  /** The style sheet includes pictures from outside the map. */
  styleOutside: boolean
  /** Failed attempts per tile; a tile reaching MAX_TILE_ATTEMPTS is skipped. */
  attempts: Map<TileKey, number>
  skipped: Set<TileKey>
  /** Tiles this run generated. The memory guard counts them at once: the page's own count only updates after it re-renders. */
  finished: LoadedImage[]
  /** Full auto could not add frames because the map reached RING_TILE_LIMIT. */
  capped: boolean
}

function wakeWaiters(ctx: RunContext): void {
  const waiting = [...ctx.waiters]
  ctx.waiters.clear()
  waiting.forEach(resume => resume())
}

/** Resolve on the next wake-up (or after `timeoutMs`), reject when the run is aborted. */
function waitForWake(ctx: RunContext, timeoutMs?: number): Promise<void> {
  ctx.signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    let timer = 0
    const finish = () => {
      window.clearTimeout(timer)
      ctx.waiters.delete(finish)
      ctx.signal.removeEventListener('abort', onAbort)
    }
    const resume = () => { finish(); resolve() }
    const onAbort = () => { finish(); reject(ctx.signal.reason) }
    ctx.waiters.add(resume)
    ctx.signal.addEventListener('abort', onAbort, { once: true })
    if (timeoutMs !== undefined) timer = window.setTimeout(resume, timeoutMs)
  })
}

function guideText(guide: LayoutGuide | null, tile: Tile, source: { width: number; height: number }): string {
  return layoutGuidePrompt(guide, { phase: 'expansion', imageName: 'The second reference', aspect: (tile.w * source.width) / Math.max(1, tile.h * source.height) })
}

export function useStitchQueue(options: QueueOptions) {
  const [controls, setControls] = useState<QueueControls>(DEFAULT_QUEUE_CONTROLS)
  const [status, setStatus] = useState('')
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const planning = options.planning ?? planningCopy.en
  const styleUploads = useStyleUploads(planning)
  const runRef = useRef<AbortController | null>(null)
  const runCtxRef = useRef<RunContext | null>(null)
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

  const ring = controls.mode === 'ring'
  const completedNow = new Set([CENTER_KEY, ...Object.keys(options.uploads).filter(key => options.uploads[key])])
  const targets = queueTargets(controls, options.tiles, options.overlap, completedNow)
  const pendingCount = targets.filter(tile => !options.uploads[tileKey(tile.x, tile.y)]).length
  const style = findMapStyle(controls.styleId)
  const styleLine = style ? styleSentence(style) : ''

  /** Style images for the reference sheet: chosen tiles first, then outside pictures, three at most. */
  const styleImagesFor = (model: StitchModel): { images: LoadedImage[]; outside: boolean } => {
    const tilesChosen = controls.styleRefs.flatMap(key => { const image = overallFor(model, key); return image ? [image] : [] }).slice(0, MAX_STYLE_IMAGES)
    const outside = styleUploads.images.slice(0, MAX_STYLE_IMAGES - tilesChosen.length)
    return { images: [...tilesChosen, ...outside], outside: outside.length > 0 }
  }

  const promptFor = (model: StitchModel, view: MapView, tile: Tile, referenceKey: TileKey, extras: PromptExtras) => tileGenerationPrompt({
    base: controls.prompt, extra: controls.extra, style: styleLine, styleText: controls.styleText, guide: extras.guide, key: tileKey(tile.x, tile.y), referenceKey,
    camera: mapViewLabels.en[view], width: Math.round(model.source.width * tile.w), height: Math.round(model.source.height * tile.h),
    overlap: extras.overlap, styleSheet: extras.styleSheet, styleSheetOutside: extras.styleOutside,
  })

  const model = options.getModel()
  const firstPending = targets.find(tile => !options.uploads[tileKey(tile.x, tile.y)])
  const previewStyle = model ? styleImagesFor(model) : { images: [], outside: false }
  const promptPreview = model && firstPending
    ? promptFor(model, options.view, firstPending, bestReference(firstPending, options.tiles, key => overallFor(model, key))?.key ?? CENTER_KEY, {
      overlap: true, styleSheet: previewStyle.images.length > 0, styleOutside: previewStyle.outside,
      guide: guideText(options.guideFor?.(tileKey(firstPending.x, firstPending.y)) ?? null, firstPending, model.source),
    })
    : ''

  const halted = (ctx: RunContext) => stopRef.current || ctx.signal.aborted

  /** One request to the bridge. Resolves to BUSY when the bridge answered that it is already generating. */
  async function attemptTile(ctx: RunContext, key: TileKey, prompt: string, refs: File[]): Promise<Blob | typeof BUSY> {
    ctx.requesting.add(key)
    let busy = false
    try {
      return await generateAgentImage(optionsRef.current.provider, prompt, optionsRef.current.token.trim(), ctx.signal, refs)
    } catch (error) {
      if (!isBusyAgentError(error)) throw error
      busy = true
      return BUSY
    } finally {
      ctx.requesting.delete(key)
      // A finished request (success or a real failure) freed the bridge: waiting tiles may retry now.
      if (!busy) wakeWaiters(ctx)
    }
  }

  /**
   * The local bridge runs up to its configured limit (FRAMERONIN_IMAGE_AGENT_CONCURRENCY) and answers 409 when full.
   * A tile that gets 409 while another tile of this run is at the bridge sends nothing until that request finishes. Only when the bridge is busy with
   * work this run did not send does it poll, with a cap. Resolves to null when the run stopped meanwhile.
   */
  async function requestTile(ctx: RunContext, key: TileKey, prompt: string, refs: File[]): Promise<Blob | null> {
    let idlePolls = 0
    for (;;) {
      if (halted(ctx)) return null
      const result = await attemptTile(ctx, key, prompt, refs)
      if (result !== BUSY) return result
      if (ctx.requesting.size) await waitForWake(ctx)
      else if (++idlePolls > IDLE_BUSY_RETRIES) throw new Error('生成代理一直被其他任务占用，已停止重试。')
      else await waitForWake(ctx, BUSY_RETRY_MS)
    }
  }

  /** The tile's overlap template, with its layout guide (if any) painted under the overlap. */
  async function tileCanvasReference(ctx: RunContext, key: TileKey, tile: Tile): Promise<{ file: File | null; overlap: boolean; guide: string }> {
    const template = await createTileTemplate(ctx.model, key, MAX_TILE_PIXELS, ctx.layout, ctx.uploads)
    const guide = optionsRef.current.guideFor?.(key) ?? null
    if (!guide) return { file: template, overlap: Boolean(template), guide: '' }
    const { source } = ctx.model
    const file = await guidedTemplate(template, guide, Math.round(source.width * tile.w), Math.round(source.height * tile.h), `tile_${key.replace(',', '_')}_layout_template.png`)
    return { file, overlap: Boolean(template), guide: guideText(guide, tile, source) }
  }

  async function generateTile(ctx: RunContext, tile: Tile, statusText: string): Promise<boolean> {
    const key = tileKey(tile.x, tile.y)
    setStatus(statusText)
    const { source } = ctx.model
    if (Math.round(source.width * tile.w) * Math.round(source.height * tile.h) > MAX_TILE_PIXELS) throw new Error('图块超过参考图的 32 MP 上限。')
    const canvas = await tileCanvasReference(ctx, key, tile)
    ctx.signal.throwIfAborted()
    const reference = bestReference(tile, ctx.layout, other => (other === CENTER_KEY ? source : ctx.uploads[other] ?? null)) ?? { key: CENTER_KEY, image: source }
    const refs = [reference.image.file, ...(canvas.file ? [canvas.file] : []), ...(ctx.styleSheet ? [ctx.styleSheet] : [])]
    const prompt = promptFor(ctx.model, ctx.view, tile, reference.key, { overlap: canvas.overlap, styleSheet: Boolean(ctx.styleSheet), styleOutside: ctx.styleOutside, guide: canvas.guide })
    const blob = await requestTile(ctx, key, prompt, refs)
    if (!blob) return false
    ctx.signal.throwIfAborted()
    const loaded = await loadImageFile(new File([blob], `tile_${key}.png`, { type: 'image/png' }))
    if (ctx.signal.aborted) {
      URL.revokeObjectURL(loaded.url)
      ctx.signal.throwIfAborted()
    }
    ctx.uploads[key] = loaded
    ctx.finished.push(loaded)
    ctx.completed.add(key)
    optionsRef.current.onTile(key, tile, loaded)
    return true
  }

  function prepare(model: StitchModel, view: MapView, signal: AbortSignal, style: { sheet: File | null; outside: boolean }): RunContext {
    const layout = { ...model.tiles }
    // Full auto adds its frames as it goes (and shows them through onFrames), so only planned runs claim them up front.
    for (const tile of ring ? [] : targets) {
      const key = tileKey(tile.x, tile.y)
      const existing = layout[key]
      if (existing && (Math.abs(existing.w - tile.w) > 0.0001 || Math.abs(existing.h - tile.h) > 0.0001)) throw new Error('该位置已有不同尺寸的图块，请改用指定位置。')
      layout[key] = tile
    }
    const uploads = { ...model.uploads }
    const completed = new Set([CENTER_KEY, ...Object.keys(uploads).filter(key => uploads[key])])
    return {
      model, view, overlap: optionsRef.current.overlap, layout, uploads, completed, inFlight: new Map(), requesting: new Set(), waiters: new Set(), signal,
      styleSheet: style.sheet, styleOutside: style.outside, attempts: new Map(), skipped: new Set(), finished: [], capped: false,
    }
  }

  /** Full auto: the current frontier around the finished map; frames new to the layout are added and shown. */
  function ringSource(ctx: RunContext): readonly Tile[] {
    const frontier = ringFrontier({ layout: ctx.layout, completed: ctx.completed, skipped: ctx.skipped }, ctx.overlap, RING_TILE_LIMIT)
    ctx.capped = frontier.capped
    if (frontier.added.length) {
      for (const tile of frontier.added) ctx.layout[tileKey(tile.x, tile.y)] = tile
      optionsRef.current.onFrames?.(frontier.added)
      setStatus(fillText(planning.ringFrames, { n: frontier.added.length }))
    }
    return frontier.frames
  }

  function nextTiles(ctx: RunContext, all: readonly Tile[]): Tile[] {
    const pending = all.filter(tile => !ctx.skipped.has(tileKey(tile.x, tile.y)))
    const free = Math.max(0, controls.concurrency - ctx.inFlight.size)
    const picks = pickDispatchable(pending, { layout: ctx.layout, completed: ctx.completed, inFlight: ctx.inFlight }, free)
    if (picks.length || ctx.inFlight.size) return picks
    // A tile with no finished neighbour (chosen by position) is still generated, from its closest reference.
    const isolated = pending.find(tile => !ctx.completed.has(tileKey(tile.x, tile.y)))
    return isolated ? [isolated] : []
  }

  /** A failed tile is retried until MAX_TILE_ATTEMPTS, then skipped; the run keeps going either way. */
  function recordFailure(ctx: RunContext, key: TileKey, error: unknown): void {
    const attempts = (ctx.attempts.get(key) ?? 0) + 1
    ctx.attempts.set(key, attempts)
    if (attempts >= MAX_TILE_ATTEMPTS) ctx.skipped.add(key)
    setStatus(fillText(optionsRef.current.messages.tileRetry, { key, n: attempts, error: String(error) }))
    wakeWaiters(ctx)
  }

  /** Decoded image memory including the tiles this run finished since the page last rendered. */
  const runMemoryBytes = (ctx: RunContext) => optionsRef.current.memoryBytes(ctx.finished)

  /** The memory guard's pause message, with the tiles finished by the time the run ended. */
  function memoryPauseText(ctx: RunContext, count: number): string {
    const bytes = runMemoryBytes(ctx)
    return fillText(optionsRef.current.messages.memoryPaused, { current: formatBytes(bytes), limit: formatBytes(controls.memoryLimitMb * MB), n: count })
  }

  /** Dispatch tiles from `source` (re-read before every round, so full auto sees its growing frontier) until nothing is left. */
  async function execute(ctx: RunContext, source: () => readonly Tile[]): Promise<{ count: number; failure: string | null; paused: string | null }> {
    const active = new Set<Promise<void>>()
    let count = 0
    let paused = false
    for (;;) {
      paused ||= overMemoryLimit(controls, runMemoryBytes(ctx))
      if (!stopRef.current && !paused && !ctx.signal.aborted) {
        const pending = source()
        for (const tile of nextTiles(ctx, pending)) {
          const key = tileKey(tile.x, tile.y)
          ctx.inFlight.set(key, tile)
          const statusText = ring ? fillText(planning.ringStatus, { key, n: count }) : `正在生成 ${count + ctx.inFlight.size}/${pending.length} · ${key}`
          const task: Promise<void> = generateTile(ctx, tile, statusText)
            .then(done => { if (done) count++ })
            .catch(error => { if (!ctx.signal.aborted) recordFailure(ctx, key, error) })
            .finally(() => { ctx.inFlight.delete(key); active.delete(task) })
          active.add(task)
        }
      }
      if (!active.size) break
      await Promise.race(active)
    }
    const failure = ctx.skipped.size ? fillText(optionsRef.current.messages.tilesSkipped, { n: ctx.skipped.size }) : null
    return { count, failure, paused: paused ? memoryPauseText(ctx, count) : null }
  }

  function summaryText(ctx: RunContext, count: number, stopped: boolean): string {
    if (!ring) return stopped ? `已停止，已完成 ${count} 块。` : `已完成 ${count} 块。`
    if (stopped) return fillText(planning.ringStopped, { n: count })
    if (ctx.capped) return `${fillText(planning.ringLimit, { n: RING_TILE_LIMIT })} ${fillText(planning.ringDone, { n: count })}`
    return count ? fillText(planning.ringDone, { n: count }) : planning.ringNothing
  }

  /** `view` lets a caller that changes the camera in the same tick (auto-start after upload) pass the new one. */
  async function run(override?: StitchModel, view?: MapView) {
    const current = override ?? optionsRef.current.getModel()
    if (!current || runRef.current || !controls.prompt.trim()) return
    const controller = new AbortController()
    runRef.current = controller
    stopRef.current = false
    setStopping(false)
    setRunning(true)
    let count = 0
    try {
      const chosen = styleImagesFor(current)
      const ctx = prepare(current, view ?? optionsRef.current.view, controller.signal, { sheet: await styleReferenceSheet(chosen.images), outside: chosen.outside })
      runCtxRef.current = ctx
      const pending = targets.filter(tile => !ctx.uploads[tileKey(tile.x, tile.y)])
      const result = await execute(ctx, ring ? () => ringSource(ctx) : () => pending)
      count = result.count
      const summary = result.paused ?? summaryText(ctx, count, controller.signal.aborted || stopRef.current)
      setStatus(result.failure ? `${summary} ${result.failure}` : summary)
    } catch (error) {
      setStatus(controller.signal.aborted ? `已停止，已完成 ${count} 块。` : String(error))
    } finally {
      runRef.current = null
      runCtxRef.current = null
      setStopping(false)
      setRunning(false)
    }
  }

  function stop() {
    stopRef.current = true
    // Tiles waiting for the bridge give up now instead of starting after Stop.
    if (runCtxRef.current) wakeWaiters(runCtxRef.current)
    setStopping(true)
    setStatus('正在停止。已提交的图块将先完成并保存。')
  }

  return { controls, setControls, status, running, stopping, targets, pendingCount, promptPreview, run, stop, styleUploads, styleImagesFor }
}

export type StitchQueue = ReturnType<typeof useStitchQueue>
