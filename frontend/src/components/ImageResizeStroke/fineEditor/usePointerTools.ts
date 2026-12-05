import { useRef, useState } from 'react'
import { activeLayer, flatten, setActivePixels, type EditorDoc } from '../../../lib/fineEditor/document'
import {
  ellipsePoints, floodFill, hexToRgba, linePoints, paintPoints, paintSegment, rectPoints, rgbaToHex, stampDisc,
  type Point, type Rgba,
} from '../../../lib/fineEditor/raster'
import {
  clampOffset, ellipseSelection, moveSelected, polygonSelection, rectSelection, selectionContains, type Selection,
} from '../../../lib/fineEditor/selection'
import { superErase } from '../../../lib/superEraser'
import type { LiveLayer } from './renderDoc'
import type { Preview, Tool, ToolSettings } from './types'

type Gesture =
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'stroke'; buffer: ImageData; last: Point; layerId: string; color: Rgba | null; size: number }
  | { kind: 'shape'; tool: 'line' | 'rectangle' | 'ellipse'; a: Point; b: Point }
  | { kind: 'marquee'; shape: 'rectangle' | 'ellipse'; a: Point; b: Point }
  | { kind: 'freehand'; points: Point[] }
  | { kind: 'move'; start: Point; dx: number; dy: number }

export interface PointerToolDeps {
  doc: EditorDoc | null
  apply: (change: (doc: EditorDoc) => EditorDoc | null) => void
  tool: Tool
  settings: ToolSettings
  toImage: (clientX: number, clientY: number) => Point
  panBy: (dx: number, dy: number) => void
  selection: Selection | null
  setSelection: (selection: Selection | null) => void
  onPickColor: (hex: string) => void
  redraw: (live: LiveLayer | null) => void
  spaceHeld: React.RefObject<boolean>
}

export interface PointerToolsApi {
  preview: Preview | null
  polygon: Point[]
  panning: boolean
  closePolygon: () => void
  cancelPolygon: () => void
  handlers: {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void
    onPointerCancel: () => void
    onDoubleClick: () => void
  }
}

const inside = (doc: EditorDoc, p: Point) => p.x >= 0 && p.y >= 0 && p.x < doc.width && p.y < doc.height
const floorPoint = (p: Point): Point => ({ x: Math.floor(p.x), y: Math.floor(p.y) })

export function shapePixels(tool: 'line' | 'rectangle' | 'ellipse', a: Point, b: Point, filled: boolean): Point[] {
  if (tool === 'line') return linePoints(a, b)
  return tool === 'rectangle' ? rectPoints(a, b, filled) : ellipsePoints(a, b, filled)
}

/** Pointer gestures for every fine-editor tool; edits are committed to the document on pointer up. */
export function usePointerTools(deps: PointerToolDeps): PointerToolsApi {
  const { doc, apply, tool, settings, toImage, panBy, selection, setSelection, onPickColor, redraw, spaceHeld } = deps
  const gesture = useRef<Gesture | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [polygon, setPolygon] = useState<Point[]>([])
  const [panning, setPanning] = useState(false)

  const commitPixels = (pixels: ImageData | null | undefined, layerId: string) => {
    if (pixels) apply((d) => (d.activeId === layerId ? setActivePixels(d, pixels) : null))
  }

  const closePolygon = () => {
    if (doc && polygon.length >= 3) setSelection(polygonSelection(polygon, doc.width, doc.height))
    setPolygon([])
    setPreview(null)
  }
  const cancelPolygon = () => {
    setPolygon([])
    setPreview(null)
  }

  const startSelect = (d: EditorDoc, p: Point) => {
    if (selection && polygon.length === 0 && selectionContains(selection, p.x, p.y)) {
      // Moving pixels of a hidden layer is blocked, like every other edit.
      if (activeLayer(d).visible) gesture.current = { kind: 'move', start: p, dx: 0, dy: 0 }
      return
    }
    const shape = settings.selectionShape
    setSelection(null)
    if (shape === 'polygon') {
      const q = floorPoint(p)
      const last = polygon[polygon.length - 1]
      if (!last || last.x !== q.x || last.y !== q.y) setPolygon([...polygon, q])
    } else if (shape === 'freehand') gesture.current = { kind: 'freehand', points: [p] }
    else gesture.current = { kind: 'marquee', shape, a: p, b: p }
  }

  const startEdit = (d: EditorDoc, p: Point) => {
    const layer = activeLayer(d)
    if (!layer.visible) return
    const color = hexToRgba(settings.color)
    if (tool === 'brush' || tool === 'eraser') {
      const buffer = new ImageData(new Uint8ClampedArray(layer.pixels.data), d.width, d.height)
      const size = tool === 'brush' ? settings.brushSize : settings.eraserSize
      const paint = tool === 'brush' ? color : null
      stampDisc(buffer, p.x, p.y, size, paint)
      gesture.current = { kind: 'stroke', buffer, last: p, layerId: layer.id, color: paint, size }
      redraw({ layerId: layer.id, pixels: buffer })
    } else if (tool === 'superEraser') {
      commitPixels(superErase(layer.pixels, p.x, p.y, { tolerance: settings.tolerance, wholeImage: settings.wholeImage })?.image, layer.id)
    } else if (tool === 'fill') {
      commitPixels(floodFill(layer.pixels, p.x, p.y, color, settings.fillTolerance), layer.id)
    } else if (tool === 'line' || tool === 'rectangle' || tool === 'ellipse') {
      gesture.current = { kind: 'shape', tool, a: p, b: p }
      setPreview({ kind: 'shape', tool, a: p, b: p })
    }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc) return
    e.preventDefault()
    // Keyboard focus follows the pointer onto the canvas so Space / arrows / Enter act on the editor, not the last clicked control.
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.button === 1 || e.button === 2 || (e.button === 0 && (tool === 'pan' || spaceHeld.current))) {
      gesture.current = { kind: 'pan', x: e.clientX, y: e.clientY }
      setPanning(true)
      return
    }
    if (e.button !== 0) return
    const p = toImage(e.clientX, e.clientY)
    if (tool === 'selectMove') return startSelect(doc, p)
    if (!inside(doc, p)) return
    if (tool === 'eyedropper') {
      const comp = flatten(doc)
      const i = (Math.floor(p.y) * doc.width + Math.floor(p.x)) * 4
      onPickColor(rgbaToHex([comp.data[i]!, comp.data[i + 1]!, comp.data[i + 2]!]))
      return
    }
    startEdit(doc, p)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g) {
      if (polygon.length && tool === 'selectMove') setPreview({ kind: 'path', points: [...polygon, toImage(e.clientX, e.clientY)] })
      return
    }
    if (g.kind === 'pan') {
      panBy(e.clientX - g.x, e.clientY - g.y)
      gesture.current = { ...g, x: e.clientX, y: e.clientY }
      return
    }
    const p = toImage(e.clientX, e.clientY)
    if (g.kind === 'stroke') {
      paintSegment(g.buffer, g.last, p, g.size, g.color)
      gesture.current = { ...g, last: p }
      redraw({ layerId: g.layerId, pixels: g.buffer })
    } else if (g.kind === 'shape' || g.kind === 'marquee') {
      gesture.current = { ...g, b: p }
      setPreview(g.kind === 'shape' ? { kind: 'shape', tool: g.tool, a: g.a, b: p } : { kind: 'marquee', shape: g.shape, a: g.a, b: p })
    } else if (g.kind === 'freehand') {
      const last = g.points[g.points.length - 1]!
      if (Math.hypot(p.x - last.x, p.y - last.y) < 1) return
      const points = [...g.points, p]
      gesture.current = { kind: 'freehand', points }
      setPreview({ kind: 'path', points })
    } else if (g.kind === 'move' && selection) {
      const { dx, dy } = clampOffset(selection, p.x - g.start.x, p.y - g.start.y)
      gesture.current = { ...g, dx, dy }
      setPreview({ kind: 'move', dx, dy })
    }
  }

  const finish = (g: Gesture) => {
    if (!doc) return
    if (g.kind === 'stroke') commitPixels(g.buffer, g.layerId)
    else if (g.kind === 'shape') {
      const layer = activeLayer(doc)
      const size = g.tool !== 'line' && settings.filledShape ? 1 : settings.brushSize
      commitPixels(paintPoints(layer.pixels, shapePixels(g.tool, g.a, g.b, settings.filledShape), size, hexToRgba(settings.color)), layer.id)
    } else if (g.kind === 'marquee') {
      setSelection(g.shape === 'rectangle' ? rectSelection(g.a, g.b, doc.width, doc.height) : ellipseSelection(g.a, g.b, doc.width, doc.height))
    } else if (g.kind === 'freehand') {
      setSelection(polygonSelection(g.points, doc.width, doc.height))
    } else if (g.kind === 'move' && selection && (g.dx || g.dy)) {
      const layer = activeLayer(doc)
      if (!layer.visible) return
      const moved = moveSelected(layer.pixels, selection, g.dx, g.dy)
      commitPixels(moved.image, layer.id)
      setSelection(moved.selection)
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    gesture.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* already released */ }
    setPanning(false)
    if (!polygon.length) setPreview(null)
    if (g) finish(g)
  }

  const onPointerCancel = () => {
    gesture.current = null
    setPanning(false)
    setPreview(null)
    redraw(null)
  }

  return { preview, polygon, panning, closePolygon, cancelPolygon, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onDoubleClick: closePolygon } }
}
