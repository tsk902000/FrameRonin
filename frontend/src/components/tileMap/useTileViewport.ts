import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

/** Zoom steps of the map view (display pixels per map pixel). */
export const TILE_ZOOM_LEVELS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16]
const DISPLAY_TARGET = 640
const MAX_FIT = 4

export interface TileViewport {
  viewport: RefObject<HTMLDivElement | null>
  /** Display pixels per map pixel; `fitted` while the view still follows the automatic fit. */
  scale: number
  fitted: boolean
  zoomIn: () => void
  zoomOut: () => void
  zoomFit: () => void
  /** Pointer handlers for Alt-drag (or middle-button) panning; `true` when the event started or moved a pan. */
  panStart: (event: PointerEvent<HTMLElement>) => boolean
  panMove: (event: PointerEvent<HTMLElement>) => boolean
  panEnd: () => boolean
}

interface PanState {
  x: number
  y: number
  left: number
  top: number
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]')
}

/** Automatic zoom: whole pixels up to 4×, so the map fills about 640 display pixels. */
export function fitScale(size: { width: number; height: number }): number {
  return Math.max(1, Math.min(MAX_FIT, Math.floor(DISPLAY_TARGET / Math.max(size.width, size.height))))
}

/** Zoom (buttons, Ctrl+= / Ctrl+- / Ctrl+0, Ctrl+wheel) and panning (Alt-drag, middle drag) of the map view. */
export function useTileViewport(size: { width: number; height: number }, active: boolean): TileViewport {
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  const pan = useRef<PanState | undefined>(undefined)
  const fit = fitScale(size)

  /** The scale on screen: in fit mode the canvas may be narrower than its natural fit (max-width 100%). */
  function shownScale(): number {
    if (zoom !== null) return zoom
    const canvas = viewport.current?.querySelector('canvas')
    const width = canvas?.getBoundingClientRect().width
    return width && size.width ? width / size.width : fit
  }

  function step(direction: 1 | -1) {
    const current = shownScale()
    const next = direction > 0
      ? TILE_ZOOM_LEVELS.find(level => level > current + 1e-6) ?? TILE_ZOOM_LEVELS[TILE_ZOOM_LEVELS.length - 1]
      : [...TILE_ZOOM_LEVELS].reverse().find(level => level < current - 1e-6) ?? TILE_ZOOM_LEVELS[0]
    setZoom(next)
  }
  const stepRef = useRef(step)
  useEffect(() => { stepRef.current = step })

  useEffect(() => {
    if (!active) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return
      if (event.key === '=' || event.key === '+') stepRef.current(1)
      else if (event.key === '-' || event.key === '_') stepRef.current(-1)
      else if (event.key === '0') setZoom(null)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  useEffect(() => {
    const element = viewport.current
    if (!element || !active) return
    // A native listener: React's wheel handler is passive and cannot stop the page from zooming.
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      event.preventDefault()
      stepRef.current(event.deltaY < 0 ? 1 : -1)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [active])

  function panStart(event: PointerEvent<HTMLElement>): boolean {
    const element = viewport.current
    if (!element || !(event.altKey || event.button === 1)) return false
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pan.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop }
    return true
  }

  function panMove(event: PointerEvent<HTMLElement>): boolean {
    const start = pan.current
    const element = viewport.current
    if (!start || !element) return false
    element.scrollLeft = start.left - (event.clientX - start.x)
    element.scrollTop = start.top - (event.clientY - start.y)
    return true
  }

  function panEnd(): boolean {
    const panning = !!pan.current
    pan.current = undefined
    return panning
  }

  return {
    viewport, scale: zoom ?? fit, fitted: zoom === null,
    zoomIn: () => step(1), zoomOut: () => step(-1), zoomFit: () => setZoom(null), panStart, panMove, panEnd,
  }
}
