import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { stepZoom } from './maxViewerUtils'

interface Anchor {
  fx: number
  fy: number
  clientX: number
  clientY: number
}

export interface ViewerZoom {
  zoom: number
  fit: number
  setZoom: (zoom: number | null) => void
  step: (direction: 1 | -1, clientX?: number, clientY?: number) => void
  panStart: (event: React.PointerEvent<HTMLDivElement>) => boolean
  panMove: (event: React.PointerEvent<HTMLDivElement>) => void
  panEnd: (event: React.PointerEvent<HTMLDivElement>) => void
}

/** Zoom presets with pointer-anchored wheel zoom, right-button drag panning and a fit-to-window level. */
export function useViewerZoom(container: RefObject<HTMLDivElement | null>, content: RefObject<HTMLCanvasElement | null>, width: number, height: number): ViewerZoom {
  // Default to crisp 100% (1:1 pixel-accurate) instead of shrunk 51% fit-to-window so small 64×64 sprites stay sharp.
  const [chosen, setChosen] = useState<number | null>(1)
  const [box, setBox] = useState({ width: 640, height: 480 })
  const anchor = useRef<Anchor | null>(null)
  const pan = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null)
  const fit = width && height ? Math.min(1, (box.width - 24) / width, (box.height - 24) / height) : 1
  const zoom = chosen ?? fit
  useEffect(() => {
    const element = container.current
    if (!element) return
    // ResizeObserver also reports the initial size right after observe().
    const observer = new ResizeObserver(() => setBox({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [container])
  function step(direction: 1 | -1, clientX?: number, clientY?: number) {
    const area = container.current?.getBoundingClientRect()
    const image = content.current?.getBoundingClientRect()
    if (area && image && image.width && image.height) {
      const x = clientX ?? area.left + area.width / 2
      const y = clientY ?? area.top + area.height / 2
      anchor.current = { fx: (x - image.left) / image.width, fy: (y - image.top) / image.height, clientX: x, clientY: y }
    }
    setChosen(stepZoom(zoom, direction, fit))
  }
  const latestStep = useRef(step)
  useEffect(() => { latestStep.current = step })
  useLayoutEffect(() => {
    const point = anchor.current
    const area = container.current
    const image = content.current?.getBoundingClientRect()
    anchor.current = null
    if (!point || !area || !image) return
    area.scrollTo({
      left: area.scrollLeft + image.left + point.fx * image.width - point.clientX,
      top: area.scrollTop + image.top + point.fy * image.height - point.clientY,
    })
  }, [zoom, container, content])
  useEffect(() => {
    const element = container.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY) return
      event.preventDefault()
      latestStep.current(event.deltaY < 0 ? 1 : -1, event.clientX, event.clientY)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [container])
  const panStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 2) return false
    event.preventDefault()
    pan.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop }
    event.currentTarget.setPointerCapture(event.pointerId)
    return true
  }
  const panMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pan.current
    if (!start || start.id !== event.pointerId) return
    event.currentTarget.scrollLeft = start.left - (event.clientX - start.x)
    event.currentTarget.scrollTop = start.top - (event.clientY - start.y)
  }
  const panEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pan.current?.id === event.pointerId) pan.current = null
  }
  return { zoom, fit, setZoom: setChosen, step, panStart, panMove, panEnd }
}
