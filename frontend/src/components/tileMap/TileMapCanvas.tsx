import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { theme } from 'antd'
import { cellAt, isoDiamond, mapPixelSize, type TileMapShape } from '../../lib/tileIsometric'
import { brushPositions, rectPositions, type TileLayer, type TileVariations } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { drawTileLayers } from '../../lib/tileRender'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const MAX_OVERLAY_SIDE = 4096
const DISPLAY_TARGET = 640

export interface Cell {
  x: number
  y: number
}

export type TileTool = 'brush' | 'rect'

interface TileMapCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>
  label: string
  describedBy: string
  grid: TileMapGrid
  shape: TileMapShape
  layers: readonly TileLayer[]
  variations: TileVariations
  atlas?: ImageBitmap
  cursor: Cell
  anchor?: Cell
  tool: TileTool
  brushSize: number
  /** Footprint of the active prop stamp (top-left at the cursor). */
  stamp?: { columns: number; rows: number }
  showGrid: boolean
  interactive: boolean
  onCursor: (cell: Cell) => void
  onStrokeStart: (cell: Cell) => void
  onStrokeMove: (cell: Cell) => void
  onStrokeEnd: () => void
  onActivate: () => void
  onEscape: () => void
}

function outlineCells(ctx: CanvasRenderingContext2D, positions: readonly number[], grid: TileMapGrid, shape: TileMapShape, scale: number) {
  for (const position of positions) {
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    if (shape === 'orthogonal') {
      ctx.strokeRect(x * grid.tileWidth * scale + 1, y * grid.tileHeight * scale + 1, grid.tileWidth * scale - 2, grid.tileHeight * scale - 2)
      continue
    }
    ctx.beginPath()
    isoDiamond(x, y, grid).forEach(([px, py], index) => index ? ctx.lineTo(px * scale, py * scale) : ctx.moveTo(px * scale, py * scale))
    ctx.closePath()
    ctx.stroke()
  }
}

function drawGridLines(ctx: CanvasRenderingContext2D, grid: TileMapGrid, shape: TileMapShape, scale: number) {
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'
  ctx.lineWidth = 1
  if (shape === 'isometric') {
    const all = Array.from({ length: grid.columns * grid.rows }, (_, index) => index)
    outlineCells(ctx, all, grid, shape, scale)
    return
  }
  const { width, height } = mapPixelSize(grid, shape)
  ctx.beginPath()
  for (let x = 0; x <= grid.columns; x++) { ctx.moveTo(x * grid.tileWidth * scale + 0.5, 0); ctx.lineTo(x * grid.tileWidth * scale + 0.5, height * scale) }
  for (let y = 0; y <= grid.rows; y++) { ctx.moveTo(0, y * grid.tileHeight * scale + 0.5); ctx.lineTo(width * scale, y * grid.tileHeight * scale + 0.5) }
  ctx.stroke()
}

export default function TileMapCanvas(props: TileMapCanvasProps) {
  const { canvasRef, grid, shape, layers, variations, atlas, cursor, anchor, tool, brushSize, stamp, showGrid, interactive } = props
  const { token } = theme.useToken()
  const overlay = useRef<HTMLCanvasElement>(null)
  const size = mapPixelSize(grid, shape)
  const zoom = Math.max(1, Math.min(4, Math.floor(DISPLAY_TARGET / Math.max(size.width, size.height))))
  const overlayScale = Math.max(size.width, size.height) * zoom <= MAX_OVERLAY_SIDE ? zoom : 1

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) drawTileLayers(ctx, { atlas, grid, shape, layers, variations })
  }, [canvasRef, atlas, grid, shape, layers, variations])

  useEffect(() => {
    const ctx = overlay.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, size.width * overlayScale, size.height * overlayScale)
    if (showGrid) drawGridLines(ctx, grid, shape, overlayScale)
    if (!interactive) return
    ctx.strokeStyle = token.colorPrimary
    ctx.lineWidth = 2
    const positions = tool === 'rect' && anchor ? rectPositions(anchor, cursor, grid)
      : stamp ? rectPositions(cursor, { x: cursor.x + stamp.columns - 1, y: cursor.y + stamp.rows - 1 }, grid)
        : brushPositions(cursor.x, cursor.y, tool === 'rect' ? 1 : brushSize, grid)
    outlineCells(ctx, positions, grid, shape, overlayScale)
  }, [size.width, size.height, overlayScale, showGrid, grid, shape, interactive, tool, anchor, cursor, brushSize, stamp, token.colorPrimary])

  function cellFromPointer(event: PointerEvent<HTMLCanvasElement>): Cell | null {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    return cellAt((event.clientX - rect.left) * size.width / rect.width, (event.clientY - rect.top) * size.height / rect.height, grid, shape)
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const cell = cellFromPointer(event)
    if (!cell || event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    props.onCursor(cell)
    props.onStrokeStart(cell)
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const cell = cellFromPointer(event)
    if (!cell) return
    if (cell.x !== cursor.x || cell.y !== cursor.y) props.onCursor(cell)
    if ((event.buttons & 1) !== 0) props.onStrokeMove(cell)
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      props.onActivate()
      return
    }
    if (event.key === 'Escape') {
      props.onEscape()
      return
    }
    const x = cursor.x + Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
    const y = cursor.y + Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
    if (x === cursor.x && y === cursor.y) return
    event.preventDefault()
    props.onCursor({ x: Math.max(0, Math.min(x, grid.columns - 1)), y: Math.max(0, Math.min(y, grid.rows - 1)) })
  }

  return (
    <div style={{ position: 'relative', background: CHECKERBOARD, width: size.width * zoom, maxWidth: '100%' }}>
      <canvas
        ref={canvasRef}
        width={size.width}
        height={size.height}
        aria-label={props.label}
        aria-describedby={props.describedBy}
        data-shape={shape}
        tabIndex={interactive ? 0 : -1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={props.onStrokeEnd}
        onPointerCancel={props.onStrokeEnd}
        onKeyDown={onKeyDown}
        style={{ display: 'block', width: '100%', imageRendering: 'pixelated', touchAction: 'none' }}
      />
      <canvas
        ref={overlay}
        aria-hidden
        width={size.width * overlayScale}
        height={size.height * overlayScale}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      />
    </div>
  )
}
