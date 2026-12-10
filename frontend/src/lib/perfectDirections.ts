import JSZip from 'jszip'
import {
  alphaBounds, canvasBlob, context2d, cropCanvas, cutoutBackdrop, newCanvas, splitGrid,
  type PixelRect,
} from './spriteCanvas'
import { cutoutCells } from './sheetCutout'
import { scaleSpriteCrisp } from './pixelScale'
import { OCTOPATH_HD2D_CRAFT, OCTOPATH_HD2D_PROPORTIONS } from './hd2dStyle'
import { COMPASS_VIEWS, drawGuideCell } from './maxPoseGuide'
import { MOTIONS } from './customActions/motions'
import { poseSkeleton, sampleKeys } from './customActions/poses'
import { canvasPng, crispAlpha } from './reskinPresets/render'

/** Viewer-relative facing names, matching lib/actionPack.ts and the skill's turnaround export. */
export type DirectionName = 'backLeft' | 'back' | 'backRight' | 'left' | 'right' | 'frontLeft' | 'front' | 'frontRight'
export type GridSlot = DirectionName | 'center'

export const GRID_SLOTS: readonly GridSlot[] = ['backLeft', 'back', 'backRight', 'left', 'center', 'right', 'frontLeft', 'front', 'frontRight']
export const EIGHT_DIRECTIONS: readonly DirectionName[] = ['backLeft', 'back', 'backRight', 'left', 'right', 'frontLeft', 'front', 'frontRight']
export const FOUR_DIRECTIONS: readonly DirectionName[] = ['back', 'left', 'right', 'front']
export const DIAGONALS: readonly DirectionName[] = ['backLeft', 'backRight', 'frontLeft', 'frontRight']

/** Fixed preview cell sizes; 'auto' sizes cells to the largest view (the original behaviour). */
export const DIRECTION_CELL_SIZES = [128, 256, 512] as const
export type DirectionCellSize = 'auto' | typeof DIRECTION_CELL_SIZES[number]
export const WEAPON_PROMPT_LIMIT = 300

/** Generation settings shared by the simple and complex modes. */
export interface DirectionOptions {
  count: 4 | 8
  backgroundColor: string
  nonPixel: boolean
  keepBackground: boolean
  pureSide: boolean
  cameraPitch: 30 | 60
  finishedStyle: boolean
  characterPrompt: string
  randomEachDraw: boolean
  /** Square cell side of the result grid and the complex-mode alignment preview. */
  cellSize: DirectionCellSize
  /** Simple mode: every view carries a weapon (described here and/or shown in a weapon reference image). */
  attachWeapon: boolean
  weaponPrompt: string
  /** Attach a 3×3 / 2-column gold mannequin facing guide so every direction lands in its exact cell. */
  poseGuide?: boolean
}

/**
 * The backdrop a new turnaround asks for. A character is seldom this green, so the cut-out can tell the backdrop a
 * figure encloses from a light detail of the figure, which it cannot on white.
 */
const SCREEN_COLOR = '#00ff00'

export const DEFAULT_DIRECTION_OPTIONS: DirectionOptions = {
  count: 8, backgroundColor: SCREEN_COLOR, nonPixel: false, keepBackground: false, pureSide: true,
  cameraPitch: 30, finishedStyle: false, characterPrompt: '', randomEachDraw: false,
  cellSize: 'auto', attachWeapon: false, weaponPrompt: '', poseGuide: true,
}

/** The fixed cell side, or undefined for automatic cells. */
export function fixedCellSide(size: DirectionCellSize): number | undefined {
  return size === 'auto' ? undefined : size
}

/** One agent request: which directions it draws and the grid it returns. */
export interface DirectionPass {
  slots: readonly (GridSlot | null)[]
  columns: number
  rows: number
}

const FACING: Record<GridSlot, string> = {
  backLeft: 'facing away from the viewer, turned 45 degrees toward screen-left',
  back: 'facing directly away from the viewer',
  backRight: 'facing away from the viewer, turned 45 degrees toward screen-right',
  left: 'facing screen-left',
  center: 'facing the viewer in a relaxed front three-quarter pose',
  right: 'facing screen-right',
  frontLeft: 'facing the viewer, turned 45 degrees toward screen-left',
  front: 'facing the viewer head-on',
  frontRight: 'facing the viewer, turned 45 degrees toward screen-right',
}

export const MAX_SOURCE_SIDE = 512
export const SOURCE_LIMIT_BYTES = 10 * 1024 * 1024
/** Width-to-height ratio of the visible character above which two narrower requests are used. */
export const WIDE_RATIO = 0.9

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value)
}

/** Plans one 3×3 request, or two 2-column requests for wide characters so each view gets a wider cell. */
export function planPasses(count: 4 | 8, wide: boolean, finishedStyle: boolean): DirectionPass[] {
  const wanted = count === 8 ? EIGHT_DIRECTIONS : FOUR_DIRECTIONS
  if (!wide) {
    const slots = GRID_SLOTS.map(slot => slot === 'center' ? (finishedStyle ? 'center' : null) : wanted.includes(slot) ? slot : null)
    return [{ slots, columns: 3, rows: 3 }]
  }
  const half = Math.ceil(wanted.length / 2)
  return [wanted.slice(0, half), wanted.slice(half)].map(group => ({ slots: group, columns: 2, rows: Math.ceil(group.length / 2) }))
}

function styleLines(options: DirectionOptions): string[] {
  const pitch = options.cameraPitch === 60
    ? 'Camera: steep top-down view, about 60 degrees above the ground, so the top of the head and shoulders read clearly.'
    : 'Camera: classic RPG view, about 30 degrees above the ground.'
  const side = options.pureSide
    ? 'The left and right views are strict 90-degree profiles: one eye visible, the far side of the body hidden.'
    : 'The left and right views may turn slightly toward the viewer.'
  const render = options.nonPixel
    ? 'Keep the rendering style of the source artwork exactly; do not convert it to pixel art.'
    : `${OCTOPATH_HD2D_CRAFT} Keep the exact same pixel density, silhouette, and proportions in every view.`
  const backdrop = `Fill the whole background with flat ${options.backgroundColor}, with no gradient, floor, shadow, texture or scenery.`
  return [pitch, side, render, backdrop]
}

/**
 * The locally authored house style used when no source character is supplied. It states the proportions the attached
 * mannequin guide shows, in the other studios' words: text that asks for other proportions than the guide is followed
 * in some draws and the guide in others.
 */
const HOUSE_STYLE = 'House style: a compact game character, full body, relaxed standing pose with arms slightly away from the torso and feet shoulder-width apart. ' +
  `Same proportions, size and foot line in every cell. ${OCTOPATH_HD2D_PROPORTIONS}`
const BASE_CHARACTER = 'A young traveller with short brown hair, a teal scarf, a cream tunic, a brown belt with a pouch, dark trousers and boots.'

export interface DirectionPromptInput {
  options: DirectionOptions
  pass: DirectionPass
  hasReference: boolean
  passIndex?: number
  passCount?: number
  /** 1-based number of the attached reference image that shows only the weapon. */
  weaponReference?: number
  /** 1-based number of the attached mannequin direction-layout pose guide. */
  guideReference?: number
}

const GUIDE_CELL = 128

/** Each slot's place among the compass directions, south first and then clockwise; the centre faces the viewer. */
const SLOT_COMPASS: Record<GridSlot, number> = { front: 0, center: 0, frontLeft: 1, left: 2, backLeft: 3, back: 4, backRight: 5, right: 6, frontRight: 7 }

function drawDirectionMannequin(ctx: CanvasRenderingContext2D, slot: GridSlot, left: number, top: number) {
  const direction = COMPASS_VIEWS[SLOT_COMPASS[slot]]!
  const skeleton = poseSkeleton(sampleKeys(MOTIONS.idle, 0, 1, false), direction.view)
  drawGuideCell(ctx, skeleton, direction, left, top, GUIDE_CELL)
}

/** Renders a clean transparent mannequin direction guide matching `pass` cell-for-cell. */
export function renderDirectionPoseGuide(pass: DirectionPass): Promise<File> {
  const canvas = newCanvas(pass.columns * GUIDE_CELL, pass.rows * GUIDE_CELL)
  const ctx = context2d(canvas)
  pass.slots.forEach((slot, index) => {
    if (!slot) return
    const left = (index % pass.columns) * GUIDE_CELL
    const top = Math.floor(index / pass.columns) * GUIDE_CELL
    drawDirectionMannequin(ctx, slot, left, top)
  })
  crispAlpha(canvas)
  return canvasPng(canvas, `direction-guide-${pass.columns}x${pass.rows}.png`)
}

/** The attached-weapon request (simple mode), or nothing when no weapon is attached. */
export function weaponLines(options: DirectionOptions, weaponReference?: number): string[] {
  if (!options.attachWeapon) return []
  const described = options.weaponPrompt.trim().slice(0, WEAPON_PROMPT_LIMIT)
  const what = described || (weaponReference ? `the weapon shown in reference ${weaponReference}` : 'one weapon that suits the character')
  return [
    `Attached weapon: in every view the character carries ${what}, in the same hand with the same grip, size and colours.`,
    ...(weaponReference ? [`Reference ${weaponReference} shows only the weapon: copy its shape, length and colours, ignore its background and scale it to the character's hand.`] : []),
    'Turn the weapon with the body: in profile in the side views, foreshortened in the 45-degree views and partly hidden behind the body in the back views; it never crosses a cell edge.',
  ]
}

export function directionPrompt({ options, pass, hasReference, passIndex = 0, passCount = 1, weaponReference, guideReference }: DirectionPromptInput): string {
  const subject = options.finishedStyle
    ? [HOUSE_STYLE, `Character: ${options.characterPrompt.trim() || BASE_CHARACTER}`,
      hasReference ? 'The attached image only supplies the character appearance; follow the house style for proportions and pose.' : '']
    : ['Turn the attached source character into a direction sheet. Preserve identity, outfit, palette, proportions, equipment and scale exactly.']
  const cells = pass.slots.map((slot, index) => {
    const position = `Row ${Math.floor(index / pass.columns) + 1}, column ${index % pass.columns + 1}`
    return slot ? `${position}: the character ${FACING[slot]}.` : `${position}: leave empty, background only.`
  })
  return [
    `Create a ${pass.columns} by ${pass.rows} character direction sheet${passCount > 1 ? ` (part ${passIndex + 1} of ${passCount})` : ''}.`,
    ...subject,
    guideReference
      ? `Reference ${guideReference} is a ${pass.columns}×${pass.rows} mannequin direction pose guide showing the exact grid placement, facing angle, scale, and foot baseline for each filled cell (empty cells are blank). Repaint every occupied cell as the target character facing that exact angle; do NOT draw the yellow mannequin.`
      : '',
    `Use exactly ${pass.columns} columns and ${pass.rows} rows of equal cells. One full-body character per filled cell, centered, never crossing a cell edge.`,
    ...cells,
    'Every view shows the same neutral standing pose at the same height, with the feet on one shared baseline.',
    ...weaponLines(options, weaponReference),
    ...styleLines(options),
    'No text, labels, borders, arrows or visible grid lines.',
  ].filter(Boolean).join('\n')
}

/** A cut-out view placed into the final grid; pieces in the same group share one scale. */
export interface GridPiece {
  slot: GridSlot
  canvas: HTMLCanvasElement
  group: number
  /** Pieces that keep their original pixels; the reference height comes from them when present. */
  fixed?: boolean
}

export interface AssembledGrid {
  canvas: HTMLCanvasElement
  cellSide: number
  columns: number
  rows: number
  slots: readonly (GridSlot | null)[]
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0
}

interface Trimmed { slot: GridSlot; canvas: HTMLCanvasElement }

function trimPiece(piece: GridPiece, keepCanvas: boolean): { piece: GridPiece; bounds: PixelRect } | null {
  const bounds = keepCanvas ? { x: 0, y: 0, width: piece.canvas.width, height: piece.canvas.height } : alphaBounds(piece.canvas)
  return bounds ? { piece, bounds } : null
}

/** Normalises every group to the reference height, then crops each piece to its visible pixels. */
function normalisePieces(pieces: readonly GridPiece[], pixel: boolean, keepCanvas: boolean): Trimmed[] {
  const measured = pieces.flatMap(piece => trimPiece(piece, keepCanvas) ?? [])
  const fixed = measured.filter(entry => entry.piece.fixed)
  const groupHeight = (group: number) => median(measured.filter(entry => entry.piece.group === group && entry.piece.slot !== 'center').map(entry => entry.bounds.height))
  const reference = fixed.length ? median(fixed.map(entry => entry.bounds.height)) : groupHeight(0) || median(measured.map(entry => entry.bounds.height))
  return measured.map(({ piece, bounds }) => {
    const cropped = cropCanvas(piece.canvas, bounds)
    if (piece.fixed || !reference) return { slot: piece.slot, canvas: cropped }
    const own = piece.slot === 'center' ? bounds.height : groupHeight(piece.group) || bounds.height
    let factor = reference / own
    if (Math.abs(factor - 1) < 0.04) return { slot: piece.slot, canvas: cropped }
    if (pixel && factor > 1) factor = Math.max(1, Math.round(factor))
    return { slot: piece.slot, canvas: scaleSpriteCrisp(cropped, cropped.width * factor, cropped.height * factor, pixel) }
  })
}

const CELL_PADDING = 0.06

function largestSide(placed: readonly { canvas: HTMLCanvasElement }[]): number {
  return Math.max(...placed.map(entry => Math.max(entry.canvas.width, entry.canvas.height)))
}

/** Scales every piece by one shared factor so the largest fits within `inner` pixels; smaller sets keep their pixels. */
export function fitPieces<T extends { canvas: HTMLCanvasElement }>(placed: readonly T[], inner: number, pixel: boolean): T[] {
  const largest = largestSide(placed)
  if (largest <= inner) return [...placed]
  const factor = inner / largest
  return placed.map(entry => ({
    ...entry,
    canvas: scaleSpriteCrisp(entry.canvas, Math.max(1, Math.round(entry.canvas.width * factor)), Math.max(1, Math.round(entry.canvas.height * factor)), pixel),
  }))
}

export interface GridLayoutOptions {
  pixel: boolean
  background?: string
  keepCanvas?: boolean
  /** A fixed square cell side (128, 256, 512); views larger than the cell are scaled down together. */
  cellSide?: number
}

/** Places pieces bottom-centred on a shared baseline in equal square cells. */
export function assembleGrid(pieces: readonly GridPiece[], layout: readonly (GridSlot | null)[], columns: number,
  { pixel, background, keepCanvas = false, cellSide: fixed }: GridLayoutOptions): AssembledGrid {
  const normalised = normalisePieces(pieces.filter(piece => layout.includes(piece.slot)), pixel, keepCanvas)
  if (!normalised.length) throw new Error('No direction views were found in the generated image.')
  const padding = Math.max(2, Math.round((fixed ?? largestSide(normalised)) * CELL_PADDING))
  const placed = fixed ? fitPieces(normalised, fixed - padding * 2, pixel) : normalised
  const cellSide = fixed ?? largestSide(placed) + padding * 2
  const rows = Math.ceil(layout.length / columns)
  const canvas = newCanvas(cellSide * columns, cellSide * rows)
  const context = context2d(canvas)
  context.imageSmoothingEnabled = false
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  for (const entry of placed) {
    const index = layout.indexOf(entry.slot)
    const left = (index % columns) * cellSide + Math.floor((cellSide - entry.canvas.width) / 2)
    const top = Math.floor(index / columns) * cellSide + cellSide - padding - entry.canvas.height
    context.drawImage(entry.canvas, left, top)
  }
  return { canvas, cellSide, columns, rows, slots: layout }
}

/** Splits one generated pass into labelled pieces, cutting out the backdrop unless it is kept. */
export function passPieces(sheet: HTMLCanvasElement, pass: DirectionPass, group: number, options: Pick<DirectionOptions, 'keepBackground' | 'nonPixel'>): GridPiece[] {
  const cells = options.keepBackground
    ? splitGrid(sheet, pass.columns, pass.rows)
    : cutoutCells(sheet, pass.columns, pass.rows, !options.nonPixel)
  return cells.flatMap((cell, index) => {
    const slot = pass.slots[index]
    return slot ? [{ slot, canvas: cell, group }] : []
  })
}

/** Reports requested slots that came back without visible pixels. */
export function emptySlots(pieces: readonly GridPiece[], wanted: readonly GridSlot[], keepBackground: boolean): GridSlot[] {
  return wanted.filter(slot => {
    const piece = pieces.find(entry => entry.slot === slot)
    return !piece || (!keepBackground && !alphaBounds(piece.canvas))
  })
}

/** Raised when the agent left a requested cell empty; the caller lists the cells for the user. */
export class MissingDirectionsError extends Error {
  readonly slots: readonly GridSlot[]
  constructor(slots: readonly GridSlot[]) {
    super(`Missing directions: ${slots.join(', ')}`)
    this.slots = slots
  }
}

/** Builds the simple-mode grid from one or two generated passes, with the original in the centre. */
export function buildBasicGrid(sheets: readonly HTMLCanvasElement[], passes: readonly DirectionPass[], options: DirectionOptions, center: HTMLCanvasElement | null): AssembledGrid {
  const pieces = passes.flatMap((pass, index) => passPieces(sheets[index], pass, index, options))
  const wanted = passes.flatMap(pass => pass.slots.filter((slot): slot is GridSlot => !!slot))
  const missing = emptySlots(pieces, wanted, options.keepBackground)
  if (missing.length) throw new MissingDirectionsError(missing)
  const centerPieces: GridPiece[] = center ? [{ slot: 'center', canvas: options.keepBackground ? center : cutoutBackdrop(center), group: 0 }] : []
  const layout = GRID_SLOTS.map(slot => (slot === 'center' && center) || wanted.includes(slot) ? slot : null)
  return assembleGrid([...pieces, ...centerPieces], layout, 3, {
    pixel: !options.nonPixel, background: options.keepBackground ? options.backgroundColor : undefined, keepCanvas: options.keepBackground,
    cellSide: fixedCellSide(options.cellSize),
  })
}

export function directionCell(grid: AssembledGrid, slot: GridSlot): HTMLCanvasElement | null {
  const index = grid.slots.indexOf(slot)
  if (index < 0) return null
  const x = (index % grid.columns) * grid.cellSide
  const y = Math.floor(index / grid.columns) * grid.cellSide
  return cropCanvas(grid.canvas, { x, y, width: grid.cellSide, height: grid.cellSide })
}

/** Named PNGs for every filled direction plus the sheet itself. */
export async function directionArchive(grid: AssembledGrid, sheetName: string, directions: readonly DirectionName[], extra?: { name: string; blob: Blob }): Promise<Blob> {
  const zip = new JSZip()
  zip.file(sheetName, await canvasBlob(grid.canvas))
  if (extra) zip.file(extra.name, extra.blob)
  for (const direction of directions) {
    const cell = directionCell(grid, direction)
    if (cell && alphaBounds(cell)) zip.file(`${direction}.png`, await canvasBlob(cell))
  }
  return zip.generateAsync({ type: 'blob' })
}

/**
 * Rebuilds a recovered hosted sheet as a local 3×3 grid: by default a 3×3 sheet (back row on top, the original in the
 * centre); a complex job's 2×2 diagonal sheet passes its cell order and two columns.
 * Every view keeps its pixels; only the cells are squared and the views bottom-aligned for slicing.
 */
export function gridFromHostedSheet(sheet: HTMLCanvasElement, cells: readonly GridSlot[] = GRID_SLOTS, columns = 3): AssembledGrid {
  const rows = Math.ceil(cells.length / columns)
  if (sheet.width < columns || sheet.height < rows) throw new Error(`The recovered sheet is too small for a ${columns} × ${rows} direction grid.`)
  const pieces = splitGrid(sheet, columns, rows).slice(0, cells.length)
    .map((canvas, index): GridPiece => ({ slot: cells[index], canvas, group: 0, fixed: true }))
  // Empty cells (e.g. the diagonals of a four-direction job) stay empty slots, as in a local four-direction grid.
  const filled = new Set(pieces.filter(piece => alphaBounds(piece.canvas)).map(piece => piece.slot))
  return assembleGrid(pieces, GRID_SLOTS.map(slot => filled.has(slot) ? slot : null), 3, { pixel: true })
}

/** Restores an assembled grid from a stored PNG and its layout. */
export function gridFromCanvas(canvas: HTMLCanvasElement, slots: readonly (GridSlot | null)[], columns: number): AssembledGrid {
  const rows = Math.ceil(slots.length / columns)
  return { canvas, cellSide: Math.floor(canvas.width / columns), columns, rows, slots }
}
