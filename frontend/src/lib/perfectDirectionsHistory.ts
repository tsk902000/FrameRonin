import { createRecordStore, type StoredRecord } from './localRecordStore'
import { DIAGONALS, gridFromCanvas, gridFromHostedSheet, GRID_SLOTS, type AssembledGrid, type GridSlot } from './perfectDirections'
import { DIAGONAL_LAYOUT } from './perfectDirectionsComplex'
import { canvasBlob, loadCanvas } from './spriteCanvas'

export type DirectionKind = 'basic' | 'complex'

/** A finished direction grid shown in the result tab. */
export interface DirectionResult {
  id: string
  createdAt: number
  kind: DirectionKind
  grid: AssembledGrid
  gridBlob: Blob
  /** The 2×2 diagonal sheet of a complex run. */
  diagonalBlob?: Blob
  /** False while a complex run lacks a side view or a diagonal. */
  complete: boolean
  count: 4 | 8
  /** The character description used for a finished-style draw. */
  brief?: string
}

export interface DirectionRecord extends StoredRecord {
  kind: DirectionKind
  grid: Blob
  diagonal?: Blob
  complete: boolean
  count: 4 | 8
  slots: (GridSlot | null)[]
  brief?: string
}

export const directionHistory = createRecordStore<DirectionRecord>('spritebook-perfect-directions', {
  maxItems: 40,
  maxBytes: 160 * 1024 * 1024,
  sizeOf: record => record.grid.size + (record.diagonal?.size ?? 0),
})

export function toDirectionRecord(result: DirectionResult): DirectionRecord {
  return {
    id: result.id, createdAt: result.createdAt, kind: result.kind, grid: result.gridBlob, diagonal: result.diagonalBlob,
    complete: result.complete, count: result.count, slots: [...result.grid.slots], brief: result.brief,
  }
}

function validSlots(slots: unknown): (GridSlot | null)[] {
  if (!Array.isArray(slots) || slots.length !== 9) return [...GRID_SLOTS]
  return slots.map((slot, index) => slot === null ? null : GRID_SLOTS[index] === slot ? slot : GRID_SLOTS[index])
}

/** The 3×3 sheet among a recovered hosted job's files; the direction-*.png files are single directions. */
export const HOSTED_DIRECTION_GRID = 'directions.png'
/** A complex job's 2×2 diagonal sheet (back-left, back-right / front-left, front-right). */
export const HOSTED_DIAGONAL_SHEET = 'diagonal-directions.png'

/** The recovered files of a hosted Perfect Directions job that open as one result. */
export interface HostedDirectionSheet {
  /** directions.png, or a complex job's diagonal-directions.png while the job has no full grid. */
  file: File
  complex: boolean
  /** A complex job's diagonal sheet. */
  diagonal?: File
}

interface HostedDirectionJob {
  mode?: string
  files?: string[]
}

/** Whether a recovered file opens as a result: the 3×3 grid, or a complex job's diagonal sheet when it has no grid. */
export function opensHostedDirections(job: HostedDirectionJob, name: string): boolean {
  if (name === HOSTED_DIRECTION_GRID) return true
  return job.mode === 'complex' && name === HOSTED_DIAGONAL_SHEET && !job.files?.includes(HOSTED_DIRECTION_GRID)
}

/** Collects the files of a recovered job that belong with the opened one. */
export async function hostedDirectionSheet(file: File, job: HostedDirectionJob, getFile: (name: string) => Promise<File>): Promise<HostedDirectionSheet> {
  if (job.mode !== 'complex') return { file, complex: false }
  const diagonal = file.name === HOSTED_DIAGONAL_SHEET ? file
    : job.files?.includes(HOSTED_DIAGONAL_SHEET) ? await getFile(HOSTED_DIAGONAL_SHEET) : undefined
  return { file, complex: true, diagonal }
}

/** A recovered hosted Perfect Directions job as a result that can be sliced and kept in the history. */
export async function hostedDirectionResult({ file, complex, diagonal }: HostedDirectionSheet): Promise<DirectionResult> {
  const canvas = await loadCanvas(file)
  const id = crypto.randomUUID(), createdAt = Date.now()
  if (!complex) {
    const grid = gridFromHostedSheet(canvas)
    const eight = DIAGONALS.some(slot => grid.slots.includes(slot))
    return { id, createdAt, kind: 'basic', grid, gridBlob: await canvasBlob(grid.canvas), complete: true, count: eight ? 8 : 4 }
  }
  // The hosted service lists the full grid only once every view exists; until then the diagonals are all there is.
  const full = file.name !== HOSTED_DIAGONAL_SHEET
  const grid = full ? gridFromHostedSheet(canvas) : gridFromHostedSheet(canvas, DIAGONAL_LAYOUT, 2)
  return {
    id, createdAt, kind: 'complex', grid, gridBlob: await canvasBlob(grid.canvas), diagonalBlob: diagonal,
    complete: full, count: 8,
  }
}

export async function fromDirectionRecord(record: DirectionRecord): Promise<DirectionResult> {
  const canvas = await loadCanvas(record.grid)
  return {
    id: record.id, createdAt: record.createdAt, kind: record.kind === 'complex' ? 'complex' : 'basic',
    grid: gridFromCanvas(canvas, validSlots(record.slots), 3), gridBlob: record.grid, diagonalBlob: record.diagonal,
    complete: record.complete !== false, count: record.count === 4 ? 4 : 8, brief: typeof record.brief === 'string' ? record.brief : undefined,
  }
}
