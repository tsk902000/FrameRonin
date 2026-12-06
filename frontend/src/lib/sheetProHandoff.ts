/**
 * One-shot hand-off of an image into Sheet Pro (RoninPro › 单图调整 Pro). The sender stores the file
 * (and optionally its frame grid) and navigates; Sheet Pro reads it as its initial upload and clears it after mounting.
 */
export interface SheetProGrid {
  columns: number
  rows: number
}

/** Sheet Pro's split inputs accept at most this many columns or rows. */
export const SHEET_PRO_GRID_LIMIT = 64

let pending: File | null = null
let pendingGrid: SheetProGrid | null = null

/** A usable grid (whole numbers within Sheet Pro's split limits) or null. */
export function validSheetProGrid(grid: SheetProGrid | null | undefined): SheetProGrid | null {
  if (!grid) return null
  const ok = (value: number) => Number.isInteger(value) && value >= 1 && value <= SHEET_PRO_GRID_LIMIT
  return ok(grid.columns) && ok(grid.rows) ? { columns: grid.columns, rows: grid.rows } : null
}

export function handOffToSheetPro(file: File, grid?: SheetProGrid): void {
  pending = file
  pendingGrid = validSheetProGrid(grid)
}

export function peekSheetProHandoff(): File | null {
  return pending
}

/** Grid that came with the pending hand-off, so Sheet Pro can split the sheet without re-detecting it. */
export function peekSheetProGrid(): SheetProGrid | null {
  return pending ? pendingGrid : null
}

export function clearSheetProHandoff(): void {
  pending = null
  pendingGrid = null
}
