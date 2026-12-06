import { canvasToBlob, releaseCanvas } from './mapStitchCore'

/**
 * Layout guides for Map Stitch: rough colour sketches and placed picture elements that steer the first map or a new
 * tile. Coordinates are normalised to the guide canvas (0..1 on each axis), so one guide renders at any size.
 */

export const LAYOUT_COLORS = [
  { id: 'road', color: '#FF9F1C', name: 'orange', meaning: 'roads and paths' },
  { id: 'water', color: '#1E90FF', name: 'blue', meaning: 'rivers and water' },
  { id: 'plants', color: '#2BB673', name: 'green', meaning: 'trees and vegetation' },
  { id: 'building', color: '#E63946', name: 'red', meaning: 'buildings' },
  { id: 'plaza', color: '#9B5DE5', name: 'purple', meaning: 'open plazas and yards' },
] as const

export type LayoutColorId = (typeof LAYOUT_COLORS)[number]['id']
export const LAYOUT_TOOLS = ['brush', 'area', 'rect', 'circle', 'ellipse', 'polygon', 'element'] as const
export type LayoutTool = (typeof LAYOUT_TOOLS)[number]
export type ShapeTool = Exclude<LayoutTool, 'element'>

export const MAX_LAYOUT_ELEMENTS = 8
export const MAX_ELEMENT_BYTES = 10 * 1024 * 1024
export const MAX_LAYOUT_STROKES = 200
export const MAX_STROKE_POINTS = 400
export const MIN_ELEMENT_SIZE = 4
export const MAX_ELEMENT_SIZE = 80
export const MIN_BRUSH_WIDTH = 0.5
export const MAX_BRUSH_WIDTH = 15
/** Long side of a first-map guide image; the short side follows the chosen aspect ratio. */
const FIRST_MAP_LONG_SIDE = 1280

export interface NormPoint { x: number; y: number }

export interface LayoutStroke {
  tool: ShapeTool
  colorId: LayoutColorId
  /** Brush width as a percentage of the canvas's shorter side. */
  widthPercent: number
  points: NormPoint[]
}

export interface LayoutElement {
  id: string
  file: File
  /** Natural width / height of the picture. */
  aspect: number
  center: NormPoint
  /** Width of the element's box as a percentage of the largest box of its aspect that fits the canvas. */
  sizePercent: number
}

export interface LayoutGuide {
  strokes: LayoutStroke[]
  elements: LayoutElement[]
  /** User wording for a colour; empty keeps the default meaning. */
  labels: Partial<Record<LayoutColorId, string>>
}

export interface PixelBox { x: number; y: number; width: number; height: number }

export type ShapeGeometry =
  | { kind: 'line'; points: NormPoint[]; width: number }
  | { kind: 'polygon'; points: NormPoint[] }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }

export const EMPTY_LAYOUT_GUIDE: LayoutGuide = { strokes: [], elements: [], labels: {} }

export function isLayoutGuideEmpty(guide: LayoutGuide | null | undefined): boolean {
  return !guide || (guide.strokes.length === 0 && guide.elements.length === 0)
}

export function layoutColor(id: LayoutColorId): (typeof LAYOUT_COLORS)[number] {
  return LAYOUT_COLORS.find(item => item.id === id) ?? LAYOUT_COLORS[0]
}

export function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
}

/** Parse an aspect such as "16:9" into width / height; anything unreadable falls back to 16:9. */
export function aspectRatioOf(aspect: string): number {
  const [w, h] = aspect.split(':').map(Number)
  return w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : 16 / 9
}

export function firstMapGuideSize(aspect: string): { width: number; height: number } {
  const ratio = aspectRatioOf(aspect)
  return ratio >= 1
    ? { width: FIRST_MAP_LONG_SIDE, height: Math.max(1, Math.round(FIRST_MAP_LONG_SIDE / ratio)) }
    : { width: Math.max(1, Math.round(FIRST_MAP_LONG_SIDE * ratio)), height: FIRST_MAP_LONG_SIDE }
}

function nonCollinear(points: readonly NormPoint[]): boolean {
  const [a, b] = points
  return points.slice(2).some(p => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) > 1e-9)
}

/** Pixel geometry of a stroke on a width × height canvas, or null when the shape is degenerate. */
export function strokeGeometry(stroke: LayoutStroke, width: number, height: number): ShapeGeometry | null {
  const points = stroke.points.map(p => ({ x: p.x * width, y: p.y * height }))
  if (!points.length) return null
  if (stroke.tool === 'brush') return { kind: 'line', points, width: Math.max(1, (Math.min(width, height) * stroke.widthPercent) / 100) }
  if (stroke.tool === 'area' || stroke.tool === 'polygon') return points.length >= 3 && nonCollinear(points) ? { kind: 'polygon', points } : null
  const first = points[0], last = points[points.length - 1]
  const dx = last.x - first.x, dy = last.y - first.y
  if (stroke.tool === 'rect') {
    if (!dx || !dy) return null
    return { kind: 'polygon', points: [first, { x: last.x, y: first.y }, last, { x: first.x, y: last.y }] }
  }
  if (stroke.tool === 'circle') {
    const r = Math.hypot(dx, dy)
    return r > 0 ? { kind: 'ellipse', cx: first.x, cy: first.y, rx: r, ry: r } : null
  }
  return dx && dy ? { kind: 'ellipse', cx: (first.x + last.x) / 2, cy: (first.y + last.y) / 2, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 } : null
}

export function isUsableStroke(stroke: LayoutStroke): boolean {
  return strokeGeometry(stroke, 1000, 1000) !== null
}

/** Bounding box of a placed element on a width × height canvas, kept inside the canvas. */
export function elementBox(element: Pick<LayoutElement, 'aspect' | 'center' | 'sizePercent'>, width: number, height: number): PixelBox {
  const aspect = element.aspect > 0 ? element.aspect : 1
  const boxWidth = (Math.min(width, height * aspect) * element.sizePercent) / 100
  const boxHeight = boxWidth / aspect
  return {
    x: Math.max(0, Math.min(width - boxWidth, element.center.x * width - boxWidth / 2)),
    y: Math.max(0, Math.min(height - boxHeight, element.center.y * height - boxHeight / 2)),
    width: boxWidth,
    height: boxHeight,
  }
}

function traceGeometry(ctx: CanvasRenderingContext2D, geometry: ShapeGeometry): void {
  ctx.beginPath()
  if (geometry.kind === 'ellipse') {
    ctx.ellipse(geometry.cx, geometry.cy, geometry.rx, geometry.ry, 0, 0, Math.PI * 2)
    return
  }
  geometry.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  if (geometry.kind === 'polygon') ctx.closePath()
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: LayoutStroke, width: number, height: number): void {
  const geometry = strokeGeometry(stroke, width, height)
  if (!geometry) return
  const { color } = layoutColor(stroke.colorId)
  if (geometry.kind === 'line' && geometry.points.length === 1) {
    const [dot] = geometry.points
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(dot.x, dot.y, geometry.width / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  traceGeometry(ctx, geometry)
  if (geometry.kind === 'line') {
    ctx.strokeStyle = color
    ctx.lineWidth = geometry.width
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill('evenodd')
  }
}

async function drawElement(ctx: CanvasRenderingContext2D, element: LayoutElement, width: number, height: number): Promise<void> {
  const box = elementBox(element, width, height)
  const bitmap = await createImageBitmap(element.file)
  try {
    ctx.drawImage(bitmap, box.x, box.y, box.width, box.height)
  } finally {
    bitmap.close()
  }
}

/** Draw a guide onto an existing canvas context: colour marks first, placed elements on top. */
export async function drawLayoutGuide(ctx: CanvasRenderingContext2D, guide: LayoutGuide, width: number, height: number): Promise<void> {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of guide.strokes) drawStroke(ctx, stroke, width, height)
  for (const element of guide.elements) await drawElement(ctx, element, width, height)
  ctx.restore()
}

function guideCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  return { canvas, ctx }
}

/** Render a guide as a PNG reference. The first map uses a white sheet; an expansion guide stays transparent. */
export async function renderLayoutGuide(guide: LayoutGuide, width: number, height: number, background: 'white' | 'transparent', name = 'layout_guide.png'): Promise<File> {
  const { canvas, ctx } = guideCanvas(width, height)
  try {
    if (background === 'white') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    await drawLayoutGuide(ctx, guide, canvas.width, canvas.height)
    return new File([await canvasToBlob(canvas)], name, { type: 'image/png' })
  } finally {
    releaseCanvas(canvas)
  }
}

/**
 * Put a tile's guide under its overlap template: the marks fill the transparent part, and the neighbours' painted
 * overlap is drawn over them, so seams always win over marks. Without a template the guide alone is returned.
 */
export async function guidedTemplate(template: File | null, guide: LayoutGuide, width: number, height: number, name: string): Promise<File> {
  const { canvas, ctx } = guideCanvas(width, height)
  try {
    await drawLayoutGuide(ctx, guide, canvas.width, canvas.height)
    if (template) {
      const bitmap = await createImageBitmap(template)
      try {
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      } finally {
        bitmap.close()
      }
    }
    return new File([await canvasToBlob(canvas)], name, { type: 'image/png' })
  } finally {
    releaseCanvas(canvas)
  }
}

function percent(value: number, total: number): string {
  return `${Math.round((value / total) * 1000) / 10}%`
}

function colorKey(guide: LayoutGuide): string {
  const used = new Set(guide.strokes.map(stroke => stroke.colorId))
  return LAYOUT_COLORS.filter(item => used.has(item.id))
    .map(item => `${item.name} (${item.color}) = ${guide.labels[item.id]?.trim() || item.meaning}`)
    .join('; ')
}

export interface GuidePromptOptions {
  phase: 'first' | 'expansion'
  /** How the prompt names the image that carries the guide, e.g. "The reference image" or "The second reference". */
  imageName: string
  /** Canvas width / height, used to express element boxes in percent. */
  aspect: number
}

/** Placed elements as boxes in percent of the canvas, measured from its top-left corner. */
export function elementBoxesText(guide: LayoutGuide, aspect: number): string {
  return guide.elements.map((element, index) => {
    const box = elementBox(element, aspect, 1)
    return `${index + 1}: left ${percent(box.x, aspect)}, top ${percent(box.y, 1)}, width ${percent(box.width, aspect)}, height ${percent(box.height, 1)}`
  }).join('; ')
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/** The first-map prompt with the guide's explanation appended (unchanged without a guide). */
export function firstMapPromptWithGuide(prompt: string, guide: LayoutGuide | null | undefined, aspect: string): string {
  const text = layoutGuidePrompt(guide, { phase: 'first', imageName: 'The reference image', aspect: aspectRatioOf(aspect) })
  return text ? `${prompt}\n${text}` : prompt
}

/** Render the first-map guide at the map's aspect, or null without a guide. */
export async function firstMapGuideReference(guide: LayoutGuide | null | undefined, aspect: string): Promise<File | null> {
  if (!guide || isLayoutGuideEmpty(guide)) return null
  const size = firstMapGuideSize(aspect)
  return renderLayoutGuide(guide, size.width, size.height, 'white', 'first_map_layout_guide.png')
}

/** Original prompt wording that explains a layout guide to the image agent. Empty when the guide is empty. */
export function layoutGuidePrompt(guide: LayoutGuide | null | undefined, options: GuidePromptOptions): string {
  if (!guide || isLayoutGuideEmpty(guide)) return ''
  const lines: string[] = []
  if (guide.strokes.length) {
    const where = options.phase === 'first'
      ? `${options.imageName} is a rough layout plan of this map drawn on white.`
      : `Coloured marks inside the transparent part of ${lowerFirst(options.imageName)} plan this new tile.`
    lines.push(`Layout guide: ${where} Colour key: ${colorKey(guide)}. Follow the position, direction and rough width of every mark, `
      + 'but paint it as finished terrain in the map\'s art style: no flat colour fills, outlines, labels or legend in the result.')
  }
  if (guide.elements.length) {
    lines.push(`${options.imageName} also holds ${guide.elements.length} placed picture element(s), measured from its top-left corner: `
      + `${elementBoxesText(guide, options.aspect)}. Keep each element's subject, silhouette and approximate size at its spot, `
      + 'and blend it in with matching ground, lighting and contact shadows.')
  }
  lines.push(options.phase === 'first'
    ? 'Unmarked areas are free to design; fill the whole frame with the scene.'
    : 'Painted overlap pixels from the neighbouring tiles stay unchanged and take priority over any mark under them.')
  return lines.join('\n')
}
