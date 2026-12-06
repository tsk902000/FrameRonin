import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useCardText } from './useCardText'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 3
const ZOOM_STEP = 1.25

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))
}

interface CanvasWorkspaceProps {
  showPrompts: boolean
  onTogglePrompts: () => void
  onFocusNewest: () => void
  /** Regroups cards so each one is followed by its branches and puts them back into the grid. */
  onTidy: () => void
  /** Size of the board holding the freely placed cards, in board pixels. */
  boardWidth: number
  boardHeight: number
  /** Renders the cards; receives the zoom so card drags convert screen pixels to board pixels. */
  children: (zoom: number) => ReactNode
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

/** Middle/right drag pans the viewport, the wheel zooms, and G toggles prompt overlays. */
function usePanZoom(onTogglePrompts: () => void) {
  const viewport = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number; id: number; moved: boolean } | null>(null)
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (!event.deltaY) return
      event.preventDefault()
      setZoom(value => clampZoom(value * (event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === 'g' || event.key === 'G') && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)) onTogglePrompts()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onTogglePrompts])
  function onPointer(event: PointerEvent<HTMLDivElement>, phase: 'down' | 'move' | 'up') {
    const element = viewport.current
    if (!element) return
    if (phase === 'down') {
      if (event.button !== 1 && event.button !== 2) return
      event.preventDefault()
      element.setPointerCapture(event.pointerId)
      pan.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop, id: event.pointerId, moved: false }
      return
    }
    const state = pan.current
    if (!state || state.id !== event.pointerId) return
    if (phase === 'up') { pan.current = { ...state, id: -1 }; return }
    element.scrollLeft = state.left - (event.clientX - state.x)
    element.scrollTop = state.top - (event.clientY - state.y)
    pan.current = { ...state, moved: true }
  }
  return { viewport, zoom, setZoom, onPointer, panned: () => pan.current?.moved === true }
}

export default function CanvasWorkspace({ showPrompts, onTogglePrompts, onFocusNewest, onTidy, boardWidth, boardHeight, children }: CanvasWorkspaceProps) {
  const ct = useCardText()
  const { viewport, zoom, setZoom, onPointer, panned } = usePanZoom(onTogglePrompts)
  return <Flex vertical gap={8}>
    <Flex gap={6} align="center" wrap role="toolbar" aria-label={ct('viewTools')}>
      <Button size="small" aria-label={ct('zoomOut')} onClick={() => setZoom(value => clampZoom(value / ZOOM_STEP))}>−</Button>
      <Typography.Text data-testid="canvas-zoom">{Math.round(zoom * 100)}%</Typography.Text>
      <Button size="small" aria-label={ct('zoomIn')} onClick={() => setZoom(value => clampZoom(value * ZOOM_STEP))}>+</Button>
      <Button size="small" onClick={() => { setZoom(1); viewport.current?.scrollTo({ left: 0, top: 0 }) }}>{ct('zoomReset')}</Button>
      <Button size="small" onClick={() => { onTidy(); setZoom(1); viewport.current?.scrollTo({ left: 0, top: 0 }) }}>{ct('tidy')}</Button>
      <Button size="small" onClick={onFocusNewest}>{ct('focusNewest')}</Button>
      <Button size="small" aria-pressed={showPrompts} onClick={onTogglePrompts}>{ct('togglePrompts')}</Button>
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{ct('viewportHint')}</Typography.Text>
    <div ref={viewport} role="region" aria-label={ct('canvasArea')} data-zoom={zoom}
      style={{ minHeight: 480, maxHeight: 'min(82vh, 1100px)', overflow: 'auto', borderRadius: 8, padding: 8, background: 'rgba(128,128,128,.08)', border: '1px solid rgba(154, 139, 120, 0.35)' }}
      onPointerDown={event => onPointer(event, 'down')} onPointerMove={event => onPointer(event, 'move')}
      onPointerUp={event => onPointer(event, 'up')} onContextMenu={event => { if (panned()) event.preventDefault() }}>
      <div data-testid="canvas-board" style={{ zoom, position: 'relative', width: boardWidth, height: boardHeight }}>
        {children(zoom)}
      </div>
    </div>
  </Flex>
}
