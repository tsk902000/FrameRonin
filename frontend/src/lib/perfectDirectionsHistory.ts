import { createRecordStore, type StoredRecord } from './localRecordStore'
import { DIAGONALS, gridFromCanvas, gridFromHostedSheet, GRID_SLOTS, type AssembledGrid, type GridSlot } from './perfectDirections'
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

export const directionHistory = createRecordStore<DirectionRecord>('frameronin-perfect-directions', {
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

/** A recovered hosted Perfect Directions sheet (directions.png) as a result that can be sliced and kept in the history. */
export async function hostedDirectionResult(file: File): Promise<DirectionResult> {
  const grid = gridFromHostedSheet(await loadCanvas(file))
  const diagonal = DIAGONALS.some(slot => grid.slots.includes(slot))
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), kind: 'basic', grid, gridBlob: await canvasBlob(grid.canvas),
    complete: true, count: diagonal ? 8 : 4,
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
