import { useEffect, useRef, useState } from 'react'
import type { PaneBackground, PaneView } from './paneView'

const MIN_ZOOM = 0.05
const MAX_ZOOM = 64

interface PaneProps {
  label: string
  bitmap: ImageBitmap | null
  view: PaneView
  background: PaneBackground
  grid?: { cell: number; color: string } | null
  onViewChange: (view: PaneView) => void
}

function effectiveView(view: PaneView, bitmap: ImageBitmap, w: number, h: number): PaneView {
  if (view.zoom > 0) return view
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, 0.94 * Math.min(w / bitmap.width, h / bitmap.height)))
  return { zoom, cx: bitmap.width / 2, cy: bitmap.height / 2 }
}

function paintBackground(ctx: CanvasRenderingContext2D, w: number, h: number, background: PaneBackground) {
  ctx.clearRect(0, 0, w, h)
  if (background.kind === 'color') {
    ctx.fillStyle = background.color
    ctx.fillRect(0, 0, w, h)
  } else if (background.kind === 'checker') {
    for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) {
      ctx.fillStyle = ((x + y) / 12) % 2 ? '#d9d0c4' : '#efe8de'
      ctx.fillRect(x, y, 12, 12)
    }
  }
}

function paintGrid(ctx: CanvasRenderingContext2D, view: PaneView, bitmap: ImageBitmap, w: number, h: number, grid: { cell: number; color: string }) {
  const step = grid.cell * view.zoom
  if (step < 4) return
  const left = w / 2 - view.cx * view.zoom
  const top = h / 2 - view.cy * view.zoom
  ctx.strokeStyle = grid.color
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 0; x <= bitmap.width; x += grid.cell) {
    const sx = Math.round(left + x * view.zoom) + 0.5
    ctx.moveTo(sx, Math.max(0, top))
    ctx.lineTo(sx, Math.min(h, top + bitmap.height * view.zoom))
  }
  for (let y = 0; y <= bitmap.height; y += grid.cell) {
    const sy = Math.round(top + y * view.zoom) + 0.5
    ctx.moveTo(Math.max(0, left), sy)
    ctx.lineTo(Math.min(w, left + bitmap.width * view.zoom), sy)
  }
  ctx.stroke()
}

/** One synced pane: wheel zooms around the cursor, right-drag pans; both panes share the same view state. */
export function PixelPane({ label, bitmap, view, background, grid, onViewChange }: PaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 400, h: 360 })
  const drag = useRef<{ x: number; y: number; view: PaneView } | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect
      setSize({ w: Math.max(80, Math.round(box.width)), h: Math.max(80, Math.round(box.height)) })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const current = bitmap ? effectiveView(view, bitmap, size.w, size.h) : view

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = size.w
    canvas.height = size.h
    paintBackground(ctx, size.w, size.h, background)
    if (!bitmap) return
    ctx.imageSmoothingEnabled = false
    const left = size.w / 2 - current.cx * current.zoom
    const top = size.h / 2 - current.cy * current.zoom
    ctx.drawImage(bitmap, left, top, bitmap.width * current.zoom, bitmap.height * current.zoom)
    if (grid) paintGrid(ctx, current, bitmap, size.w, size.h, grid)
  }, [bitmap, current, size, background, grid])

  useEffect(() => {
    const el = canvasRef.current
    if (!el || !bitmap) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const px = e.clientX - rect.left - rect.width / 2
      const py = e.clientY - rect.top - rect.height / 2
      const imgX = current.cx + px / current.zoom
      const imgY = current.cy + py / current.zoom
      const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current.zoom * (e.deltaY > 0 ? 1 / 1.2 : 1.2)))
      onViewChange({ zoom, cx: imgX - px / zoom, cy: imgY - py / zoom })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [bitmap, current, onViewChange])

  return (
    <div ref={wrapRef} style={{ flex: 1, minWidth: 240, height: 'min(62vh, 560px)', borderRadius: 8, overflow: 'hidden', border: '1px solid #9a8b78', position: 'relative' }}>
      <canvas
        ref={canvasRef}
        aria-label={label}
        data-zoom={current.zoom.toFixed(4)}
        data-center={`${current.cx.toFixed(2)},${current.cy.toFixed(2)}`}
        style={{ display: 'block', width: '100%', height: '100%' }}
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => {
          if (e.button !== 2) return
          e.preventDefault()
          drag.current = { x: e.clientX, y: e.clientY, view: current }
        }}
        onMouseMove={(e) => {
          const d = drag.current
          if (!d) return
          onViewChange({ ...d.view, cx: d.view.cx - (e.clientX - d.x) / d.view.zoom, cy: d.view.cy - (e.clientY - d.y) / d.view.zoom })
        }}
        onMouseUp={() => { drag.current = null }}
        onMouseLeave={() => { drag.current = null }}
      />
      <span style={{ position: 'absolute', left: 8, top: 6, fontSize: 12, color: '#fff', textShadow: '0 0 3px #000', pointerEvents: 'none' }}>{label}</span>
    </div>
  )
}
