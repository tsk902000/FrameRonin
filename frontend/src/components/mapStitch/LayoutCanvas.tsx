import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  MAX_STROKE_POINTS,
  clampUnit,
  elementBox,
  isUsableStroke,
  layoutColor,
  strokeGeometry,
  type LayoutColorId,
  type LayoutElement,
  type LayoutGuide,
  type LayoutStroke,
  type LayoutTool,
  type NormPoint,
  type ShapeGeometry,
} from '../../lib/mapLayoutGuide'
import { useFileUrl } from './useFileUrl'

const VIEW_HEIGHT = 1000
/** Minimum pointer travel (in canvas fractions) before a freehand point is recorded. */
const SAMPLE_DISTANCE = 0.004
/** Clicking within this distance of the first polygon point closes the polygon. */
const CLOSE_DISTANCE = 0.02

interface LayoutCanvasProps {
  label: string
  /** Canvas width / height. */
  aspect: number
  background?: string | null
  guide: LayoutGuide
  tool: LayoutTool
  colorId: LayoutColorId
  widthPercent: number
  selectedElement: string | null
  onSelectElement: (id: string | null) => void
  onAddStroke: (stroke: LayoutStroke) => void
  onMoveElement: (id: string, center: NormPoint) => void
}

interface ElementDrag { id: string; dx: number; dy: number }

function GeometryShape({ geometry, color }: { geometry: ShapeGeometry; color: string }) {
  if (geometry.kind === 'ellipse') return <ellipse cx={geometry.cx} cy={geometry.cy} rx={geometry.rx} ry={geometry.ry} fill={color} />
  const points = geometry.points.map(p => `${p.x},${p.y}`).join(' ')
  if (geometry.kind === 'polygon') return <polygon points={points} fill={color} fillRule="evenodd" />
  if (geometry.points.length === 1) return <circle cx={geometry.points[0].x} cy={geometry.points[0].y} r={geometry.width / 2} fill={color} />
  return <polyline points={points} fill="none" stroke={color} strokeWidth={geometry.width} strokeLinecap="round" strokeLinejoin="round" />
}

function StrokeShape({ stroke, viewWidth }: { stroke: LayoutStroke; viewWidth: number }) {
  const geometry = strokeGeometry(stroke, viewWidth, VIEW_HEIGHT)
  return geometry ? <GeometryShape geometry={geometry} color={layoutColor(stroke.colorId).color} /> : null
}

function ElementImage({ element, viewWidth, selected }: { element: LayoutElement; viewWidth: number; selected: boolean }) {
  const url = useFileUrl(element.file)
  const box = elementBox(element, viewWidth, VIEW_HEIGHT)
  return (
    <g data-layout-element={element.id}>
      {url && <image href={url} x={box.x} y={box.y} width={box.width} height={box.height} preserveAspectRatio="none" />}
      <rect x={box.x} y={box.y} width={box.width} height={box.height} fill="none" className={selected ? 'map-layout-element-selected' : 'map-layout-element-frame'} />
    </g>
  )
}

function topElementAt(elements: readonly LayoutElement[], p: NormPoint, aspect: number): LayoutElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const box = elementBox(elements[i], aspect, 1)
    const x = p.x * aspect
    if (x >= box.x && x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height) return elements[i]
  }
  return null
}

function extendDraft(draft: LayoutStroke, p: NormPoint): LayoutStroke {
  if (draft.tool === 'brush' || draft.tool === 'area') {
    const last = draft.points[draft.points.length - 1]
    if (draft.points.length >= MAX_STROKE_POINTS || Math.hypot(p.x - last.x, p.y - last.y) < SAMPLE_DISTANCE) return draft
    return { ...draft, points: [...draft.points, p] }
  }
  return { ...draft, points: [draft.points[0], p] }
}

/** Read-only drawing of a guide, stretched over an empty frame on the stitch canvas. */
export function LayoutGuidePreview({ guide, aspect, label }: { guide: LayoutGuide; aspect: number; label: string }) {
  const viewWidth = VIEW_HEIGHT * aspect
  return (
    <svg className="map-stitch-guide-preview" role="img" aria-label={label} viewBox={`0 0 ${viewWidth} ${VIEW_HEIGHT}`} preserveAspectRatio="none">
      {guide.strokes.map((stroke, index) => <StrokeShape key={index} stroke={stroke} viewWidth={viewWidth} />)}
      {guide.elements.map(element => <ElementImage key={element.id} element={element} viewWidth={viewWidth} selected={false} />)}
    </svg>
  )
}

/** SVG sketch surface of the layout planner. Points are stored as fractions of the canvas. */
export default function LayoutCanvas(props: LayoutCanvasProps) {
  const { guide, tool, aspect } = props
  const viewWidth = VIEW_HEIGHT * aspect
  const [draft, setDraft] = useState<LayoutStroke | null>(null)
  const [polygon, setPolygon] = useState<NormPoint[]>([])
  // Pointer events can arrive faster than React re-renders, so the live gesture is kept in refs and mirrored to state.
  const draftRef = useRef<LayoutStroke | null>(null)
  const dragRef = useRef<ElementDrag | null>(null)
  const updateDraft = (next: LayoutStroke | null) => {
    draftRef.current = next
    setDraft(next)
  }

  const pointFrom = (event: PointerEvent<SVGSVGElement>): NormPoint => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: clampUnit((event.clientX - rect.left) / Math.max(1, rect.width)), y: clampUnit((event.clientY - rect.top) / Math.max(1, rect.height)) }
  }

  const closePolygon = () => {
    const stroke: LayoutStroke = { tool: 'polygon', colorId: props.colorId, widthPercent: props.widthPercent, points: polygon }
    if (isUsableStroke(stroke)) props.onAddStroke(stroke)
    setPolygon([])
  }

  const addPolygonPoint = (p: NormPoint) => {
    const first = polygon[0]
    if (first && polygon.length >= 3 && Math.hypot((p.x - first.x) * aspect, p.y - first.y) <= CLOSE_DISTANCE) closePolygon()
    else if (polygon.length < MAX_STROKE_POINTS) setPolygon([...polygon, p])
  }

  const startElementDrag = (p: NormPoint) => {
    const hit = topElementAt(guide.elements, p, aspect)
    props.onSelectElement(hit?.id ?? null)
    dragRef.current = hit ? { id: hit.id, dx: p.x - hit.center.x, dy: p.y - hit.center.y } : null
  }

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return
    const p = pointFrom(event)
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (tool === 'element') startElementDrag(p)
    else if (tool === 'polygon') addPolygonPoint(p)
    else updateDraft({ tool, colorId: props.colorId, widthPercent: props.widthPercent, points: [p] })
  }

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const current = draftRef.current, drag = dragRef.current
    if (!current && !drag) return
    const p = pointFrom(event)
    if (current) updateDraft(extendDraft(current, p))
    else if (drag) props.onMoveElement(drag.id, { x: clampUnit(p.x - drag.dx), y: clampUnit(p.y - drag.dy) })
  }

  const onPointerUp = () => {
    const finished = draftRef.current
    if (finished && isUsableStroke(finished)) props.onAddStroke(finished)
    updateDraft(null)
    dragRef.current = null
  }

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Enter' && polygon.length) {
      event.preventDefault()
      closePolygon()
    } else if (event.key === 'Escape' && (polygon.length || draft)) {
      event.preventDefault()
      event.stopPropagation()
      setPolygon([])
      updateDraft(null)
    }
  }

  const inProgress = draft ?? (polygon.length ? { tool: 'brush' as const, colorId: props.colorId, widthPercent: 0.4, points: polygon } : null)
  return (
    <div className="map-layout-canvas" style={{ aspectRatio: `${aspect}` }}>
      <svg role="img" aria-label={props.label} tabIndex={0} viewBox={`0 0 ${viewWidth} ${VIEW_HEIGHT}`} preserveAspectRatio="none" data-tool={tool}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onDoubleClick={() => polygon.length && closePolygon()} onKeyDown={onKeyDown}>
        {props.background && <image href={props.background} x={0} y={0} width={viewWidth} height={VIEW_HEIGHT} preserveAspectRatio="none" />}
        {guide.strokes.map((stroke, index) => <StrokeShape key={index} stroke={stroke} viewWidth={viewWidth} />)}
        {guide.elements.map(element => <ElementImage key={element.id} element={element} viewWidth={viewWidth} selected={element.id === props.selectedElement} />)}
        {inProgress && <g className="map-layout-draft"><StrokeShape stroke={inProgress} viewWidth={viewWidth} /></g>}
        {polygon.map((p, index) => <circle key={index} className="map-layout-vertex" cx={p.x * viewWidth} cy={p.y * VIEW_HEIGHT} r={6} />)}
      </svg>
    </div>
  )
}
