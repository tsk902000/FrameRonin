import type { Outline, Selection } from '../../../lib/fineEditor/selection'
import type { Point } from '../../../lib/fineEditor/raster'
import type { Preview } from './types'
import type { View } from './useViewport'

const GRID_MIN_SCALE = 4

export interface FineEditorOverlayProps {
  width: number
  height: number
  view: View
  grid: boolean
  bounds: { width: number; height: number } | null
  selection: Selection | null
  preview: Preview | null
  crosshair: boolean
}

const stroke = { vectorEffect: 'non-scaling-stroke' as const, fill: 'none' }

function OutlineShape({ outline, color, dashed }: { outline: Outline; color: string; dashed?: boolean }) {
  const dash = dashed ? '4 3' : undefined
  if (outline.kind === 'polygon') {
    return <polygon points={outline.points.map((p) => `${p.x},${p.y}`).join(' ')} stroke={color} strokeWidth={1.5} strokeDasharray={dash} {...stroke} />
  }
  if (outline.kind === 'ellipse') {
    return <ellipse cx={outline.x + outline.w / 2} cy={outline.y + outline.h / 2} rx={outline.w / 2} ry={outline.h / 2} stroke={color} strokeWidth={1.5} strokeDasharray={dash} {...stroke} />
  }
  return <rect x={outline.x} y={outline.y} width={outline.w} height={outline.h} stroke={color} strokeWidth={1.5} strokeDasharray={dash} {...stroke} />
}

function box(a: Point, b: Point) {
  const x = Math.min(Math.floor(a.x), Math.floor(b.x))
  const y = Math.min(Math.floor(a.y), Math.floor(b.y))
  return { x, y, w: Math.max(Math.floor(a.x), Math.floor(b.x)) - x + 1, h: Math.max(Math.floor(a.y), Math.floor(b.y)) - y + 1 }
}

function PreviewShape({ preview }: { preview: Preview }) {
  if (preview.kind === 'path') return <polyline points={preview.points.map((p) => `${p.x},${p.y}`).join(' ')} stroke="#0ea5e9" strokeWidth={1.5} strokeDasharray="4 3" {...stroke} />
  if (preview.kind === 'move') return null
  const b = box(preview.a, preview.b)
  if (preview.kind === 'shape' && preview.tool === 'line') {
    return <line x1={Math.floor(preview.a.x) + 0.5} y1={Math.floor(preview.a.y) + 0.5} x2={Math.floor(preview.b.x) + 0.5} y2={Math.floor(preview.b.y) + 0.5} stroke="#f97316" strokeWidth={2} {...stroke} />
  }
  const ellipse = preview.kind === 'shape' ? preview.tool === 'ellipse' : preview.shape === 'ellipse'
  const color = preview.kind === 'shape' ? '#f97316' : '#0ea5e9'
  return <OutlineShape outline={{ kind: ellipse ? 'ellipse' : 'rect', ...b }} color={color} dashed={preview.kind === 'marquee'} />
}

/** Non-exported overlay: pixel grid (≥4×), ×32 bounds frame, selection outline, tool previews and the touch crosshair. */
export default function FineEditorOverlay({ width, height, view, grid, bounds, selection, preview, crosshair }: FineEditorOverlayProps) {
  const place = { position: 'absolute' as const, left: view.x, top: view.y, width: width * view.scale, height: height * view.scale, pointerEvents: 'none' as const }
  const move = preview?.kind === 'move' ? preview : null
  return (
    <>
      {grid && view.scale >= GRID_MIN_SCALE && (
        <div data-testid="fine-editor-grid" style={{
          ...place, zIndex: 2,
          backgroundImage: 'linear-gradient(to right, rgba(0,0,0,.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.28) 1px, transparent 1px)',
          backgroundSize: `${view.scale}px ${view.scale}px`,
        }} />
      )}
      <svg style={{ ...place, zIndex: 3, overflow: 'visible' }} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {bounds && <rect data-testid="fine-editor-bounds" x={0} y={0} width={bounds.width} height={bounds.height} stroke="#2563eb" strokeWidth={2} {...stroke} />}
        {selection && (
          <g transform={move ? `translate(${move.dx} ${move.dy})` : undefined} data-testid="fine-editor-selection">
            <OutlineShape outline={selection.outline} color="#fff" />
            <OutlineShape outline={selection.outline} color="#f59e0b" dashed />
          </g>
        )}
        {preview && <PreviewShape preview={preview} />}
      </svg>
      {crosshair && (
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(225,29,72,.8)' }} />
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: 'rgba(225,29,72,.8)' }} />
        </div>
      )}
    </>
  )
}
