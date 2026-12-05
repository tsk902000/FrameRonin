import type { Point } from '../../../lib/fineEditor/raster'
import type { SelectionShape } from '../../../lib/fineEditor/selection'

export type Tool = 'brush' | 'eraser' | 'eyedropper' | 'superEraser' | 'fill' | 'line' | 'rectangle' | 'ellipse' | 'selectMove' | 'pan'

export const TOOL_KEYS: Record<Exclude<Tool, 'ellipse' | 'pan'>, string> = {
  brush: 'B', eraser: 'E', eyedropper: 'I', superEraser: 'S', fill: 'G', line: 'L', rectangle: 'U', selectMove: 'M',
}

export interface ToolSettings {
  color: string
  brushSize: number
  eraserSize: number
  tolerance: number
  wholeImage: boolean
  fillTolerance: number
  filledShape: boolean
  selectionShape: SelectionShape
}

export type Preview =
  | { kind: 'shape'; tool: 'line' | 'rectangle' | 'ellipse'; a: Point; b: Point }
  | { kind: 'marquee'; shape: 'rectangle' | 'ellipse'; a: Point; b: Point }
  | { kind: 'path'; points: Point[] }
  | { kind: 'move'; dx: number; dy: number }
