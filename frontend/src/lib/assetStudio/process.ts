import { applyEffectMatte, defaultEffectSettings, type Rgb } from '../effectMatte'
import { imageDataToCanvas, readImageFile } from '../imageFileInput'
import { detectMaxBackground, findSprites } from '../maxSheetClean'
import { downsampleModeCrisp } from '../pixelScale'
import { canvasFile, context2d, newCanvas } from '../spriteCanvas'
import { outputCell, rowBox, type BatchPlan, type PlanCell, type SheetGrid } from './plan'
import type { StudioRow } from './selection'
import { ANCHOR } from './settings'
import { restoreThinDetails, restoreThinLines, type Box } from './thinLines'
import type { StudioKind } from './types'

const MAX_SOURCE_MB = 40
/** Smallest generated cell, in pixels, that can hold a drawing. */
const MIN_SOURCE_CELL = 8
/** A sprite this many cells wide or tall is several drawings that touch; it is cut at the cell borders. */
const OVERSIZE = 1.6
/** Slivers thinner than this, left by such a cut, are dropped. */
const MIN_PIECE = 4
/** A sprite shorter than this share of the typical one is a detached part of a drawing, not a drawing of its own. */
const DETACHED_PART = 0.35
/** Empty pixels kept between a sprite and the edge of its box. */
const PAD = 1
/** Below this scale a sprite is reduced with the crisp block sampler; above it, with nearest neighbour. */
const CRISP_BELOW = 0.87
/** Percent added to the measured black level, so noise in a black screen becomes transparent. */
const BLACK_MARGIN = 3
/** A screen brighter than this share of white is not a black screen. */
const NOT_BLACK = 0.18
/** A frame with fewer visible pixels than this share of its cell is empty. */
const EMPTY_SHARE = 0.002
const VISIBLE_ALPHA = 24
const ASPECT_TOLERANCE = 0.25
/** How far from a cell border a drawn divider may sit, as a share of the cell. */
const DIVIDER_REACH = 0.06
/** Share of a full-length line that must differ from the screen for it to be a divider the model drew. */
const DIVIDER_FILL = 0.6
/** Colour distance from the screen at which a pixel counts as drawn. */
const DRAWN = 48

export type SheetErrorCode = 'decode' | 'small' | 'background'

/** A generated or imported sheet that cannot be used; the page shows a message for its code. */
export class SheetError extends Error {
  readonly code: SheetErrorCode
  constructor(code: SheetErrorCode) {
    super(code)
    this.code = code
  }
}

/** Output geometry of one batch: its cell size and the pixel box each plan row's sprite is fitted into. */
export interface SheetLayout { cell: number; boxes: readonly (readonly [number, number])[] }

export interface SheetReport {
  /** Cells the model left empty, as plan row and frame. */
  missing: { row: number; frame: number }[]
  /** The image's proportions differ from the grid, so cells may be misaligned. */
  aspect: boolean
  /** Effects only: the screen was not black, so the effect may look washed out. */
  screen: boolean
}

export interface ProcessedSheet { file: File; report: SheetReport }

export function batchLayout(kind: StudioKind, plan: BatchPlan, unit: number, relative: boolean): SheetLayout {
  return { cell: outputCell(kind, plan.rows, unit), boxes: plan.rows.map(row => rowBox(kind, row, unit, relative)) }
}

/** A cleaned batch keeps the generated sheet's grid, so its preview reads like the image it came from. */
function outputCanvas(plan: BatchPlan, cell: number): HTMLCanvasElement {
  return newCanvas(plan.columns * cell, plan.lines * cell)
}

function union(a: Box, b: Box): Box {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
}

/** The parts of a box inside each grid cell it overlaps. */
function splitByCells(box: Box, cellW: number, cellH: number): Box[] {
  const pieces: Box[] = []
  for (let line = Math.floor(box.y0 / cellH); line * cellH < box.y1; line++) {
    for (let column = Math.floor(box.x0 / cellW); column * cellW < box.x1; column++) {
      const piece = {
        x0: Math.max(box.x0, Math.round(column * cellW)), y0: Math.max(box.y0, Math.round(line * cellH)),
        x1: Math.min(box.x1, Math.round((column + 1) * cellW)), y1: Math.min(box.y1, Math.round((line + 1) * cellH)),
      }
      if (piece.x1 - piece.x0 >= MIN_PIECE && piece.y1 - piece.y0 >= MIN_PIECE) pieces.push(piece)
    }
  }
  return pieces
}

/** Whether every sprite is a drawing in its own right, none a small detached part of another. */
function comparable(boxes: readonly Box[]): boolean {
  const sides = boxes.map(box => Math.max(box.x1 - box.x0, box.y1 - box.y0)).sort((a, b) => a - b)
  return sides[0]! >= sides[sides.length >> 1]! * DETACHED_PART
}

/**
 * The image area of every plan cell. Sprites go to the cell that holds their centre, and parts in one cell are
 * joined (`gridded`). When that leaves cells empty although the model drew as many separate sprites as were asked
 * for, it kept the count but not the grid, and the sprites are taken in reading order instead.
 */
function cellRegions(boxes: readonly Box[], plan: BatchPlan, cellW: number, cellH: number): { regions: (Box | undefined)[]; gridded: boolean } {
  const slot = new Map(plan.cells.map((cell, index) => [cell.line * plan.columns + cell.column, index]))
  const regions: (Box | undefined)[] = plan.cells.map(() => undefined)
  let stray = 0
  for (const box of boxes) {
    const oversize = box.x1 - box.x0 > cellW * OVERSIZE || box.y1 - box.y0 > cellH * OVERSIZE
    for (const piece of oversize ? splitByCells(box, cellW, cellH) : [box]) {
      const column = Math.min(plan.columns - 1, Math.floor((piece.x0 + piece.x1) / 2 / cellW))
      const line = Math.min(plan.lines - 1, Math.floor((piece.y0 + piece.y1) / 2 / cellH))
      const index = slot.get(line * plan.columns + column)
      if (index === undefined) stray++
      else regions[index] = regions[index] ? union(regions[index], piece) : piece
    }
  }
  const offGrid = (stray > 0 || regions.includes(undefined)) && boxes.length === plan.cells.length && comparable(boxes)
  return offGrid ? { regions: [...boxes], gridded: false } : { regions, gridded: true }
}

/** The box shrunk to its visible pixels; null when it has none. */
function visibleBounds(image: ImageData, box: Box): Box | null {
  let x0 = box.x1, y0 = box.y1, x1 = box.x0 - 1, y1 = box.y0 - 1
  for (let y = box.y0; y < box.y1; y++) {
    for (let x = box.x0; x < box.x1; x++) {
      if (image.data[(y * image.width + x) * 4 + 3]! < VISIBLE_ALPHA) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 >= x0 ? { x0, y0, x1: x1 + 1, y1: y1 + 1 } : null
}

interface Found { item: PlanCell; box: Box }

/** Weapons and objects: removes the background, finds each drawing and fits it into its box in the output cell. */
function cutSprites(source: ImageData, plan: BatchPlan, layout: SheetLayout, anchor: 'center' | 'bottom') {
  const screen = detectMaxBackground(source)
  if (screen === null) throw new SheetError('background')
  const cellW = source.width / plan.columns, cellH = source.height / plan.lines
  const sprites = findSprites(source, { width: cellW, height: cellH })
  const { image } = sprites
  // The clean-up takes a thin dark line on a coloured screen (a bow string) for spill; such lines are put back.
  const boxes = Array.isArray(screen) ? restoreThinLines(source, image, sprites.boxes, screen, Math.min(cellW, cellH)) : sprites.boxes
  const { regions, gridded } = cellRegions(boxes, plan, cellW, cellH)
  const from = imageDataToCanvas(image)
  const { cell } = layout
  const canvas = outputCanvas(plan, cell)
  const ctx = context2d(canvas)
  ctx.imageSmoothingEnabled = false
  const missing: SheetReport['missing'] = []
  const found: Found[] = plan.cells.flatMap((item, index) => {
    const region = regions[index]
    const box = region && visibleBounds(image, region)
    if (!box) missing.push({ row: item.row, frame: item.frame })
    return box ? [{ item, box }] : []
  })

  /**
   * Fits the frames of one group into the row's box at one scale. Each frame keeps its place relative to the others:
   * as drawn in its cell when the sheet followed the grid, otherwise with the bottom centres together.
   */
  const draw = (group: readonly Found[], [boxW, boxH]: readonly [number, number]) => {
    const shared = gridded && group.length > 1
    const local = group.map(({ item, box }) => {
      const width = box.x1 - box.x0, height = box.y1 - box.y0
      const left = shared ? box.x0 - Math.round(item.column * cellW) : -width / 2
      const top = shared ? box.y0 - Math.round(item.line * cellH) : -height
      return { x0: left, y0: top, x1: left + width, y1: top + height }
    })
    const all = local.reduce(union)
    const scale = Math.min(Math.max(1, boxW - 2 * PAD) / (all.x1 - all.x0), Math.max(1, boxH - 2 * PAD) / (all.y1 - all.y0))
    const groupW = (all.x1 - all.x0) * scale, groupH = (all.y1 - all.y0) * scale
    group.forEach(({ item, box }, index) => {
      const width = box.x1 - box.x0, height = box.y1 - box.y0, place = local[index]!
      const drawW = Math.max(1, Math.round(width * scale)), drawH = Math.max(1, Math.round(height * scale))
      const left = item.column * cell + Math.round((cell - groupW) / 2 + (place.x0 - all.x0) * scale)
      const top = item.line * cell + (anchor === 'bottom'
        ? cell - PAD - Math.round((all.y1 - place.y1) * scale) - drawH
        : Math.round((cell - groupH) / 2 + (place.y0 - all.y0) * scale))
      if (scale < CRISP_BELOW) {
        const sprite = downsampleModeCrisp(image.data, image.width, box.x0, box.y0, width, height, drawW, drawH)
        restoreThinDetails(sprite, image, box)
        ctx.putImageData(sprite, left, top)
      } else ctx.drawImage(from, box.x0, box.y0, width, height, left, top, drawW, drawH)
    })
  }

  plan.rows.forEach((row, index) => {
    const frames = found.filter(({ item }) => item.row === index)
    // Steps in time (states, animation frames) share one scale; separate designs are each fitted alone.
    for (const group of row.designs ? frames.map(frame => [frame]) : [frames]) if (group.length) draw(group, layout.boxes[index]!)
  })
  return { canvas, missing, screen: false }
}

/** Median brightness (0–1) of the image's outer ring. */
function borderLevel(image: ImageData): number {
  const { width, height, data } = image
  const values: number[] = []
  const add = (x: number, y: number) => {
    const i = (y * width + x) * 4
    values.push(Math.max(data[i]!, data[i + 1]!, data[i + 2]!))
  }
  for (let x = 0; x < width; x++) { add(x, 0); add(x, height - 1) }
  for (let y = 0; y < height; y++) { add(0, y); add(width - 1, y) }
  values.sort((a, b) => a - b)
  return values[values.length >> 1]! / 255
}

/**
 * Paints over straight dividers the model drew between cells: full-length lines beside a cell border (or the image
 * edge) that differ from the screen, with the screen on at least one side. Left in, they would edge every frame.
 */
function eraseDividers(image: ImageData, columns: number, lines: number, screen: Rgb): ImageData {
  const { width, height } = image
  const data = new Uint8ClampedArray(image.data)
  const drawn = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return Math.max(Math.abs(data[i]! - screen[0]), Math.abs(data[i + 1]! - screen[1]), Math.abs(data[i + 2]! - screen[2])) >= DRAWN
  }
  /** Positions along one axis whose whole line is a divider. `fill(at)` is the share of the line that is drawn. */
  const dividers = (length: number, cells: number, fill: (at: number) => number): number[] => {
    const cell = length / cells, reach = Math.max(2, Math.round(cell * DIVIDER_REACH))
    const found: number[] = []
    for (let k = 0; k <= cells; k++) {
      const border = Math.round(k * cell)
      const clear = (at: number) => at < 0 || at >= length || fill(at) < DIVIDER_FILL / 2
      if (!clear(border - 2 * reach) && !clear(border + 2 * reach)) continue
      for (let at = Math.max(0, border - reach); at <= Math.min(length - 1, border + reach); at++) if (fill(at) >= DIVIDER_FILL) found.push(at)
    }
    return found
  }
  const columnFill = (x: number) => { let n = 0; for (let y = 0; y < height; y++) if (drawn(x, y)) n++; return n / height }
  const rowFill = (y: number) => { let n = 0; for (let x = 0; x < width; x++) if (drawn(x, y)) n++; return n / width }
  const vertical = dividers(width, columns, columnFill), horizontal = dividers(height, lines, rowFill)
  const paint = (x: number, y: number) => data.set(screen, (y * width + x) * 4)
  for (const x of vertical) for (let y = 0; y < height; y++) paint(x, y)
  for (const y of horizontal) for (let x = 0; x < width; x++) paint(x, y)
  return new ImageData(data, width, height)
}

function keyColour(image: ImageData, fallback: string): Rgb {
  const found = detectMaxBackground(image)
  if (Array.isArray(found)) return found[0]!
  const value = Number.parseInt(fallback.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/**
 * Effects: turns the screen into transparency (brightness on a black screen, the key colour otherwise) and scales
 * every grid cell into its output cell. Frames keep their place in the cell, so movement between frames survives.
 */
function sliceFrames(source: ImageData, plan: BatchPlan, layout: SheetLayout, background: string) {
  const level = borderLevel(source)
  // An imported sheet that is already transparent has no screen to remove.
  const transparent = detectMaxBackground(source) === 'alpha'
  const black = plan.screen === 'black' && !transparent
  const screen: Rgb = black ? [0, 0, 0] : keyColour(source, background)
  const matted = transparent ? source : applyEffectMatte(eraseDividers(source, plan.columns, plan.lines, screen), black
    ? { ...defaultEffectSettings('black', [0, 0, 0]), blackPoint: Math.min(20, level * 100 + BLACK_MARGIN) }
    : { ...defaultEffectSettings('custom', screen, 'smoke'), blackPoint: BLACK_MARGIN })
  const from = imageDataToCanvas(matted)
  const cellW = source.width / plan.columns, cellH = source.height / plan.lines
  const { cell } = layout
  const scale = Math.min(cell / cellW, cell / cellH)
  const drawW = Math.round(cellW * scale), drawH = Math.round(cellH * scale)
  const canvas = outputCanvas(plan, cell)
  const ctx = context2d(canvas)
  ctx.imageSmoothingEnabled = scale < CRISP_BELOW
  ctx.imageSmoothingQuality = 'high'
  for (const item of plan.cells) {
    const x = Math.round(item.column * cellW), y = Math.round(item.line * cellH)
    ctx.drawImage(from, x, y, Math.round((item.column + 1) * cellW) - x, Math.round((item.line + 1) * cellH) - y,
      item.column * cell + Math.round((cell - drawW) / 2), item.line * cell + Math.round((cell - drawH) / 2), drawW, drawH)
  }
  const out = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const empty = (left: number, top: number) => {
    let visible = 0
    for (let y = top; y < top + cell; y++) for (let x = left; x < left + cell; x++) if (out.data[(y * out.width + x) * 4 + 3]! >= VISIBLE_ALPHA) visible++
    return visible < cell * cell * EMPTY_SHARE
  }
  const missing = plan.cells.filter(item => empty(item.column * cell, item.line * cell)).map(item => ({ row: item.row, frame: item.frame }))
  return { canvas, missing, screen: black && level > NOT_BLACK }
}

/** Turns one generated or imported sheet into the same grid at the output cell size, on transparency. */
export async function processSheet(kind: StudioKind, raw: File, plan: BatchPlan, layout: SheetLayout, background: string): Promise<ProcessedSheet> {
  const source = await readImageFile(raw, MAX_SOURCE_MB).catch(() => { throw new SheetError('decode') })
  if (source.width < plan.columns * MIN_SOURCE_CELL || source.height < plan.lines * MIN_SOURCE_CELL) throw new SheetError('small')
  const aspect = Math.abs(source.width / source.height / (plan.columns / plan.lines) - 1) > ASPECT_TOLERANCE
  const { canvas, missing, screen } = kind === 'effect' ? sliceFrames(source, plan, layout, background) : cutSprites(source, plan, layout, ANCHOR[kind])
  return { file: await canvasFile(canvas, 'studio-batch.png'), report: { missing, aspect, screen } }
}

export interface SheetPiece { plan: BatchPlan; file: File; cell: number }

/**
 * Places the frames of every finished batch into the result sheet at the cells its grid gives them. A batch whose
 * cell is smaller than the result's keeps its anchor: centred, or standing on the bottom edge for objects.
 */
export async function assembleSheet(kind: StudioKind, rows: readonly StudioRow[], grid: SheetGrid, cell: number, pieces: readonly SheetPiece[]): Promise<File> {
  const canvas = newCanvas(grid.columns * cell, grid.lines * cell)
  const ctx = context2d(canvas)
  ctx.imageSmoothingEnabled = false
  const index = new Map(rows.map((row, at) => [row.id, at]))
  for (const piece of pieces) {
    const bitmap = await createImageBitmap(piece.file)
    try {
      const dx = (cell - piece.cell) / 2, dy = ANCHOR[kind] === 'bottom' ? cell - piece.cell : (cell - piece.cell) / 2
      for (const item of piece.plan.cells) {
        const target = index.get(piece.plan.rows[item.row]!.id)
        if (target === undefined) continue
        const at = grid.starts[target]! + item.frame
        ctx.drawImage(bitmap, item.column * piece.cell, item.line * piece.cell, piece.cell, piece.cell,
          (at % grid.columns) * cell + dx, Math.floor(at / grid.columns) * cell + dy, piece.cell, piece.cell)
      }
    } finally { bitmap.close() }
  }
  return canvasFile(canvas, `${kind}-studio-sheet.png`)
}
