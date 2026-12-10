import {
  assembleGrid, DIAGONALS, fitPieces, fixedCellSide, GRID_SLOTS, type AssembledGrid, type DirectionName, type DirectionOptions, type GridPiece,
} from './perfectDirections'
import {
  alphaBounds, context2d, cropCanvas, cutoutBackdrop, flipCanvas, newCanvas, scaleCanvas,
} from './spriteCanvas'
import { cutoutCells } from './sheetCutout'

export type ComplexView = 'front' | 'back' | 'left' | 'right'
export type ComplexSide = 'left' | 'right' | 'both'
export type ComplexAlignment = 'pixels' | 'height'

export interface ComplexSettings {
  side: ComplexSide
  targets: readonly DirectionName[]
  symmetry: boolean
  alignment: ComplexAlignment
}

export const DEFAULT_COMPLEX: ComplexSettings = { side: 'left', targets: DIAGONALS, symmetry: false, alignment: 'pixels' }
export const VIEW_MIN_SIDE = 16
export const VIEW_MAX_SIDE = 512
export const VIEWS_LIMIT_BYTES = 10 * 1024 * 1024
export const HEIGHT_MISMATCH = 0.1
export const DIAGONAL_LAYOUT: readonly DirectionName[] = ['backLeft', 'backRight', 'frontLeft', 'frontRight']

export function requiredViews(side: ComplexSide): ComplexView[] {
  return ['front', 'back', ...(side === 'both' ? ['left', 'right'] as const : [side])]
}

export function viewSizeValid(width: number, height: number): boolean {
  return width >= VIEW_MIN_SIDE && height >= VIEW_MIN_SIDE && width <= VIEW_MAX_SIDE && height <= VIEW_MAX_SIDE
}

export interface AlignedViews {
  cellSide: number
  /** Square cells with every view bottom-aligned on one baseline. */
  cells: Partial<Record<ComplexView, HTMLCanvasElement>>
  /** Visible character height of each supplied view, before alignment. */
  heights: Partial<Record<ComplexView, number>>
  heightMismatch: boolean
  mirrored?: ComplexView
}

function trimmed(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const cut = cutoutBackdrop(canvas)
  const bounds = alphaBounds(cut)
  if (!bounds) throw new Error('A view has no visible character.')
  return cropCanvas(cut, bounds)
}

/** A fixed preview cell: the cell side and whether views are pixel art (scaled down without smoothing). */
export interface PreviewCell {
  side?: number
  pixel: boolean
}

/** Pads crops onto square cells of one side (fixed, or fitted to the largest crop) with a shared foot line. */
function padCells(crops: Partial<Record<ComplexView, HTMLCanvasElement>>, cell: PreviewCell) {
  const entries = (Object.entries(crops) as [ComplexView, HTMLCanvasElement][]).map(([view, canvas]) => ({ view, canvas }))
  const largest = Math.max(...entries.map(({ canvas }) => Math.max(canvas.width, canvas.height)))
  const padding = Math.max(2, Math.round((cell.side ?? largest) * 0.06))
  const fitted = cell.side ? fitPieces(entries, cell.side - padding * 2, cell.pixel) : entries
  const cellSide = cell.side ?? largest + padding * 2
  const cells: Partial<Record<ComplexView, HTMLCanvasElement>> = {}
  for (const { view, canvas: crop } of fitted) {
    const target = newCanvas(cellSide, cellSide)
    context2d(target).drawImage(crop, Math.floor((cellSide - crop.width) / 2), cellSide - padding - crop.height)
    cells[view] = target
  }
  const factor = fitted.length && fitted[0].canvas !== entries[0].canvas ? fitted[0].canvas.height / entries[0].canvas.height : 1
  return { cellSide, cells, factor }
}

/**
 * Pads every view onto a shared square cell with one foot line; optionally scales copies to the front height. A fixed
 * `cell.side` (128, 256 or 512) scales all views down together when they would not fit.
 */
export function alignViews(sources: Partial<Record<ComplexView, HTMLCanvasElement>>, settings: ComplexSettings,
  cell: PreviewCell = { pixel: true }): AlignedViews {
  const views = requiredViews(settings.side)
  const crops: Partial<Record<ComplexView, HTMLCanvasElement>> = {}
  for (const view of views) {
    const source = sources[view]
    if (!source) throw new Error(`Missing ${view} view.`)
    crops[view] = trimmed(source)
  }
  const heights = Object.fromEntries(views.map(view => [view, crops[view]!.height])) as Partial<Record<ComplexView, number>>
  const front = heights.front!
  const values = views.map(view => heights[view]!)
  const heightMismatch = (Math.max(...values) - Math.min(...values)) / front > HEIGHT_MISMATCH
  if (settings.alignment === 'height') {
    for (const view of views) {
      const crop = crops[view]!
      if (crop.height !== front) crops[view] = scaleCanvas(crop, crop.width * front / crop.height, front)
    }
  }
  let mirrored: ComplexView | undefined
  if (settings.symmetry && settings.side !== 'both') {
    mirrored = settings.side === 'left' ? 'right' : 'left'
    crops[mirrored] = flipCanvas(crops[settings.side]!)
  }
  const { cellSide, cells, factor } = padCells(crops, cell)
  // Heights describe the views as sent: scaled down with them when a fixed cell is smaller.
  const sent = factor === 1 ? heights
    : Object.fromEntries(Object.entries(heights).map(([view, height]) => [view, Math.round(height * factor)])) as Partial<Record<ComplexView, number>>
  return { cellSide, cells, heights: sent, heightMismatch, mirrored }
}

const VIEW_SLOTS: Record<ComplexView, DirectionName> = { front: 'front', back: 'back', left: 'left', right: 'right' }

/** The single reference image: existing views in their compass cells, every diagonal and the centre left empty. */
export function complexReferenceSheet(aligned: AlignedViews): HTMLCanvasElement {
  const side = aligned.cellSide
  const sheet = newCanvas(side * 3, side * 3)
  const context = context2d(sheet)
  for (const [view, cell] of Object.entries(aligned.cells) as [ComplexView, HTMLCanvasElement][]) {
    const index = GRID_SLOTS.indexOf(VIEW_SLOTS[view])
    context.drawImage(cell, (index % 3) * side, Math.floor(index / 3) * side)
  }
  return sheet
}

const DIAGONAL_TEXT: Record<DirectionName, string> = {
  backLeft: 'back-left: facing away, turned 45 degrees toward screen-left',
  backRight: 'back-right: facing away, turned 45 degrees toward screen-right',
  frontLeft: 'front-left: facing the viewer, turned 45 degrees toward screen-left',
  frontRight: 'front-right: facing the viewer, turned 45 degrees toward screen-right',
  back: '', front: '', left: '', right: '',
}

export function complexPrompt(settings: ComplexSettings, options: DirectionOptions, aligned: AlignedViews): string {
  const supplied = Object.keys(aligned.cells).filter(view => view !== aligned.mirrored).join(', ')
  const cells = DIAGONAL_LAYOUT.map((direction, index) => {
    const position = `Row ${Math.floor(index / 2) + 1}, column ${index % 2 + 1}`
    return settings.targets.includes(direction) ? `${position}: ${DIAGONAL_TEXT[direction]}.` : `${position}: leave empty, background only.`
  })
  const symmetry = settings.symmetry
    ? 'The character is left-right symmetric, so the opposite diagonals may mirror each other.'
    : settings.side === 'both' ? '' : 'Only one side view exists; infer the other side carefully without mirroring one-sided details.'
  return [
    'Reference 1 is a 3 by 3 direction sheet of one character. Its existing views are back (top middle), left (middle left), right (middle right) and front (bottom middle); the diagonal cells and the centre are empty.',
    `Supplied views: ${supplied}. Never redraw them.`,
    'Create a separate 2 by 2 sheet containing only the missing 45-degree views, with equal cells:',
    ...cells,
    `Match the existing views exactly: identity, outfit, palette, equipment, character height (${aligned.heights.front} px in the reference), foot line and pixel density.`,
    symmetry,
    options.nonPixel ? 'Keep the rendering style of the existing views; do not convert it to pixel art.' : 'Crisp pixel art, hard edges, no anti-aliasing.',
    `Fill the whole background with flat ${options.backgroundColor}. No text, labels, borders or grid lines.`,
  ].filter(Boolean).join('\n')
}

export interface ComplexResult {
  full: AssembledGrid
  diagonal: HTMLCanvasElement
  complete: boolean
}

/** Combines the untouched existing views with the generated diagonals, scaled to the existing height. */
export function assembleComplex(diagonalSheet: HTMLCanvasElement, aligned: AlignedViews, settings: ComplexSettings, options: DirectionOptions): ComplexResult {
  const generated: GridPiece[] = cutoutCells(diagonalSheet, 2, 2, !options.nonPixel).flatMap((cut, index) => {
    const slot = DIAGONAL_LAYOUT[index]
    if (!settings.targets.includes(slot)) return []
    return alphaBounds(cut) ? [{ slot, canvas: cut, group: 1 }] : []
  })
  if (!generated.length) throw new Error('The generated sheet has no diagonal views.')
  const existing: GridPiece[] = (Object.entries(aligned.cells) as [ComplexView, HTMLCanvasElement][])
    .map(([view, cell]) => ({ slot: VIEW_SLOTS[view], canvas: cell, group: 0, fixed: true }))
  const front = aligned.cells.front!
  const pieces = [...existing, ...generated, { slot: 'center' as const, canvas: front, group: 0, fixed: true }]
  const background = options.keepBackground ? options.backgroundColor : undefined
  const full = assembleGrid(pieces, GRID_SLOTS, 3, { pixel: !options.nonPixel, background, cellSide: fixedCellSide(options.cellSize) })
  const diagonal = newCanvas(full.cellSide * 2, full.cellSide * 2)
  const context = context2d(diagonal)
  DIAGONAL_LAYOUT.forEach((direction, index) => {
    const source = GRID_SLOTS.indexOf(direction)
    const side = full.cellSide
    context.drawImage(full.canvas, (source % 3) * side, Math.floor(source / 3) * side, side, side, (index % 2) * side, Math.floor(index / 2) * side, side, side)
  })
  const complete = DIAGONALS.every(direction => generated.some(piece => piece.slot === direction)) && !!aligned.cells.left && !!aligned.cells.right
  return { full, diagonal, complete }
}
