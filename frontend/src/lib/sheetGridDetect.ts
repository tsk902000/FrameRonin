/** Column/row detection for evenly laid-out sprite sheets with transparent or flat-colour gutters. */

export interface DetectedGrid {
  cols: number
  rows: number
}

/** Common generated-sheet layouts (columns × rows). */
export const SHEET_GRID_PRESETS: readonly DetectedGrid[] = [9, 15, 4, 6, 32].map(rows => ({ cols: 6, rows }))

const MAX_CELLS_PER_AXIS = 64
const COLOR_TOLERANCE = 24

function backgroundMatcher(image: ImageData): (offset: number) => boolean {
  const { data } = image
  if (data[3]! < 16) return offset => data[offset + 3]! < 16
  const [r, g, b] = [data[0]!, data[1]!, data[2]!]
  return offset => data[offset + 3]! < 16 || (
    Math.abs(data[offset]! - r) + Math.abs(data[offset + 1]! - g) + Math.abs(data[offset + 2]! - b) <= COLOR_TOLERANCE
  )
}

/** True for every column (or row) that contains only background pixels. */
export function emptyProjections(image: ImageData): { cols: boolean[]; rows: boolean[] } {
  const { width, height } = image
  const isBackground = backgroundMatcher(image)
  const cols = new Array<boolean>(width).fill(true)
  const rows = new Array<boolean>(height).fill(true)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isBackground((y * width + x) * 4)) continue
      cols[x] = false
      rows[y] = false
    }
  }
  return { cols, rows }
}

function boundaryIsEmpty(empty: boolean[], position: number): boolean {
  for (let p = position - 1; p <= position; p++) if (empty[p]) return true
  return false
}

function bandHasContent(empty: boolean[], start: number, end: number): boolean {
  for (let p = start; p < end; p++) if (!empty[p]) return true
  return false
}

/** Largest division whose internal boundaries all fall on empty lines while every band keeps some content. */
export function detectAxisCount(empty: boolean[]): number {
  const size = empty.length
  let best = 1
  for (let n = 2; n <= Math.min(MAX_CELLS_PER_AXIS, size); n++) {
    let valid = true
    for (let k = 0; k < n && valid; k++) {
      const start = Math.round((k * size) / n)
      const end = Math.round(((k + 1) * size) / n)
      if (k > 0 && !boundaryIsEmpty(empty, start)) valid = false
      else if (!bandHasContent(empty, start, end)) valid = false
    }
    if (valid) best = n
  }
  return best
}

export function detectSheetGrid(image: ImageData): DetectedGrid | null {
  const { cols, rows } = emptyProjections(image)
  if (cols.every(Boolean)) return null
  const grid = { cols: detectAxisCount(cols), rows: detectAxisCount(rows) }
  return grid.cols * grid.rows > 1 ? grid : null
}

export async function detectSheetGridFromUrl(url: string): Promise<DetectedGrid | null> {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0)
    return detectSheetGrid(ctx.getImageData(0, 0, bitmap.width, bitmap.height))
  } finally {
    bitmap.close()
  }
}
