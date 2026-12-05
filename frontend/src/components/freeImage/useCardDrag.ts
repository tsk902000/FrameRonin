import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { BoardPoint } from '../../lib/freeImageBoard'

interface DragState {
  id: string
  pointer: number
  startX: number
  startY: number
  origin: BoardPoint
  zoom: number
  dx: number
  dy: number
}

const KEY_STEP = 16
const KEY_STEP_LARGE = 64
const ARROWS: Readonly<Record<string, BoardPoint>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
}

export interface CardDrag {
  /** Live position of a card, following the pointer while it is dragged. */
  positionOf: (id: string, base: BoardPoint) => BoardPoint
  /** Pointer and keyboard handlers for one card's move handle. */
  handleProps: (id: string, base: BoardPoint, zoom: number) => {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void
    onPointerMove: (event: PointerEvent<HTMLElement>) => void
    onPointerUp: (event: PointerEvent<HTMLElement>) => void
    onPointerCancel: () => void
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  }
}

/** Moves cards freely: drag a card's handle with the primary button, or nudge it with the arrow keys (Shift: larger steps). */
export function useCardDrag(onMove: (id: string, point: BoardPoint) => void): CardDrag {
  const [drag, setDrag] = useState<DragState | null>(null)
  const positionOf = (id: string, base: BoardPoint): BoardPoint =>
    drag?.id === id ? { x: Math.max(0, base.x + drag.dx), y: Math.max(0, base.y + drag.dy) } : base
  const handleProps = (id: string, base: BoardPoint, zoom: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setDrag({ id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, origin: base, zoom, dx: 0, dy: 0 })
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!drag || drag.pointer !== event.pointerId) return
      setDrag({ ...drag, dx: (event.clientX - drag.startX) / drag.zoom, dy: (event.clientY - drag.startY) / drag.zoom })
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (!drag || drag.pointer !== event.pointerId) return
      onMove(drag.id, { x: drag.origin.x + drag.dx, y: drag.origin.y + drag.dy })
      setDrag(null)
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const direction = ARROWS[event.key]
      if (!direction) return
      event.preventDefault()
      const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP
      onMove(id, { x: base.x + direction.x * step, y: base.y + direction.y * step })
    },
  })
  return { positionOf, handleProps }
}
