import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from 'antd'
import { AimOutlined } from '@ant-design/icons'
import { resolveTransform } from '../../lib/layerComposer/geometry'
import { composeFrame, strokePath } from '../../lib/layerComposer/render'
import type { ComposeInput, Placement, Point, ResolvedAsset } from '../../lib/layerComposer/types'
import type { ComposerCopy } from './composerCopy'

const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 8

export interface PreviewCanvasProps {
  copy: ComposerCopy
  input: ComposeInput
  frame: number
  current: Placement
  currentAsset: ResolvedAsset | null
  weaponPlacement: Placement
  showGuides: boolean
  painting: boolean
  brush: number
  zoom: number
  onZoom: (zoom: number) => void
  onDragStart: () => void
  onMove: (x: number, y: number) => void
  onBeginStroke: (point: Point) => string
  onExtendStroke: (id: string, point: Point) => void
  onSetPivot: (point: Point) => void
}

function drawGuides(ctx: CanvasRenderingContext2D, p: Placement, asset: ResolvedAsset, originX: number, originY: number) {
  const { frameW, frameH } = asset.grid
  const t = resolveTransform(p, frameW, frameH)
  ctx.save()
  ctx.translate(t.x + t.pivotX - originX, t.y + t.pivotY - originY)
  ctx.rotate(t.rotationRad)
  ctx.scale(t.scale, t.scale)
  ctx.lineWidth = 1 / t.scale
  ctx.strokeStyle = 'rgba(64, 128, 255, 0.95)'
  ctx.strokeRect(-t.pivotX, -t.pivotY, frameW, frameH)
  ctx.restore()
  const cx = t.x + t.pivotX - originX
  const cy = t.y + t.pivotY - originY
  ctx.strokeStyle = 'rgba(0, 180, 120, 0.95)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx - 4, cy)
  ctx.lineTo(cx + 4, cy)
  ctx.moveTo(cx, cy - 4)
  ctx.lineTo(cx, cy + 4)
  ctx.stroke()
}

function drawOcclusionOverlay(ctx: CanvasRenderingContext2D, p: Placement, originX: number, originY: number, painting: boolean) {
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 64, 64, 0.95)'
  ctx.lineWidth = 1
  for (const r of p.rects) ctx.strokeRect(r.x - originX + 0.5, r.y - originY + 0.5, Math.max(0, r.w - 1), Math.max(0, r.h - 1))
  if (painting) {
    ctx.strokeStyle = 'rgba(255, 64, 64, 0.85)'
    ctx.fillStyle = 'rgba(255, 64, 64, 0.42)'
    for (const stroke of p.strokes) strokePath(ctx, stroke, -originX, -originY)
  }
  ctx.restore()
}

export default function PreviewCanvas(props: PreviewCanvasProps) {
  const { copy, input, frame, current, currentAsset, weaponPlacement, showGuides, painting, brush, zoom, onZoom } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  // Screen-space start and canvas px per CSS px: the viewport (and so the canvas box) can grow while dragging.
  const drag = useRef<{ pointer: number; start: Point; origin: Point; ratio: number } | null>(null)
  const stroke = useRef<{ pointer: number; id: string } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [menu, setMenu] = useState<{ left: number; top: number; point: Point } | null>(null)
  const { viewport } = input
  const fit = Math.max(1, Math.min(4, 640 / viewport.width, 480 / viewport.height))
  const scale = fit * zoom

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = viewport.width
    canvas.height = viewport.height
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(composeFrame(input, frame).composite, 0, 0)
    if (showGuides && !painting && currentAsset) drawGuides(ctx, current, currentAsset, viewport.originX, viewport.originY)
    drawOcclusionOverlay(ctx, weaponPlacement, viewport.originX, viewport.originY, painting)
    if (painting && cursor) {
      ctx.strokeStyle = 'rgba(255, 64, 64, 0.95)'
      ctx.beginPath()
      ctx.arc(cursor.x - viewport.originX, cursor.y - viewport.originY, Math.max(1, brush / 2), 0, Math.PI * 2)
      ctx.stroke()
    }
  }, [brush, current, currentAsset, cursor, frame, input, painting, showGuides, viewport, weaponPlacement])

  useEffect(() => {
    const element = frameRef.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      onZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * (event.deltaY > 0 ? 0.9 : 1.1))))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [onZoom, zoom])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  /** Pointer → character-frame coordinates. */
  const toCharacter = useCallback((event: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) * event.currentTarget.width) / Math.max(1, rect.width)
    const y = ((event.clientY - rect.top) * event.currentTarget.height) / Math.max(1, rect.height)
    return { x: Math.floor(x + viewport.originX), y: Math.floor(y + viewport.originY) }
  }, [viewport.originX, viewport.originY])

  const insideCharacter = (point: Point) => point.x >= 0 && point.y >= 0 && point.x < input.frameW && point.y < input.frameH

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    setMenu(null)
    const point = toCharacter(event)
    if (painting) {
      if (!insideCharacter(point)) return
      stroke.current = { pointer: event.pointerId, id: props.onBeginStroke(point) }
    } else {
      if (!currentAsset) return
      props.onDragStart()
      const ratio = event.currentTarget.width / Math.max(1, event.currentTarget.getBoundingClientRect().width)
      drag.current = { pointer: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: { x: current.x, y: current.y }, ratio }
      setDragging(true)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (painting) {
      const point = toCharacter(event)
      setCursor(point)
      if (stroke.current?.pointer === event.pointerId && insideCharacter(point)) props.onExtendStroke(stroke.current.id, point)
      return
    }
    const active = drag.current
    if (!active || active.pointer !== event.pointerId) return
    props.onMove(
      active.origin.x + Math.round((event.clientX - active.start.x) * active.ratio),
      active.origin.y + Math.round((event.clientY - active.start.y) * active.ratio),
    )
  }

  const endPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.pointer === event.pointerId) stroke.current = null
    if (drag.current?.pointer === event.pointerId) {
      drag.current = null
      setDragging(false)
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const onContextMenu = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    if (painting || !currentAsset) return
    const box = frameRef.current?.getBoundingClientRect()
    setMenu({ left: event.clientX - (box?.left ?? 0), top: event.clientY - (box?.top ?? 0), point: toCharacter(event) })
  }

  return (
    <div ref={frameRef} style={{ position: 'relative', overflow: 'auto', maxHeight: 560, background: CHECKER, border: '1px solid #9a8b78', borderRadius: 8, padding: 8 }}>
      <canvas
        ref={canvasRef}
        aria-label={copy.preview}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={() => { if (!stroke.current) setCursor(null) }}
        onContextMenu={onContextMenu}
        style={{
          width: Math.max(1, Math.round(viewport.width * scale)),
          height: Math.max(1, Math.round(viewport.height * scale)),
          display: 'block',
          margin: '0 auto',
          imageRendering: 'pixelated',
          cursor: painting ? 'crosshair' : dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
        }}
      />
      {menu && (
        <div
          role="menu"
          onClick={event => event.stopPropagation()}
          style={{ position: 'absolute', left: menu.left, top: menu.top, zIndex: 20, background: 'var(--ant-color-bg-elevated, #fff)', border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 6, boxShadow: '0 8px 24px rgba(0,0,0,0.16)', padding: 4 }}
        >
          <Button type="text" size="small" role="menuitem" icon={<AimOutlined />} onClick={() => { props.onSetPivot(menu.point); setMenu(null) }}>
            {copy.setPivotHere}
          </Button>
        </div>
      )}
    </div>
  )
}
