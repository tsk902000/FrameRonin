/** Widest sheet the Free Sequence layout offers. */
export const MAX_SHEET_COLUMNS = 16

/** Column counts that split `frames` into full rows. */
export function columnChoices(frames: number): number[] {
  return Array.from({ length: Math.min(frames, MAX_SHEET_COLUMNS) }, (_, index) => index + 1)
    .filter((columns) => frames % columns === 0)
}

/** The most square column count, or undefined when only a single tall column fits. */
export function balancedColumns(frames: number): number | undefined {
  return columnChoices(frames).find((columns) => columns >= Math.sqrt(frames))
}
