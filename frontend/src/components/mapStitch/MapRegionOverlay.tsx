import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { PixelPoint } from '../../lib/mapRegionPolygons'
import {
  MAX_REGIONS_PER_TILE,
  REGION_COLORS,
  clampPoint,
  freehandPolygon,
  rectPoints,
  regionIndexAt,
  validateStitchRegion,
  type StitchRegion,
  type StitchRegionKind,
  type StitchRegionTool,
} from '../../lib/mapStitchRegions'
import { keyBelongsElsewhere } from './keyTargets'

interface MapRegionOverlayProps {
  width: number
  height: number
  regions: readonly StitchRegion[]
  editable: boolean
  kind: StitchRegionKind
  tool: StitchRegionTool
  deleteMode: boolean
  label: string
  onChange: (regions: StitchRegion[]) => void
  onError: (message: string) => void
  onExitDelete: () => void
}

interface Draft { tool: StitchRegionTool; points: PixelPoint[] }

function pointsText(points: readonly PixelPoint[]): string {
  return points.map(point => point.join(',')).join(' ')
}

export default function MapRegionOverlay(props: MapRegionOverlayProps) {
  const { width, height, regions, editable, kind, tool, deleteMode } = props
  const [draft, setDraft] = useState<Draft | null>(null)
  const [hover, setHover] = useState<PixelPoint | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const propsRef = useRef(props)
  const draftRef = useRef(draft)
  useEffect(() => {
    propsRef.current = props
    draftRef.current = draft
  })

  const commit = (points: PixelPoint[]) => {
    const current = propsRef.current
    setDraft(null)
    try {
      if (current.regions.length >= MAX_REGIONS_PER_TILE) throw new Error(`${MAX_REGIONS_PER_TILE} regions / tile`)
      const region = validateStitchRegion({ kind: current.kind, points }, current.width, current.height)
      current.onChange([...current.regions, region])
    } catch (error) {
      current.onError(error instanceof Error ? error.message : String(error))
    }
  }
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })

  useEffect(() => {
    if (!editable) return
    const onKey = (event: KeyboardEvent) => {
      if (keyBelongsElsewhere(event)) return
      const current = draftRef.current
      const owner = propsRef.current
      if (event.key === 'Escape') {
        event.preventDefault()
        if (current) setDraft(null)
        else if (owner.deleteMode) owner.onExitDelete()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (current?.tool === 'polygon' && current.points.length > 1) setDraft({ ...current, points: current.points.slice(0, -1) })
        else if (current) setDraft(null)
        else if (owner.regions.length) owner.onChange(owner.regions.slice(0, -1))
      } else if (['c', 'C', 'Enter'].includes(event.key) && current?.tool === 'polygon' && current.points.length >= 3) {
        event.preventDefault()
        commitRef.current(current.points)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editable])

  const toPoint = (event: { clientX: number; clientY: number }): PixelPoint => {
    const rect = svgRef.current!.getBoundingClientRect()
    return clampPoint([((event.clientX - rect.left) / rect.width) * width, ((event.clientY - rect.top) / rect.height) * height], width, height)
  }

  const addPolygonPoint = (point: PixelPoint) => {
    const points = draft?.tool === 'polygon' ? draft.points : []
    const first = points[0]
    const closeRadius = Math.max(3, Math.min(width, height) / 60)
    if (first && points.length >= 3 && Math.hypot(first[0] - point[0], first[1] - point[1]) <= closeRadius) commit(points)
    else if (points.length < 64) setDraft({ tool: 'polygon', points: [...points, point] })
  }

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    const point = toPoint(event)
    if (deleteMode) {
      const index = regionIndexAt(regions, point)
      if (index >= 0) props.onChange(regions.filter((_, i) => i !== index))
    } else if (tool === 'free') {
      event.currentTarget.setPointerCapture?.(event.pointerId)
      setDraft({ tool: 'free', points: [point] })
    } else if (tool === 'rect') {
      if (draft?.tool === 'rect') commit(rectPoints(draft.points[0], point, width, height))
      else setDraft({ tool: 'rect', points: [point] })
    } else {
      addPolygonPoint(point)
    }
  }

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = toPoint(event)
    setHover(point)
    if (draft?.tool === 'free' && event.buttons & 1) setDraft({ tool: 'free', points: [...draft.points, point] })
  }

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (draft?.tool !== 'free') return
    event.stopPropagation()
    commit(freehandPolygon(draft.points, width, height))
  }

  let preview: PixelPoint[] | null = null
  if (draft?.tool === 'rect') preview = hover ? rectPoints(draft.points[0], hover, width, height) : null
  else if (draft?.tool === 'polygon') preview = hover ? [...draft.points, hover] : draft.points
  else if (draft) preview = draft.points

  return (
    <svg
      ref={svgRef}
      className={`map-region-overlay ${editable ? 'map-region-overlay-editable' : ''} ${deleteMode ? 'map-region-overlay-delete' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-label={props.label}
      onPointerDown={editable ? onPointerDown : undefined}
      onPointerMove={editable ? onPointerMove : undefined}
      onPointerUp={editable ? onPointerUp : undefined}
      onClick={editable ? event => event.stopPropagation() : undefined}
      onMouseDown={editable ? event => event.button === 0 && event.stopPropagation() : undefined}
      onPointerLeave={() => setHover(null)}
    >
      {regions.map((region, index) => (
        <polygon key={index} data-region-kind={region.kind} points={pointsText(region.points)}
          fill={`${REGION_COLORS[region.kind]}55`} stroke={REGION_COLORS[region.kind]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      ))}
      {preview && preview.length > 1 && (
        <polygon className="map-region-draft" points={pointsText(preview)} fill={`${REGION_COLORS[kind]}33`} stroke={REGION_COLORS[kind]}
          strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  )
}
