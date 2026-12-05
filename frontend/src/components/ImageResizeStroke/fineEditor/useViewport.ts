import { useCallback, useEffect, useRef, useState } from 'react'
import type { Point } from '../../../lib/fineEditor/raster'

const MIN_SCALE = 0.05
const MAX_SCALE = 64
const FIT_MARGIN = 0.94
export const ZOOM_STEP = 1.25

export interface View {
  scale: number
  x: number
  y: number
}

export interface ViewportApi {
  containerRef: React.RefObject<HTMLDivElement | null>
  view: View
  fit: () => void
  zoomBy: (factor: number, clientX?: number, clientY?: number) => void
  panBy: (dx: number, dy: number) => void
  toImage: (clientX: number, clientY: number) => Point
  centre: () => Point
}

function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))
}

/** Zoom / pan state for the editor stage; fits automatically whenever the document size changes. */
export function useViewport(width: number, height: number): ViewportApi {
  const container = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 })
  const fittedFor = useRef('')

  const fit = useCallback(() => {
    const el = container.current
    if (!el || !width || !height) return
    const scale = clampScale(Math.min(el.clientWidth / width, el.clientHeight / height) * FIT_MARGIN)
    setView({ scale, x: (el.clientWidth - width * scale) / 2, y: (el.clientHeight - height * scale) / 2 })
  }, [width, height])

  useEffect(() => {
    const el = container.current
    if (!el || !width || !height) return
    const observer = new ResizeObserver(() => {
      const key = `${width}x${height}`
      if (fittedFor.current === key) return
      fittedFor.current = key
      fit()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [width, height, fit])

  const zoomBy = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = container.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = clientX === undefined ? el.clientWidth / 2 : clientX - rect.left - el.clientLeft
    const cy = clientY === undefined ? el.clientHeight / 2 : clientY - rect.top - el.clientTop
    setView((v) => {
      const scale = clampScale(v.scale * factor)
      const ratio = scale / v.scale
      return { scale, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio }
    })
  }, [])

  const panBy = useCallback((dx: number, dy: number) => setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })), [])

  useEffect(() => {
    const el = container.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  const toImage = useCallback((clientX: number, clientY: number): Point => {
    const el = container.current
    if (!el) return { x: -1, y: -1 }
    const rect = el.getBoundingClientRect()
    return { x: (clientX - rect.left - el.clientLeft - view.x) / view.scale, y: (clientY - rect.top - el.clientTop - view.y) / view.scale }
  }, [view])

  const centre = useCallback((): Point => {
    const el = container.current
    if (!el) return { x: -1, y: -1 }
    return { x: (el.clientWidth / 2 - view.x) / view.scale, y: (el.clientHeight / 2 - view.y) / view.scale }
  }, [view])

  return { containerRef: container, view, fit, zoomBy, panBy, toImage, centre }
}
