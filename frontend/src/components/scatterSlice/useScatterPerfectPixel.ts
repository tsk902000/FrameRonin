import { useCallback, useRef, useState, type RefObject } from 'react'
import {
  DEFAULT_SCATTER_PERFECT_PIXEL,
  perfectPixelResultKey,
  perfectPixelSlice,
  type ScatterPerfectPixelSettings,
  type SliceRect,
} from '../../lib/scatterPerfectPixel'

export type PerfectPixelBox = SliceRect & { id: string }

export interface PerfectPixelPreview {
  key: string
  url: string
  data: ImageData
}

export interface PerfectPixelRunState {
  results: ReadonlyMap<string, PerfectPixelPreview>
  done: number
  failed: number
  running: boolean
}

export interface ScatterPerfectPixel {
  settings: ScatterPerfectPixelSettings
  state: PerfectPixelRunState
  /** Applies a settings change and, while enabled, recomputes the previews for `boxes`. */
  update: (patch: Partial<ScatterPerfectPixelSettings>, boxes: readonly PerfectPixelBox[]) => void
  /** Recomputes previews for `boxes` when the feature is enabled (used right after auto-detect). */
  runIfEnabled: (boxes: readonly PerfectPixelBox[]) => void
  /** The fresh Perfect Pixel result for a box, or undefined (disabled, failed, or the box changed since). */
  resultFor: (box: PerfectPixelBox) => PerfectPixelPreview | undefined
}

const IDLE: PerfectPixelRunState = { results: new Map(), done: 0, failed: 0, running: false }

function toPreview(data: ImageData, key: string): PerfectPixelPreview {
  const canvas = document.createElement('canvas')
  canvas.width = data.width
  canvas.height = data.height
  canvas.getContext('2d')?.putImageData(data, 0, 0)
  return { key, url: canvas.toDataURL('image/png'), data }
}

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Per-slice Perfect Pixel for Scatter Slice: settings, an async cancellable run, and fresh-result lookup. */
export function useScatterPerfectPixel(sourceRef: RefObject<HTMLCanvasElement>): ScatterPerfectPixel {
  const [settings, setSettings] = useState<ScatterPerfectPixelSettings>(DEFAULT_SCATTER_PERFECT_PIXEL)
  const [state, setState] = useState<PerfectPixelRunState>(IDLE)
  const runId = useRef(0)

  const run = useCallback(async (boxes: readonly PerfectPixelBox[], active: ScatterPerfectPixelSettings) => {
    const id = ++runId.current
    setState((prev) => ({ ...prev, running: true }))
    const results = new Map<string, PerfectPixelPreview>()
    let failed = 0
    for (const box of boxes) {
      await nextTick()
      if (id !== runId.current) return
      const data = sourceRef.current ? perfectPixelSlice(sourceRef.current, box, active) : null
      if (data) results.set(box.id, toPreview(data, perfectPixelResultKey(box, active)))
      else failed += 1
    }
    if (id === runId.current) setState({ results, done: results.size, failed, running: false })
  }, [sourceRef])

  const runIfEnabled = useCallback((boxes: readonly PerfectPixelBox[]) => {
    if (!settings.enabled) return
    if (!boxes.length) { runId.current += 1; setState(IDLE); return }
    void run(boxes, settings)
  }, [run, settings])

  const update = useCallback((patch: Partial<ScatterPerfectPixelSettings>, boxes: readonly PerfectPixelBox[]) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    if (!next.enabled) { runId.current += 1; setState((prev) => ({ ...prev, running: false })); return }
    if (boxes.length) void run(boxes, next)
  }, [run, settings])

  const resultFor = useCallback((box: PerfectPixelBox) => {
    if (!settings.enabled) return undefined
    const result = state.results.get(box.id)
    return result && result.key === perfectPixelResultKey(box, settings) ? result : undefined
  }, [settings, state.results])

  return { settings, state, update, runIfEnabled, resultFor }
}
