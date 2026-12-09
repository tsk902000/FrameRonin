import type { StudioRow } from './selection'
import type { StudioKind } from './types'

/** One cell of a generated sheet: frame `frame` of plan row `row`. */
export interface PlanCell { row: number; frame: number; column: number; line: number }

/** One generated sheet: its rows and where each of their frames sits in the image's grid. */
export interface BatchPlan {
  key: string
  rows: StudioRow[]
  /** Columns and lines of the generated image's grid. */
  columns: number
  lines: number
  /** Used cells in reading order. */
  cells: PlanCell[]
  /** What the model draws on: black for glowing effects, otherwise the chosen background colour. */
  screen: 'black' | 'key'
}

/** A row with this many frames starts on its own line, so an animation reads left to right. */
const OWN_LINE = 3
const MAX_COLUMNS = 10
/** Share of a cell that a drawing spans when it fills the cell. */
const FILL = 0.86
/** Share of a cell per weapon size class, when weapons keep their relative sizes. */
const RELATIVE = [0.45, 0.62, 0.8, 0.92] as const

function flow(rows: readonly StudioRow[], columns: number): { cells: PlanCell[]; lines: number } {
  const cells: PlanCell[] = []
  let line = 0, column = 0
  rows.forEach((row, index) => {
    const own = row.frames >= OWN_LINE
    if (column > 0 && (own || column + Math.min(row.frames, columns) > columns)) { line++; column = 0 }
    for (let frame = 0; frame < row.frames; frame++) {
      if (column === columns) { line++; column = 0 }
      cells.push({ row: index, frame, column, line })
      column++
    }
    if (own) { line++; column = 0 }
  })
  return { cells, lines: column > 0 ? line + 1 : line }
}

/** The grid closest to square, which gives every cell the most pixels a model can draw. Ties keep the wider grid. */
function layout(rows: readonly StudioRow[]): { columns: number; cells: PlanCell[]; lines: number } {
  const total = rows.reduce((sum, row) => sum + row.frames, 0)
  let best = { columns: 1, ...flow(rows, 1) }, bestScore = Infinity
  for (let columns = 1; columns <= Math.min(MAX_COLUMNS, total); columns++) {
    const candidate = flow(rows, columns)
    const score = Math.abs(Math.log(columns / candidate.lines))
    if (score <= bestScore + 1e-9) {
      best = { columns, ...candidate }
      bestScore = score
    }
  }
  return best
}

function chunk(rows: readonly StudioRow[], limit: number, byCells: boolean): StudioRow[][] {
  const chunks: StudioRow[][] = []
  let size = 0
  for (const row of rows) {
    const cost = byCells ? row.frames : 1
    if (!chunks.length || size + cost > limit) { chunks.push([]); size = 0 }
    chunks.at(-1)!.push(row)
    size += cost
  }
  return chunks
}

/**
 * Splits the chosen rows into generated sheets. Weapons and objects fill a sheet with up to `batchSize` cells; effects
 * put `batchSize` animations on a sheet, glowing ones (black screen) apart from dark ones (colour screen).
 */
export function planBatches(kind: StudioKind, rows: readonly StudioRow[], batchSize: number): BatchPlan[] {
  const limit = Math.max(1, Math.round(batchSize))
  const groups: { screen: BatchPlan['screen']; rows: StudioRow[] }[] = kind === 'effect'
    ? [{ screen: 'black', rows: rows.filter(row => !row.dark) }, { screen: 'key', rows: rows.filter(row => row.dark) }]
    : [{ screen: 'key', rows: [...rows] }]
  return groups.flatMap(group => chunk(group.rows, limit, kind !== 'effect').map(part => ({
    key: `${group.screen}:${part.map(row => `${row.id}x${row.frames}`).join('-')}`, rows: part, screen: group.screen, ...layout(part),
  })))
}

export function totalCells(rows: readonly { frames: number }[]): number {
  return rows.reduce((sum, row) => sum + row.frames, 0)
}

/** Where every row sits in a result sheet: its columns, lines and the cell index (reading order) of each row's first frame. */
export interface SheetGrid { columns: number; lines: number; starts: number[] }

const MAX_SHEET_COLUMNS = 16

/**
 * The grid of a result sheet. Effects get one line each, so an animation reads left to right. Weapons and objects
 * fill a near-square grid in the order they were picked; the frames of one entry stay on one line.
 */
export function sheetGrid(kind: StudioKind, rows: readonly { frames: number }[]): SheetGrid {
  const longest = Math.max(1, ...rows.map(row => row.frames))
  if (kind === 'effect') return { columns: longest, lines: rows.length, starts: rows.map((_, index) => index * longest) }
  const columns = Math.min(MAX_SHEET_COLUMNS, Math.max(longest, Math.ceil(Math.sqrt(totalCells(rows)))))
  const starts: number[] = []
  let next = 0
  for (const row of rows) {
    const column = next % columns
    if (column + row.frames > columns) next += columns - column
    starts.push(next)
    next += row.frames
  }
  return { columns, lines: Math.max(1, Math.ceil(next / columns)), starts }
}

/** Share of a square cell (width, height) that a row's drawing should span in the generated sheet. */
export function rowExtent(kind: StudioKind, row: StudioRow, relative: boolean): [number, number] {
  if (kind === 'effect') return [0.9, 0.9]
  if (kind === 'weapon') {
    const share = relative ? RELATIVE[(row.size ?? 2) - 1] : FILL
    return [share, share]
  }
  const [width, height] = row.tiles ?? [1, 1]
  const longest = Math.max(width, height)
  return [FILL * width / longest, FILL * height / longest]
}

/** Output cell size: `unit` for weapons and effects; for objects one tile times the largest sprite span. */
export function outputCell(kind: StudioKind, rows: readonly StudioRow[], unit: number): number {
  return kind === 'object' ? unit * Math.max(1, ...rows.map(row => Math.max(...(row.tiles ?? [1, 1])))) : unit
}

/** Pixel box (width, height) a row's sprite is fitted into inside its output cell. */
export function rowBox(kind: StudioKind, row: StudioRow, unit: number, relative: boolean): [number, number] {
  if (kind === 'object') return [(row.tiles?.[0] ?? 1) * unit, (row.tiles?.[1] ?? 1) * unit]
  const side = kind === 'weapon' && relative ? Math.round(unit * RELATIVE[(row.size ?? 2) - 1]) : unit
  return [side, side]
}
