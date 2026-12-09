import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { ExpandOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons'
import { Button, Flex, Typography, theme } from 'antd'
import { cellAt, isoDiamond, mapPixelSize, type TileMapShape } from '../../lib/tileIsometric'
import type { TileRect } from '../../lib/tileCollision'
import { isoBlocks } from '../../lib/tileExport/shared'
import { brushPositions, rectPositions, type TileLayer, type TileVariations, type TileVariationWeights } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import type { TileProp } from '../../lib/tileProps'
import { drawTileLayers } from '../../lib/tileRender'
import { useTileText } from './tileMapText'
import { useTileViewport } from './useTileViewport'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const MAX_OVERLAY_SIDE = 4096
const MAX_OVERLAY_SCALE = 4
const VIEWPORT_MAX_HEIGHT = '70vh'
const SOLID_FILL = 'rgba(229, 72, 77, 0.4)'

export interface Cell {
  x: number
  y: number
}

/** A rectangle of map cells. */
export interface TileSelection {
  x: number
  y: number
  columns: number
  rows: number
}

export type TileTool = 'brush' | 'rect' | 'select'

interface TileMapCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>
  label: string
  describedBy: string
  grid: TileMapGrid
  shape: TileMapShape
  layers: readonly TileLayer[]
  variations: TileVariations
  variationWeights?: TileVariationWeights
  /** Props of placed stamps, so their background tiles are drawn under them. */
  tileProps?: readonly TileProp[]
  atlas?: ImageBitmap
  cursor: Cell
  anchor?: Cell
  tool: TileTool
  brushSize: number
  /** Footprint of the active prop stamp, offset so the anchor tile sits under the cursor. */
  stamp?: { columns: number; rows: number; dx: number; dy: number }
  /** The map selection (select tool), drawn shifted by `moveOffset` while it is dragged. */
  selection?: TileSelection
  moveOffset?: Cell
  showGrid: boolean
  /** Solid parts by atlas tile: shown over the visible layers (whole diamonds on an isometric map). */
  solids?: ReadonlyMap<number, readonly TileRect[]>
  interactive: boolean
  /** Whether the map view takes keyboard zoom shortcuts (the editor tab is shown). */
  active: boolean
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

/** Shades the parts of the map that block characters, layer by layer. */
function drawSolids(ctx: CanvasRenderingContext2D, layers: readonly TileLayer[], solids: ReadonlyMap<number, readonly TileRect[]>,
  grid: TileMapGrid, shape: TileMapShape, scale: number) {
  ctx.fillStyle = SOLID_FILL
  for (const layer of layers) {
    if (!layer.visible) continue
    layer.cells.forEach((tile, position) => {
      const rects = tile >= 0 ? solids.get(tile) : undefined
      if (!rects) return
      const x = position % grid.columns, y = Math.floor(position / grid.columns)
      if (shape === 'orthogonal') {
        for (const [rx, ry, w, h] of rects) ctx.fillRect((x * grid.tileWidth + rx) * scale, (y * grid.tileHeight + ry) * scale, w * scale, h * scale)
        return
      }
      if (!isoBlocks(rects, grid)) return
      ctx.beginPath()
      isoDiamond(x, y, grid).forEach(([px, py], index) => index ? ctx.lineTo(px * scale, py * scale) : ctx.moveTo(px * scale, py * scale))
      ctx.closePath()
      ctx.fill()
    })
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

type OutlineInput = Pick<TileMapCanvasProps, 'grid' | 'cursor' | 'anchor' | 'tool' | 'stamp' | 'selection' | 'moveOffset' | 'brushSize'>

/** Cells to outline under the cursor: a rectangle in progress, a moved or kept selection, a stamp, or the brush. */
function cursorPositions({ grid, cursor, anchor, tool, stamp, selection, moveOffset, brushSize }: OutlineInput): number[] {
  if ((tool === 'rect' || tool === 'select') && anchor) return rectPositions(anchor, cursor, grid)
  if (tool === 'select') {
    if (!selection) return rectPositions(cursor, cursor, grid)
    const x = selection.x + (moveOffset?.x ?? 0), y = selection.y + (moveOffset?.y ?? 0)
    return rectPositions({ x, y }, { x: x + selection.columns - 1, y: y + selection.rows - 1 }, grid)
  }
  if (stamp) {
    const x = cursor.x - stamp.dx, y = cursor.y - stamp.dy
    return rectPositions({ x, y }, { x: x + stamp.columns - 1, y: y + stamp.rows - 1 }, grid)
  }
  return brushPositions(cursor.x, cursor.y, tool === 'rect' ? 1 : brushSize, grid)
}

interface ZoomBarProps {
  scale: number
  fitted: boolean
  onIn: () => void
  onOut: () => void
  onFit: () => void
}

function ZoomBar({ scale, fitted, onIn, onOut, onFit }: ZoomBarProps) {
  const text = useTileText()
  return (
    <Flex gap={4} align="center" wrap="wrap" role="group" aria-label={text('zoom')}>
      <Button size="small" icon={<ZoomOutOutlined />} aria-label={text('zoomOut')} title={`${text('zoomOut')} (Ctrl+-)`} onClick={onOut} />
      <Typography.Text type="secondary" data-testid="tile-zoom-level" style={{ minWidth: 48, textAlign: 'center' }}>
        {fitted ? text('zoomFitted') : `${Math.round(scale * 100)}%`}
      </Typography.Text>
      <Button size="small" icon={<ZoomInOutlined />} aria-label={text('zoomIn')} title={`${text('zoomIn')} (Ctrl+=)`} onClick={onIn} />
      <Button size="small" icon={<ExpandOutlined />} aria-label={text('zoomFit')} title={`${text('zoomFit')} (Ctrl+0)`} disabled={fitted} onClick={onFit} />
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{text('panHint')}</Typography.Text>
    </Flex>
  )
}

export default function TileMapCanvas(props: TileMapCanvasProps) {
  const { canvasRef, grid, shape, layers, variations, variationWeights, tileProps, atlas, cursor, anchor, tool, stamp, selection, moveOffset } = props
  const { showGrid, interactive, brushSize, solids } = props
  const { token } = theme.useToken()
  const overlay = useRef<HTMLCanvasElement>(null)
  const size = mapPixelSize(grid, shape)
  const { viewport, scale, fitted, zoomIn, zoomOut, zoomFit, panStart, panMove, panEnd } = useTileViewport(size, props.active)
  const overlayScale = Math.max(1, Math.min(MAX_OVERLAY_SCALE, Math.floor(scale)))
  const drawScale = Math.max(size.width, size.height) * overlayScale <= MAX_OVERLAY_SIDE ? overlayScale : 1
  const selecting = tool === 'select'
  const outline = useMemo(() => cursorPositions({ grid, cursor, anchor, tool, stamp, selection, moveOffset, brushSize }),
    [grid, cursor, anchor, tool, stamp, selection, moveOffset, brushSize])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) drawTileLayers(ctx, { atlas, grid, shape, layers, variations, variationWeights, props: tileProps })
  }, [canvasRef, atlas, grid, shape, layers, variations, variationWeights, tileProps])

  useEffect(() => {
    const ctx = overlay.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, size.width * drawScale, size.height * drawScale)
    if (solids?.size) drawSolids(ctx, layers, solids, grid, shape, drawScale)
    if (showGrid) drawGridLines(ctx, grid, shape, drawScale)
    if (!interactive) return
    ctx.strokeStyle = selecting ? token.colorWarning : token.colorPrimary
    ctx.lineWidth = 2
    ctx.setLineDash(selecting ? [4, 3] : [])
    outlineCells(ctx, outline, grid, shape, drawScale)
    ctx.setLineDash([])
  }, [size.width, size.height, drawScale, showGrid, grid, shape, interactive, outline, selecting, token.colorPrimary, token.colorWarning, solids, layers])

  function cellFromPointer(event: PointerEvent<HTMLCanvasElement>): Cell | null {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    return cellAt((event.clientX - rect.left) * size.width / rect.width, (event.clientY - rect.top) * size.height / rect.height, grid, shape)
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (panStart(event)) return
    const cell = cellFromPointer(event)
    if (!cell || event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    props.onCursor(cell)
    props.onStrokeStart(cell)
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (panMove(event)) return
    const cell = cellFromPointer(event)
    if (!cell) return
    if (cell.x !== cursor.x || cell.y !== cursor.y) props.onCursor(cell)
    if ((event.buttons & 1) !== 0) props.onStrokeMove(cell)
  }

  function onPointerUp() {
    if (!panEnd()) props.onStrokeEnd()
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
    <Flex vertical gap={4}>
      <ZoomBar scale={scale} fitted={fitted} onIn={zoomIn} onOut={zoomOut} onFit={zoomFit} />
      <div ref={viewport} data-testid="tile-map-viewport"
        style={{ overflow: fitted ? 'visible' : 'auto', maxHeight: fitted ? undefined : VIEWPORT_MAX_HEIGHT, maxWidth: '100%' }}>
        <div style={{ position: 'relative', background: CHECKERBOARD, width: size.width * scale, maxWidth: fitted ? '100%' : undefined }}>
          <canvas
            ref={canvasRef}
            width={size.width}
            height={size.height}
            aria-label={props.label}
            aria-describedby={props.describedBy}
            data-shape={shape}
            data-zoom={scale}
            tabIndex={interactive ? 0 : -1}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            style={{ display: 'block', width: '100%', imageRendering: 'pixelated', touchAction: 'none', cursor: selecting ? 'crosshair' : undefined }}
          />
          <canvas
            ref={overlay}
            aria-hidden
            width={size.width * drawScale}
            height={size.height * drawScale}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          />
        </div>
      </div>
    </Flex>
  )
}
